import type { CubicBezier, Vec2 } from './types';
import {
  addVec,
  evalCubicDeriv1,
  fitHobbySpline,
  lenVec,
  normVec,
  rotVec,
  scaleVec,
  subVec,
} from './geometry';
import { mulberry32 } from './prng';
import { valuta } from './grammatica';
import type {
  ArchetypeBuildInput,
  ArchetypeId,
  BoundsKind,
  BuiltinArchetypeId,
  ElasticConnectorStyle,
  ElementArchetype,
  GrammarAdapterSource,
  LocalPartGeometry,
  OverlapRule,
  PartBlueprint,
  RigidityLevel,
} from './scenePopulation';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function readParamNum(
  params: ArchetypeBuildInput['params'],
  key: string,
  fallback: number,
  lo: number,
  hi: number,
): number {
  const v = params?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
}

function readParamBool(
  params: ArchetypeBuildInput['params'],
  key: string,
): boolean | undefined {
  const v = params?.[key];
  return typeof v === 'boolean' ? v : undefined;
}

/**
 * Closed-form 4-cubic organic calligraphic ink dot (Puntino) — zero tridiagonal allocs.
 */
function makeDotLoop(center: Vec2, radiusMm: number): CubicBezier[] {
  const r = Math.max(0.35, radiusMm);
  const rx = r * 1.05;
  const ry = r * 0.96;
  const kx = rx * 0.55228;
  const ky = ry * 0.55228;
  const cx = center.x;
  const cy = center.y;
  const e0: Vec2 = { x: cx + rx, y: cy };
  const e1: Vec2 = { x: cx, y: cy + ry };
  const e2: Vec2 = { x: cx - rx, y: cy };
  const e3: Vec2 = { x: cx, y: cy - ry };
  return [
    { p0: e0, p1: { x: cx + rx, y: cy + ky }, p2: { x: cx + kx, y: cy + ry }, p3: e1 },
    { p0: e1, p1: { x: cx - kx, y: cy + ry }, p2: { x: cx - rx, y: cy + ky }, p3: e2 },
    { p0: e2, p1: { x: cx - rx, y: cy - ky }, p2: { x: cx - kx, y: cy - ry }, p3: e3 },
    { p0: e3, p1: { x: cx + kx, y: cy - ry }, p2: { x: cx + rx, y: cy - ky }, p3: e0 },
  ];
}

/**
 * Extracts exit pose (position + normalized exit tangent) from the last curve chain.
 */
function exitPortFromSpines(
  spines: CubicBezier[][],
  fallbackPos: Vec2 = { x: 10, y: 0 },
  fallbackDir: Vec2 = { x: 1, y: 0 },
): { pos: Vec2; dir: Vec2 } {
  for (let i = spines.length - 1; i >= 0; i--) {
    const chain = spines[i];
    if (chain.length === 0) continue;
    const last = chain[chain.length - 1];
    const d1 = evalCubicDeriv1(last, 1);
    const dir = lenVec(d1) > 1e-6 ? normVec(d1) : normVec(subVec(last.p3, last.p0));
    return { pos: { x: last.p3.x, y: last.p3.y }, dir };
  }
  return { pos: fallbackPos, dir: normVec(fallbackDir) };
}

/**
 * Transforms an array of cubic chains by uniform scale + translation in local frame.
 */
function transformLocalSpines(
  spines: CubicBezier[][],
  scale: number,
  offset: Vec2 = { x: 0, y: 0 },
): CubicBezier[][] {
  const tx = (p: Vec2): Vec2 => ({
    x: p.x * scale + offset.x,
    y: p.y * scale + offset.y,
  });
  return spines.map((chain) =>
    chain.map((seg) => ({
      p0: tx(seg.p0),
      p1: tx(seg.p1),
      p2: tx(seg.p2),
      p3: tx(seg.p3),
    })),
  );
}

/**
 * Evaluates a `src/core/grammatica` library object into local-frame `LocalPartGeometry[]`
 * so custom archetypes can directly reuse any Gio drawing defined with `Libreria`.
 */
