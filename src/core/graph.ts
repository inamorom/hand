import type {
  Continuity,
  CubicBezier,
  SocketFrame,
  SpineSample,
  Stroke,
  Vec2,
} from './types';
import {
  buildSpineArcLut,
  distVec,
  evalCubicCurvature,
  evalCubicDeriv1,
  evalSpineAtArcLength,
  lenVec,
  normVec,
  subVec,
} from './geometry';
import { connectSocketsFair } from './socket';

export interface NamedModule {
  name: string;
  build: (
    input: SocketFrame,
    seed: number | string,
  ) => {
    strokes: Stroke[];
    exit: SocketFrame;
    divisionDots?: Array<{ pos: Vec2; label?: string }>;
  };
}

export function dividePureSpine(
  spine: CubicBezier[],
  count: number,
  marginStart = 0.12,
  marginEnd = 0.12,
): SpineSample[] {
  if (spine.length === 0 || !Number.isFinite(count) || count <= 0) {
    return [];
  }

  const n = Math.floor(count);
  const lut = buildSpineArcLut(spine);
  const totalLen = lut.totalLen;

  const m0 = Number.isFinite(marginStart)
    ? Math.max(0, Math.min(1, marginStart))
    : 0.12;
  const m1 = Number.isFinite(marginEnd)
    ? Math.max(0, Math.min(1, marginEnd))
    : 0.12;
  const uStart = m0;
  const uEnd = Math.max(uStart, 1 - m1);

  const stations: SpineSample[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const frac = n === 1 ? 0.5 : i / (n - 1);
    const u = uStart + (uEnd - uStart) * frac;
    const targetS = u * totalLen;
    const sample = evalSpineAtArcLength(spine, lut, targetS);
    sample.u = u;
    sample.s = targetS;
    stations[i] = sample;
  }
  return stations;
}

function resolveEntryTangent(seg: CubicBezier): Vec2 {
  const d0 = subVec(seg.p1, seg.p0);
  if (lenVec(d0) > 1e-9) return normVec(d0);
  const dNear = evalCubicDeriv1(seg, 0.001);
  if (lenVec(dNear) > 1e-9) return normVec(dNear);
  const chord = subVec(seg.p3, seg.p0);
  if (lenVec(chord) > 1e-9) return normVec(chord);
  return { x: 1, y: 0 };
}

function cloneStroke(stroke: Stroke, order: number): Stroke {
  return {
    ...stroke,
    order,
    spine: stroke.spine.map((seg) => ({
      p0: { x: seg.p0.x, y: seg.p0.y },
      p1: { x: seg.p1.x, y: seg.p1.y },
      p2: { x: seg.p2.x, y: seg.p2.y },
      p3: { x: seg.p3.x, y: seg.p3.y },
    })),
    ...(stroke.widthProfile
      ? { widthProfile: stroke.widthProfile.map((w) => ({ ...w })) }
      : {}),
    ...(stroke.wobble ? { wobble: { ...stroke.wobble } } : {}),
    ...(stroke.penOverrides ? { penOverrides: { ...stroke.penOverrides } } : {}),
    ...(stroke.meta ? { meta: { ...stroke.meta } } : {}),
  };
}

export function composeModuleChain(
  origin: SocketFrame,
  modules: NamedModule[],
  continuity?: Continuity,
  baseSeed: string | number = 'chain',
): {
  strokes: Stroke[];
  sockets: Array<SocketFrame & { label?: string }>;
  divisionDots: Array<{ pos: Vec2; label?: string }>;
  finalExit: SocketFrame;
} {
  const effectiveContinuity: Continuity = continuity ?? origin.continuity;
  let cursor: SocketFrame = {
    pos: { x: origin.pos.x, y: origin.pos.y },
    tangent: normVec(origin.tangent),
    curvature: Number.isFinite(origin.curvature) ? origin.curvature : 0,
    heightClass: origin.heightClass,
    continuity: effectiveContinuity,
  };

  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [
    {
      ...cursor,
      pos: { ...cursor.pos },
      tangent: { ...cursor.tangent },
      label: 'origin',
    },
  ];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];
  let orderCounter = 0;

  for (let i = 0; i < modules.length; i++) {
    const mod = modules[i];
    const modSeed = `${baseSeed}:${i}:${mod.name}`;
    const inputSocket: SocketFrame = {
      pos: { x: cursor.pos.x, y: cursor.pos.y },
      tangent: { x: cursor.tangent.x, y: cursor.tangent.y },
      curvature: cursor.curvature,
      heightClass: cursor.heightClass,
      continuity: continuity ?? cursor.continuity,
    };

    const built = mod.build(inputSocket, modSeed);

    if (built.strokes.length > 0) {
      const first = built.strokes[0];
      if (first.spine.length > 0 && !first.penUpBefore) {
        const startPt = first.spine[0].p0;
        const gap = distVec(cursor.pos, startPt);
        if (gap > 1e-2) {
          const firstSeg = first.spine[0];
          const entryTangent = resolveEntryTangent(firstSeg);
          const entrySocket: SocketFrame = {
            pos: { x: startPt.x, y: startPt.y },
            tangent: entryTangent,
            curvature: evalCubicCurvature(firstSeg, 0),
            heightClass: inputSocket.heightClass,
            continuity: inputSocket.continuity,
          };
          const bridgeSeg = connectSocketsFair(
            cursor,
            entrySocket,
            inputSocket.continuity,
          );
          strokes.push({
            id: `${mod.name}-join-${i}`,
            spine: [bridgeSeg],
            direction: first.direction,
            order: orderCounter++,
            seed: `${modSeed}:join`,
            penId: first.penId,
            inkColor: first.inkColor,
            meta: { role: 'connector', module: mod.name },
          });
        }
      }

      for (let k = 0; k < built.strokes.length; k++) {
        strokes.push(cloneStroke(built.strokes[k], orderCounter++));
      }
    }

    if (built.divisionDots) {
      for (let d = 0; d < built.divisionDots.length; d++) {
        const dot = built.divisionDots[d];
        divisionDots.push({
          pos: { x: dot.pos.x, y: dot.pos.y },
          ...(dot.label !== undefined ? { label: dot.label } : {}),
        });
      }
    }

    cursor = {
      pos: { x: built.exit.pos.x, y: built.exit.pos.y },
      tangent: normVec(built.exit.tangent),
      curvature: Number.isFinite(built.exit.curvature)
        ? built.exit.curvature
        : 0,
      heightClass: built.exit.heightClass,
      continuity: continuity ?? built.exit.continuity,
    };

    sockets.push({
      ...cursor,
      pos: { ...cursor.pos },
      tangent: { ...cursor.tangent },
      label: `${mod.name}:exit`,
    });
  }

  return {
    strokes,
    sockets,
    divisionDots,
    finalExit: {
      ...cursor,
      pos: { ...cursor.pos },
      tangent: { ...cursor.tangent },
    },
  };
}
