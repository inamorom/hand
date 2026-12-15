import { addVec, scaleVec, subVec } from '../../core/geometry';
import { fbm1D, hashSeed } from '../../core/prng';
import type {
  KinematicsSample,
  PenParams,
  SkeletalTemplateId,
  Vec2,
  VectorContour,
} from '../../core/types';
import { computeStrokeWidthMm, getEnvelopeTiltScale } from '../dynamics';
import {
  buildDiscPolygon,
  cleanDifferencePolygons,
  cleanUnionPolygons,
} from './ribbon';

function finiteOr(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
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

const HEAD_U = 0.18;
const TAIL_U = 0.24;
const BODY_U_SPAN = 1 - HEAD_U - TAIL_U; // 0.58

interface UVPoint {
  u: number;
  v: number;
}

interface SkeletalTemplate {
  outer: UVPoint[];
  voids: UVPoint[][];
  droplets: UVPoint[][];
  /** Evaluates top/bottom v profile at canonical template u in [0, 1] for metrology edges */
  evalProfile: (uTpl: number) => { top: number; bot: number };
}

interface AnchorLayout {
  totalLenMm: number;
  effHeadMm: number;
  effTailMm: number;
  bodyLenMm: number;
}

function computeAnchorLayout(
  totalLenMm: number,
  headAnchorMm: number,
  tailAnchorMm: number
): AnchorLayout {
  const L = Math.max(1e-4, finiteOr(totalLenMm, 1));
  const reqHead = clamp(finiteOr(headAnchorMm, 3.2), 0.2, 40.0);
  const reqTail = clamp(finiteOr(tailAnchorMm, 4.5), 0.2, 40.0);
  const reqSum = reqHead + reqTail;

  let effHeadMm: number;
  let effTailMm: number;
  if (L >= reqSum + 0.6) {
    effHeadMm = reqHead;
    effTailMm = reqTail;
  } else {
    const scale = (L * 0.88) / Math.max(1e-4, reqSum);
    effHeadMm = reqHead * scale;
    effTailMm = reqTail * scale;
  }
  const bodyLenMm = Math.max(0, L - effHeadMm - effTailMm);
  return { totalLenMm: L, effHeadMm, effTailMm, bodyLenMm };
}

/**
 * Piecewise mm-anchored mapping from canonical template parameter uTpl in [0, 1]
 * to physical stroke arc length s in [0, L]:
 * - [0, HEAD_U] maps strictly to [0, effHeadMm]
 * - [1 - TAIL_U, 1] maps strictly to [L - effTailMm, L]
 * - (HEAD_U, 1 - TAIL_U) tiles/stretches cleanly across the middle body
 */
function mapTemplateUToArcS(uTpl: number, layout: AnchorLayout): number {
  const u = clamp(uTpl, 0, 1);
  if (u <= HEAD_U) {
    return (u / HEAD_U) * layout.effHeadMm;
  }
  const tailStartU = 1 - TAIL_U;
  if (u >= tailStartU) {
    return (
      layout.totalLenMm -
      layout.effTailMm +
      ((u - tailStartU) / TAIL_U) * layout.effTailMm
    );
  }
  const bodyFrac = (u - HEAD_U) / BODY_U_SPAN;
  return layout.effHeadMm + bodyFrac * layout.bodyLenMm;
}

function mapArcSToTemplateU(s: number, layout: AnchorLayout): number {
  const sc = clamp(s, 0, layout.totalLenMm);
  if (layout.effHeadMm > 1e-6 && sc <= layout.effHeadMm) {
    return (sc / layout.effHeadMm) * HEAD_U;
  }
  const tailStartS = layout.totalLenMm - layout.effTailMm;
  if (layout.effTailMm > 1e-6 && sc >= tailStartS) {
    return 1 - TAIL_U + ((sc - tailStartS) / layout.effTailMm) * TAIL_U;
  }
  if (layout.bodyLenMm <= 1e-6) {
    return HEAD_U + BODY_U_SPAN * 0.5;
  }
  return HEAD_U + ((sc - layout.effHeadMm) / layout.bodyLenMm) * BODY_U_SPAN;
}

function buildMasterTemplate(
  id: SkeletalTemplateId,
  layout: AnchorLayout,
  seed: number,
  edgeRoughnessMm: number,
  roughnessCorrMm: number,
  grainContrast: number
): SkeletalTemplate {
  const outer: UVPoint[] = [];
  const voids: UVPoint[][] = [];
  const droplets: UVPoint[][] = [];

  // Physical tiling scale for middle body features (keeps grain & ripples constant-mm regardless of length)
  const bodyTiles = Math.max(1, layout.bodyLenMm / 16.0);
  const headSteps = 14;
  const tailSteps = 16;
  const bodySteps = clamp(Math.ceil(layout.bodyLenMm / 0.85), 18, 120);

  // Align edgeRoughnessMm / roughnessCorrMm cleanly: 0 extra ripple at default 0.042 mm,
  // smooth reduction toward 0, and expressive sculptural edge bite in Break mode (up to 4.0 mm).
  const safeRough = clamp(finiteOr(edgeRoughnessMm, 0.042), 0, 4.0);
  const roughFreq = 1 / clamp(finiteOr(roughnessCorrMm, 0.7), 0.12, 8.0);
  const extraRoughAmp =
    safeRough > 0.042
      ? clamp((safeRough - 0.042) * 0.34, 0, 0.72)
      : 0;
  const baseRippleScale = safeRough < 0.042 ? clamp(safeRough / 0.042, 0.15, 1) : 1;

  const sampleUs: number[] = [];
  for (let i = 0; i < headSteps; i++) {
    sampleUs.push((i / headSteps) * HEAD_U);
  }
  for (let i = 0; i < bodySteps; i++) {
    sampleUs.push(HEAD_U + (i / bodySteps) * BODY_U_SPAN);
  }
  for (let i = 0; i <= tailSteps; i++) {
    sampleUs.push(1 - TAIL_U + (i / tailSteps) * TAIL_U);
  }

  let evalProfile: (uTpl: number) => { top: number; bot: number };

  if (id === 'dry-charcoal') {
    evalProfile = (u: number) => {
      const headEnv =
        u < HEAD_U
          ? Math.pow(smoothstep(0, HEAD_U, u), 0.72) * 0.94 + 0.06 * (u / HEAD_U)
          : 1;
      const tailEnv =
        u > 1 - TAIL_U
          ? Math.pow(smoothstep(1, 1 - TAIL_U, u), 0.82)
          : 1;
      const sMm = mapTemplateUToArcS(u, layout);
      const bodyWave = 0.94 + 0.1 * Math.sin(sMm * 0.32);
      const gritTop =
        (0.26 * fbm1D(sMm * 0.75, seed ^ 0x11223344, 3) +
          0.1 * Math.sin(sMm * 2.1)) *
          baseRippleScale +
        extraRoughAmp * fbm1D(sMm * roughFreq, seed ^ 0x22334455, 3);
      const gritBot =
        (0.26 * fbm1D(sMm * 0.75, seed ^ 0x55667788, 3) +
          0.1 * Math.cos(sMm * 1.9)) *
          baseRippleScale +
        extraRoughAmp * fbm1D(sMm * roughFreq, seed ^ 0x66778899, 3);
      const env = headEnv * tailEnv * bodyWave;
      return {
        top: clamp(env * (0.98 + gritTop), 0.03, 2.4),
        bot: -clamp(env * (0.98 + gritBot), 0.03, 2.4),
      };
    };

    const top: UVPoint[] = [];
    const bot: UVPoint[] = [];
    for (let i = 0; i < sampleUs.length; i++) {
      const u = sampleUs[i];
      const { top: vt, bot: vb } = evalProfile(u);
      top.push({ u, v: vt });
      bot.push({ u, v: vb });
    }
    outer.push({ u: 0, v: 0 }, ...top, { u: 1, v: 0 }, ...bot.reverse());

    // Proportional-mm interior paper-grain void windows distributed across the middle body
    const grainBoost = grainContrast > 0 ? clamp(0.65 + 0.55 * grainContrast, 0.5, 1.8) : 1;
    const voidCount = clamp(Math.round(bodyTiles * 3.2 * grainBoost), 2, 18);
    const rxU = clamp((1.1 / Math.max(6, layout.bodyLenMm)) * BODY_U_SPAN, 0.014, 0.065);
    for (let k = 0; k < voidCount; k++) {
      const frac = (k + 0.5) / voidCount;
      const uc = HEAD_U + (0.08 + frac * 0.84) * BODY_U_SPAN;
      const jitterV = fbm1D(k * 2.7, seed ^ 0x7733aa11, 2) * 0.24;
      const vc = (k % 2 === 0 ? 1 : -1) * 0.16 + jitterV;
      const ry = clamp(
        (0.15 + 0.07 * Math.abs(Math.sin(k * 1.9 + 0.4))) *
          (grainContrast > 0 ? clamp(0.8 + 0.22 * grainContrast, 0.7, 1.45) : 1),
        0.08,
        0.34,
      );
      const voidLoop: UVPoint[] = [];
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        voidLoop.push({
          u: clamp(uc + Math.cos(ang) * rxU, HEAD_U + 0.02, 1 - TAIL_U - 0.02),
          v: vc + Math.sin(ang) * ry,
        });
      }
      voids.push(voidLoop);
    }
  } else if (id === 'botanical-reed') {
    evalProfile = (u: number) => {
      const sMm = mapTemplateUToArcS(u, layout);
      const headEnv =
        u < HEAD_U
          ? 0.25 + 0.75 * Math.pow(smoothstep(0, HEAD_U, u), 0.65)
          : 1;
      const tailEnv =
        u > 1 - TAIL_U
          ? Math.pow(smoothstep(1, 1 - TAIL_U, u), 0.78)
          : 1;
      // Repeating organic botanical internode swells along body arc length
      const phase = ((sMm - layout.effHeadMm) / Math.max(10, layout.bodyLenMm / Math.max(1, Math.round(bodyTiles)))) * Math.PI * 2;
      const nodeSwell =
        u >= HEAD_U && u <= 1 - TAIL_U
          ? 0.22 * (0.5 + 0.5 * Math.sin(phase - Math.PI * 0.5))
          : 0.1;
      const waist = 0.66 + nodeSwell;
      const asym = 0.1 * Math.sin(sMm * 0.24);
      const roughTop =
        extraRoughAmp > 0 ? extraRoughAmp * 0.75 * fbm1D(sMm * roughFreq, seed ^ 0x33445566, 3) : 0;
      const roughBot =
        extraRoughAmp > 0 ? extraRoughAmp * 0.75 * fbm1D(sMm * roughFreq, seed ^ 0x778899aa, 3) : 0;
      const env = headEnv * tailEnv;
      return {
        top: clamp((waist + asym + roughTop) * env, 0.02, 2.4),
        bot: -clamp((waist - asym * 0.65 + roughBot) * env, 0.02, 2.4),
      };
    };

    const top: UVPoint[] = [];
    const bot: UVPoint[] = [];
    for (let i = 0; i < sampleUs.length; i++) {
      const u = sampleUs[i];
      const { top: vt, bot: vb } = evalProfile(u);
      top.push({ u, v: vt });
      bot.push({ u, v: vb });
    }
    outer.push({ u: 0, v: 0.14 }, ...top, { u: 1, v: -0.04 }, ...bot.reverse());
  } else {
    // 'taper-brush': crisp painterly art-brush with anchored chisel-heel entry & silky flick exit
    evalProfile = (u: number) => {
      const sMm = mapTemplateUToArcS(u, layout);
      // Anchored head zone [0, HEAD_U]: brisk painterly touchdown heel blooming to full belly
      let headEnv = 1;
      let headHeel = 0;
      if (u < HEAD_U) {
        const h = u / HEAD_U;
        headEnv = 0.08 + 0.92 * (1 - Math.exp(-h * 3.8)) / (1 - Math.exp(-3.8));
        headHeel = 0.14 * Math.sin(h * Math.PI) * (1 - h * 0.35);
      }

      // Anchored tail zone [1 - TAIL_U, 1]: crisp calligraphic flick tapering to needle tip
      let tailEnv = 1;
      if (u > 1 - TAIL_U) {
        const t = (u - (1 - TAIL_U)) / TAIL_U;
        tailEnv = Math.pow(Math.max(0, 1 - t), 1.28);
      }

      // Middle body: gentle physical-mm painterly belly ripple + aligned edgeRoughness modulation
      const bodyRipple =
        (0.075 * fbm1D(sMm * 0.35, seed ^ 0xabcdef01, 2) +
          0.045 * Math.sin(sMm * 0.22)) *
        baseRippleScale;
      const extraTop =
        extraRoughAmp > 0 ? extraRoughAmp * fbm1D(sMm * roughFreq, seed ^ 0x44112233, 3) : 0;
      const extraBot =
        extraRoughAmp > 0 ? extraRoughAmp * fbm1D(sMm * roughFreq, seed ^ 0x88556677, 3) : 0;
      const belly = 0.94 + bodyRipple;
      const asym = headHeel + 0.055 * Math.sin(sMm * 0.18);
      const env = headEnv * tailEnv;

      return {
        top: clamp((belly + asym + extraTop) * env, 0.012, 2.4),
        bot: -clamp((belly - asym * 0.62 + extraBot) * env, 0.012, 2.4),
      };
    };

    const top: UVPoint[] = [];
    const bot: UVPoint[] = [];
    for (let i = 0; i < sampleUs.length; i++) {
      const u = sampleUs[i];
      const { top: vt, bot: vb } = evalProfile(u);
      top.push({ u, v: vt });
      bot.push({ u, v: vb });
    }
    outer.push({ u: 0, v: 0.02 }, ...top, { u: 1, v: 0 }, ...bot.reverse());
  }

  return { outer, voids, droplets, evalProfile };
}

