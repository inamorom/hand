import {
  addVec,
  dotVec,
  ensureWinding,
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

/**
 * Copperplate / Woodcut Engraving Burin Strategy (`s-engraving-burin`):
 * Stress-tests parallel variable-swell multi-line hatching along spine normal.
 *
 * - Emits `burinLineCount` (default `5`) clean tapered vector engraving grooves distributed
 *   across `[-0.5, 0.5]` of the stroke band.
 * - Each groove individually swells in tonal zones (heavy downstrokes, slow turns, shadow side)
 *   and thins to crisp razor diamond ends, maintaining open white engraving channels between lines.
 */
export function generateEngravingBurinStrategy(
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
  const lineCount = clamp(
    Math.round(Number.isFinite(params.burinLineCount) ? params.burinLineCount! : 5),
    1,
    24
  );
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.01,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.5,
    0.08,
    20
  );
  const blendMode = params.blendMode ?? 'normal';
  const lightDir = normVec({ x: -0.65, y: 0.76 });

  const bandWidths = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    const bw = clamp(computeStrokeWidthMm(k, params), 0.35, 54);
    bandWidths[i] = bw;
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, bw * 0.5));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, bw * 0.5));
  }

  if (n === 1) {
    const k0 = kinematics[0];
    const r = Math.max(0.035, bandWidths[0] / (lineCount * 3));
    return {
      contours: [
        {
          rings: [buildDiscPolygon(k0.pos, r, 8)],
          fill: inkColor,
          opacity: 0.96,
          blendMode,
          role: 'burin-groove',
        },
      ],
      leftEdge,
      rightEdge,
      foldClamps: [],
    };
  }

  const contours: VectorContour[] = [];

  for (let g = 0; g < lineCount; g++) {
    // Distributed evenly across [-0.5, 0.5]
    const laneNorm = lineCount === 1 ? 0 : -0.5 + g / (lineCount - 1);
    // Crisp feathered start/end stagger so outer burin cuts taper like hand-engraved copperplate
    const distFromCenter = Math.abs(laneNorm) * 2; // [0 center .. 1 outer]
    const uStart = 0.015 + distFromCenter * 0.045;
    const uEnd = 0.985 - distFromCenter * 0.045;

    const grooveCenters: Vec2[] = [];
    const grooveTangents: Vec2[] = [];
    const grooveNormals: Vec2[] = [];
    const grooveLeftW: number[] = [];
    const grooveRightW: number[] = [];

    for (let i = 0; i < n; i++) {
      const k = kinematics[i];
      if (k.u < uStart && i > 0 && kinematics[i - 1].u < uStart) continue;
      if (k.u > uEnd && i < n - 1 && kinematics[i + 1].u > uEnd) continue;

      const bw = bandWidths[i];
      let offset = laneNorm * bw;

      // Inner-evolute curvature clamp so parallel burin lines never invert on tight turns
      if (k.curvature > 1e-5 && offset > 0) {
        const maxIn = 0.86 / k.curvature;
        if (offset > maxIn) {
          offset = maxIn;
          if (g === lineCount - 1) {
            foldClamps.push({ x: k.pos.x, y: k.pos.y });
          }
        }
      } else if (k.curvature < -1e-5 && offset < 0) {
        const maxIn = 0.86 / Math.abs(k.curvature);
        if (-offset > maxIn) {
          offset = -maxIn;
          if (g === 0) {
            foldClamps.push({ x: k.pos.x, y: k.pos.y });
          }
        }
      }

      const pos = addVec(k.pos, scaleVec(k.normal, offset));

      // Crisp copperplate lozenge swell: bold dark valleys on downstrokes & shadow lanes,
      // fine silver hairlines on highlights & tight diamond terminals
      const downTone = clamp(-k.tangent.y * 0.72 + 0.28, 0, 1);
      const slowTone = smoothstep(1.35, 0.35, k.speed);
      const leftLight = dotVec(k.normal, lightDir);
      const shadowSign = leftLight >= 0 ? -1 : 1;
      // +1 on bottom-right shadow lane, 0 on highlight lane
      const laneShadow = clamp(0.5 + laneNorm * shadowSign, 0, 1);
      const handMicro =
        0.06 * fbm1D(k.s * 0.28 + g * 3.7, baseSeed ^ (0x31415926 + g * 97), 2);

      const tone = clamp(
        (0.24 + 0.44 * downTone + 0.34 * slowTone) *
          (0.4 + 0.78 * k.pressure) *
          (0.52 + 0.72 * laneShadow) +
          handMicro,
        0.06,
        1.0
      );

      // Diamond entry & exit taper (razor thin diamond burin points at both terminals)
      const localU = clamp(
        (k.u - uStart) / Math.max(0.05, uEnd - uStart),
        0,
        1
      );
      const diamondTaper =
        smoothstep(0, 0.17, localU) * smoothstep(1, 0.83, localU);

      const lanePitch = lineCount === 1 ? bw : bw / Math.max(1, lineCount - 1);
      const minGrooveW = Math.max(0.024, Math.min(0.036, lanePitch * 0.22));
      const maxGrooveW =
        lineCount === 1
          ? Math.max(minGrooveW * 2, bw * 0.42)
          : Math.max(
              minGrooveW * 1.6,
              Math.min(lanePitch * 0.68, Math.max(0.07, bw * 0.175))
            );
      let grooveW = lerp(
        minGrooveW,
        maxGrooveW,
        Math.pow(tone, 1.2) * (0.14 + 0.86 * diamondTaper)
      );

      // Preserve surgical copperplate crispness at default edgeRoughnessMm (0.01),
      // while allowing expressive woodcut chatter if cranked up in Break mode
      if (edgeRoughMm > 0.018) {
        const roughMod =
          fbm1D(k.s / corrMm + g * 1.9, baseSeed ^ (0x5a17 + g * 131), 2) *
          Math.min(edgeRoughMm * 0.45, lanePitch * 0.65);
        grooveW = Math.max(minGrooveW * 0.75, grooveW + roughMod);
      }

      const halfGW = Math.max(0.015, grooveW * 0.5);

      grooveCenters.push(pos);
      grooveTangents.push(k.tangent);
      grooveNormals.push(k.normal);
      grooveLeftW.push(halfGW);
      grooveRightW.push(halfGW);
    }

    const m = grooveCenters.length;
    if (m < 2) continue;

    // Recompute smooth tangents/normals directly along the offset groove polyline
    const gLeft: Vec2[] = new Array(m);
    const gRight: Vec2[] = new Array(m);
    const gLW = new Float64Array(m);
    const gRW = new Float64Array(m);

    for (let j = 0; j < m; j++) {
      const prev = grooveCenters[Math.max(0, j - 1)];
      const next = grooveCenters[Math.min(m - 1, j + 1)];
      const chord = subVec(next, prev);
      const t =
        Math.hypot(chord.x, chord.y) > 1e-5
          ? normVec(chord)
          : grooveTangents[j];
      const nrm = perpLeft(t);
      grooveTangents[j] = t;
      grooveNormals[j] = nrm;
      gLW[j] = grooveLeftW[j];
      gRW[j] = grooveRightW[j];
      gLeft[j] = addVec(grooveCenters[j], scaleVec(nrm, gLW[j]));
      gRight[j] = subVec(grooveCenters[j], scaleVec(nrm, gRW[j]));
    }

    const chunks = buildRibbonPolygonsFromEdges(
      grooveCenters,
      grooveTangents,
      grooveNormals,
      gLeft,
      gRight,
      gLW,
      gRW
    );

    // Sharp diamond burin entry & exit tips
    const startTip = subVec(
      grooveCenters[0],
      scaleVec(grooveTangents[0], clamp(gLW[0] * 4.0, 0.12, 0.6))
    );
    chunks.push(ensureWinding([gLeft[0], gRight[0], startTip], true));

    const last = m - 1;
    const endTip = addVec(
      grooveCenters[last],
      scaleVec(grooveTangents[last], clamp(gLW[last] * 4.4, 0.14, 0.7))
    );
    chunks.push(ensureWinding([gRight[last], gLeft[last], endTip], true));

    const rings = cleanUnionPolygons(chunks);
    if (rings.length > 0) {
      contours.push({
        rings,
        fill: inkColor,
        opacity: 0.96,
        blendMode,
        role: `burin-groove-${g}`,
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