export function buildLocalPartsFromGrammar(
  source: GrammarAdapterSource,
  input: ArchetypeBuildInput,
  partId = 'head',
): LocalPartGeometry[] {
  const res = valuta(source.libreria, source.radice, {
    seme: `${input.instanceId}:${input.seed}`,
  });
  const scaleMul = input.scale * (source.scaleMm ?? 1);
  const rawSpines = res.strokes
    .filter((st) => st.spine.length > 0)
    .map((st) => st.spine);
  const spines = transformLocalSpines(rawSpines, scaleMul);
  return [
    {
      partId,
      spines,
      exitPort: exitPortFromSpines(spines),
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 1. Rosetta su stelo (`rosetta-stelo`) — 094415976 L
// ============================================================================

function buildRosettaLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.5, 2.5);
  // Generous ~50–54mm organic asymmetrical 5-lobe overlapping continuous rosette at scale=1
  const petalCount =
    hasParams && typeof p.lobeCount === 'number'
      ? clamp(Math.round(p.lobeCount), 2, 10)
      : clamp(Math.round(5 + (input.loopCount >= 4 ? 1 : 0)), 5, 6);
  const baseR = 24.0 * s;
  const cx = baseR * 0.88;
  const cy = hasParams ? (rng() - 0.5) * 1.4 * s * wobbleMul : (rng() - 0.5) * 1.4 * s;
  const hubR = 4.4 * s; // Open breathing irregular central floral hub
  const rxScale = Math.pow(aspect, 0.28);
  const ryScale = Math.pow(aspect, -0.28);

  const pts: Vec2[] = [];
  // Smooth G1 entry along +x sweeping gracefully across the right flank toward the floral center
  pts.push({ x: 0, y: 0 });
  pts.push({ x: cx * 0.48, y: -1.8 * s });
  pts.push({ x: cx * 0.84, y: -2.6 * s });

  // Asymmetrical balloon-petal length cadence inspired directly by 094415976 left rosette
  // (including a longer hanging lower-outer petal and broad overlapping flanking petals!)
  const lengthProfile = [1.1, 0.94, 1.18, 0.92, 1.06, 0.98];
  const startPhase = hasParams
    ? -Math.PI * 0.52 + (rng() - 0.5) * 0.12 * wobbleMul
    : -Math.PI * 0.52 + (rng() - 0.5) * 0.12;
  const petalStep = (Math.PI * 2) / petalCount;
  const spreadMul = hasParams ? clamp(0.75 + 0.25 * densityMul, 0.55, 1.35) : 1;

  for (let i = 0; i < petalCount; i++) {
    const midAng = hasParams
      ? startPhase + i * petalStep + (rng() - 0.5) * 0.12 * wobbleMul
      : startPhase + i * petalStep + (rng() - 0.5) * 0.12;
    const pLen = hasParams
      ? baseR * lengthProfile[i % lengthProfile.length] * (1 + (rng() - 0.5) * 0.1 * wobbleMul)
      : baseR * lengthProfile[i % lengthProfile.length] * (0.95 + 0.1 * rng());
    // Broad overlapping angular span (~0.72 * petalStep each side!) so rounded balloon petals
    // genuinely overlap along their shoulders like Gio's hand-drawn continuous rosette!
    const halfSpread = hasParams
      ? petalStep * (0.68 + 0.08 * rng() * wobbleMul) * spreadMul
      : petalStep * (0.68 + 0.08 * rng());
    const tiltBias = hasParams ? (rng() - 0.5) * 0.12 * wobbleMul : (rng() - 0.5) * 0.12;

    const hubInAng = midAng - halfSpread * 0.95;
    const hubOutAng = midAng + halfSpread * 0.96;
    const rHubIn = hubR * (0.82 + 0.34 * rng());
    const rHubOut = hubR * (0.84 + 0.32 * rng());

    // 5 lush Hobby knots per broad overlapping balloon petal
    pts.push({
      x: cx + Math.cos(hubInAng) * rHubIn * rxScale,
      y: cy + Math.sin(hubInAng) * rHubIn * ryScale,
    });
    pts.push({
      x: cx + Math.cos(midAng - halfSpread * 0.62) * pLen * 0.84 * rxScale,
      y: cy + Math.sin(midAng - halfSpread * 0.62) * pLen * 0.84 * ryScale,
    });
    pts.push({
      x: cx + Math.cos(midAng + tiltBias) * pLen * rxScale,
      y: cy + Math.sin(midAng + tiltBias) * pLen * ryScale,
    });
    pts.push({
      x: cx + Math.cos(midAng + halfSpread * 0.64) * pLen * 0.82 * rxScale,
      y: cy + Math.sin(midAng + halfSpread * 0.64) * pLen * 0.82 * ryScale,
    });
    pts.push({
      x: cx + Math.cos(hubOutAng) * rHubOut * rxScale,
      y: cy + Math.sin(hubOutAng) * rHubOut * ryScale,
    });
  }

  // Gentle open finishing inner scallop arc around the breathing center
  const finishPhase = startPhase + Math.PI * 0.18;
  const finishSteps = hasParams ? clamp(Math.round(3 * densityMul), 2, 8) : 3;
  for (let k = 0; k < finishSteps; k++) {
    const a = finishPhase + (k / (finishSteps - 1)) * Math.PI * 0.92;
    const r = (hubR * 1.55 - k * (hasParams ? (1.7 / (finishSteps - 1)) : 0.85) * s) * (0.95 + 0.1 * rng());
    pts.push({
      x: cx + Math.cos(a) * r * rxScale,
      y: cy + Math.sin(a) * r * ryScale,
    });
  }

  const mainChain = fitHobbySpline(pts, 0.94, 0.9);
  return [
    {
      partId: 'head',
      spines: [mainChain],
      exitPort: exitPortFromSpines([mainChain], { x: cx + baseR, y: cy }),
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 2. Gomitolo concentrico (`gomitolo-spirale`) — 094420956
// ============================================================================

function buildGomitoloLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const showDot = hasParams ? (readParamBool(p, 'accentDot') ?? true) : true;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.55, 2.2);
  const rxMul = Math.pow(aspect, 0.25);
  const ryMul = Math.pow(aspect, -0.25);

  // Part A: Tiny crisp focal dot (puntino) + clear micro-gap + two long serene sweeping arched wings
  const dotPos: Vec2 = { x: 3.6 * s, y: 0 };
  const dotSpines = makeDotLoop(dotPos, 0.56 * s);

  const wingGap = 3.8 * s;
  const wingSpanL = 44.5 * s * ryMul;
  const wingSpanR = 49.0 * s * ryMul;
  const wingArch = 2.6 * s * rxMul;
  const wingDroopL = -16.0 * s * rxMul;
  const wingDroopR = -13.5 * s * rxMul;

  const leftWing = fitHobbySpline(
    [
      { x: dotPos.x + 0.4 * s, y: wingGap },
      { x: dotPos.x - 1.2 * s, y: wingGap + wingSpanL * 0.34 },
      { x: dotPos.x + wingDroopL * 0.48, y: wingGap + wingSpanL * 0.72 },
      { x: dotPos.x + wingDroopL, y: wingGap + wingSpanL },
    ],
    0.96,
    0.88,
  );
  const rightWing = fitHobbySpline(
    [
      { x: dotPos.x + 0.8 * s, y: -wingGap },
      { x: dotPos.x + wingArch, y: -(wingGap + wingSpanR * 0.26) },
      { x: dotPos.x + wingDroopR * 0.62, y: -(wingGap + wingSpanR * 0.66) },
      { x: dotPos.x + wingDroopR, y: -(wingGap + wingSpanR) },
    ],
    0.96,
    0.88,
  );

  // Part B: Large airy concentric-but-eccentric layered loop head (~66mm across at scale=1)
  // Smooth continuous angular progression across all 4 eccentric nested orbits (zero sharp folds!)
  const outerR = 32.5 * s;
  const cx = dotPos.x + 3.8 * s + outerR * 0.94;
  const cy = 2.0 * s;

  const headPts: Vec2[] = [];
  // Short poised neck line emerging after a clear gap ABOVE the dot, gliding straight into the nest
  headPts.push({ x: dotPos.x + 3.6 * s, y: 0.4 * s });
  headPts.push({ x: dotPos.x + 16.0 * s, y: 3.0 * s });

  const totalOrbits = hasParams ? clamp(3.32 * densityMul, 1.2, 6.5) : 3.32;
  const stepsPerOrbit = 8;
  const totalHeadSteps = Math.round(totalOrbits * stepsPerOrbit);
  const phase0 = Math.PI * 0.72 + (rng() - 0.5) * 0.1;
  const eccPhase1 = rng() * Math.PI * 2;
  const eccPhase2 = rng() * Math.PI * 2;

  for (let i = 0; i <= totalHeadSteps; i++) {
    const u = i / totalHeadSteps;
    const a = phase0 + u * totalOrbits * Math.PI * 2;
    // Calmly expands from airy inner orbit (0.44*R) to grand outer egg envelope (1.02*R)
    // with gentle low-frequency eccentric drift so nested ovals stay serene (zero inner S-squish!)
    const radBase = outerR * (0.44 + 0.58 * Math.pow(u, 0.88));
    const ovalRatioX = 0.96 + 0.06 * Math.sin(u * Math.PI * 1.5 + eccPhase1);
    const ovalRatioY = 1.02 + 0.06 * Math.cos(u * Math.PI * 1.3 + eccPhase2);
    const driftFade = Math.sin(u * Math.PI * 0.92);
    const ox = hasParams
      ? Math.cos(u * Math.PI * 1.6 + 0.4) * 4.6 * s * driftFade * wobbleMul
      : Math.cos(u * Math.PI * 1.6 + 0.4) * 4.6 * s * driftFade;
    const oy = hasParams
      ? Math.sin(u * Math.PI * 1.4 - 0.3) * 5.0 * s * driftFade * wobbleMul
      : Math.sin(u * Math.PI * 1.4 - 0.3) * 5.0 * s * driftFade;
    const wobble = hasParams
      ? 1 + (0.032 * Math.sin(a * 2 + eccPhase1) + 0.015 * Math.cos(a * 3)) * wobbleMul
      : 1 + 0.032 * Math.sin(a * 2 + eccPhase1) + 0.015 * Math.cos(a * 3);

    headPts.push({
      x: cx + ox + Math.cos(a) * radBase * ovalRatioX * wobble * rxMul,
      y: cy + oy + Math.sin(a) * radBase * ovalRatioY * wobble * ryMul,
    });
  }

  // Smooth lower-right (-y) teardrop handoff flowing naturally from final orbit tangent into U-cradle
  const exitHub: Vec2 = { x: cx - outerR * 0.44 * rxMul, y: cy - outerR * 0.76 * ryMul };
  headPts.push({ x: exitHub.x + 6.4 * s, y: exitHub.y - 3.6 * s });
  headPts.push({ x: exitHub.x + 4.4 * s, y: exitHub.y + 4.2 * s });
  headPts.push({ x: exitHub.x - 4.0 * s, y: exitHub.y + 2.8 * s });
  headPts.push({ x: exitHub.x - 2.6 * s, y: exitHub.y - 5.8 * s });

  const headChain = fitHobbySpline(headPts, 0.95, 0.9);
  const headExit = exitPortFromSpines([headChain], exitHub, { x: 0.15, y: -1 });

  // Part C: Smooth U-cradle -> 5 CRISP OPEN SELF-CROSSING HELICAL LOOPS rising delicately to top-right!
  const tailStart = headExit.pos;
  const tailTurns =
    hasParams && typeof p.lobeCount === 'number'
      ? clamp(Math.round(p.lobeCount), 2, 10)
      : clamp(Math.round(4 + Math.min(2, input.loopCount * 0.5)), 4, 6);
  const tailClimb = 65 * s * Math.pow(aspect, 0.18);
  const tailPts: Vec2[] = [tailStart];

  // Sweeping graceful U-cradle swinging out to the right (-y) before climbing upward (+x)
  const cradleMid: Vec2 = { x: tailStart.x - 7.2 * s, y: tailStart.y - 16.5 * s };
  const coilBase: Vec2 = { x: tailStart.x + 3.0 * s, y: tailStart.y - 25.5 * s };
  tailPts.push({ x: tailStart.x - 4.2 * s, y: tailStart.y - 7.2 * s });
  tailPts.push(cradleMid);
  tailPts.push({ x: tailStart.x - 3.8 * s, y: tailStart.y - 23.4 * s });
  tailPts.push(coilBase);

  // Guaranteed open self-crossing helical loops with airy wider ovals and clean single top crescent hook
  const ptsPerTurn = 6;
  const totalTailSteps = tailTurns * ptsPerTurn + 1;
  const pitch = tailClimb / Math.max(1, tailTurns);
  const thStart = -Math.PI * 0.4;
  const thSpan = (tailTurns + 0.08) * Math.PI * 2;
  for (let i = 1; i <= totalTailSteps; i++) {
    const u = i / totalTailSteps;
    const th = thStart + u * thSpan;
    const axisX = coilBase.x + u * tailClimb;
    // Graceful comma-curve leaning gently inward (+y) near the top just like 094420956
    const axisY = coilBase.y + Math.pow(u, 1.45) * 15.0 * s - Math.sin(u * Math.PI) * 3.2 * s;
    const rAcross = (10.5 - 2.4 * u) * s * (0.95 + 0.07 * Math.sin(u * 6.5));
    // Strong back-swing along the climb axis guarantees crisp, wide-open circular/oval loops!
    const rAlong = Math.max(rAcross * 0.66, pitch * 0.44);
    const along = -Math.sin(th) * rAlong;
    const across = Math.cos(th) * rAcross;
    tailPts.push({ x: axisX + along, y: axisY + across });
  }
  // Single clean open terminal crescent hook curving gently inward (+y) with zero extra vertical wiggle
  const lastTail = tailPts[tailPts.length - 1];
  tailPts.push({ x: lastTail.x + 2.4 * s, y: lastTail.y + 6.4 * s });

  const tailChain = fitHobbySpline(tailPts, 0.95, 0.88);

  return [
    {
      partId: 'neck-wings',
      spines: showDot ? [dotSpines, leftWing, rightWing] : [leftWing, rightWing],
      exitPort: { pos: { x: dotPos.x + 3.6 * s, y: 0 }, dir: { x: 1, y: 0 } },
      penUpBefore: true,
      obbAlign: 'local-frame',
    },
    {
      partId: 'head',
      spines: [headChain],
      exitPort: headExit,
      penUpBefore: true,
      obbAlign: 'local-frame',
    },
    {
      partId: 'tail',
      spines: [tailChain],
      exitPort: exitPortFromSpines([tailChain], lastTail, { x: 1, y: 0.2 }),
      penUpBefore: false,
      obbAlign: 'pca',
    },
  ];
}

// ============================================================================
// 3. Stelo elastico & baffi (`stelo-baffi`) — 094500852
// ============================================================================

function buildSteloBaffiLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const showDot = hasParams ? (readParamBool(p, 'accentDot') ?? true) : true;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.55, 2.6);

  // Part A: Generous (~1.35×) organic asymmetric scalloped amoeba cloud + lively cursive basal tail anchored at (0,0)
  const rootSpines: CubicBezier[][] = [];
  if (input.reachMm >= 40) {
    const cs = s * 1.35;
    // 1. Lively lower-left cursive looping basal tail weaving seamlessly into the basal cloud
    const tailPts: Vec2[] = [];
    const tailLen = 38 * cs;
    const tailCurv = hasParams ? clamp(Math.round(5 * densityMul), 2, 10) : 5;
    for (let k = 0; k < tailCurv; k++) {
      const u = k / tailCurv;
      const bx = -tailLen * (1 - u) - 6.5 * cs;
      const by = (1 - u) * 14.8 * cs + (rng() - 0.5) * 4.2 * cs;
      const lr = (3.6 + 2.5 * u + 1.6 * rng()) * cs;
      const sgn = k % 2 === 0 ? 1 : -1;
      tailPts.push({ x: bx - lr * 0.54, y: by - sgn * lr * 0.36 });
      tailPts.push({ x: bx + lr * 0.46, y: by + sgn * lr * 0.94 });
      tailPts.push({ x: bx - lr * 0.38, y: by + sgn * lr * 1.08 });
      tailPts.push({ x: bx + lr * 0.78, y: by - sgn * lr * 0.18 });
    }
    tailPts.push({ x: -7.5 * cs, y: 2.6 * cs });
    rootSpines.push(fitHobbySpline(tailPts, 0.94, 0.88));

    // 2. Sculpted irregular scalloped coral/amoeba cloud (094500852 bottom-left — deep organic lobes + outer enveloping arc!)
    const cloudCx = -5.2 * cs;
    const cloudCy = 6.0 * cs;
    // Deep asymmetric scalloped bays & rounded organic fingers (zero starfish symmetry!)
    const baseLobeDefs: Array<{ a: number; rIn: number; rOut: number; span: number }> = [
      { a: -0.92, rIn: 4.4, rOut: 15.6, span: 0.62 },
      { a: -0.08, rIn: 6.4, rOut: 16.8, span: 0.52 },
      { a: 0.68, rIn: 4.2, rOut: 18.8, span: 0.66 },
      { a: 1.56, rIn: 5.8, rOut: 17.4, span: 0.58 },
      { a: 2.38, rIn: 3.9, rOut: 15.8, span: 0.56 },
      { a: 3.14, rIn: 5.6, rOut: 13.6, span: 0.48 },
      { a: 3.94, rIn: 4.5, rOut: 15.2, span: 0.58 },
    ];
    const lobeDefs =
      hasParams && typeof p.lobeCount === 'number'
        ? (() => {
            const nLobes = clamp(Math.round(p.lobeCount), 2, 10);
            const stepA = (Math.PI * 2) / nLobes;
            return Array.from({ length: nLobes }, (_, idx) => {
              const tmpl = baseLobeDefs[idx % baseLobeDefs.length];
              return {
                a: -0.92 + idx * stepA,
                rIn: tmpl.rIn,
                rOut: tmpl.rOut,
                span: clamp(stepA * 0.64, 0.36, 0.9),
              };
            });
          })()
        : baseLobeDefs;
    const cloudPts: Vec2[] = [];
    const rotOff = hasParams ? (rng() - 0.5) * 0.28 * wobbleMul : (rng() - 0.5) * 0.28;
    for (let k = 0; k < lobeDefs.length; k++) {
      const ld = lobeDefs[k];
      const aMid = hasParams
        ? ld.a + rotOff + (rng() - 0.5) * 0.12 * wobbleMul
        : ld.a + rotOff + (rng() - 0.5) * 0.12;
      const rV = ld.rIn * cs * (0.86 + 0.24 * rng());
      const rP = ld.rOut * cs * (0.9 + 0.2 * rng());
      cloudPts.push({
        x: cloudCx + Math.cos(aMid - ld.span * 0.66) * rV,
        y: cloudCy + Math.sin(aMid - ld.span * 0.66) * rV,
      });
      cloudPts.push({
        x: cloudCx + Math.cos(aMid - ld.span * 0.22) * rP,
        y: cloudCy + Math.sin(aMid - ld.span * 0.22) * rP,
      });
      cloudPts.push({
        x: cloudCx + Math.cos(aMid + ld.span * 0.26) * rP * 0.94,
        y: cloudCy + Math.sin(aMid + ld.span * 0.26) * rP * 0.94,
      });
    }
    // Sweeping outer cradling loop wrapping gracefully around the cloud edge into anchor (0, 0)
    cloudPts.push({ x: cloudCx + 16.4 * cs, y: cloudCy + 11.2 * cs });
    cloudPts.push({ x: cloudCx + 19.0 * cs, y: cloudCy - 5.8 * cs });
    cloudPts.push({ x: cloudCx + 8.8 * cs, y: cloudCy - 15.2 * cs });
    cloudPts.push({ x: 0, y: 0 });
    rootSpines.push(fitHobbySpline(cloudPts, 0.94, 0.88));
  }

  // Part B: Rigid head — crisp finishing stem neck + clear micro-gap + tiny dot + 3 razor-crisp whiskers!
  const headSpines: CubicBezier[][] = [];

  const neckTip = fitHobbySpline(
    [
      { x: 0, y: 0 },
      { x: 1.9 * s, y: 0.35 * s * (rng() < 0.5 ? 1 : -1) },
      { x: 3.6 * s, y: 0 },
    ],
    1.0,
    0.9,
  );
  headSpines.push(neckTip);

  const dotCenter: Vec2 = { x: 7.4 * s, y: 0 };
  if (showDot) {
    headSpines.push(makeDotLoop(dotCenter, 0.55 * s));
  }

  const whiskerCount =
    hasParams && typeof p.whiskerCount === 'number'
      ? clamp(Math.round(p.whiskerCount), 0, 16)
      : input.loopCount >= 6
        ? 4
        : 3;
  // Asymmetric fan matching 094500852: steep upper whisker, crisp mid ray, flatter near-horizontal right whisker
  let baseAngles: number[];
  if (!hasParams) {
    baseAngles = whiskerCount === 3 ? [0.34, -0.22, -0.78] : [0.44, 0.04, -0.34, -0.78];
  } else if (whiskerCount === 0) {
    baseAngles = [];
  } else if (whiskerCount === 1) {
    baseAngles = [0];
  } else if (whiskerCount === 3) {
    baseAngles = [0.34, -0.22, -0.78];
  } else if (whiskerCount === 4) {
    baseAngles = [0.44, 0.04, -0.34, -0.78];
  } else {
    const spanLo = whiskerCount <= 7 ? -0.92 : -Math.PI * 0.85;
    const spanHi = whiskerCount <= 7 ? 0.62 : Math.PI * 0.85;
    baseAngles = Array.from(
      { length: whiskerCount },
      (_, idx) => spanHi - (idx / (whiskerCount - 1)) * (spanHi - spanLo),
    );
  }
  const baseLen = hasParams
    ? 25.0 * s * Math.pow(aspect, 0.25) * clamp(0.7 + 0.3 * densityMul, 0.55, 1.45)
    : 25.0 * s * Math.pow(aspect, 0.25);

  for (let i = 0; i < whiskerCount; i++) {
    const angle = hasParams
      ? baseAngles[i] + (rng() - 0.5) * 0.05 * wobbleMul
      : baseAngles[i] + (rng() - 0.5) * 0.05;
    const lenMul = i === 1 ? 0.86 + 0.08 * rng() : i === whiskerCount - 1 ? 1.08 + 0.08 * rng() : 0.98 + 0.12 * rng();
    const wLen = baseLen * lenMul;
    const gap = (3.6 + 0.5 * rng()) * s;
    const bow = hasParams
      ? (rng() - 0.5) * 0.75 * s * (0.2 + 0.8 * wobbleMul)
      : (rng() - 0.5) * 0.75 * s;

    const dir = { x: Math.cos(angle), y: Math.sin(angle) };
    const nrm = { x: -dir.y, y: dir.x };
    const p0 = addVec(dotCenter, scaleVec(dir, gap));
    const p3 = addVec(p0, scaleVec(dir, wLen));
    const p1 = addVec(p0, addVec(scaleVec(dir, wLen * 0.34), scaleVec(nrm, bow * 0.7)));
    const p2 = addVec(p0, addVec(scaleVec(dir, wLen * 0.68), scaleVec(nrm, bow * 0.5)));
    headSpines.push([{ p0, p1, p2, p3 }]);
  }

  return [
    {
      partId: 'anchor-root',
      spines: rootSpines,
      exitPort: { pos: { x: 0, y: 0 }, dir: { x: 1, y: 0 } },
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
    {
      partId: 'head',
      spines: headSpines,
      exitPort: { pos: { x: dotCenter.x + baseLen, y: 0 }, dir: { x: 1, y: 0 } },
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 4. Lobi impilati (`lobi-impilati`) — 094415976 C (Sculpted Bilobed Hearts)
// ============================================================================

function buildLobiImpilatiLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.5, 2.6);
  const tiers =
    hasParams && typeof p.lobeCount === 'number'
      ? clamp(Math.round(p.lobeCount), 2, 8)
      : clamp(Math.round(input.loopCount), 2, 4);

  const xScale = Math.pow(aspect, 0.25);
  const yScale = Math.pow(aspect, -0.25);
  const pts: Vec2[] = [];

  // Smooth G1 entry from the sweeping lower elastic-arch stem at (0, 0) along +x
  pts.push({ x: 0, y: 0 });
  pts.push({ x: 5.5 * s * xScale, y: -1.8 * s * yScale });

  // Appends a TRUE full double-lobed sculpted heart/butterfly head (two full rounded loops meeting at a crisp central heart cleft!)
  const appendBilobedHeart = (
    cx: number,
    cy: number,
    lobeRx: number,
    lobeRyRight: number,
    lobeRyLeft: number,
    withInnerEcho: boolean,
    tiltShift: number,
  ) => {
    const rx = lobeRx * xScale;
    const ryR = lobeRyRight * yScale; // -y (right) lobe
    const ryL = lobeRyLeft * yScale; // +y (left) lobe

    if (withInnerEcho) {
      // Base hero heart (094415976 center): HUGE sweeping outer heart + nestled inner rounded heart loop!
      // Sweeps wide out to -y (right), arches generously over top-right crown, dips into sculpted central cleft,
      // blooms into full rounded +y (left) lobe, wraps around bottom cradle, and echoes gracefully inside!
      pts.push({ x: cx - rx * 0.58, y: cy - ryR * 0.78 });
      pts.push({ x: cx + rx * 0.16, y: cy - ryR * 1.12 });
      pts.push({ x: cx + rx * 0.94, y: cy - ryR * 0.76 });
      pts.push({ x: cx + rx * 0.88, y: cy - ryR * 0.14 });
      // Crisp central heart cleft
      pts.push({ x: cx + rx * 0.22, y: cy + ryL * 0.04 });
      // Full rounded left (+y) lobe
      pts.push({ x: cx + rx * 0.72, y: cy + ryL * 0.56 });
      pts.push({ x: cx + rx * 0.34, y: cy + ryL * 1.08 });
      pts.push({ x: cx - rx * 0.46, y: cy + ryL * 0.86 });
      // Lower sweeping cradle curving into the nested inner rounded heart echo
      pts.push({ x: cx - rx * 0.95, y: cy + ryL * 0.08 });
      pts.push({ x: cx - rx * 0.62, y: cy - ryR * 0.62 });
      pts.push({ x: cx + rx * 0.18, y: cy - ryR * 0.66 });
      pts.push({ x: cx + rx * 0.56, y: cy - ryR * 0.18 });
      pts.push({ x: cx + rx * 0.34, y: cy + ryL * 0.42 });
      pts.push({ x: cx - rx * 0.18, y: cy + ryL * 0.58 });
    } else {
      // Plump, generous twin rounded heart/butterfly lobes with a relaxed inner waist (094415976 mid & top crowns!):
      pts.push({ x: cx + rx * 0.06, y: cy + ryL * 0.06 });
      // 1. Full plump Left (+y) rounded heart lobe
      pts.push({ x: cx + rx * 0.86 - tiltShift * 0.45, y: cy + ryL * 0.52 });
      pts.push({ x: cx + rx * 0.62 - tiltShift * 0.45, y: cy + ryL * 1.16 });
      pts.push({ x: cx - rx * 0.28 - tiltShift * 0.35, y: cy + ryL * 1.12 });
      pts.push({ x: cx - rx * 0.54, y: cy + ryL * 0.48 });
      // Soft relaxed bottom-center seam crossing into the right lobe
      pts.push({ x: cx - rx * 0.36, y: cy - ryR * 0.08 });
      // 2. Full plump Right (-y) rounded heart lobe
      pts.push({ x: cx - rx * 0.52 + tiltShift, y: cy - ryR * 0.78 });
      pts.push({ x: cx + rx * 0.22 + tiltShift, y: cy - ryR * 1.18 });
      pts.push({ x: cx + rx * 0.94 + tiltShift, y: cy - ryR * 0.82 });
      pts.push({ x: cx + rx * 0.78, y: cy - ryR * 0.22 });
      // Return smoothly to central cleft to launch up the next slender stem
      pts.push({ x: cx + rx * 0.1, y: cy + ryL * 0.04 });
    }
  };

  let cursorX = 25.5 * s;
  let cursorY = hasParams ? (rng() - 0.5) * 1.4 * s * wobbleMul : (rng() - 0.5) * 1.4 * s;

  const scaleTable: number[] =
    tiers === 2
      ? [0.92, 0.66]
      : tiers === 3
        ? [1.04, 0.78, 0.58]
        : tiers === 4
          ? [0.96, 0.78, 0.6, 0.46]
          : Array.from({ length: tiers }, (_, k) =>
              clamp(0.96 - 0.54 * (k / Math.max(1, tiers - 1)), 0.36, 1.04),
            );
  const stemStepTable: number[] =
    tiers === 2
      ? [34 * s]
      : tiers === 3
        ? [35 * s, 29 * s]
        : tiers === 4
          ? [28 * s, 25 * s, 22 * s]
          : Array.from(
              { length: tiers - 1 },
              (_, k) => (27 - 9 * (k / Math.max(1, tiers - 2))) * s,
            );
  const plumpMul = hasParams ? clamp(0.75 + 0.25 * densityMul, 0.55, 1.4) : 1;

  for (let k = 0; k < tiers; k++) {
    const ts = hasParams
      ? scaleTable[k] * (1 + (rng() - 0.5) * 0.08 * wobbleMul) * plumpMul
      : scaleTable[k] * (0.96 + 0.08 * rng());
    const lobeRx = 18.4 * s * ts;
    const lobeRyR = (22.4 + (k === 1 ? 3.4 : 0)) * s * ts;
    const lobeRyL = (19.6 + (k === 2 ? 2.2 : 0)) * s * ts;
    const tiltShift = (k === 2 ? 2.2 : k === 1 ? -1.4 : 0) * s * ts;

    appendBilobedHeart(cursorX, cursorY, lobeRx, lobeRyR, lobeRyL, k === 0, tiltShift);

    if (k < tiers - 1) {
      const gap = stemStepTable[k];
      const nextY = hasParams
        ? cursorY + (k === 0 ? 5.2 : 7.8) * s * yScale + (rng() - 0.5) * 1.8 * s * wobbleMul
        : cursorY + (k === 0 ? 5.2 : 7.8) * s * yScale + (rng() - 0.5) * 1.8 * s;
      // Sleek slender curved connecting stem gliding cleanly from center seam to next bilobed head
      pts.push({
        x: cursorX + lobeRx * 0.42 * xScale + gap * 0.36 * xScale,
        y: cursorY + (nextY - cursorY) * 0.42 + (k === 0 ? 1.6 : -1.8) * s,
      });
      pts.push({
        x: cursorX + lobeRx * 0.54 * xScale + gap * 0.76 * xScale,
        y: cursorY + (nextY - cursorY) * 0.82,
      });
      cursorX += lobeRx * 0.62 + gap + 18.4 * s * scaleTable[k + 1] * 0.48;
      cursorY = nextY;
    }
  }

  const tipX = cursorX + 12 * s * scaleTable[tiers - 1] * xScale;
  const chain = fitHobbySpline(pts, 0.94, 0.9);
  return [
    {
      partId: 'head',
      spines: [chain],
      exitPort: { pos: { x: tipX, y: cursorY }, dir: { x: 1, y: 0 } },
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 5. Colonna a elica (`colonna-elica`) — 094415976 R (Expressive Eccentric Cloud)
// ============================================================================

function buildColonnaElicaLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.55, 2.2);
  // Generous ~54–60mm airy multi-layered eccentric oval cloud/tangle at scale=1
  const outerR = 26.8 * s;
  const cx = outerR * 1.02;
  const cy = 0;
  const rxMul = Math.pow(aspect, 0.25);
  const ryMul = Math.pow(aspect, -0.25);

  const pts: Vec2[] = [];
  pts.push({ x: 0, y: 0 });
  pts.push({ x: cx * 0.36, y: 2.6 * s });

  // Phase 1: 4 big airy eccentric tilted overlapping ovals building the broad open cloud silhouette
  const baseBigOvals: Array<{
    ox: number;
    oy: number;
    rx: number;
    ry: number;
    tilt: number;
    start: number;
  }> = [
    { ox: -2.8 * s, oy: 6.2 * s, rx: 19.8 * s, ry: 15.6 * s, tilt: 0.3, start: -Math.PI * 0.82 },
    { ox: 5.2 * s, oy: 8.8 * s, rx: 22.0 * s, ry: 16.2 * s, tilt: -0.24, start: -Math.PI * 0.55 },
    { ox: 5.4 * s, oy: -2.8 * s, rx: 19.0 * s, ry: 16.4 * s, tilt: 0.42, start: -Math.PI * 0.28 },
    { ox: -3.2 * s, oy: -4.2 * s, rx: 17.8 * s, ry: 14.4 * s, tilt: -0.36, start: Math.PI * 0.12 },
  ];
  const ovalCount =
    hasParams && typeof p.lobeCount === 'number' ? clamp(Math.round(p.lobeCount), 2, 10) : baseBigOvals.length;
  const radiusDensityMul = hasParams ? clamp(0.8 + 0.2 * densityMul, 0.65, 1.3) : 1;

  for (let i = 0; i < ovalCount; i++) {
    const ov = baseBigOvals[i % baseBigOvals.length];
    const extraPhase = i >= baseBigOvals.length ? (i - baseBigOvals.length + 1) * 0.72 : 0;
    const tilt = hasParams
      ? ov.tilt + extraPhase * 0.35 + (rng() - 0.5) * 0.2 * wobbleMul
      : ov.tilt + (rng() - 0.5) * 0.2;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const rx = hasParams
      ? ov.rx * (0.92 + 0.16 * rng()) * rxMul * radiusDensityMul
      : ov.rx * (0.92 + 0.16 * rng()) * rxMul;
    const ry = hasParams
      ? ov.ry * (0.92 + 0.16 * rng()) * ryMul * radiusDensityMul
      : ov.ry * (0.92 + 0.16 * rng()) * ryMul;
    const ox = hasParams ? ov.ox + (rng() - 0.5) * 3.0 * s * wobbleMul : ov.ox + (rng() - 0.5) * 3.0 * s;
    const oy = hasParams ? ov.oy + (rng() - 0.5) * 3.0 * s * wobbleMul : ov.oy + (rng() - 0.5) * 3.0 * s;
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const a = ov.start + extraPhase + (k / steps) * Math.PI * 1.9;
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      pts.push({
        x: cx + ox + lx * ct - ly * st,
        y: cy + oy + lx * st + ly * ct,
      });
    }
  }

  // Phase 2: 3 airy medium cascading loops stepping openly down the outer-right (-y) flank (never knotted!)
  const curlCount = hasParams ? clamp(Math.round(3 * densityMul), 1, 7) : 3;
  for (let c = 0; c < curlCount; c++) {
    const frac = c / Math.max(1, curlCount - 1);
    const ox = hasParams
      ? (15.5 - frac * 27.0 + (rng() - 0.5) * 2.2 * wobbleMul) * s
      : (15.5 - frac * 27.0 + (rng() - 0.5) * 2.2) * s;
    const oy = hasParams
      ? (-15.5 - Math.sin(frac * Math.PI) * 5.8 + (rng() - 0.5) * 2.0 * wobbleMul) * s
      : (-15.5 - Math.sin(frac * Math.PI) * 5.8 + (rng() - 0.5) * 2.0) * s;
    const rx = (10.2 + 2.4 * rng()) * s * rxMul;
    const ry = (8.8 + 2.2 * rng()) * s * ryMul;
    const tilt = hasParams ? (rng() - 0.5) * 0.65 * wobbleMul : (rng() - 0.5) * 0.65;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const steps = 5;
    for (let k = 0; k < steps; k++) {
      const a = c * 1.15 + (k / steps) * Math.PI * 1.84;
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      pts.push({
        x: cx + ox + lx * ct - ly * st,
        y: cy + oy + lx * st + ly * ct,
      });
    }
  }

  const chain = fitHobbySpline(pts, 0.95, 0.9);
  return [
    {
      partId: 'crown',
      spines: [chain],
      exitPort: exitPortFromSpines([chain], { x: cx + outerR, y: cy }),
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 6. Anello / Ovoide (`anello-gradiente`) — 094452905
// ============================================================================

function buildAnelloGradienteLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.4, 4.0);
  // Generous hand-drawn coral oval scale: big ~26–32mm circles at scale=1.65 -> slim ~22×6mm ovals at scale=0.65, aspect=3.4
  const baseR = 7.8 * s;

  const rx = baseR * Math.pow(aspect, 0.55);
  const ry = baseR / Math.pow(aspect, 0.55);
  const cx = input.reachMm > 1 ? rx : 0;
  const cy = 0;

  // Authentic hand-closure slight overlap (1.14..1.28 turns) or double-loop when loopCount >= 2
  const rawTurns =
    input.loopCount >= 2
      ? 1.55 + Math.min(0.6, (input.loopCount - 2) * 0.25)
      : 1.14 + 0.14 * rng();
  const turns = hasParams ? clamp(rawTurns * densityMul, 0.9, 4.0) : rawTurns;
  const lobeHarmonic = hasParams && typeof p.lobeCount === 'number' ? clamp(Math.round(p.lobeCount), 2, 10) : 0;
  const steps = Math.max(10, Math.round(turns * (hasParams && lobeHarmonic >= 5 ? 14 : 10)));
  const startAngle = Math.PI * 0.85 + (rng() - 0.5) * 0.8;
  const wobblePhase = rng() * Math.PI * 2;
  const wobbleAmp = hasParams ? (0.042 + 0.032 * rng()) * wobbleMul : 0.042 + 0.032 * rng();
  const eggAsym = hasParams ? (rng() - 0.5) * 0.12 * wobbleMul : (rng() - 0.5) * 0.12;
  const spiralDrift = (rng() - 0.5) * 0.075;

  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = startAngle + u * turns * Math.PI * 2;
    const radScale = hasParams
      ? 1 +
        eggAsym * Math.cos(a) +
        wobbleAmp * Math.sin(a * 2 + wobblePhase) +
        0.022 * wobbleMul * Math.cos(a * 3 - wobblePhase) +
        (lobeHarmonic >= 3 ? 0.042 * (0.35 + 0.65 * wobbleMul) * Math.sin(a * lobeHarmonic + wobblePhase) : 0) +
        spiralDrift * (u - 0.5)
      : 1 +
        eggAsym * Math.cos(a) +
        wobbleAmp * Math.sin(a * 2 + wobblePhase) +
        0.022 * Math.cos(a * 3 - wobblePhase) +
        spiralDrift * (u - 0.5);
    pts.push({
      x: cx + Math.cos(a) * rx * radScale,
      y: cy + Math.sin(a) * ry * radScale,
    });
  }

  const chain = fitHobbySpline(pts, 0.96, 0.94);
  return [
    {
      partId: 'head',
      spines: [chain],
      exitPort: { pos: { x: cx + rx, y: 0 }, dir: { x: 1, y: 0 } },
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 7. Anemone a viticci (`anemone-viticci`) — corone.ts
// ============================================================================

function buildAnemoneViticciLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const showDot = hasParams ? (readParamBool(p, 'accentDot') ?? true) : true;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.55, 2.2);
  let tendrilCount = clamp(Math.round(10 + input.loopCount * 1.5), 10, 16);
  if (hasParams) {
    if (typeof p.whiskerCount === 'number' && p.whiskerCount > 0) {
      tendrilCount = clamp(Math.round(p.whiskerCount), 2, 16);
    } else if (typeof p.lobeCount === 'number') {
      tendrilCount = clamp(Math.round(p.lobeCount * 2), 4, 16);
    }
  }

  const baseReach = 18.0 * s;
  const cx = input.reachMm > 2 ? baseReach * 0.9 : 0;
  const cy = 0;
  const spines: CubicBezier[][] = [];

  if (showDot) {
    spines.push(makeDotLoop({ x: cx, y: cy }, 0.65 * s));
  }

  const rxMul = Math.pow(aspect, 0.25);
  const ryMul = Math.pow(aspect, -0.25);
  const phase0 = rng() * Math.PI * 2;
  const globalSwirl = rng() < 0.78 ? 1 : -1;

  for (let i = 0; i < tendrilCount; i++) {
    const ang = hasParams
      ? phase0 + (i / tendrilCount) * Math.PI * 2 + (rng() - 0.5) * 0.14 * wobbleMul
      : phase0 + (i / tendrilCount) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const nx = -dy;
    const ny = dx;
    const gap = (2.8 + 0.85 * rng()) * s;
    const len = hasParams
      ? baseReach * (0.72 + 0.4 * rng()) * clamp(0.75 + 0.25 * densityMul, 0.55, 1.45)
      : baseReach * (0.72 + 0.4 * rng());
    const amp = hasParams
      ? (2.0 + 1.5 * rng()) * s * (0.35 + 0.65 * wobbleMul)
      : (2.0 + 1.5 * rng()) * s;
    const swirl = rng() < 0.8 ? globalSwirl : -globalSwirl;
    const hasCurl = rng() < (hasParams ? clamp(0.22 * densityMul, 0.05, 0.85) : 0.22);

    const ptAt = (along: number, across: number): Vec2 => ({
      x: cx + (dx * along + nx * across) * rxMul,
      y: cy + (dy * along + ny * across) * ryMul,
    });

    const p0 = ptAt(gap, 0);
    const pMid = ptAt(gap + len * 0.52, amp * 0.35 * swirl);
    const pEnd = ptAt(gap + len, (amp * 0.55 + 2.0 * s) * swirl);

    const h1a = ptAt(gap + len * 0.2, amp * 1.15 * swirl);
    const h1b = ptAt(gap + len * 0.36, -amp * 0.55 * swirl);
    const h2a: Vec2 = { x: 2 * pMid.x - h1b.x, y: 2 * pMid.y - h1b.y };
    const h2b = ptAt(gap + len * 0.82, (amp * 1.25 + 1.0 * s) * swirl);

    const chain: CubicBezier[] = [
      { p0, p1: h1a, p2: h1b, p3: pMid },
      { p0: pMid, p1: h2a, p2: h2b, p3: pEnd },
    ];

    if (hasCurl) {
      const curlR = 2.4 * s;
      const c1: Vec2 = {
        x: pEnd.x + (pEnd.x - h2b.x) * 0.55,
        y: pEnd.y + (pEnd.y - h2b.y) * 0.55,
      };
      const cEnd = ptAt(gap + len - curlR * 0.45, (amp * 0.55 + 2.0 * s + curlR * 1.15) * swirl);
      const c2 = ptAt(gap + len + curlR * 0.45, (amp * 0.55 + 2.0 * s + curlR * 1.45) * swirl);
      chain.push({ p0: pEnd, p1: c1, p2: c2, p3: cEnd });
    }

    spines.push(chain);
  }

  return [
    {
      partId: 'head',
      spines,
      exitPort: { pos: { x: cx + baseReach, y: cy }, dir: { x: 1, y: 0 } },
      penUpBefore: true,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// 8. Nastro continuo (`nastro-continuo`) — 094444151 · 094448525
// ============================================================================

function buildNastroContinuoLocalParts(input: ArchetypeBuildInput): LocalPartGeometry[] {
  const rng = mulberry32(input.seed);
  const p = input.params;
  const hasParams = p !== undefined;
  const pScale = hasParams ? readParamNum(p, 'scale', 1, 0.25, 3.0) : 1;
  const wobbleMul = hasParams ? readParamNum(p, 'wobble', 0.5, 0, 1) * 2 : 1;
  const densityMul = hasParams ? readParamNum(p, 'crownDensity', 1, 0.3, 2.0) : 1;
  const s = Math.max(0.25, hasParams ? input.scale * pScale : input.scale);
  const aspect = clamp(input.aspectRatio, 0.55, 2.5);
  const loopCount = hasParams
    ? clamp(
        Math.round(
          (typeof p.lobeCount === 'number' ? p.lobeCount : input.loopCount) *
            clamp(0.55 + 0.45 * densityMul, 0.4, 1.8),
        ),
        1,
        10,
      )
    : clamp(Math.round(input.loopCount), 1, 5);

  // Silky spacious open cursive oval loops (094444151 / 094448525) — wide varied scales & airy 1.6–2.4× stride sweeps!
  const stride = 16.0 * s * Math.pow(aspect, 0.24);
  const lobeH = 18.8 * s * Math.pow(aspect, -0.24);
  const side0 = rng() < 0.5 ? 1 : -1;

  // Asymmetric musical size cadence so consecutive loops NEVER read like stamped mirror twins
  const cadenceH = [1.28, 0.72, 1.38, 0.64, 1.16];
  const cadenceW = [1.18, 0.78, 1.32, 0.68, 1.12];
  const cadenceOffset = Math.floor(rng() * cadenceH.length);

  const pts: Vec2[] = [];
  pts.push({ x: 0, y: 0 });
  pts.push({ x: stride * (0.48 + 0.18 * rng()), y: -side0 * lobeH * (0.14 + 0.12 * rng()) });

  let cursorX = stride * (0.95 + 0.25 * rng());
  let cursorY = 0;
  let lastSign = side0;

  for (let k = 0; k < loopCount; k++) {
    // Mostly alternate sides with occasional organic same-side reprise on longer ribbons
    const flip = k === 0 || rng() < 0.78;
    const sgn = k === 0 ? side0 : flip ? -lastSign : lastSign;
    lastSign = sgn;

    const cIdx = (k + cadenceOffset) % cadenceH.length;
    const hMul = clamp(cadenceH[cIdx] * (0.76 + 0.44 * rng()), 0.55, 1.45);
    const wMul = clamp(cadenceW[cIdx] * (0.76 + 0.44 * rng()), 0.55, 1.45);
    const h = lobeH * hMul;
    const w = stride * wMul;
    const leanX = hasParams ? (rng() - 0.5) * w * 0.36 * wobbleMul : (rng() - 0.5) * w * 0.36;

    // Wide-open irregular calligraphic oval loop with generous breathing interior
    pts.push({ x: cursorX + w * 0.44 + leanX * 0.4, y: cursorY + sgn * h * 0.46 });
    pts.push({ x: cursorX + w * 0.28 + leanX, y: cursorY + sgn * h * 1.12 });
    pts.push({ x: cursorX - w * 0.38 + leanX * 0.5, y: cursorY + sgn * h * 0.96 });
    pts.push({ x: cursorX - w * 0.42, y: cursorY + sgn * h * 0.16 });
    pts.push({ x: cursorX + w * 0.58, y: cursorY - sgn * h * 0.24 });

    // Generous 1.6–2.4× stride airy sweeping arc between consecutive loops (kills stamped 'o—o' worms!)
    const sweepStep = stride * (1.6 + 0.8 * rng());
    const driftY = hasParams
      ? (rng() - 0.5) * lobeH * 0.55 * wobbleMul
      : (rng() - 0.5) * lobeH * 0.55;
    if (k < loopCount - 1) {
      const midSweepX = cursorX + w * 0.58 + (sweepStep - w * 0.58) * 0.52;
      const archY = cursorY + driftY * 0.5 - sgn * lobeH * (0.28 + 0.22 * rng());
      pts.push({ x: midSweepX, y: archY });
    }
    cursorX += sweepStep;
    cursorY = clamp(cursorY + driftY, -lobeH * 1.15, lobeH * 1.15);
  }

  // Long serene trailing sweep gliding cleanly out into open paper
  const exitSign = -lastSign;
  pts.push({ x: cursorX + stride * (0.55 + 0.25 * rng()), y: cursorY + exitSign * lobeH * 0.34 });
  pts.push({ x: cursorX + stride * (1.05 + 0.3 * rng()), y: cursorY * 0.55 });

  // Graceful progressive calligraphic arc so ribbons curve organically across the sheet
  const bowAngle = hasParams ? (rng() - 0.5) * 0.62 * wobbleMul : (rng() - 0.5) * 0.62;
  const normLen = Math.max(1, cursorX);
  const bowedPts = pts.map((pt) => rotVec(pt, bowAngle * (pt.x / normLen)));

  const chain = fitHobbySpline(bowedPts, 0.94, 0.9);
  return [
    {
      partId: 'head',
      spines: [chain],
      exitPort: exitPortFromSpines([chain], bowedPts[bowedPts.length - 1]),
      penUpBefore: false,
      obbAlign: 'local-frame',
    },
  ];
}

// ============================================================================
// Shared Part Blueprint Builders
// ============================================================================

function makeSoftConnectorPart(
  style: NonNullable<PartBlueprint['defaultRigidity']['connectorStyle']>,
  slackFactor: number,
  continuity: PartBlueprint['continuity'] = 'G1',
): PartBlueprint {
  return {
    id: 'stem',
    label: 'Connettore morbido',
    role: 'connector',
    defaultRigidity: {
      rigidity: 'soft',
      flexibility: 0.9,
      overlapRule: 'allow',
      maxOverlaps: 99,
      boundsKind: 'none',
      paddingMm: 0,
      freedomMode: 'elastic-connector',
      connectorStyle: style,
      slackFactor,
      rotationCompliance: 1.0,
    },
    continuity,
  };
}

// ============================================================================
// Built-In Archetype Definitions (8 Generic Calligraphic Archetypes)
// ============================================================================

export const BUILTIN_ARCHETYPES: Record<BuiltinArchetypeId, ElementArchetype> = {
  'rosetta-stelo': {
    id: 'rosetta-stelo',
    label: 'Rosetta su stelo',
    shortLabel: 'Rosetta',
    description: 'Generosa rosetta organica asimmetrica a 5 petali sovrapposti su stelo morbido a loop (094415976).',
    iconSvgPath:
      'M12 22 C10 17 14 14 12 10 C7 10 6 4 12 5 C18 4 17 10 12 10 C15 13 20 10 18 6 C14 2 10 2 6 6 C4 10 9 13 12 10',
    defaultReachMm: 82,
    defaultLoopCount: 1,
    defaultAspectRatio: 1.0,
    parts: [
      makeSoftConnectorPart('looping-stem', 1.35, 'G1'),
      {
        id: 'head',
        label: 'Corpo rosetta',
        role: 'body',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.15,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'circle',
          paddingMm: 2.0,
          freedomMode: 'free-head',
          rotationCompliance: 0.45,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildRosettaLocalParts,
  },

  'gomitolo-spirale': {
    id: 'gomitolo-spirale',
    label: 'Gomitolo concentrico',
    shortLabel: 'Gomitolo',
    description: 'Grande gomitolo eccentrico arioso con puntino, ali ad arco, stelo a 2 loop e coda elicoidale (094420956).',
    iconSvgPath:
      'M8 22 C6 18 11 16 9 14 C12 14 12 11 12 9 C12 6 15 6 15 9 C15 12 9 12 9 8 C9 4 17 4 17 9 C17 14 19 6 22 3',
    defaultReachMm: 118,
    defaultLoopCount: 2,
    defaultAspectRatio: 1.0,
    parts: [
      makeSoftConnectorPart('looping-stem', 1.48, 'G1'),
      {
        id: 'neck-wings',
        label: 'Puntino e ali',
        role: 'accent',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.1,
          overlapRule: 'allow',
          maxOverlaps: 2,
          boundsKind: 'none',
          paddingMm: 1.0,
          freedomMode: 'free-head',
          rotationCompliance: 0.35,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G0',
      },
      {
        id: 'head',
        label: 'Gomitolo rigido',
        role: 'body',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.1,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'circle',
          paddingMm: 2.2,
          freedomMode: 'free-head',
          rotationCompliance: 0.35,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
      {
        id: 'tail',
        label: 'Coda elicoidale',
        role: 'tail',
        defaultRigidity: {
          rigidity: 'semi',
          flexibility: 0.45,
          overlapRule: 'limit',
          maxOverlaps: 1,
          boundsKind: 'capsule',
          paddingMm: 1.4,
          freedomMode: 'free-head',
          rotationCompliance: 0.5,
        },
        attachTo: { partId: 'head', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildGomitoloLocalParts,
  },

  'stelo-baffi': {
    id: 'stelo-baffi',
    label: 'Stelo elastico & baffi',
    shortLabel: 'Stelo & Baffi',
    description: 'Nube lobata basale, stelo morbido a 4 loop asimmetrici, puntino con stacco e 3 baffi nitidi (094500852).',
    iconSvgPath:
      'M4 21 C7 17 5 13 9 14 C12 15 9 18 11 13 C13 9 16 10 15 8 M17 7 A1 1 0 1 0 17 6.9 M18 5 L22 2 M19 7 L23 7 M18 9 L22 11',
    defaultReachMm: 150,
    defaultLoopCount: 4,
    defaultAspectRatio: 1.05,
    parts: [
      {
        id: 'anchor-root',
        label: 'Base lobata',
        role: 'anchor-root',
        defaultRigidity: {
          rigidity: 'semi',
          flexibility: 0.35,
          overlapRule: 'allow',
          maxOverlaps: 4,
          boundsKind: 'circle',
          paddingMm: 1.0,
          freedomMode: 'anchored',
          rotationCompliance: 0,
        },
        continuity: 'G1',
      },
      makeSoftConnectorPart('looping-stem', 1.6, 'G1'),
      {
        id: 'head',
        label: 'Puntino e baffi',
        role: 'body',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.1,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'obb',
          paddingMm: 2.0,
          freedomMode: 'free-head',
          rotationCompliance: 0.55,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildSteloBaffiLocalParts,
  },

  'lobi-impilati': {
    id: 'lobi-impilati',
    label: 'Lobi impilati',
    shortLabel: 'Lobi',
    description: 'Cuori bilobati scolpiti collegati da steli sottili su grande arco elastico (094415976).',
    iconSvgPath:
      'M12 22 C10 18 11 15 12 13 C7 13 7 9 12 10 C17 11 17 7 12 7 C8 7 8 4 12 3 C16 4 16 7 12 7',
    defaultReachMm: 94,
    defaultLoopCount: 3,
    defaultAspectRatio: 1.0,
    parts: [
      makeSoftConnectorPart('elastic-arch', 1.32, 'G1'),
      {
        id: 'head',
        label: 'Lobi impilati',
        role: 'body',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.18,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'capsule',
          paddingMm: 2.0,
          freedomMode: 'free-head',
          rotationCompliance: 0.45,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildLobiImpilatiLocalParts,
  },

  'colonna-elica': {
    id: 'colonna-elica',
    label: 'Colonna a elica',
    shortLabel: 'Colonna',
    description: 'Spire ellittiche ampie e morbide sormontate da grande nube eccentrica multistrato (094415976).',
    iconSvgPath:
      'M12 22 C15 20 9 18 12 16 C15 14 9 12 12 10 C8 9 7 4 12 3 C17 4 16 9 12 10 C9 6 15 6 12 9',
    defaultReachMm: 145,
    defaultLoopCount: 4,
    defaultAspectRatio: 1.0,
    parts: [
      makeSoftConnectorPart('helical-coil', 1.55, 'G1'),
      {
        id: 'crown',
        label: 'Corona a nube',
        role: 'crown',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.12,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'circle',
          paddingMm: 2.2,
          freedomMode: 'free-head',
          rotationCompliance: 0.35,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildColonnaElicaLocalParts,
  },

  'anello-gradiente': {
    id: 'anello-gradiente',
    label: 'Anello / Ovoide',
    shortLabel: 'Anello',
    description: 'Anello calligrafico organico a chiusura sovrapposta da cerchio ad ovale slanciato (094452905).',
    iconSvgPath:
      'M12 4 C17 4 19 8 19 12 C19 17 16 20 12 20 C7 20 5 16 5 12 C5 7 8 4 12 4',
    defaultReachMm: 0,
    defaultLoopCount: 1,
    defaultAspectRatio: 1.0,
    parts: [
      makeSoftConnectorPart('taut-bridge', 1.05, 'G1'),
      {
        id: 'head',
        label: 'Anello ovoidale',
        role: 'body',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.08,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'obb',
          paddingMm: 0.5,
          freedomMode: 'free-head',
          rotationCompliance: 0.25,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildAnelloGradienteLocalParts,
  },

  'anemone-viticci': {
    id: 'anemone-viticci',
    label: 'Anemone a viticci',
    shortLabel: 'Anemone',
    description: 'Puntino centrale con stacco e corona radiale di viticci ondulati (corone.ts).',
    iconSvgPath:
      'M12 12 A1 1 0 1 0 12 11.9 M12 8 C11 6 13 4 12 2 M16 12 C18 11 20 13 22 12 M12 16 C13 18 11 20 12 22 M8 12 C6 13 4 11 2 12 M15 9 C17 7 18 6 20 5 M9 15 C7 17 6 18 4 19',
    defaultReachMm: 68,
    defaultLoopCount: 2,
    defaultAspectRatio: 1.0,
    parts: [
      makeSoftConnectorPart('s-arc', 1.2, 'G1'),
      {
        id: 'head',
        label: 'Corona viticci',
        role: 'body',
        defaultRigidity: {
          rigidity: 'rigid',
          flexibility: 0.12,
          overlapRule: 'forbid',
          maxOverlaps: 0,
          boundsKind: 'circle',
          paddingMm: 2.2,
          freedomMode: 'free-head',
          rotationCompliance: 0.3,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G1',
      },
    ],
    buildLocalParts: buildAnemoneViticciLocalParts,
  },

  'nastro-continuo': {
    id: 'nastro-continuo',
    label: 'Nastro continuo',
    shortLabel: 'Nastro',
    description: 'Ampi loop calligrafici ariosi in continuità G2 con sovrapposizione limitata (094444151 · 094448525).',
    iconSvgPath:
      'M2 14 C3 6 9 6 10 12 C11 18 17 18 18 12 C19 6 22 7 22 11',
    defaultReachMm: 46,
    defaultLoopCount: 2,
    defaultAspectRatio: 1.1,
    parts: [
      makeSoftConnectorPart('ribbon-flow', 1.38, 'G2'),
      {
        id: 'head',
        label: 'Modulo nastro',
        role: 'body',
        defaultRigidity: {
          rigidity: 'semi',
          flexibility: 0.45,
          overlapRule: 'limit',
          maxOverlaps: 4,
          boundsKind: 'obb',
          paddingMm: 1.6,
          freedomMode: 'free-head',
          rotationCompliance: 0.65,
        },
        attachTo: { partId: 'stem', port: 'end' },
        continuity: 'G2',
      },
    ],
    buildLocalParts: buildNastroContinuoLocalParts,
  },
};

// ============================================================================
// Custom Parametric Object Creator
// ============================================================================

export type CustomObjectBodyKind =
  | 'rosetta'
  | 'gomitolo'
  | 'baffi'
  | 'lobi'
  | 'nuvola'
  | 'anello'
  | 'anemone'
  | 'nastro';

export interface CustomObjectDefinition {
  id: string;
  name: string;
  shortLabel?: string;
  description?: string;
  baseBodyKind: CustomObjectBodyKind;
  connectorStyle: ElasticConnectorStyle | 'none';
  rigidity: RigidityLevel;
  boundsKind: BoundsKind;
  overlapRule: OverlapRule;
  maxOverlaps: number;
  paddingMm: number;
  defaultReachMm: number;
  defaultLoopCount: number;
  defaultAspectRatio: number;
  scale: number;
  wobble: number;
  lobeCount: number;
  crownDensity: number;
  whiskerCount: number;
  accentDot: boolean;
  inkColor?: string;
  slackFactor?: number;
  rotationCompliance?: number;
}

const BODY_KIND_TO_BUILTIN: Record<CustomObjectBodyKind, BuiltinArchetypeId> = {
  rosetta: 'rosetta-stelo',
  gomitolo: 'gomitolo-spirale',
  baffi: 'stelo-baffi',
  lobi: 'lobi-impilati',
  nuvola: 'colonna-elica',
  anello: 'anello-gradiente',
  anemone: 'anemone-viticci',
  nastro: 'nastro-continuo',
};

const BUILTIN_ID_SET = new Set<string>(Object.keys(BUILTIN_ARCHETYPES));

function computeSpinesLocalBox(spines: CubicBezier[][]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let c = 0; c < spines.length; c++) {
    const chain = spines[c];
    for (let i = 0; i < chain.length; i++) {
      const seg = chain[i];
      for (const pt of [seg.p0, seg.p1, seg.p2, seg.p3]) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 20, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

export function createDefaultCustomObjectDef(
  baseBodyKind: CustomObjectBodyKind = 'rosetta',
  index = 0,
): CustomObjectDefinition {
  const idx = Math.max(0, Math.floor(index));
  const builtinId = BODY_KIND_TO_BUILTIN[baseBodyKind] ?? 'rosetta-stelo';
  const baseArch = BUILTIN_ARCHETYPES[builtinId];
  const primaryPart =
    baseArch.parts.find((pt) => pt.role === 'body' || pt.role === 'crown') ??
    baseArch.parts[baseArch.parts.length - 1];
  const connPart = baseArch.parts.find((pt) => pt.role === 'connector');
  const defaultLobes =
    baseBodyKind === 'lobi'
      ? 3
      : baseBodyKind === 'nuvola'
        ? 4
        : baseBodyKind === 'nastro'
          ? 3
          : baseBodyKind === 'anello'
            ? 2
            : 5;

  return {
    id: `custom-${baseBodyKind}-${idx + 1}`,
    name: `Oggetto ${baseArch.shortLabel} ${idx + 1}`,
    shortLabel: `${baseArch.shortLabel} ${idx + 1}`,
    description: `Oggetto parametrico basato su ${baseArch.label}.`,
    baseBodyKind,
    connectorStyle: connPart?.defaultRigidity.connectorStyle ?? 'looping-stem',
    rigidity: primaryPart.defaultRigidity.rigidity,
    boundsKind: primaryPart.defaultRigidity.boundsKind,
    overlapRule: primaryPart.defaultRigidity.overlapRule,
    maxOverlaps:
      primaryPart.defaultRigidity.overlapRule === 'forbid'
        ? 0
        : clamp(primaryPart.defaultRigidity.maxOverlaps, 0, 8),
    paddingMm: clamp(primaryPart.defaultRigidity.paddingMm, 0, 12),
    defaultReachMm: clamp(baseArch.defaultReachMm, 0, 220),
    defaultLoopCount: clamp(baseArch.defaultLoopCount, 1, 6),
    defaultAspectRatio: clamp(baseArch.defaultAspectRatio, 0.4, 3.5),
    scale: 1.0,
    wobble: 0.45,
    lobeCount: defaultLobes,
    crownDensity: 1.0,
    whiskerCount: baseBodyKind === 'baffi' ? 3 : baseBodyKind === 'anemone' ? 10 : 0,
    accentDot:
      baseBodyKind === 'gomitolo' || baseBodyKind === 'baffi' || baseBodyKind === 'anemone',
    slackFactor: connPart?.defaultRigidity.slackFactor ?? 1.35,
    rotationCompliance: primaryPart.defaultRigidity.rotationCompliance ?? 0.45,
  };
}

export function buildCustomArchetype(def: CustomObjectDefinition): ElementArchetype {
  const builtinId = BODY_KIND_TO_BUILTIN[def.baseBodyKind] ?? 'rosetta-stelo';
  const baseArch = BUILTIN_ARCHETYPES[builtinId];

  const scale = clamp(Number.isFinite(def.scale) ? def.scale : 1, 0.35, 2.5);
  const wobble = clamp(Number.isFinite(def.wobble) ? def.wobble : 0.45, 0, 1);
  const lobeCount = clamp(Math.round(Number.isFinite(def.lobeCount) ? def.lobeCount : 5), 2, 10);
  const crownDensity = clamp(
    Number.isFinite(def.crownDensity) ? def.crownDensity : 1,
    0.3,
    2.0,
  );
  const whiskerCount = clamp(
    Math.round(Number.isFinite(def.whiskerCount) ? def.whiskerCount : 0),
    0,
    16,
  );
  const accentDot = Boolean(def.accentDot);
  const overlapRule = def.overlapRule;
  const maxOverlaps =
    overlapRule === 'forbid'
      ? 0
      : clamp(Math.round(Number.isFinite(def.maxOverlaps) ? def.maxOverlaps : 0), 0, 8);
  const paddingMm = clamp(Number.isFinite(def.paddingMm) ? def.paddingMm : 1.5, 0, 12);
  const defaultReachMm = clamp(
    Number.isFinite(def.defaultReachMm) ? def.defaultReachMm : baseArch.defaultReachMm,
    0,
    220,
  );
  const defaultLoopCount = clamp(
    Math.round(
      Number.isFinite(def.defaultLoopCount) ? def.defaultLoopCount : baseArch.defaultLoopCount,
    ),
    1,
    6,
  );
  const defaultAspectRatio = clamp(
    Number.isFinite(def.defaultAspectRatio)
      ? def.defaultAspectRatio
      : baseArch.defaultAspectRatio,
    0.4,
    3.5,
  );
  const slackFactor = clamp(
    Number.isFinite(def.slackFactor) ? def.slackFactor! : 1.35,
    0.9,
    2.2,
  );
  const rotationCompliance = clamp(
    Number.isFinite(def.rotationCompliance) ? def.rotationCompliance! : 0.45,
    0,
    1,
  );
  const flexibility =
    def.rigidity === 'rigid' ? 0.12 : def.rigidity === 'semi' ? 0.45 : 0.85;
  const continuity = def.baseBodyKind === 'nastro' ? 'G2' : 'G1';

  const parts: PartBlueprint[] = [];
  if (def.connectorStyle !== 'none') {
    parts.push(makeSoftConnectorPart(def.connectorStyle, slackFactor, continuity));
  }
  parts.push({
    id: 'head',
    label: def.name || 'Corpo personalizzato',
    role: 'body',
    defaultRigidity: {
      rigidity: def.rigidity,
      flexibility,
      overlapRule,
      maxOverlaps,
      boundsKind: def.boundsKind,
      paddingMm,
      freedomMode: 'free-head',
      rotationCompliance,
    },
    attachTo: def.connectorStyle !== 'none' ? { partId: 'stem', port: 'end' } : undefined,
    continuity,
  });

  const paramSignature = [
    def.baseBodyKind,
    def.connectorStyle,
    def.rigidity,
    def.boundsKind,
    overlapRule,
    maxOverlaps,
    Math.round(paddingMm * 100),
    Math.round(defaultReachMm * 10),
    defaultLoopCount,
    Math.round(defaultAspectRatio * 100),
    Math.round(scale * 1000),
    Math.round(wobble * 1000),
    lobeCount,
    Math.round(crownDensity * 1000),
    whiskerCount,
    accentDot ? 1 : 0,
    Math.round(slackFactor * 100),
    Math.round(rotationCompliance * 100),
    def.inkColor ?? '',
  ].join(':');

  const nativeWhiskers = def.baseBodyKind === 'baffi' || def.baseBodyKind === 'anemone';
  const nativeDot =
    def.baseBodyKind === 'gomitolo' ||
    def.baseBodyKind === 'baffi' ||
    def.baseBodyKind === 'anemone';

  return {
    id: def.id,
    label: def.name || def.id,
    shortLabel: def.shortLabel || def.name || def.id,
    description: def.description || `Oggetto parametrico (${def.baseBodyKind})`,
    iconSvgPath: baseArch.iconSvgPath,
    defaultReachMm,
    defaultLoopCount,
    defaultAspectRatio,
    paramSignature,
    parts,
    buildLocalParts: (input: ArchetypeBuildInput): LocalPartGeometry[] => {
      const rawParts = baseArch.buildLocalParts({
        ...input,
        params: {
          ...(input.params ?? {}),
          scale,
          wobble,
          lobeCount,
          crownDensity,
          whiskerCount,
          accentDot,
          baseBodyKind: def.baseBodyKind,
        },
      });

      const mergedSpines: CubicBezier[][] = [];
      let lastNonRootExit: { pos: Vec2; dir: Vec2 } | undefined;
      for (let i = 0; i < rawParts.length; i++) {
        const rp = rawParts[i];
        if (rp.partId === 'anchor-root') continue;
        for (let sIdx = 0; sIdx < rp.spines.length; sIdx++) {
          if (rp.spines[sIdx].length > 0) {
            mergedSpines.push(rp.spines[sIdx]);
          }
        }
        lastNonRootExit = rp.exitPort;
      }

      const effS = Math.max(0.25, input.scale * scale);
      if (mergedSpines.length === 0) {
        mergedSpines.push(makeDotLoop({ x: 8 * effS, y: 0 }, 2.2 * effS));
      }

      const box = computeSpinesLocalBox(mergedSpines);
      const center: Vec2 = {
        x: 0.5 * (box.minX + box.maxX),
        y: 0.5 * (box.minY + box.maxY),
      };
      const approxR = Math.max(
        5 * effS,
        0.5 * Math.hypot(box.maxX - box.minX, box.maxY - box.minY) * 0.52,
      );

      if (accentDot && !nativeDot) {
        mergedSpines.push(makeDotLoop(center, 0.65 * effS));
      }

      if (whiskerCount > 0 && !nativeWhiskers) {
        const wRng = mulberry32((input.seed ^ 0x5f3759df) >>> 0);
        const spanLo = whiskerCount <= 5 ? -0.88 : -Math.PI;
        const spanHi = whiskerCount <= 5 ? 0.88 : Math.PI;
        const fullRing = whiskerCount > 5;
        for (let i = 0; i < whiskerCount; i++) {
          const baseAng =
            whiskerCount === 1
              ? 0
              : fullRing
                ? (i / whiskerCount) * Math.PI * 2
                : spanLo + (i / (whiskerCount - 1)) * (spanHi - spanLo);
          const ang = baseAng + (wRng() - 0.5) * 0.14 * (0.2 + 1.6 * wobble);
          const dir = { x: Math.cos(ang), y: Math.sin(ang) };
          const nrm = { x: -dir.y, y: dir.x };
          const rStart = approxR + (2.6 + 0.6 * wRng()) * effS;
          const wLen = (14 + 9 * crownDensity) * effS * (0.82 + 0.36 * wRng());
          const bow = (wRng() - 0.5) * 2.2 * effS * (0.2 + 1.6 * wobble);
          const p0 = addVec(center, scaleVec(dir, rStart));
          const p3 = addVec(p0, scaleVec(dir, wLen));
          const p1 = addVec(p0, addVec(scaleVec(dir, wLen * 0.35), scaleVec(nrm, bow * 0.7)));
          const p2 = addVec(p0, addVec(scaleVec(dir, wLen * 0.7), scaleVec(nrm, bow * 0.5)));
          mergedSpines.push([{ p0, p1, p2, p3 }]);
        }
      }

      return [
        {
          partId: 'head',
          spines: mergedSpines,
          exitPort: lastNonRootExit ?? exitPortFromSpines(mergedSpines),
          penUpBefore: false,
          obbAlign: 'local-frame',
        },
      ];
    },
  };
}

// ============================================================================
// Open Archetype Registry
// ============================================================================

const archetypeRegistry = new Map<string, ElementArchetype>(
  Object.entries(BUILTIN_ARCHETYPES),
);
const customDefIds = new Set<string>();
const customDefById = new Map<string, CustomObjectDefinition>();

export function registerElementArchetype(arch: ElementArchetype): void {
  const normalized: ElementArchetype =
    arch.grammarSource && !arch.buildLocalParts
      ? {
          ...arch,
          buildLocalParts: (input) => buildLocalPartsFromGrammar(arch.grammarSource!, input),
        }
      : arch;
  customDefIds.delete(normalized.id);
  customDefById.delete(normalized.id);
  archetypeRegistry.set(normalized.id, normalized);
}

export function syncCustomArchetypes(
  defs?: readonly CustomObjectDefinition[],
): ElementArchetype[] {
  const list = defs ?? [];
  if (list.length === 0 && customDefIds.size === 0) return [];

  const nextIds = new Set<string>();
  const built: ElementArchetype[] = [];

  for (let i = 0; i < list.length; i++) {
    const def = list[i];
    if (!def || !def.id || BUILTIN_ID_SET.has(def.id)) continue;
    const arch = buildCustomArchetype(def);
    archetypeRegistry.set(arch.id, arch);
    customDefIds.add(arch.id);
    customDefById.set(arch.id, { ...def });
    nextIds.add(arch.id);
    built.push(arch);
  }

  for (const oldId of Array.from(customDefIds)) {
    if (!nextIds.has(oldId)) {
      customDefIds.delete(oldId);
      customDefById.delete(oldId);
      if (!BUILTIN_ID_SET.has(oldId)) {
        archetypeRegistry.delete(oldId);
      }
    }
  }

  return built;
}

export function listCustomArchetypes(): ElementArchetype[] {
  const out: ElementArchetype[] = [];
  for (const id of customDefIds) {
    const arch = archetypeRegistry.get(id);
    if (arch) out.push(arch);
  }
  return out;
}

export function getCustomObjectDefinition(
  id: ArchetypeId,
): CustomObjectDefinition | undefined {
  return customDefById.get(id);
}

export function getElementArchetype(id: ArchetypeId): ElementArchetype {
  return archetypeRegistry.get(id) ?? BUILTIN_ARCHETYPES['rosetta-stelo'];
}

export function listElementArchetypes(): ElementArchetype[] {
  return Array.from(archetypeRegistry.values());
}
