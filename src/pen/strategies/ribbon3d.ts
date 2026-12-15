import {
  addVec,
  ensureWinding,
  lerpVec,
  normVec,
  perpLeft,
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
import { parseInkColorRgb, rgbToHex } from '../pigment';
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

interface RibbonSample {
  pos: Vec2;
  tangent: Vec2;
  normal: Vec2;
  halfW: number;
}

function deriveUndersideColor(inkColor: string, secondaryInkColor?: string): string {
  const [r, g, b] = parseInkColorRgb(inkColor);
  if (secondaryInkColor && secondaryInkColor.trim().length > 0) {
    const [sr, sg, sb] = parseInkColorRgb(secondaryInkColor);
    // Blend ink with subtle cool secondary tint so underside harmonizes with any inkColor
    return rgbToHex(
      r * 0.52 + sr * 0.48,
      g * 0.52 + sg * 0.48,
      b * 0.52 + sb * 0.48
    );
  }
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum < 0.35) {
    // Cool lifted slate-shaded underside variant for dark calligraphic inks
    return rgbToHex(
      r + (110 - r) * 0.36,
      g + (128 - g) * 0.38,
      b + (158 - b) * 0.44
    );
  }
  // Slightly deeper cool-shaded underside for bright inks
  return rgbToHex(r * 0.72, g * 0.74, b * 0.84);
}

function emitRibbonRunContour(
  pts: RibbonSample[],
  isTop: boolean,
  fill: string,
  blendMode: 'normal' | 'multiply'
): VectorContour | null {
  const m = pts.length;
  if (m < 2) return null;

  const centers: Vec2[] = new Array(m);
  const tangents: Vec2[] = new Array(m);
  const normals: Vec2[] = new Array(m);
  const leftEdge: Vec2[] = new Array(m);
  const rightEdge: Vec2[] = new Array(m);
  const leftW = new Float64Array(m);
  const rightW = new Float64Array(m);

  for (let i = 0; i < m; i++) {
    const p = pts[i];
    const hw = Math.max(0.035, p.halfW);
    centers[i] = p.pos;
    tangents[i] = p.tangent;
    normals[i] = p.normal;
    leftW[i] = hw;
    rightW[i] = hw;
    leftEdge[i] = addVec(p.pos, scaleVec(p.normal, hw));
    rightEdge[i] = subVec(p.pos, scaleVec(p.normal, hw));
  }

  const chunks = buildRibbonPolygonsFromEdges(
    centers,
    tangents,
    normals,
    leftEdge,
    rightEdge,
    leftW,
    rightW
  );

  // Subtle ribbon end bevels so pinch joins connect cleanly without gaps
  chunks.push(
    ensureWinding(
      [
        leftEdge[0],
        rightEdge[0],
        subVec(centers[0], scaleVec(tangents[0], Math.min(0.08, leftW[0] * 0.5))),
      ],
      true
    )
  );
  chunks.push(
    ensureWinding(
      [
        rightEdge[m - 1],
        leftEdge[m - 1],
        addVec(
          centers[m - 1],
          scaleVec(tangents[m - 1], Math.min(0.08, leftW[m - 1] * 0.5))
        ),
      ],
      true
    )
  );

  const rings = cleanUnionPolygons(chunks);
  if (rings.length === 0) return null;

  return {
    rings,
    fill,
    opacity: isTop ? 0.9 : 0.42,
    blendMode,
    role: isTop ? 'ribbon3d-top' : 'ribbon3d-underside',
  };
}

/**
 * Twisted 3D Shaded Ribbon Strategy (`s-calligraphic-ribbon-3d`):
 * Stress-tests extrinsic 3D twist parameterization on a 2D centerline.
 *
 * - Rotates a planar ribbon width vector out of the paper plane by pitch angle
 *   `alpha(s) = u * twistRate * PI + bendCoupling`.
 * - Projects top face (`opacity: 0.90`, `inkColor`) and reversed underside face
 *   (`opacity: 0.42`, shaded variant) split cleanly at exact zero-crossings (`cos(alpha) = 0`)
 *   for dramatic corkscrew calligraphic twists!
 */
