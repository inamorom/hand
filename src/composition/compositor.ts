import type {
  CompositionScene,
  Continuity,
  PenStrategyId,
  SocketFrame,
  Stroke,
  Vec2,
  WobbleConfig,
} from '../core/types';
import {
  composeModuleChain,
  computeSpineBounds,
  createSocket,
  distVec,
  fitHobbySpline,
  hashSeed,
  mulberry32,
} from '../core/index';
import { PEN_PRESETS } from '../pen/presets';
import {
  buildFioreCampana,
  buildFioreRadiale,
  buildGamboS,
  createGamboSModule,
} from './botanical';

export interface MeadowOptions {
  plantCount?: number;
  widthMm?: number;
  minGapMm?: number;
  enforceNonOverlap?: boolean;
  primaryPen?: PenStrategyId;
  accentPen?: PenStrategyId;
  inkColor?: string;
  accentColor?: string;
  divisionCount?: number;
  wobbleAmpMm?: number;
  continuity?: Continuity;
  seed?: string | number;
  title?: string;
  subtitle?: string;
}

interface PlantCandidate {
  index: number;
  rootPos: Vec2;
  baseAngleRad: number;
  lengthMm: number;
  swayMm: number;
  curvatureBias: number;
  isDoubleChain: boolean;
  flowerKind: 'radiale' | 'campana';
  petalShape: 'daisy' | 'anemone' | 'cosmos';
  petalCount: number;
  radiusMm: number;
  droopDeg: number;
}