function sampleKinematicsAtArcS(
  kinematics: KinematicsSample[],
  halfWidths: Float64Array,
  sTarget: number
): { pos: Vec2; normal: Vec2; curvature: number; halfW: number } {
  const n = kinematics.length;
  const sMax = kinematics[n - 1].s;
  const s = clamp(sTarget, 0, sMax);
  if (s <= kinematics[0].s) {
    return {
      pos: kinematics[0].pos,
      normal: kinematics[0].normal,
      curvature: kinematics[0].curvature,
      halfW: halfWidths[0],
    };
  }
  const last = kinematics[n - 1];
  if (s >= last.s) {
    return {
      pos: last.pos,
      normal: last.normal,
      curvature: last.curvature,
      halfW: halfWidths[n - 1],
    };
  }

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (kinematics[mid].s <= s) lo = mid;
    else hi = mid;
  }

  const a = kinematics[lo];
  const b = kinematics[hi];
  const span = Math.max(1e-7, b.s - a.s);
  const t = clamp((s - a.s) / span, 0, 1);

  const pos = {
    x: lerp(a.pos.x, b.pos.x, t),
    y: lerp(a.pos.y, b.pos.y, t),
  };
  const nx = lerp(a.normal.x, b.normal.x, t);
  const ny = lerp(a.normal.y, b.normal.y, t);
  const nLen = Math.hypot(nx, ny);
  const normal = nLen > 1e-7 ? { x: nx / nLen, y: ny / nLen } : a.normal;
  const curvature = lerp(a.curvature, b.curvature, t);
  const halfW = lerp(halfWidths[lo], halfWidths[hi], t);

  return { pos, normal, curvature, halfW };
}

