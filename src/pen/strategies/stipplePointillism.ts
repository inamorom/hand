import {
  addVec,
  dotVec,
  ensureWinding,
  lerpVec,
  normVec,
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

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function buildMicroEllipse(
  center: Vec2,
  rx: number,
  ry: number,
  angleRad: number,
  segments = 7
): Vec2[] {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const pts: Vec2[] = new Array(segments);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    pts[i] = {
      x: center.x + lx * c - ly * s,
      y: center.y + lx * s + ly * c,
    };
  }
  return ensureWinding(pts, true);
}

/**
 * Botanical Scientific Stippling Strategy (`s-stipple-pointillism`):
 * Stress-tests point-cloud density field synthesis without continuous outlines.
 *
 * - Emits dense deterministic micro-dots (`VectorContour` circles/ellipses) strictly inside
 *   the stroke envelope, weighted denser toward pressure & the bottom-right shadow side
 *   relative to top-left botanical lighting, fading cleanly on the highlight edge.
 * - Uses stratified Poisson-like minimum-distance filtering strictly bounded within a clean
 *   budget (~200–700 dots for typical strokes).
 */
export function generateStipplePointillismStrategy(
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
  const rng = mulberry32(baseSeed ^ 0x6b2f4d91);
  const rawDensity = Number.isFinite(params.stippleDensity)
    ? params.stippleDensity!
    : 1.0;
  // Support calibrated default (~1.0) and full Break-the-Pen density range (up to 160) safely
  const clampedDensity = clamp(rawDensity, 0.05, 160);
  const effDensity =
    clampedDensity <= 2.5
      ? clampedDensity
      : 2.5 + Math.log1p((clampedDensity - 2.5) * 0.5) * 1.95;
  const blendMode = params.blendMode ?? 'normal';
  const lightDir = normVec({ x: -0.65, y: 0.76 }); // Top-left botanical illumination

  const halfWidths = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  let meanHalfW = 0;

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const hw = clamp(computeStrokeWidthMm(k, params) * 0.5, 0.16, 26);
    halfWidths[i] = hw;
    meanHalfW += hw;
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, hw));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, hw));
  }
  meanHalfW /= n;

  const totalLen = n > 1 ? kinematics[n - 1].s : 0;
  if (n === 1 || totalLen < 0.15) {
    const k0 = kinematics[0];
    const r = Math.max(0.075, Math.min(0.14, meanHalfW * 0.22));
    return {
      contours: [
        {
          rings: [buildMicroEllipse(k0.pos, r, r * 0.94, 0.3, 8)],
          fill: inkColor,
          opacity: 0.95,
          blendMode,
          role: 'stipple-shadow',
        },
      ],
      leftEdge,
      rightEdge,
      foldClamps: [],
    };
  }

  // Compute deterministic dot budget: ~260-660 in calibrated mode, lifting safely to <= 3200 in Break mode
  const areaMm2 = totalLen * (meanHalfW * 2);
  const minBudget = totalLen < 6 ? Math.max(20, Math.round(totalLen * 14)) : 240;
  const maxBudget =
    clampedDensity <= 2.5
      ? Math.min(680, Math.max(minBudget + 60, Math.round(580 * effDensity)))
      : clamp(Math.round(580 * effDensity), 680, 3200);
  const targetDots = clamp(
    Math.round((190 + areaMm2 * 4.6) * effDensity),
    Math.min(minBudget, maxBudget),
    maxBudget
  );

  // Sample helper by arc-length `s` using monotone pointer
  const sampleAtS = (
    sTarget: number,
    hintIdx: number
  ): {
    idx: number;
    pos: Vec2;
    normal: Vec2;
    halfW: number;
    pressure: number;
    shadowSign: number;
  } => {
    let idx = hintIdx;
    while (idx < n - 2 && kinematics[idx + 1].s < sTarget) {
      idx++;
    }
    while (idx > 0 && kinematics[idx].s > sTarget) {
      idx--;
    }
    const k0 = kinematics[idx];
    const k1 = kinematics[Math.min(n - 1, idx + 1)];
    const ds = Math.max(1e-6, k1.s - k0.s);
    const t = clamp((sTarget - k0.s) / ds, 0, 1);

    const pos = lerpVec(k0.pos, k1.pos, t);
    const normal = normVec(lerpVec(k0.normal, k1.normal, t));
    const halfW = lerp(halfWidths[idx], halfWidths[Math.min(n - 1, idx + 1)], t);
    const pressure = lerp(k0.pressure, k1.pressure, t);
    const leftLight = dotVec(normal, lightDir);
    // Bias toward bottom-right shadow side (-lightDir)
    const shadowSign = leftLight >= 0 ? -1 : 1;
    return { idx, pos, normal, halfW, pressure, shadowSign };
  };

  // Spatial minimum separation radius scaled cleanly to stroke area & target dot count
  const nominalCell = Math.sqrt(Math.max(0.08, areaMm2) / Math.max(24, targetDots));
  const minSepFloor = clampedDensity > 2.5 ? 0.085 : 0.14;
  const minSepBase = clamp(nominalCell * 0.56, minSepFloor, 0.62);

  // Place stratified candidates along arc-length, shading purely through spacing density fade
  const shadowRings: Vec2[][] = [];
  const midtoneRings: Vec2[][] = [];
  const placed: Array<{ x: number; y: number; r: number }> = [];

  const totalCandidates = Math.min(16000, Math.max(targetDots * 4, 720));
  let sampleHint = 0;

  for (let c = 0; c < totalCandidates && placed.length < targetDots; c++) {
    // Stratified along arc-length with smooth jitter
    const baseU = (c + rng()) / totalCandidates;
    const s = baseU * totalLen;
    const st = sampleAtS(s, sampleHint);
    sampleHint = st.idx;

    // Sample lateral coordinate biased gently toward shadow side
    // shadowCoord in [-1 (highlight rim), +1 (shadow rim)]
    const rawLat = rng() * 2 - 1;
    const shadowCoord = clamp(
      rawLat < 0 ? rawLat * 0.92 : Math.pow(rawLat, 0.78),
      -0.96,
      0.96
    );

    // Pure spacing-density shading field:
    // - Dense tight Poisson cluster on shadow side (shadowCoord > 0)
    // - Smooth exponential spacing fade across midtone into sparse highlight dots
    // - Soft rim feather so there is zero hard continuous outline
    const shadowBias = Math.pow(clamp((shadowCoord + 1) * 0.5, 0, 1), 1.48);
    const rimFeather = 1 - Math.pow(Math.abs(shadowCoord), 3.4);
    const pressWeight = clamp(0.48 + 0.68 * st.pressure, 0.28, 1.15);
    const acceptProb = clamp(
      (0.06 + 0.94 * shadowBias) * (0.28 + 0.72 * rimFeather) * pressWeight,
      0.025,
      0.98
    );

    if (rng() > acceptProb) continue;

    const latSigned = shadowCoord * st.shadowSign * st.halfW;
    const dotPos = addVec(st.pos, scaleVec(st.normal, latSigned));

    // Authentic botanical technical-pen stippling: uniform crisp micro-dot size
    // (±11% natural ink-touch variance only — tonal value comes from dot spacing!)
    const baseR = clamp(st.halfW * 0.084, 0.072, 0.108);
    const dotR = clamp(baseR * (0.89 + rng() * 0.22), 0.062, 0.132);

    // Strong spacing density gradient: tight clustering on shadow side, airy open spacing on highlight
    const spacingFadeMul = lerp(2.05, 0.64, Math.pow(shadowBias, 0.85));
    const minSep = Math.max(minSepBase * spacingFadeMul, dotR * 2.15);
    const minSepSq = minSep * minSep;

    // Check recent sliding window of placed dots (arc-sorted => fast O(1) amortized check!)
    let tooClose = false;
    const checkStart = Math.max(0, placed.length - 64);
    for (let j = placed.length - 1; j >= checkStart; j--) {
      const p = placed[j];
      const dx = dotPos.x - p.x;
      const dy = dotPos.y - p.y;
      if (dx * dx + dy * dy < minSepSq) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    placed.push({ x: dotPos.x, y: dotPos.y, r: dotR });

    // Tightly circular micro-dots matching a vertical 0.15 mm technical stipple nib
    const aspect = 0.91 + rng() * 0.18;
    const rx = dotR * Math.sqrt(aspect);
    const ry = dotR / Math.sqrt(aspect);
    const rot = rng() * Math.PI;
    const ring = buildMicroEllipse(dotPos, rx, ry, rot, 7);

    if (shadowCoord > -0.15) {
      shadowRings.push(ring);
    } else {
      midtoneRings.push(ring);
    }
  }

  const contours: VectorContour[] = [];
  if (shadowRings.length > 0) {
    contours.push({
      rings: shadowRings,
      fill: inkColor,
      opacity: 0.95,
      blendMode,
      role: 'stipple-shadow',
    });
  }
  if (midtoneRings.length > 0) {
    contours.push({
      rings: midtoneRings,
      fill: inkColor,
      opacity: 0.86,
      blendMode,
      role: 'stipple-midtone',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