interface EvaluatedPlant {
  candidate: PlantCandidate;
  strokes: Stroke[];
  sockets: Array<SocketFrame & { label?: string }>;
  divisionDots: Array<{ pos: Vec2; label?: string }>;
  headCenter: Vec2;
  headRadiusMm: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function buildBaselineY(x: number, widthMm: number, seed: number): number {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const phase = rng() * Math.PI * 2;
  const t = x / Math.max(10, widthMm);
  return 2.6 * Math.sin(t * Math.PI * 1.4 + phase) + 1.0 * Math.cos(t * Math.PI * 2.8);
}

function evaluatePlant(
  p: PlantCandidate,
  options: {
    primaryPen: PenStrategyId;
    accentPen: PenStrategyId;
    inkColor: string;
    accentColor: string;
    divisionCount: number;
    continuity: Continuity;
    wobble?: Partial<WobbleConfig>;
    seed: string | number;
  }
): EvaluatedPlant {
  const originTan: Vec2 = {
    x: Math.cos(p.baseAngleRad),
    y: Math.sin(p.baseAngleRad),
  };
  const origin = createSocket(p.rootPos, originTan, 'free', options.continuity, 0);
  const strokes: Stroke[] = [];
  const sockets: Array<SocketFrame & { label?: string }> = [
    { ...origin, label: `P${p.index + 1}.root` },
  ];
  const divisionDots: Array<{ pos: Vec2; label?: string }> = [];

  let headSocket: SocketFrame;
  if (p.isDoubleChain) {
    // Balanced double-nested Gambo_S: gentle lower arc handing cleanly off into slender upper neck
    const m1 = createGamboSModule(`P${p.index + 1}-low`, {
      lengthMm: p.lengthMm * 0.56,
      swayMm: p.swayMm * 0.46,
      curvatureBias: p.curvatureBias * 0.55,
      divisionCount: Math.max(2, Math.round(options.divisionCount * 0.6)),
      penId: options.primaryPen,
      inkColor: options.inkColor,
      continuity: options.continuity,
      isBasalRoot: true,
      includeBasalSheath: true,
      wobble: options.wobble,
      idPrefix: `meadow-p${p.index}-m1`,
    });
    const m2 = createGamboSModule(`P${p.index + 1}-hi`, {
      lengthMm: p.lengthMm * 0.44,
      swayMm: -p.swayMm * 0.34,
      curvatureBias: -p.curvatureBias * 0.35,
      divisionCount: Math.max(1, Math.floor(options.divisionCount * 0.4)),
      penId: options.primaryPen,
      inkColor: options.inkColor,
      continuity: options.continuity,
      isBasalRoot: false,
      includeBasalSheath: false,
      wobble: options.wobble,
      idPrefix: `meadow-p${p.index}-m2`,
    });
    const chained = composeModuleChain(
      origin,
      [m1, m2],
      options.continuity,
      `${options.seed}:p${p.index}`
    );
    strokes.push(...chained.strokes);
    divisionDots.push(...chained.divisionDots);
    for (const s of chained.sockets.slice(1)) {
      sockets.push(s);
    }
    headSocket = chained.finalExit;
  } else {
    const stem = buildGamboS(
      origin,
      {
        lengthMm: p.lengthMm,
        swayMm: p.swayMm,
        curvatureBias: p.curvatureBias,
        divisionCount: options.divisionCount,
        penId: options.primaryPen,
        inkColor: options.inkColor,
        continuity: options.continuity,
        isBasalRoot: true,
        includeBasalSheath: true,
        wobble: options.wobble,
        idPrefix: `meadow-p${p.index}`,
      },
      `${options.seed}:p${p.index}`
    );
    strokes.push(...stem.strokes);
    divisionDots.push(...stem.divisionDots);
    sockets.push({ ...stem.exit, label: `P${p.index + 1}.head` });
    headSocket = stem.exit;
  }

  let headCenter: Vec2;
  let headRadiusMm: number;
  if (p.flowerKind === 'campana') {
    const camp = buildFioreCampana(
      headSocket,
      {
        radiusMm: p.radiusMm,
        droopDeg: p.droopDeg,
        penId: options.primaryPen,
        accentPenId: options.accentPen,
        inkColor: options.inkColor,
        accentColor: options.accentColor,
        wobble: options.wobble,
        idPrefix: `meadow-head-${p.index}`,
      },
      `${options.seed}:head:${p.index}`
    );
    strokes.push(...camp.strokes);
    headCenter = camp.center;
    headRadiusMm = camp.radiusMm;
  } else {
    const rad = buildFioreRadiale(
      headSocket,
      {
        petalCount: p.petalCount,
        radiusMm: p.radiusMm,
        layers: 2,
        droopDeg: p.droopDeg * 0.4,
        petalShape: p.petalShape,
        penId: options.primaryPen,
        accentPenId: options.accentPen,
        inkColor: options.inkColor,
        accentColor: options.accentColor,
        wobble: options.wobble,
        idPrefix: `meadow-head-${p.index}`,
      },
      `${options.seed}:head:${p.index}`
    );
    strokes.push(...rad.strokes);
    headCenter = rad.center;
    headRadiusMm = rad.radiusMm;
  }

  return {
    candidate: p,
    strokes,
    sockets,
    divisionDots,
    headCenter,
    headRadiusMm,
  };
}

/**
 * Composes a multi-plant botanical meadow along an organic ground line, solving
 * flower head non-overlap iteratively when `enforceNonOverlap: true`.
 */
export function composeMeadow(options: MeadowOptions = {}): CompositionScene {
  const plantCount = Math.max(1, Math.round(options.plantCount ?? 5));
  const widthMm = Math.max(40, options.widthMm ?? 170);
  const minGapMm = Math.max(0, options.minGapMm ?? 4);
  const enforceNonOverlap = options.enforceNonOverlap ?? true;
  const primaryPen: PenStrategyId = options.primaryPen ?? 's1-fineliner-308';
  const accentPen: PenStrategyId = options.accentPen ?? 's3-woody-wet';
  const inkColor =
    options.inkColor ?? PEN_PRESETS[primaryPen]?.defaultInkColor ?? '#1B211B';
  const accentColor =
    options.accentColor ?? PEN_PRESETS[accentPen]?.defaultInkColor ?? '#1533A8';
  const divisionCount = Math.max(0, Math.round(options.divisionCount ?? 6));
  const wobbleAmpMm = options.wobbleAmpMm ?? 0.28;
  const continuity: Continuity = options.continuity ?? 'G2';
  const seed = options.seed ?? 'meadow-01';
  const numericSeed = hashSeed(seed);
  const rng = mulberry32(numericSeed);

  const wobble: Partial<WobbleConfig> | undefined =
    wobbleAmpMm > 0
      ? {
          normalAmpMm: wobbleAmpMm,
          normalFreq: 2.2,
          curvatureAmp: wobbleAmpMm * 0.12,
          curvatureFreq: 1.6,
          endpointWindowPower: 2,
        }
      : undefined;

  const petalShapes: Array<'daisy' | 'anemone' | 'cosmos'> = [
    'daisy',
    'cosmos',
    'anemone',
  ];

  // Initialize plant candidates along the root zone
  const plants: PlantCandidate[] = [];
  const marginX = widthMm * 0.13;
  const usableW = Math.max(10, widthMm - marginX * 2);

  for (let i = 0; i < plantCount; i++) {
    const frac = plantCount === 1 ? 0.5 : i / (plantCount - 1);
    const jitterX = plantCount === 1 ? 0 : (rng() - 0.5) * (usableW / plantCount) * 0.24;
    const rootX = clamp(marginX + frac * usableW + jitterX, 6, widthMm - 6);
    const rootY = buildBaselineY(rootX, widthMm, numericSeed);

    const fanBias = (frac - 0.5) * -0.18; // gentle outward bouquet fan
    const baseAngleRad = Math.PI / 2 + fanBias + (rng() - 0.5) * 0.2;
    // Rhythmic foreground/midground/background strata for balanced wildflower silhouette
    const strataWave = [14, -6, 22, 4, -10, 18][i % 6];
    const lengthMm = clamp(46 + strataWave + rng() * 20, 34, 92);
    const swayMm = (rng() > 0.5 ? 1 : -1) * (3.6 + rng() * 5.2);

    plants.push({
      index: i,
      rootPos: { x: rootX, y: rootY },
      baseAngleRad,
      lengthMm,
      swayMm,
      curvatureBias: (rng() - 0.5) * 0.22,
      isDoubleChain: i % 3 === 1,
      flowerKind: i % 3 === 2 ? 'campana' : 'radiale',
      petalShape: petalShapes[i % petalShapes.length],
      petalCount: 8 + (i % 4),
      radiusMm: 9.5 + rng() * 4.2,
      droopDeg: (rng() - 0.5) * 28,
    });
  }

  const evalOpts = {
    primaryPen,
    accentPen,
    inkColor,
    accentColor,
    divisionCount,
    continuity,
    wobble,
    seed,
  };

  let evaluated: EvaluatedPlant[] = plants.map((p) => evaluatePlant(p, evalOpts));

  // Iterative non-overlapping head repulsion solver
  if (enforceNonOverlap && plants.length > 1) {
    const maxIters = 100;
    for (let iter = 0; iter < maxIters; iter++) {
      let maxViolation = 0;
      const dAngle = new Float64Array(plants.length);
      const dLen = new Float64Array(plants.length);
      const dSway = new Float64Array(plants.length);

      for (let i = 0; i < plants.length; i++) {
        for (let j = i + 1; j < plants.length; j++) {
          const ci = evaluated[i].headCenter;
          const cj = evaluated[j].headCenter;
          const ri = evaluated[i].headRadiusMm;
          const rj = evaluated[j].headRadiusMm;
          const req = ri + rj + minGapMm;

          let dx = ci.x - cj.x;
          let dy = ci.y - cj.y;
          let dist = Math.hypot(dx, dy);

          if (dist < req) {
            const pen = req - dist;
            if (pen > maxViolation) maxViolation = pen;

            if (dist < 1e-3) {
              dx = plants[i].rootPos.x <= plants[j].rootPos.x ? -1 : 1;
              dy = plants[i].lengthMm >= plants[j].lengthMm ? 0.5 : -0.5;
              dist = Math.hypot(dx, dy);
            }

            const ux = dx / dist;
            const uy = dy / dist;

            // Horizontal repulsion shifts stem lean angle and sway away from neighbor
            const angStep = Math.min(0.12, (pen * 0.4) / Math.max(24, plants[i].lengthMm));
            dAngle[i] += -ux * angStep;
            dAngle[j] -= -ux * angStep;

            dSway[i] += -ux * pen * 0.16;
            dSway[j] -= -ux * pen * 0.16;

            // Vertical strata separation
            const vertDir =
              Math.abs(uy) > 0.2
                ? Math.sign(uy)
                : plants[i].lengthMm >= plants[j].lengthMm
                  ? 1
                  : -1;
            const vertPush = pen * (iter > 45 ? 0.72 : 0.45);
            dLen[i] += vertDir * vertPush;
            dLen[j] -= vertDir * vertPush * 0.85;
          }
        }
      }

      if (maxViolation <= 1e-3) break;

      for (let i = 0; i < plants.length; i++) {
        plants[i].baseAngleRad = clamp(
          plants[i].baseAngleRad + dAngle[i],
          Math.PI / 2 - 0.54,
          Math.PI / 2 + 0.54
        );
        plants[i].lengthMm = clamp(plants[i].lengthMm + dLen[i], 24, 150);
        plants[i].swayMm = clamp(plants[i].swayMm + dSway[i], -14, 14);
      }

      evaluated = plants.map((p) => evaluatePlant(p, evalOpts));
    }
  }

  // Build Hobby-smoothed rolling soil baseline + fine root grass blades
  const allStrokes: Stroke[] = [];
  const allSockets: Array<SocketFrame & { label?: string }> = [];
  const allDivisionDots: Array<{ pos: Vec2; label?: string }> = [];

  const groundPts: Vec2[] = [];
  const groundSteps = 14;
  for (let s = 0; s <= groundSteps; s++) {
    const gx = (s / groundSteps) * widthMm;
    groundPts.push({ x: gx, y: buildBaselineY(gx, widthMm, numericSeed) });
  }
  const groundSpine = fitHobbySpline(groundPts, 1.0, 0.9);
  if (groundSpine.length > 0) {
    allStrokes.push({
      id: 'meadow-ground',
      spine: groundSpine,
      direction: 1,
      order: 0,
      seed: `${seed}:ground`,
      penId: primaryPen,
      inkColor,
      penUpBefore: false,
      meta: { role: 'ground', module: 'MeadowGround' },
    });
  }

  // Hobby-smoothed tapered grass tufts around plant roots
  const baseW = PEN_PRESETS[primaryPen]?.baseWidthMm ?? 0.35;
  for (let g = 0; g < plantCount * 2; g++) {
    const gx = widthMm * (0.07 + ((g + 0.35) / (plantCount * 2)) * 0.86);
    const gy = buildBaselineY(gx, widthMm, numericSeed);
    const lean = (g % 2 === 0 ? 1 : -1) * (0.24 + rng() * 0.34);
    const bladeLen = 6.5 + rng() * 7.5;
    const mid = {
      x: gx + Math.sin(lean * 0.55) * bladeLen * 0.54,
      y: gy + Math.cos(lean * 0.55) * bladeLen * 0.54,
    };
    const tip = {
      x: gx + Math.sin(lean * 1.15) * bladeLen,
      y: gy + Math.cos(lean * 0.95) * bladeLen,
    };
    allStrokes.push({
      id: `meadow-grass-${g}`,
      spine: fitHobbySpline([{ x: gx, y: gy }, mid, tip], 1.05, 0.9),
      direction: 1,
      order: allStrokes.length,
      seed: `${seed}:grass:${g}`,
      penId: primaryPen,
      inkColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: baseW * 1.05 },
        { u: 0.5, widthMm: baseW * 0.78 },
        { u: 1.0, widthMm: Math.max(0.1, baseW * 0.36) },
      ],
      meta: { role: 'grass', module: 'MeadowGround' },
    });
  }

  // Assemble all plant strokes, sockets & division dots
  for (const ev of evaluated) {
    for (const st of ev.strokes) {
      allStrokes.push({ ...st, order: allStrokes.length });
    }
    allSockets.push(...ev.sockets);
    allDivisionDots.push(...ev.divisionDots);
  }

  // Audit pairwise overlap accurately
  const headBounds: NonNullable<CompositionScene['headBounds']> = evaluated.map(
    (ev, idx) => {
      let collided = false;
      for (let j = 0; j < evaluated.length; j++) {
        if (j === idx) continue;
        const d = distVec(ev.headCenter, evaluated[j].headCenter);
        if (d < ev.headRadiusMm + evaluated[j].headRadiusMm) {
          collided = true;
          break;
        }
      }
      return {
        center: { x: ev.headCenter.x, y: ev.headCenter.y },
        radiusMm: ev.headRadiusMm,
        label: `F${idx + 1}`,
        collided,
      };
    }
  );

  // Tight bounds over all strokes + headBounds
  let minX = 0;
  let minY = -6;
  let maxX = widthMm;
  let maxY = 40;
  for (const st of allStrokes) {
    const b = computeSpineBounds(st.spine);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  for (const hb of headBounds) {
    minX = Math.min(minX, hb.center.x - hb.radiusMm);
    minY = Math.min(minY, hb.center.y - hb.radiusMm);
    maxX = Math.max(maxX, hb.center.x + hb.radiusMm);
    maxY = Math.max(maxY, hb.center.y + hb.radiusMm);
  }

  const overlapCount = headBounds.filter((h) => h.collided).length;

  return {
    id: `meadow-${numericSeed}`,
    title: options.title ?? 'Composed Meadow',
    subtitle:
      options.subtitle ??
      `${plantCount} stems · ${enforceNonOverlap ? `non-overlap solved (>= ${minGapMm}mm gap)` : `${overlapCount} overlapping heads`}`,
    boundsMm: {
      x: minX - 6,
      y: minY - 6,
      width: maxX - minX + 12,
      height: maxY - minY + 12,
    },
    strokes: allStrokes,
    sockets: allSockets,
    divisionDots: allDivisionDots,
    headBounds,
    metadata: {
      plantCount,
      widthMm,
      minGapMm,
      enforceNonOverlap,
      overlapCount,
      seed,
    },
  };
}