function subdivideAndWarpUVRing(
  uvRing: UVPoint[],
  kinematics: KinematicsSample[],
  halfWidths: Float64Array,
  layout: AnchorLayout,
  foldClamps: Vec2[],
  recordClamps: boolean
): Vec2[] {
  const m = uvRing.length;
  if (m < 3) return [];

  const denseSV: Array<{ s: number; v: number }> = [];
  for (let i = 0; i < m; i++) {
    const p0 = uvRing[i];
    const p1 = uvRing[(i + 1) % m];
    const s0 = mapTemplateUToArcS(p0.u, layout);
    const s1 = mapTemplateUToArcS(p1.u, layout);
    const ds = Math.abs(s1 - s0);
    const dv = Math.abs(p1.v - p0.v);

    const sMid = 0.5 * (s0 + s1);
    const midState = sampleKinematicsAtArcS(kinematics, halfWidths, sMid);
    const curvBoost = 1 + Math.min(4, Math.abs(midState.curvature) * 1.6);
    const subSteps = clamp(
      Math.ceil((ds / 0.55 + dv * 6) * curvBoost),
      1,
      16
    );

    for (let step = 0; step < subSteps; step++) {
      const t = step / subSteps;
      denseSV.push({
        s: lerp(s0, s1, t),
        v: lerp(p0.v, p1.v, t),
      });
    }
  }

  const warped: Vec2[] = new Array(denseSV.length);
  for (let i = 0; i < denseSV.length; i++) {
    const { s, v } = denseSV[i];
    const st = sampleKinematicsAtArcS(kinematics, halfWidths, s);
    let lat = v * st.halfW;

    if (st.curvature > 1e-5 && lat > 0) {
      const maxIn = 0.92 / st.curvature;
      if (lat > maxIn) {
        lat = Math.max(0.008, maxIn);
        if (recordClamps) foldClamps.push({ x: st.pos.x, y: st.pos.y });
      }
    } else if (st.curvature < -1e-5 && lat < 0) {
      const maxIn = 0.92 / Math.abs(st.curvature);
      if (-lat > maxIn) {
        lat = -Math.max(0.008, maxIn);
        if (recordClamps) foldClamps.push({ x: st.pos.x, y: st.pos.y });
      }
    }

    warped[i] = addVec(st.pos, scaleVec(st.normal, lat));
  }

  return warped;
}

