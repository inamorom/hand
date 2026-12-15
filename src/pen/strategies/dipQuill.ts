import {
  addVec,
  ensureWinding,
  perpLeft,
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
import {
  buildDiscPolygon,
  buildRibbonPolygonsFromEdges,
  cleanDifferencePolygons,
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
 * Brause Crowquill Botanical Engraving Nib Strategy (`s-dip-quill`):
 * Stress-tests sub-0.1 mm precision + sudden springy turn flex + hairline railroading & ink-catch beads.
 *
 * - Ultra-fine `0.09 mm` razor upstrokes bursting suddenly into `1.35 mm` springy flex swells
 *   on downstrokes and tight turn exits.
 * - Tiny occasional micro ink-catch dots at sharp direction reversals / paper-fiber snags.
 * - Rare hairline dry skips on very fast razor upstrokes and micro twin-tine railroading on fast swells.
 */
export function generateDipQuillStrategy(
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
    Number.isFinite(params.minWidthMm) && params.minWidthMm > 0 ? params.minWidthMm : 0.09,
    0.04,
    12.0
  );
  const maxW = clamp(
    Math.max(minW * 1.4, Number.isFinite(params.maxWidthMm) && params.maxWidthMm > 0 ? params.maxWidthMm : 1.35),
    minW * 1.4,
    48.0
  );
  const flexSpread = clamp(
    Number.isFinite(params.flexSpread) ? params.flexSpread : 1.05,
    0,
    6.0
  );
  const rrThresh =
    Number.isFinite(params.railroadThreshold) && params.railroadThreshold > 0
      ? params.railroadThreshold
      : 1.42;
  const skipProb = clamp(
    Number.isFinite(params.skipProbability) ? params.skipProbability! : 0.12,
    0,
    0.95
  );
  const edgeRoughMm = clamp(
    Number.isFinite(params.edgeRoughnessMm) ? params.edgeRoughnessMm : 0.012,
    0,
    4.0
  );
  const corrMm = clamp(
    Number.isFinite(params.roughnessCorrMm) && params.roughnessCorrMm > 0
      ? params.roughnessCorrMm
      : 0.45,
    0.08,
    20
  );
  const dwellPoolFactor = clamp(
    Number.isFinite(params.dwellPoolFactor) ? params.dwellPoolFactor : 0.16,
    0,
    4.0
  );
  const blendMode = params.blendMode ?? 'normal';

  if (n === 1) {
    const r = Math.max(0.035, minW * 0.5);
    return {
      contours: [
        {
          rings: [buildDiscPolygon(kinematics[0].pos, r, 10)],
          fill: inkColor,
          opacity: 1,
          blendMode,
          role: 'dip-quill',
        },
      ],
      leftEdge: [addVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      rightEdge: [subVec(kinematics[0].pos, scaleVec(kinematics[0].normal, r))],
      foldClamps: [],
    };
  }

  const baseSeed = hashSeed(seed);
  const rng = mulberry32(baseSeed ^ 0x5c3e91a7);
  const totalLen = kinematics[n - 1].s;

  // Detect sudden turn reversals & springy downstroke bursts
  const localTurn = new Float64Array(n);
  const rawFlex = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    if (i > 0 && i < n - 1) {
      const prevT = kinematics[i - 1].tangent;
      const nextT = kinematics[i + 1].tangent;
      localTurn[i] = Math.abs(
        normalizeSignedAngle(
          Math.atan2(nextT.y, nextT.x) - Math.atan2(prevT.y, prevT.x)
        )
      );
    }

    const downness = clamp(-k.tangent.y, 0, 1);
    // Sharp crowquill spring response: razor-stiff upstrokes, sudden burst on downward pull
    const downBurst = Math.pow(downness, 1.55);
    // Sudden flex bloom right at/just past sharp turns when the steel point bites fiber
    const turnKick =
      smoothstep(0.18, 0.62, Math.abs(k.curvature)) *
      (0.32 + 0.68 * clamp(downness + 0.25, 0, 1)) *
      0.55;
    const pressTerm = clamp(0.24 + 0.86 * k.pressure, 0.18, 1.12);
    const flexDrive = Math.max(downBurst, turnKick) * flexSpread * pressTerm;
    rawFlex[i] = flexSpread <= 1.6 ? clamp(flexDrive, 0, 1.15) : clamp(flexDrive, 0, 5.5);
  }

  // Tight 3-tap smooth (sharper & springier than soft copperplate)
  const smoothFlex = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const prev = rawFlex[Math.max(0, i - 1)];
    const curr = rawFlex[i];
    const next = rawFlex[Math.min(n - 1, i + 1)];
    smoothFlex[i] = 0.2 * prev + 0.6 * curr + 0.2 * next;
  }

  const centers: Vec2[] = new Array(n);
  const tangents: Vec2[] = new Array(n);
  const normals: Vec2[] = new Array(n);
  const leftWidths = new Float64Array(n);
  const rightWidths = new Float64Array(n);
  const widths = new Float64Array(n);
  const leftEdge: Vec2[] = new Array(n);
  const rightEdge: Vec2[] = new Array(n);
  const foldClamps: Vec2[] = [];
  const skipMask = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const k = kinematics[i];
    centers[i] = k.pos;
    tangents[i] = k.tangent;
    normals[i] = k.normal;

    const flex = Math.min(1, Math.max(0, smoothFlex[i]));
    let w = lerp(minW, maxW, Math.pow(flex, 1.25));
    if (smoothFlex[i] > 1) {
      w *= 1 + (smoothFlex[i] - 1) * (flexSpread <= 1.6 ? 0.18 : 0.42);
    }

    // Whisper-fine entry & exit needle taper
    if (k.u < 0.05) {
      w = lerp(minW * 0.92, w, smoothstep(0, 0.05, k.u));
    }
    if (params.capStyle === 'taper-flick' && k.u > 0.86) {
      w = lerp(w, minW * 0.85, smoothstep(0.86, 1.0, k.u));
    }
    if (k.widthScale !== undefined && Number.isFinite(k.widthScale)) {
      w *= clamp(k.widthScale, 0.05, 8.0);
    }
    w = clamp(w, 0.04, 52);

    const roughScale =
      edgeRoughMm <= 0.4 ? Math.min(1, w / 0.35) : clamp(w / 0.3, 0.35, 1.4);
    const ler =
      edgeRoughMm > 0
        ? fbm1D(k.s / corrMm, baseSeed ^ 0x41a3c9e5, 2) *
          edgeRoughMm *
          roughScale
        : 0;

    let leftW = Math.max(0.032, w * 0.5 + ler * 0.5);
    let rightW = Math.max(0.032, w * 0.5 - ler * 0.5);

    if (k.curvature > 1e-5) {
      const maxIn = 0.9 / k.curvature;
      if (leftW > maxIn) {
        leftW = Math.max(0.025, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    } else if (k.curvature < -1e-5) {
      const maxIn = 0.9 / Math.abs(k.curvature);
      if (rightW > maxIn) {
        rightW = Math.max(0.025, maxIn);
        foldClamps.push({ x: k.pos.x, y: k.pos.y });
      }
    }

    leftWidths[i] = leftW;
    rightWidths[i] = rightW;
    widths[i] = leftW + rightW;
    leftEdge[i] = addVec(k.pos, scaleVec(k.normal, leftW));
    rightEdge[i] = subVec(k.pos, scaleVec(k.normal, rightW));

    // Rare hairline dry skips on ultra-thin fast upstrokes (never on short strokes or endpoints)
    if (
      totalLen > 12 &&
      skipProb > 0.01 &&
      i > 3 &&
      i < n - 4 &&
      widths[i] < Math.max(0.19, minW * 2.1) &&
      k.speed > 1.08 &&
      k.tangent.y > 0.1
    ) {
      const skipNoise = fbm1D(k.s * 1.15, baseSeed ^ 0x77b219f3, 2);
      const thresh = 1 - skipProb * 1.65;
      if (skipNoise > thresh) {
        skipMask[i] = 1;
      }
    }
  }

  // Build solid ribbon runs separated cleanly across any rare hairline dry skips
  const solidChunks: Vec2[][] = [];
  let runStart = -1;

  const flushSolidRun = (a: number, b: number) => {
    const len = b - a + 1;
    if (len < 2) {
      const r = Math.max(0.04, widths[a] * 0.5);
      solidChunks.push(buildDiscPolygon(centers[a], r, 8));
      return;
    }

    const subC = centers.slice(a, b + 1);
    const subT = tangents.slice(a, b + 1);
    const subN = normals.slice(a, b + 1);
    const subL = leftEdge.slice(a, b + 1);
    const subR = rightEdge.slice(a, b + 1);
    const subLW = leftWidths.subarray(a, b + 1);
    const subRW = rightWidths.subarray(a, b + 1);

    const chunks = buildRibbonPolygonsFromEdges(
      subC,
      subT,
      subN,
      subL,
      subR,
      subLW,
      subRW
    );
    for (let c = 0; c < chunks.length; c++) {
      solidChunks.push(chunks[c]);
    }

    // Needle-point entry & exit tips for each run
    const startTip = subVec(
      subC[0],
      scaleVec(subT[0], clamp((subLW[0] + subRW[0]) * 0.85, 0.05, 0.35))
    );
    solidChunks.push(ensureWinding([subL[0], subR[0], startTip], true));

    const last = len - 1;
    const endTip = addVec(
      subC[last],
      scaleVec(subT[last], clamp((subLW[last] + subRW[last]) * 1.1, 0.06, 0.52))
    );
    solidChunks.push(ensureWinding([subR[last], subL[last], endTip], true));
  };

  for (let i = 0; i <= n; i++) {
    const active = i < n && skipMask[i] === 0;
    if (active && runStart === -1) {
      runStart = i;
    } else if (!active && runStart !== -1) {
      flushSolidRun(runStart, i - 1);
      runStart = -1;
    }
  }

  // Hairline twin-tine railroading when wide spring flex hits high speed
  const voidClips: Vec2[][] = [];
  const tineHalfW = Math.max(0.042, minW * 0.52);
  let rrStart = -1;
  for (let i = 0; i <= n; i++) {
    const isRR =
      i < n &&
      skipMask[i] === 0 &&
      smoothFlex[i] > 0.42 &&
      kinematics[i].speed > rrThresh &&
      widths[i] > tineHalfW * 4.4;

    if (isRR && rrStart === -1) {
      rrStart = i;
    } else if (!isRR && rrStart !== -1) {
      const rrEnd = i - 1;
      if (rrEnd - rrStart >= 2) {
        const lenRun = rrEnd - rrStart + 1;
        const gapL: Vec2[] = [];
        const gapR: Vec2[] = [];
        for (let idx = rrStart; idx <= rrEnd; idx++) {
          const k = kinematics[idx];
          const posInRun = idx - rrStart;
          const ramp = Math.min(
            posInRun === 0 ? 0.2 : 1,
            posInRun === lenRun - 1 ? 0.2 : 1
          );
          const gapHW = Math.max(
            0.018,
            (widths[idx] * 0.5 - tineHalfW * 1.8) * ramp * 0.72
          );
          gapL.push(addVec(k.pos, scaleVec(k.normal, gapHW)));
          gapR.push(subVec(k.pos, scaleVec(k.normal, gapHW)));
        }
        const tipA = subVec(
          kinematics[rrStart].pos,
          scaleVec(kinematics[rrStart].tangent, 0.16)
        );
        const tipB = addVec(
          kinematics[rrEnd].pos,
          scaleVec(kinematics[rrEnd].tangent, 0.16)
        );
        voidClips.push([tipA, ...gapL, tipB, ...gapR.reverse()]);
      }
      rrStart = -1;
    }
  }

  const bodyRings =
    voidClips.length > 0
      ? cleanDifferencePolygons(solidChunks, voidClips)
      : cleanUnionPolygons(solidChunks);

  // Micro ink-catch beads at sharp direction reversals / fiber snags (step-size independent)
  const beadRings: Vec2[][] = [];
  const MAX_BEAD_RINGS = 120;
  let lastBeadS = -10;
  for (let i = 2; i < n - 2 && beadRings.length < MAX_BEAD_RINGS; i++) {
    const k = kinematics[i];
    if (k.s - lastBeadS < 4.2) continue;

    // Exact apex/trough vertical direction reversal (where razor upstroke bites into downstroke)
    const prevTy = kinematics[i - 1].tangent.y;
    const currTy = k.tangent.y;
    const isApexReversal = prevTy >= 0 && currTy < 0;
    const isTroughReversal = prevTy <= 0 && currTy > 0;

    // Local curvature peak on tight turns / hairpins
    const absK = Math.abs(k.curvature);
    const isCurvPeak =
      absK > 0.2 &&
      absK >= Math.abs(kinematics[i - 1].curvature) &&
      absK >= Math.abs(kinematics[i + 1].curvature);
    const isSharpCorner = localTurn[i] > 0.18;

    const triggerProb = isApexReversal
      ? 0.92
      : isTroughReversal
        ? 0.65
        : isSharpCorner
          ? 0.72
          : isCurvPeak
            ? 0.48
            : 0;

    if (triggerProb > 0 && rng() < triggerProb) {
      const beadR =
        lerp(0.11, 0.25, rng()) * clamp(0.75 + k.pressure * 0.45, 0.7, 1.25);
      const jitterDir = perpLeft(k.tangent);
      const offset = (rng() - 0.5) * Math.max(0.12, widths[i] * 0.35);
      const beadCenter = addVec(k.pos, scaleVec(jitterDir, offset));
      beadRings.push(buildDiscPolygon(beadCenter, beadR, 10));

      // Occasional companion micro satellite speck flung 0.2..0.55 mm off the snag
      if (rng() < 0.45 && beadRings.length < MAX_BEAD_RINGS) {
        const satDist = beadR + 0.18 + rng() * 0.38;
        const satAngle =
          Math.atan2(k.tangent.y, k.tangent.x) + (rng() - 0.5) * 1.1;
        const satPos = {
          x: beadCenter.x + Math.cos(satAngle) * satDist,
          y: beadCenter.y + Math.sin(satAngle) * satDist,
        };
        beadRings.push(buildDiscPolygon(satPos, 0.045 + rng() * 0.055, 8));
      }
      lastBeadS = k.s;
    }
  }

  const contours: VectorContour[] = [];
  if (bodyRings.length > 0) {
    contours.push({
      rings: bodyRings,
      fill: inkColor,
      opacity: 0.94,
      blendMode,
      role: 'dip-quill',
    });
  }

  // Subtle dip-nib terminal capillary ink meniscus at stroke lift-off
  if (n >= 5 && dwellPoolFactor > 0.03) {
    const endStart = Math.max(1, Math.floor((n - 1) * 0.82));
    const subLen = n - endStart;
    if (subLen >= 3) {
      const pC: Vec2[] = new Array(subLen);
      const pT: Vec2[] = new Array(subLen);
      const pN: Vec2[] = new Array(subLen);
      const pL: Vec2[] = new Array(subLen);
      const pR: Vec2[] = new Array(subLen);
      const pLW = new Float64Array(subLen);
      const pRW = new Float64Array(subLen);
      for (let j = 0; j < subLen; j++) {
        const idx = endStart + j;
        const ramp = smoothstep(0, Math.max(1, subLen * 0.5), j);
        const lw = Math.max(0.018, leftWidths[idx] * 0.74 * ramp);
        const rw = Math.max(0.018, rightWidths[idx] * 0.74 * ramp);
        pC[j] = centers[idx];
        pT[j] = tangents[idx];
        pN[j] = normals[idx];
        pLW[j] = lw;
        pRW[j] = rw;
        pL[j] = addVec(centers[idx], scaleVec(normals[idx], lw));
        pR[j] = subVec(centers[idx], scaleVec(normals[idx], rw));
      }
      const poolChunks = buildRibbonPolygonsFromEdges(pC, pT, pN, pL, pR, pLW, pRW);
      const poolRings = cleanUnionPolygons(poolChunks);
      if (poolRings.length > 0) {
        contours.push({
          rings: poolRings,
          fill: inkColor,
          opacity: clamp(0.16 + dwellPoolFactor * 0.2, 0.12, 0.32),
          blendMode: 'multiply',
          role: 'terminal-pool',
        });
      }
    }
  }

  if (beadRings.length > 0) {
    contours.push({
      rings: beadRings,
      fill: inkColor,
      opacity: 0.96,
      blendMode,
      role: 'ink-catch',
    });
  }

  return {
    contours,
    leftEdge,
    rightEdge,
    foldClamps,
  };
}
