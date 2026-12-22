import type {
  KinematicsSample,
  PenParams,
  RasterStampLayer,
  Vec2,
  VectorContour,
} from '../../core/types';
import { addVec, dotVec, scaleVec, subVec } from '../../core/geometry';
import { fbm1D, hashSeed, mulberry32 } from '../../core/prng';
import { computeStrokeWidthMm, getEnvelopeTiltScale } from '../dynamics';
import {
  getPaperField,
  getPaperPhysicalProps,
  samplePaperGradient,
  samplePaperHeight,
} from '../paper';
import { deepenPigmentKM, parseInkColorRgb } from '../pigment';
import { resolvePaperTileScaleMm } from './woodyWax';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (Math.abs(denom) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

/**
 * Unconditionally stable exponential integrator for trailing brush-tip inertia ODE:
 *   dc/ds = (p(s) - c(s)) / lagMm,  c(0) = p(0).
 * Verified Frenet sign: on curved turns, trailing center c(s) cuts inside the arc,
 * so trailVec = p(s) - c(s) points laterally toward the OUTSIDE of the bend.
 */
function solveTrailingTipODE(
  kinematics: KinematicsSample[],
  lagMm: number,
): Vec2[] {
  const n = kinematics.length;
  const centers: Vec2[] = new Array(n);
  if (n === 0) return centers;
  centers[0] = { x: kinematics[0].pos.x, y: kinematics[0].pos.y };
  if (lagMm <= 1e-4) {
    for (let i = 1; i < n; i++) {
      centers[i] = { x: kinematics[i].pos.x, y: kinematics[i].pos.y };
    }
    return centers;
  }

  for (let i = 1; i < n; i++) {
    const prevP = kinematics[i - 1].pos;
    const currP = kinematics[i].pos;
    const ds = Math.max(0, kinematics[i].s - kinematics[i - 1].s);
    if (ds <= 1e-6) {
      centers[i] = { x: centers[i - 1].x, y: centers[i - 1].y };
      continue;
    }
    const x = ds / lagMm;
    const expNeg = Math.exp(-x);
    const phi1 = x > 1e-4 ? (1 - expNeg) / x : 1 - 0.5 * x + (x * x) / 6;
    const dpx = currP.x - prevP.x;
    const dpy = currP.y - prevP.y;
    const errX = centers[i - 1].x - prevP.x;
    const errY = centers[i - 1].y - prevP.y;
    centers[i] = {
      x: currP.x - phi1 * dpx + expNeg * errX,
      y: currP.y - phi1 * dpy + expNeg * errY,
    };
  }
  return centers;
}

interface BristleParticle {
  /** Normalized rest radial position in [-1, 1] across the nylon tuft */
  restLat: number;
  /** Individual elastic spring stiffness in [0.62, 1.38] */
  stiffness: number;
  /** Individual base hair diameter in [0.05, 0.16] mm */
  thicknessMm: number;
  /** Initial capillary ink capacity in [0.68, 1.24] */
  initialReservoir: number;
  /** Individual lag multiplier for outer-turn fan dispersion */
  lagFactor: number;
  /** Sensitivity to paper tooth crevices */
  toothSensitivity: number;
  /** Individual dry-splay flutter noise seed */
  wanderSeed: number;
  /** Slight per-hair threshold offset for realistic staggered dry-brush breakup */
  dryBias: number;
}

/**
 * Stamps a crisp anti-aliased subpixel hair segment into the float accumulation grid.
 */
function stampBristleSegment(
  inkAccum: Float32Array,
  hairPeak: Float32Array,
  wetnessBuf: Float32Array,
  widthPx: number,
  heightPx: number,
  boundsX: number,
  topMm: number,
  effPxPerMm: number,
  invPxPerMm: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  rad0Mm: number,
  rad1Mm: number,
  ink0: number,
  ink1: number,
  wet0: number,
  wet1: number,
): void {
  const aaMm = 0.82 * invPxPerMm;
  const maxR = Math.max(rad0Mm, rad1Mm) + aaMm;

  const minX = Math.min(ax, bx) - maxR;
  const maxX = Math.max(ax, bx) + maxR;
  const minY = Math.min(ay, by) - maxR;
  const maxY = Math.max(ay, by) + maxR;

  const px0 = clamp(Math.floor((minX - boundsX) * effPxPerMm), 0, widthPx - 1);
  const px1 = clamp(Math.ceil((maxX - boundsX) * effPxPerMm), 0, widthPx - 1);
  const py0 = clamp(Math.floor((topMm - maxY) * effPxPerMm), 0, heightPx - 1);
  const py1 = clamp(Math.ceil((topMm - minY) * effPxPerMm), 0, heightPx - 1);

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  for (let py = py0; py <= py1; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOff = py * widthPx;
    for (let px = px0; px <= px1; px++) {
      const xMm = boundsX + (px + 0.5) * invPxPerMm;
      const t =
        lenSq > 1e-10 ? clamp01(((xMm - ax) * dx + (yMm - ay) * dy) / lenSq) : 0;
      const cx = ax + t * dx;
      const cy = ay + t * dy;
      const d = Math.hypot(xMm - cx, yMm - cy);
      const r = rad0Mm + (rad1Mm - rad0Mm) * t;
      if (d >= r + aaMm) continue;

      const cov = 1 - smoothstep(Math.max(0, r - aaMm * 0.45), r + aaMm, d);
      if (cov <= 0.002) continue;

      const hairVal = (ink0 + (ink1 - ink0) * t) * cov;
      const idx = rowOff + px;
      // Optical hair accumulation: overlapping hairs coalesce cleanly into rich liquid ink
      inkAccum[idx] = 1 - (1 - inkAccum[idx]) * (1 - hairVal * 0.88);
      if (hairVal > hairPeak[idx]) {
        hairPeak[idx] = hairVal;
      }
      const w = (wet0 + (wet1 - wet0) * t) * cov;
      if (w > wetnessBuf[idx]) {
        wetnessBuf[idx] = w;
      }
    }
  }
}

/**
 * `s-pentel-hyperreal` — Rebelle-8-inspired 36-Hair Elastic Particle Bristle Raster Engine:
 * - Simulates 36 (configurable via `bristleCount`) individual elastic synthetic nylon bristles
 *   around a first-order inertial trailing contact center (`bristleLagMm`), fanning
 *   asymmetrically toward the outside of tight bends.
 * - Each bristle carries its own spring stiffness, diameter (`0.05..0.16 mm`), capillary ink
 *   reservoir, and world-space paper-height & paper-gradient mechanical interaction.
 * - Coalesces into a juicy glossy wet liquid-ink core under high pressure/slow speed, and
 *   breaks dynamically into dozens of razor-fine micro-hair dry-brush streaks over paper
 *   valleys on fast flicks and tilted sides.
 */
export function generatePentelHyperrealStrategy(
  kinematics: KinematicsSample[],
  params: PenParams,
  inkColor: string,
  seed: number | string,
  pxPerMm = 14,
): {
  rasterLayers: RasterStampLayer[];
  contours: VectorContour[];
  leftEdge: Vec2[];
  rightEdge: Vec2[];
  foldClamps: Vec2[];
} {
  const n = kinematics.length;
  if (n === 0) {
    return { rasterLayers: [], contours: [], leftEdge: [], rightEdge: [], foldClamps: [] };
  }

  const seedNum = hashSeed(seed);
  const rng = mulberry32(seedNum ^ 0x4b1d9c3f);
  const baseRgb = parseInkColorRgb(inkColor || params.defaultInkColor);
  const deepRgb = deepenPigmentKM(baseRgb, 0.95);

  const bristleCount = clamp(Math.round(params.bristleCount || 36), 2, 96);
  const bristleLagMm = clamp(Math.max(0, params.bristleLagMm ?? 1.05), 0, 12.0);
  const dryThresh = clamp(params.dryBrushThreshold ?? 0.42, 0, 2.5);
  const depletion = clamp(params.inkDepletion ?? 0.52, 0, 3.0);
  const spreadFactor = clamp(params.bristleSpreadFactor ?? 0.44, 0, 5.0);

  const paper = getPaperField(params.paperKind, 512, params.paperGrainVariety);
  const paperProps = getPaperPhysicalProps(params.paperKind);
  const tileScaleMm = resolvePaperTileScaleMm(params.paperScaleMm);
  const grainAmp = clamp(
    (params.grainContrast > 0 ? params.grainContrast : 0.68) *
      (0.55 + 0.55 * paperProps.roughness),
    0.08,
    3.0,
  );

  // 1. Solve primary inertial trailing bundle center & smooth lateral lag across sign flips
  const tipCenters = solveTrailingTipODE(kinematics, bristleLagMm);
  const rawLatLag = new Float64Array(n);
  const latLag = new Float64Array(n);
  const halfW = new Float64Array(n);
  const coreLatShift = new Float64Array(n);
  const bundleWetness = new Float64Array(n);
  const coreHalfW = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const trailVec = subVec(k.pos, tipCenters[i]);
    rawLatLag[i] = dotVec(trailVec, k.normal);
  }
  // 5-tap binomial smoothing prevents abrupt inner-bend pinches when curvature flips sign
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let wSum = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = clamp(i + d, 0, n - 1);
      const w = d === 0 ? 4 : Math.abs(d) === 1 ? 2 : 1;
      sum += rawLatLag[idx] * w;
      wSum += w;
    }
    latLag[i] = sum / wSum;
  }

  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHalfW = 0.5;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const tiltSpread = getEnvelopeTiltScale(k, 1.12, 0.65);
    const hw = Math.max(0.05, 0.5 * computeStrokeWidthMm(k, params) * tiltSpread);
    halfW[i] = hw;
    if (hw > maxHalfW) maxHalfW = hw;

    const smoothLag = latLag[i];
    const entryRamp = smoothstep(0, 0.06, k.u);
    let shift = clamp(smoothLag * 0.42 * entryRamp, -hw * 0.65, hw * 0.65);
    if (k.curvature > 1e-5 && shift > 0) {
      shift = Math.min(shift, Math.max(0.015, 0.68 / k.curvature));
    } else if (k.curvature < -1e-5 && shift < 0) {
      shift = -Math.min(-shift, Math.max(0.015, 0.68 / Math.abs(k.curvature)));
    }
    coreLatShift[i] = shift;

    const reservoirEnv = clamp(1 - depletion * 0.65 * Math.pow(k.u, 1.15), 0.1, 1.0);
    const speedWet = 1 - clamp((k.speed - 0.52) / 1.38, 0, 1);
    const tiltDry = clamp((1.05 - k.tilt) * 0.32, 0, 0.3);
    const baseWet = clamp01(
      k.pressure * 0.58 +
        speedWet * 0.24 +
        reservoirEnv * 0.22 +
        Math.max(k.dwellStart, k.dwellEnd) * 0.14 -
        tiltDry,
    );
    const wet =
      k.wetness !== undefined && Number.isFinite(k.wetness)
        ? clamp01(lerp(baseWet, k.wetness, 0.82))
        : baseWet;
    bundleWetness[i] = wet;

    // Sleek cohesive nylon belly when pressed & wet (~0.92 * hw so outer edge stays liquid-sharp, not cotton-fuzzy);
    // breaks cleanly into individual parallel dry feibai filaments when fast/light/dry!
    const bridge = smoothstep(dryThresh + 0.06, dryThresh + 0.32, wet);
    coreHalfW[i] = bridge > 0.06 ? hw * (0.24 + 0.68 * bridge) : 0;

    // Dry splayed hairs still sweep a recognizable tuft footprint instead of collapsing to 1 dot
    const drySplayFloor = (1 - wet) * Math.min(0.65, params.baseWidthMm * 0.28) * (1 - smoothstep(0.86, 1.0, k.u));
    const effectiveHw = Math.max(hw, drySplayFloor);

    const lagRatio = clamp(Math.abs(smoothLag) / Math.max(0.25, bristleLagMm), 0, 1.7);
    const fanReach =
      effectiveHw * (1.16 + spreadFactor * 0.42 + lagRatio * (0.36 + 0.32 * spreadFactor));
    let lEnv = Math.max(0.02, effectiveHw + shift + (smoothLag > 0 ? fanReach - effectiveHw : 0));
    let rEnv = Math.max(0.02, effectiveHw - shift + (smoothLag < 0 ? fanReach - effectiveHw : 0));

    if (k.curvature > 1e-5) {
      const maxIn = 0.92 / k.curvature;
      if (lEnv > maxIn) {
        lEnv = Math.max(0.015, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    } else if (k.curvature < -1e-5) {
      const maxIn = 0.92 / Math.abs(k.curvature);
      if (rEnv > maxIn) {
        rEnv = Math.max(0.015, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }

    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, lEnv));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, rEnv));

    const boundR = Math.max(lEnv, rEnv, fanReach) + 0.5;
    if (k.pos.x - boundR < minX) minX = k.pos.x - boundR;
    if (k.pos.y - boundR < minY) minY = k.pos.y - boundR;
    if (k.pos.x + boundR > maxX) maxX = k.pos.x + boundR;
    if (k.pos.y + boundR > maxY) maxY = k.pos.y + boundR;
  }

  const padMm = Math.min(26, Math.max(1.1, maxHalfW * 0.35 + 0.65));
  const rawMinX = minX - padMm;
  const rawMinY = minY - padMm;
  const rawWidth = Math.max(0.5, maxX + padMm - rawMinX);
  const rawHeight = Math.max(0.5, maxY + padMm - rawMinY);

  let effPxPerMm = clamp(pxPerMm, 4, 32);
  const maxDimPx = 2200;
  if (rawWidth * effPxPerMm > maxDimPx || rawHeight * effPxPerMm > maxDimPx) {
    const scaleDown = Math.min(
      maxDimPx / (rawWidth * effPxPerMm),
      maxDimPx / (rawHeight * effPxPerMm),
    );
    effPxPerMm = Math.max(2, effPxPerMm * scaleDown);
  }

  const widthPx = Math.max(1, Math.ceil(rawWidth * effPxPerMm));
  const heightPx = Math.max(1, Math.ceil(rawHeight * effPxPerMm));
  const invPxPerMm = 1 / effPxPerMm;
  const boundsMm = {
    x: rawMinX,
    y: rawMinY,
    width: widthPx * invPxPerMm,
    height: heightPx * invPxPerMm,
  };
  const topMm = boundsMm.y + boundsMm.height;
  const nPx = widthPx * heightPx;

  const inkAccum = new Float32Array(nPx);
  const hairPeak = new Float32Array(nPx);
  const wetnessBuf = new Float32Array(nPx);

  // 2. Build elastic nylon bristle particles
  const bristles: BristleParticle[] = new Array(bristleCount);
  for (let b = 0; b < bristleCount; b++) {
    const uSlot = (b + 0.18 + rng() * 0.64) / bristleCount;
    const centered = uSlot * 2 - 1;
    const restLat = Math.sign(centered) * (0.78 * Math.abs(centered) + 0.22 * centered * centered);
    const absLat = Math.abs(restLat);

    // Wide staggered per-hair dry bias creates dozens of parallel continuous micro-hairs alongside dry white channels
    const dryStagger = (rng() - 0.5) * 0.34 - absLat * 0.06;
    bristles[b] = {
      restLat,
      stiffness: clamp(1.24 - 0.44 * absLat + (rng() - 0.5) * 0.22, 0.62, 1.38),
      thicknessMm: clamp(0.052 + (1 - absLat * 0.48) * 0.058 + rng() * 0.036, 0.048, 0.145),
      initialReservoir: clamp(1.2 - 0.28 * absLat + (rng() - 0.5) * 0.22, 0.72, 1.32),
      lagFactor: 0.78 + 0.55 * absLat + rng() * 0.2,
      toothSensitivity: 0.72 + rng() * 0.45,
      wanderSeed: (seedNum ^ Math.imul(b + 19, 0x85ebca6b)) | 0,
      dryBias: dryStagger,
    };
  }

  // 3. Stamp juicy capillary liquid core bridge where bristles coalesce under high pressure
  const segCount = Math.max(1, n - 1);
  for (let i = 0; i < segCount; i++) {
    const r0 = coreHalfW[i];
    const r1 = coreHalfW[Math.min(i + 1, n - 1)];
    if (r0 <= 0.015 && r1 <= 0.015) continue;

    const k0 = kinematics[i];
    const k1 = kinematics[Math.min(i + 1, n - 1)];
    const c0 = addVec(k0.pos, scaleVec(k0.normal, coreLatShift[i]));
    const c1 = addVec(k1.pos, scaleVec(k1.normal, coreLatShift[Math.min(i + 1, n - 1)]));
    const w0 = bundleWetness[i];
    const w1 = bundleWetness[Math.min(i + 1, n - 1)];

    stampBristleSegment(
      inkAccum,
      hairPeak,
      wetnessBuf,
      widthPx,
      heightPx,
      boundsMm.x,
      topMm,
      effPxPerMm,
      invPxPerMm,
      c0.x,
      c0.y,
      c1.x,
      c1.y,
      Math.max(0.02, r0),
      Math.max(0.02, r1),
      clamp01(0.84 + 0.16 * w0),
      clamp01(0.84 + 0.16 * w1),
      w0,
      w1,
    );
  }

  // 4. Simulate & rasterize individual elastic bristles with sleek nylon cohesion when wet -> razor feibai when dry
  const totalLenMm = Math.max(1e-3, kinematics[n - 1].s);

  for (let b = 0; b < bristleCount; b++) {
    const br = bristles[b];
    const absLat = Math.abs(br.restLat);
    const isCenterPoint = absLat < 0.14;
    let reservoir = br.initialReservoir;

    let prevPos: Vec2 | null = null;
    let prevRad = 0;
    let prevInk = 0;
    let prevWet = 0;

    for (let i = 0; i < n; i++) {
      const k = kinematics[i];
      const wet = bundleWetness[i];
      const drySplayFloor =
        (1 - wet) * Math.min(0.65, params.baseWidthMm * 0.28) * (1 - smoothstep(0.86, 1.0, k.u));
      const hw = Math.max(halfW[i], drySplayFloor);
      const ds = i > 0 ? Math.max(0, k.s - kinematics[i - 1].s) : 0;

      const lagVal = latLag[i] * br.lagFactor;
      const lagDir =
        Math.abs(lagVal) > 1e-4
          ? Math.sign(lagVal)
          : Math.abs(k.curvature) > 1e-4
            ? -Math.sign(k.curvature)
            : 0;
      const isOuterSide = lagDir !== 0 && Math.sign(br.restLat) === lagDir;
      const lagNorm = clamp(Math.abs(lagVal) / Math.max(0.25, bristleLagMm), 0, 1.7);

      const springYield = 1 / br.stiffness;
      const outerFan = isOuterSide
        ? lagNorm * (0.28 + 0.42 * spreadFactor) * (0.35 + absLat) * springYield
        : 0;
      const innerTuck = !isOuterSide && lagDir !== 0 ? 1 - 0.16 * Math.min(1, lagNorm) : 1;
      const drySplay = spreadFactor * (1 - smoothstep(0.32, 0.72, wet)) * (0.75 + 0.45 * springYield);
      const speedFlare = isOuterSide
        ? clamp(Math.abs(k.curvature) * k.speed * 0.36 * springYield, 0, 0.65)
        : 0;

      // Liquid meniscus pulls wet outer nylon hairs inward cleanly so the wet belly never sprouts fuzzy fuzz!
      const capillaryCohesion = lerp(1.0, 0.86, smoothstep(0.45, 0.85, wet));
      const spread = (innerTuck + drySplay + speedFlare + outerFan) * capillaryCohesion;

      const wander =
        fbm1D(k.s * 0.18, br.wanderSeed, 2) *
        Math.max(0.035, hw * 0.08) *
        (1.05 - 0.78 * wet) *
        springYield;

      const inertialOffset =
        coreLatShift[i] +
        (isOuterSide ? lagVal * 0.24 * (0.35 + absLat) * springYield : 0);

      let latDist = inertialOffset + br.restLat * hw * spread + wander;

      if (k.curvature > 1e-5 && latDist > 0) {
        latDist = Math.min(latDist, Math.max(0.01, 0.9 / k.curvature));
      } else if (k.curvature < -1e-5 && latDist < 0) {
        latDist = -Math.min(-latDist, Math.max(0.01, 0.9 / Math.abs(k.curvature)));
      }

      let wx = k.pos.x + k.normal.x * latDist;
      let wy = k.pos.y + k.normal.y * latDist;

      const h = samplePaperHeight(paper, wx, wy, tileScaleMm);
      if (wet < 0.68) {
        const grad = samplePaperGradient(paper, wx, wy, tileScaleMm, 0.09);
        const deflectAmt = (1 - wet) * 0.028 * springYield * grainAmp;
        wx -= grad.gx * deflectAmt;
        wy -= grad.gy * deflectAmt;
      }

      const drain =
        depletion *
        (ds / Math.max(10, totalLenMm * 0.88)) *
        (0.42 + absLat * 1.05) *
        (0.65 + 0.4 * k.speed);
      const coreRefill =
        wet > 0.62 && absLat < 0.45 ? 0.025 * (wet - 0.62) * (ds / 1.0) : 0;
      reservoir = clamp(reservoir - drain + coreRefill, 0.12, 1.32);

      // Dry-brush paper-crest gating: wet hairs stay sleek & continuous; dry/fast hairs catch paper crests cleanly
      const crestSignal = (h - 0.42) * (0.42 + 0.44 * grainAmp) * br.toothSensitivity;
      const dryGate =
        dryThresh * (0.34 + absLat * 0.84) + depletion * Math.pow(k.u, 1.1) * 0.16;
      const flickThread =
        isCenterPoint && params.capStyle === 'taper-flick'
          ? 0.22 * smoothstep(0.62, 0.94, k.u) * (1 - smoothstep(0.96, 1.0, k.u))
          : 0;

      const wetCohesive = smoothstep(0.54, 0.84, wet) * 0.42;
      const inkAvail =
        wet * reservoir + wetCohesive + crestSignal * (1.0 - 0.72 * wet) + br.dryBias + flickThread - dryGate;
      const hairIntensity = clamp01(smoothstep(-0.04, 0.28, inkAvail));

      const baseHairRad = br.thicknessMm * 0.5;
      const wetMeniscusMul = lerp(0.84, 1.54, smoothstep(0.38, 0.88, wet) * (1 - absLat * 0.36));
      const flickTaper =
        params.capStyle === 'taper-flick'
          ? lerp(1.0, 0.45, smoothstep(0.76, 1.0, k.u))
          : 1.0;
      const currRad = Math.max(
        0.024,
        baseHairRad * wetMeniscusMul * flickTaper * (0.58 + 0.56 * hairIntensity),
      );
      const currPos = { x: wx, y: wy };

      if (prevPos !== null && (prevInk > 0.02 || hairIntensity > 0.02)) {
        const segLen = Math.hypot(currPos.x - prevPos.x, currPos.y - prevPos.y);
        // Sub-step long stretches smoothly; only apply paper-tooth skips on genuinely dry bristles (`sw1 < dryThresh + 0.14`)
        const subSteps = Math.max(1, Math.min(6, Math.ceil(segLen / 0.24)));
        let sx0 = prevPos.x;
        let sy0 = prevPos.y;
        let sr0 = prevRad;
        let si0 = prevInk;
        let sw0 = prevWet;

        for (let s = 1; s <= subSteps; s++) {
          const frac = s / subSteps;
          const sx1 = lerp(prevPos.x, currPos.x, frac);
          const sy1 = lerp(prevPos.y, currPos.y, frac);
          const sr1 = lerp(prevRad, currRad, frac);
          const sw1 = lerp(prevWet, wet, frac);
          let si1 = lerp(prevInk, hairIntensity, frac);
          if (subSteps > 1 && sw1 < dryThresh + 0.14) {
            const subH = samplePaperHeight(paper, sx1, sy1, tileScaleMm);
            const dryRatio = clamp01((dryThresh + 0.14 - sw1) / 0.28);
            const subSkip = smoothstep(0.24, 0.66, subH + (sw1 - 0.36) * 0.8);
            si1 *= lerp(1.0, subSkip, dryRatio * 0.72);
          }
          if (si0 > 0.015 || si1 > 0.015) {
            stampBristleSegment(
              inkAccum,
              hairPeak,
              wetnessBuf,
              widthPx,
              heightPx,
              boundsMm.x,
              topMm,
              effPxPerMm,
              invPxPerMm,
              sx0,
              sy0,
              sx1,
              sy1,
              sr0,
              sr1,
              si0,
              si1,
              sw0,
              sw1,
            );
          }
          sx0 = sx1;
          sy0 = sy1;
          sr0 = sr1;
          si0 = si1;
          sw0 = sw1;
        }
      }

      prevPos = currPos;
      prevRad = currRad;
      prevInk = hairIntensity;
      prevWet = wet;
    }
  }

  // 5. Final optical shading: sleek liquid glossy ink belly + crisp continuous longitudinal feibai dry hairs
  const rgba = new Uint8ClampedArray(nPx * 4);
  const [baseR, baseG, baseB] = baseRgb;

  for (let py = 0; py < heightPx; py++) {
    const yMm = topMm - (py + 0.5) * invPxPerMm;
    const rowOff = py * widthPx;
    for (let px = 0; px < widthPx; px++) {
      const idx = rowOff + px;
      const accum = inkAccum[idx];
      if (accum <= 0.005) continue;

      const xMm = boundsMm.x + (px + 0.5) * invPxPerMm;
      const h = samplePaperHeight(paper, xMm, yMm, tileScaleMm);
      const wet = wetnessBuf[idx];
      const peak = hairPeak[idx];

      // Keep wet nylon ink cohesive & crisp; apply subtle dry-tooth texture only in genuinely dry regions
      const dryGrainMod = lerp(0.82 + 0.26 * h, 1.0, smoothstep(0.32, 0.62, wet));
      const alpha = clamp01(Math.max(accum, peak * 0.96) * dryGrainMod);
      if (alpha <= 0.005) continue;

      // Pooled wet ink deepens via Kubelka-Munk optical density + subtle glossy liquid ink sheen
      const poolDepth = clamp01(wet * smoothstep(0.62, 0.98, accum));
      let r = lerp(baseR, deepRgb[0], poolDepth * 0.78);
      let g = lerp(baseG, deepRgb[1], poolDepth * 0.78);
      let b = lerp(baseB, deepRgb[2], poolDepth * 0.78);

      // Dry micro-hair subtle sheen without salt-and-pepper dot noise
      const dryFibLift = (1 - poolDepth) * 0.1 * (0.5 + 0.5 * h);
      r += (72 - r) * dryFibLift * (baseR < 60 ? 0.45 : 0.15);
      g += (76 - g) * dryFibLift * (baseG < 60 ? 0.45 : 0.15);
      b += (86 - b) * dryFibLift * (baseB < 60 ? 0.45 : 0.15);

      const outIdx = idx * 4;
      rgba[outIdx] = clamp(Math.round(r), 0, 255);
      rgba[outIdx + 1] = clamp(Math.round(g), 0, 255);
      rgba[outIdx + 2] = clamp(Math.round(b), 0, 255);
      rgba[outIdx + 3] = clamp(Math.round(alpha * 255), 0, 255);
    }
  }

  return {
    rasterLayers: [
      {
        boundsMm,
        widthPx,
        heightPx,
        pxPerMm: effPxPerMm,
        rgba,
        kind: 'pentel-hyperreal',
        blendMode: params.blendMode ?? 'multiply',
      },
    ],
    contours: [],
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