/**
 * S5-Skeletal Art-Brush Deformation Strategy:
 * Evaluates procedural master vector outlines (`taper-brush`, `dry-charcoal`,
 * `botanical-reed`) with **mm-anchored head and tail preservation** (`headAnchorMm`,
 * `tailAnchorMm`) so brush attack & tapered flick exits retain authentic physical
 * nib scale regardless of curve length while the middle body tiles smoothly!
 */
export function generateSkeletalStrategy(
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
  if (n === 1) {
    const r = Math.max(0.04, computeStrokeWidthMm(kinematics[0], params) * 0.5);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(kinematics[0].pos, r)],
          fill: inkColor,
          opacity: 1,
          blendMode: params.blendMode,
          role: 'skeletal',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const totalLenMm = Math.max(1e-4, finiteOr(kinematics[n - 1].s, 1));
  const headAnchorMm = clamp(finiteOr(params.headAnchorMm, 3.2), 0.2, 40.0);
  const tailAnchorMm = clamp(finiteOr(params.tailAnchorMm, 4.5), 0.2, 40.0);
  const layout = computeAnchorLayout(totalLenMm, headAnchorMm, tailAnchorMm);

  // Disable u-based taper-flick inside computeStrokeWidthMm because the mm-anchored template owns entry & exit taper
  const bodyWidthParams: PenParams = {
    ...params,
    capStyle: 'flat',
  };

  const isFlick = params.capStyle === 'taper-flick';
  const halfWidths = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    let effSample: KinematicsSample = k;
    if (isFlick) {
      // Undo normalized u-based attack/exit flick envelopes so physical headAnchorMm / tailAnchorMm
      // control entry & exit tapering uniformly across short and long strokes without artificial bulges.
      const attackPress = lerp(0.45, 1.0, smoothstep(0, 0.08, k.u));
      const exitPress = lerp(
        1.0,
        0.08,
        Math.pow(smoothstep(0.68, 1.0, k.u), 1.1)
      );
      const exitSpeed = lerp(1.0, 1.52, smoothstep(0.72, 1.0, k.u));
      const attackSpeed = lerp(0.58, 1.0, smoothstep(0, 0.09, k.u));
      effSample = {
        ...k,
        pressure: clamp(
          k.pressure / Math.max(0.08, attackPress * exitPress),
          0.08,
          1.0
        ),
        speed: clamp(
          k.speed / Math.max(0.45, attackSpeed * exitSpeed),
          0.18,
          1.95
        ),
      };
    }
    const tiltScale = getEnvelopeTiltScale(k, 1.05, 1.25);
    halfWidths[i] = clamp(
      Math.max(
        0.04,
        finiteOr(computeStrokeWidthMm(effSample, bodyWidthParams), 1.8) * 0.52 * tiltScale
      ),
      0.04,
      30
    );
  }

  const tpl = buildMasterTemplate(
    params.skeletalTemplate || 'taper-brush',
    layout,
    baseSeed,
    finiteOr(params.edgeRoughnessMm, 0.042),
    finiteOr(params.roughnessCorrMm, 0.7),
    clamp(finiteOr(params.grainContrast, 0), 0, 3.5)
  );

  // Compute true warped leftEdge / rightEdge envelopes along kinematics samples
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const uTpl = mapArcSToTemplateU(k.s, layout);
    const prof = tpl.evalProfile(uTpl);
    let lw = Math.max(0.01, prof.top * halfWidths[i]);
    let rw = Math.max(0.01, -prof.bot * halfWidths[i]);
    if (k.curvature > 1e-5) {
      const maxIn = 0.92 / k.curvature;
      if (lw > maxIn) lw = Math.max(0.008, maxIn);
    } else if (k.curvature < -1e-5) {
      const maxIn = 0.92 / Math.abs(k.curvature);
      if (rw > maxIn) rw = Math.max(0.008, maxIn);
    }
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, lw));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, rw));
  }

  const warpedOuter = subdivideAndWarpUVRing(
    tpl.outer,
    kinematics,
    halfWidths,
    layout,
    foldClamps,
    true
  );

  const positiveRings: Vec2[][] = [warpedOuter];
  for (let d = 0; d < tpl.droplets.length; d++) {
    const drop = subdivideAndWarpUVRing(
      tpl.droplets[d],
      kinematics,
      halfWidths,
      layout,
      foldClamps,
      false
    );
    if (drop.length >= 3) positiveRings.push(drop);
  }

  let rings = cleanUnionPolygons(positiveRings);

  if (tpl.voids.length > 0 && rings.length > 0) {
    const voidRings: Vec2[][] = [];
    for (let v = 0; v < tpl.voids.length; v++) {
      const vr = subdivideAndWarpUVRing(
        tpl.voids[v],
        kinematics,
        halfWidths,
        layout,
        foldClamps,
        false
      );
      if (vr.length >= 3) voidRings.push(vr);
    }
    if (voidRings.length > 0) {
      rings = cleanDifferencePolygons(rings, voidRings);
    }
  }

  const contours: VectorContour[] = [];
  if (rings.length > 0) {
    contours.push({
      rings,
      fill: inkColor,
      opacity: 1,
      blendMode: params.blendMode,
      role: 'skeletal',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