export function generateRibbon3dStrategy(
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

  const blendMode = params.blendMode ?? 'normal';
  if (n === 1) {
    const r = Math.max(0.15, computeStrokeWidthMm(kinematics[0], params) * 0.5);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(kinematics[0].pos, r, 12)],
          fill: inkColor,
          opacity: 0.9,
          blendMode,
          role: 'ribbon3d-top',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  // Deterministic subtle starting twist phase derived from seed
  const baseSeed = hashSeed(seed);
  const phaseOffset = 0.22 + ((baseSeed & 0xff) / 255) * 0.16;
  const twistRate = clamp(
    Number.isFinite(params.twistRate) ? params.twistRate! : 2.5,
    0,
    12
  );
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.01,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.6,
    0.08,
    20
  );
  const edgeThicknessHalfMm = 0.048;

  // Compute 3D pitch angle alpha(s) = u * twistRate * PI + bendCoupling
  const alpha = new Float64Array(n);
  const cosAlpha = new Float64Array(n);
  const physHalfW = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);

  let accumBend = 0;
  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    if (i > 0) {
      const ds = Math.max(0, k.s - kinematics[i - 1].s);
      accumBend += 0.5 * (kinematics[i - 1].curvature + k.curvature) * ds;
    }
    // Smooth bend-to-twist torque coupling (bounded so tight hairpins don't over-spin)
    const bendCoupling = Math.tanh(accumBend * 0.35) * 0.95;
    alpha[i] = k.u * twistRate * Math.PI + bendCoupling + phaseOffset;
    cosAlpha[i] = Math.cos(alpha[i]);

    const baseHalf = clamp(computeStrokeWidthMm(k, params) * 0.5, 0.12, 26);
    // Gentle calligraphic ribbon taper at stroke entry and exit
    const endTaper =
      (k.u < 0.06 ? lerp(0.55, 1.0, k.u / 0.06) : 1) *
      (k.u > 0.92 ? lerp(1.0, 0.45, (k.u - 0.92) / 0.08) : 1);
    const roughJag =
      edgeRoughMm > 0.02
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x62a9d311, 2) * (edgeRoughMm - 0.01) * 0.65
        : 0;
    physHalfW[i] = clamp(baseHalf * endTaper + roughJag, 0.08, 30);

    const visHalf = Math.max(
      edgeThicknessHalfMm,
      physHalfW[i] * Math.abs(cosAlpha[i])
    );
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, visHalf));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, visHalf));
  }

  // Split ribbon cleanly at exact cos(alpha) = 0 zero-crossings into alternating face runs
  const runs: Array<{ isTop: boolean; samples: RibbonSample[] }> = [];
  let currentIsTop = cosAlpha[0] >= 0;
  let currentRun: RibbonSample[] = [
    {
      pos: kinematics[0].pos,
      tangent: kinematics[0].tangent,
      normal: kinematics[0].normal,
      halfW: Math.max(edgeThicknessHalfMm, physHalfW[0] * Math.abs(cosAlpha[0])),
    },
  ];

  for (let i = 0; i < n - 1; i++) {
    const c0 = cosAlpha[i];
    const c1 = cosAlpha[i + 1];
    const k0 = kinematics[i];
    const k1 = kinematics[i + 1];

    const crossesZero = (c0 >= 0 && c1 < 0) || (c0 < 0 && c1 >= 0);
    if (crossesZero) {
      const denom = c0 - c1;
      const tZero = Math.abs(denom) > 1e-9 ? clamp(c0 / denom, 0.001, 0.999) : 0.5;
      const zPos = lerpVec(k0.pos, k1.pos, tZero);
      const zTan = normVec(lerpVec(k0.tangent, k1.tangent, tZero));
      const zNorm = perpLeft(zTan);

      const pinchSample: RibbonSample = {
        pos: zPos,
        tangent: zTan,
        normal: zNorm,
        halfW: edgeThicknessHalfMm,
      };
      currentRun.push(pinchSample);
      runs.push({ isTop: currentIsTop, samples: currentRun });

      // Flip face cleanly at the exact zero-crossing pinch
      currentIsTop = !currentIsTop;
      currentRun = [pinchSample];
    }

    currentRun.push({
      pos: k1.pos,
      tangent: k1.tangent,
      normal: k1.normal,
      halfW: Math.max(edgeThicknessHalfMm, physHalfW[i + 1] * Math.abs(c1)),
    });
  }

  if (currentRun.length >= 2) {
    runs.push({ isTop: currentIsTop, samples: currentRun });
  }

  const undersideColor = deriveUndersideColor(inkColor, params.secondaryInkColor);
  const undersideContours: VectorContour[] = [];
  const topContours: VectorContour[] = [];

  for (let r = 0; r < runs.length; r++) {
    const run = runs[r];
    const contour = emitRibbonRunContour(
      run.samples,
      run.isTop,
      run.isTop ? inkColor : undersideColor,
      blendMode
    );
    if (contour) {
      if (run.isTop) {
        topContours.push(contour);
      } else {
        undersideContours.push(contour);
      }
    }
  }

  // Painter's order: shaded undersides beneath rich top faces at corkscrew twists
  const contours = [...undersideContours, ...topContours];

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps: [],
  };
}
