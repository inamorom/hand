import type {
  Continuity,
  CubicBezier,
  PenStrategyId,
  SocketFrame,
  SpineSample,
  Stroke,
  Vec2,
  WobbleConfig,
} from '../core/types';
import {
  addVec,
  attachBranchFromStation,
  composeModuleChain,
  createSocket,
  distVec,
  dividePureSpine,
  enforceChainContinuity,
  evalCubic,
  evalCubicCurvature,
  evalCubicDeriv1,
  fitHobbySpline,
  hashSeed,
  mulberry32,
  normVec,
  perpLeft,
  rotVec,
  scaleVec,
  subVec,
  type NamedModule,
} from '../core/index';
import { PEN_PRESETS } from '../pen/presets';

export interface GamboSParams {
  lengthMm?: number;
  swayMm?: number;
  curvatureBias?: number;
  divisionCount?: number;
  leafSidePattern?: 'alternate' | 'left' | 'right';
  penId?: PenStrategyId;
  inkColor?: string;
  continuity?: Continuity;
  leafLengthMm?: number;
  leafWidthMm?: number;
  includeLeaves?: boolean;
  /** Enables organic root-to-neck width taper flare (default true). */
  taperFlare?: boolean;
  /** Marks this segment as a ground-rooted basal stem (stronger flare + optional sheath). */
  isBasalRoot?: boolean;
  /** Adds subtle Hobby-smoothed basal stipule sheath wisps hugging the root base. */
  includeBasalSheath?: boolean;
  /** Optional smooth overall turn angle in degrees (+CCW / -CW) across the S-stem. */
  turnDeg?: number;
  wobble?: Partial<WobbleConfig>;
  idPrefix?: string;
}

export interface GamboSResult {
  strokes: Stroke[];
  exit: SocketFrame;
  divisionDots: Array<{ pos: Vec2; label?: string }>;
  spine: CubicBezier[];
}

export interface FogliaParams {
  lengthMm?: number;
  widthMm?: number;
  angleDeg?: number;
  penId?: PenStrategyId;
  inkColor?: string;
  continuity?: Continuity;
  includeVein?: boolean;
  wobble?: Partial<WobbleConfig>;
  idPrefix?: string;
}

export interface FioreRadialeParams {
  petalCount?: number;
  radiusMm?: number;
  layers?: number;
  droopDeg?: number;
  penId?: PenStrategyId;
  accentPenId?: PenStrategyId;
  inkColor?: string;
  accentColor?: string;
  petalShape?: 'daisy' | 'anemone' | 'cosmos';
  wobble?: Partial<WobbleConfig>;
  idPrefix?: string;
}

export interface FioreCampanaParams {
  radiusMm?: number;
  petalCount?: number;
  droopDeg?: number;
  penId?: PenStrategyId;
  accentPenId?: PenStrategyId;
  inkColor?: string;
  accentColor?: string;
  wobble?: Partial<WobbleConfig>;
  idPrefix?: string;
}

export interface FioreResult {
  strokes: Stroke[];
  center: Vec2;
  radiusMm: number;
}

export interface InfiorescenzaParams {
  branchCount?: number;
  mainLengthMm?: number;
  penId?: PenStrategyId;
  accentPenId?: PenStrategyId;
  inkColor?: string;
  accentColor?: string;
  continuity?: Continuity;
  seed?: string | number;
  idPrefix?: string;
}

function getInk(penId: PenStrategyId, custom?: string): string {
  return custom ?? PEN_PRESETS[penId]?.defaultInkColor ?? '#1B1D19';
}

function getBaseWidthMm(penId: PenStrategyId): number {
  return PEN_PRESETS[penId]?.baseWidthMm ?? 0.35;
}

function computeEnclosingCircle(
  strokes: Stroke[],
  fallbackCenter: Vec2
): { center: Vec2; radiusMm: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const pts: Vec2[] = [];

  for (const st of strokes) {
    for (const seg of st.spine) {
      for (let k = 0; k <= 6; k++) {
        const pt = evalCubic(seg, k / 6);
        pts.push(pt);
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
  }

  if (pts.length === 0) {
    return { center: { ...fallbackCenter }, radiusMm: 8 };
  }

  const center = { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };
  let maxR = 0;
  for (const pt of pts) {
    const d = distVec(center, pt);
    if (d > maxR) maxR = d;
  }
  return { center, radiusMm: Math.max(2.5, maxR + 0.6) };
}

/**
 * Builds a subtle sculpted calyx receptacle cup + two reflexed sepal bracts
 * where a stem socket meets a flower head.
 */
function buildCalyxReceptacle(
  socket: SocketFrame,
  cupBase: Vec2,
  cupAxis: Vec2,
  scaleMm: number,
  penId: PenStrategyId,
  inkColor: string,
  prefix: string,
  seed: string | number,
  moduleName: string,
  startOrder: number
): Stroke[] {
  const strokes: Stroke[] = [];
  const tIn = normVec(socket.tangent);
  const cupN = perpLeft(cupAxis);
  const baseW = Math.min(0.45, getBaseWidthMm(penId));
  const neckDist = distVec(socket.pos, cupBase);

  // Swelling pedicel receptacle seamlessly connecting stem exit into floral cup base
  if (neckDist > 0.2) {
    const midPt = addVec(
      addVec(socket.pos, scaleVec(tIn, neckDist * 0.48)),
      scaleVec(cupAxis, neckDist * 0.08)
    );
    const neckSpine = fitHobbySpline([socket.pos, midPt, cupBase], 1.05, 0.85);
    if (neckSpine.length > 0) {
      // Pin exact start tangent to incoming stem socket
      const seg0 = neckSpine[0];
      const h0 = Math.max(0.2, distVec(seg0.p0, seg0.p1));
      seg0.p1 = addVec(seg0.p0, scaleVec(tIn, h0));
      if (neckSpine.length > 1) {
        neckSpine[1] = enforceChainContinuity(neckSpine[0], neckSpine[1], 'G1');
      }
      strokes.push({
        id: `${prefix}-receptacle`,
        spine: neckSpine,
        direction: 1,
        order: startOrder + strokes.length,
        seed: `${seed}:receptacle`,
        penId,
        inkColor,
        penUpBefore: false,
        widthProfile: [
          { u: 0.0, widthMm: baseW * 0.82 },
          { u: 0.55, widthMm: baseW * 1.1 },
          { u: 0.85, widthMm: Math.min(1.55, baseW * 2.1 + scaleMm * 0.045) },
          { u: 1.0, widthMm: Math.min(1.75, baseW * 2.4 + scaleMm * 0.055) },
        ],
        meta: { role: 'calyx-neck', module: moduleName },
      });
    }
  }

  // Two delicate reflexed calyx sepals embracing the underside of the flower cup
  const sepalLen = Math.max(2.4, Math.min(6.8, scaleMm * 0.34));
  for (const side of [-1, 1] as const) {
    const s0 = subVec(cupBase, scaleVec(cupAxis, sepalLen * 0.12));
    const s1 = addVec(
      addVec(cupBase, scaleVec(cupAxis, sepalLen * 0.22)),
      scaleVec(cupN, side * sepalLen * 0.44)
    );
    const s2 = addVec(
      addVec(cupBase, scaleVec(cupAxis, sepalLen * 0.14)),
      scaleVec(cupN, side * sepalLen * 0.88)
    );
    const s3 = addVec(
      subVec(cupBase, scaleVec(cupAxis, sepalLen * 0.16)),
      scaleVec(cupN, side * sepalLen * 1.08)
    );
    const sepalSpine = fitHobbySpline([s0, s1, s2, s3], 1.15, 0.9);
    if (sepalSpine.length > 0) {
      strokes.push({
        id: `${prefix}-sepal-${side > 0 ? 'l' : 'r'}`,
        spine: sepalSpine,
        direction: 1,
        order: startOrder + strokes.length,
        seed: `${seed}:sepal:${side}`,
        penId,
        inkColor,
        penUpBefore: true,
        widthProfile: [
          { u: 0.0, widthMm: baseW * 1.18 },
          { u: 0.45, widthMm: baseW * 0.85 },
          { u: 1.0, widthMm: Math.max(0.11, baseW * 0.36) },
        ],
        meta: { role: 'calyx-sepal', module: moduleName },
      });
    }
  }

  return strokes;
}

/**
 * Builds a small crisp elliptical pollen anther tip stroke at `tip` oriented along `antherDir`.
 */
function buildPollenAntherSpine(tip: Vec2, antherDir: Vec2, radiusMm: number): CubicBezier[] {
  const d = normVec(antherDir);
  const n = perpLeft(d);
  const halfL = Math.max(0.28, Math.min(1.1, radiusMm));
  const halfW = halfL * 0.48;
  const pA = subVec(tip, scaleVec(d, halfL));
  const pB = addVec(tip, scaleVec(n, halfW));
  const pC = addVec(tip, scaleVec(d, halfL));
  const pD = subVec(tip, scaleVec(n, halfW));
  return fitHobbySpline([pA, pB, pC, pD, pA], 1.05, 1.0);
}

/**
 * Builds a graceful asymmetric botanical leaf (`Foglia`) with Hobby-smoothed curved
 * margins and a delicately tapered central vein, sprouting cleanly from `station`.
 */
export function buildFoglia(
  station: SpineSample,
  side: 1 | -1,
  params: FogliaParams = {},
  seed: string | number = 'foglia'
): { strokes: Stroke[]; tip: Vec2 } {
  const rng = mulberry32(hashSeed(seed));
  const penId: PenStrategyId = params.penId ?? 's1-fineliner-308';
  const inkColor = getInk(penId, params.inkColor);
  const continuity: Continuity = params.continuity ?? 'G1';
  const lengthMm = (params.lengthMm ?? 12.8) * (0.9 + rng() * 0.22);
  const widthMm = (params.widthMm ?? 4.3) * (0.9 + rng() * 0.2);
  const angleRad = (((params.angleDeg ?? 39) + (rng() - 0.5) * 9) * Math.PI) / 180;
  const prefix = params.idPrefix ?? `foglia-${hashSeed(seed)}`;
  const baseW = getBaseWidthMm(penId);

  const dir = normVec(rotVec(station.tangent, side * angleRad));
  const leafN = perpLeft(dir);
  // Subtle organic S-arch: lifts slightly near mid-blade then gracefully nods toward acuminate tip
  const archLift = side * (0.06 + rng() * 0.08) * lengthMm;
  const tipDroop = -side * (0.04 + rng() * 0.11) * lengthMm;

  const bladeStart = addVec(station.pos, scaleVec(dir, lengthMm * 0.13));
  const bladeLen = lengthMm * 0.87;
  const tip = addVec(
    addVec(bladeStart, scaleVec(dir, bladeLen)),
    scaleVec(leafN, archLift * 0.45 + tipDroop)
  );

  // Smooth petiole peeling cleanly off the stem station
  const petiole = attachBranchFromStation(station, bladeStart, continuity, side * angleRad, 0.44);

  // Asymmetric Hobby-smoothed upper margin (fuller shoulder near 36%, slender recurved tip)
  const upperPts: Vec2[] = [
    bladeStart,
    addVec(
      addVec(bladeStart, scaleVec(dir, bladeLen * 0.3)),
      scaleVec(leafN, side * widthMm * 0.5 + archLift * 0.45)
    ),
    addVec(
      addVec(bladeStart, scaleVec(dir, bladeLen * 0.62)),
      scaleVec(leafN, side * widthMm * 0.42 + archLift * 0.72 + tipDroop * 0.25)
    ),
    tip,
  ];
  const upperBlade = fitHobbySpline(upperPts, 1.08, 0.9);

  // Asymmetric Hobby-smoothed lower margin (slightly slimmer near base, fuller near 46%)
  const lowerPts: Vec2[] = [
    bladeStart,
    addVec(
      addVec(bladeStart, scaleVec(dir, bladeLen * 0.34)),
      scaleVec(leafN, -side * widthMm * 0.38 + archLift * 0.35)
    ),
    addVec(
      addVec(bladeStart, scaleVec(dir, bladeLen * 0.66)),
      scaleVec(leafN, -side * widthMm * 0.34 + archLift * 0.62 + tipDroop * 0.45)
    ),
    tip,
  ];
  const lowerBlade = fitHobbySpline(lowerPts, 1.08, 0.9);

  const strokes: Stroke[] = [
    {
      id: `${prefix}-upper`,
      spine: [petiole, ...upperBlade],
      direction: 1,
      order: 0,
      seed: `${seed}:upper`,
      penId,
      inkColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: baseW * 1.02 },
        { u: 0.45, widthMm: baseW * 0.96 },
        { u: 0.85, widthMm: baseW * 0.76 },
        { u: 1.0, widthMm: Math.max(0.11, baseW * 0.48) },
      ],
      ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
      meta: { role: 'leaf-margin', module: 'Foglia' },
    },
    {
      id: `${prefix}-lower`,
      spine: lowerBlade,
      direction: 1,
      order: 1,
      seed: `${seed}:lower`,
      penId,
      inkColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: baseW * 0.92 },
        { u: 0.5, widthMm: baseW * 0.88 },
        { u: 1.0, widthMm: Math.max(0.11, baseW * 0.46) },
      ],
      ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
      meta: { role: 'leaf-margin', module: 'Foglia' },
    },
  ];

  if (params.includeVein !== false) {
    // Gracefully arched central midrib vein tapering softly toward tip
    const veinPts: Vec2[] = [
      bladeStart,
      addVec(
        addVec(bladeStart, scaleVec(dir, bladeLen * 0.32)),
        scaleVec(leafN, side * widthMm * 0.05 + archLift * 0.42)
      ),
      addVec(
        addVec(bladeStart, scaleVec(dir, bladeLen * 0.62)),
        scaleVec(leafN, side * widthMm * 0.03 + archLift * 0.65 + tipDroop * 0.34)
      ),
      addVec(
        addVec(bladeStart, scaleVec(dir, bladeLen * 0.82)),
        scaleVec(leafN, archLift * 0.52 + tipDroop * 0.72)
      ),
    ];
    const veinSpine = fitHobbySpline(veinPts, 1.0, 0.9);
    const veinBase = Math.max(0.16, baseW * 0.62);
    strokes.push({
      id: `${prefix}-vein`,
      spine: veinSpine,
      direction: 1,
      order: 2,
      seed: `${seed}:vein`,
      penId,
      inkColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: veinBase },
        { u: 0.55, widthMm: Math.max(0.12, veinBase * 0.72) },
        { u: 1.0, widthMm: 0.1 },
      ],
      penOverrides: {
        baseWidthMm: veinBase,
        minWidthMm: 0.09,
        maxWidthMm: Math.max(0.22, baseW * 0.68),
      },
      meta: { role: 'leaf-vein', module: 'Foglia' },
    });
  }

  return { strokes, tip };
}

/**
 * Builds a Hobby-informed two-cubic S-curve botanical stem (`Gambo_S`) with tapered basal
 * stem flare, strictly non-destructive `dividePureSpine` leaf stations (`divisionDots`),
 * and exact `G0`/`G1`/`C1`/`G2` exit socket continuity.
 */
export function buildGamboS(
  origin: SocketFrame,
  params: GamboSParams = {},
  seed: string | number = 'gambo-s'
): GamboSResult {
  const rng = mulberry32(hashSeed(seed));
  const penId: PenStrategyId = params.penId ?? 's1-fineliner-308';
  const inkColor = getInk(penId, params.inkColor);
  const continuity: Continuity = params.continuity ?? origin.continuity ?? 'G2';
  const lengthMm = params.lengthMm ?? 46;
  const swayMm = params.swayMm ?? 7.5;
  const curvatureBias = params.curvatureBias ?? 0.14;
  const divisionCount = params.divisionCount ?? 6;
  const leafPattern = params.leafSidePattern ?? 'alternate';
  const prefix = params.idPrefix ?? `gambo-${hashSeed(seed)}`;
  const baseW = getBaseWidthMm(penId);

  const P0 = { x: origin.pos.x, y: origin.pos.y };
  const T = normVec(origin.tangent);
  const N = perpLeft(T);

  const swayDir = swayMm >= 0 ? 1 : -1;
  const absSway = Math.abs(swayMm);
  const turnRad = ((params.turnDeg ?? 0) * Math.PI) / 180;

  let pureSpine: CubicBezier[];
  if (Math.abs(turnRad) > 1e-4) {
    // Sweeping botanical curve-up/turn (e.g. rising smoothly out of a cursive exit socket)
    const chordDir = rotVec(T, turnRad * 0.48);
    const midDir = rotVec(T, turnRad * 0.56);
    const endDir = rotVec(T, turnRad);
    const chordN = perpLeft(chordDir);

    const K1 = addVec(
      addVec(P0, scaleVec(rotVec(T, turnRad * 0.28), lengthMm * 0.48)),
      scaleVec(chordN, swayMm * 0.14)
    );
    const P2 = addVec(
      addVec(P0, scaleVec(chordDir, lengthMm)),
      scaleVec(chordN, swayMm * 0.22)
    );

    const nominalH0 = Math.max(1.5, lengthMm * 0.19);
    const h0 =
      continuity === 'G2' && Math.abs(origin.curvature) > 1e-4
        ? Math.max(
            1.4,
            Math.min(
              nominalH0,
              Math.sqrt((lengthMm * 0.055) / (1.5 * Math.abs(origin.curvature)))
            )
          )
        : nominalH0;
    const seg0: CubicBezier = {
      p0: P0,
      p1: addVec(P0, scaleVec(T, h0)),
      p2: subVec(K1, scaleVec(midDir, lengthMm * 0.18)),
      p3: K1,
    };

    if (continuity === 'G2' && Math.abs(origin.curvature) > 1e-6) {
      const along = Math.max(h0 * 1.15, lengthMm * 0.15);
      const maxLat = Math.max(absSway * 0.85, lengthMm * 0.18);
      const lat = Math.max(-maxLat, Math.min(maxLat, 1.5 * origin.curvature * h0 * h0));
      seg0.p2 = addVec(seg0.p1, addVec(scaleVec(T, along), scaleVec(N, lat)));
    }

    const rawSeg1: CubicBezier = {
      p0: K1,
      p1: addVec(K1, scaleVec(midDir, lengthMm * 0.2)),
      p2: subVec(P2, scaleVec(endDir, lengthMm * 0.22)),
      p3: P2,
    };
    const seg1 = enforceChainContinuity(seg0, rawSeg1, continuity);
    pureSpine = [seg0, seg1];
  } else {
    // Inflection point K1 and terminal socket P2
    const K1 = addVec(
      addVec(P0, scaleVec(T, lengthMm * 0.49)),
      scaleVec(N, swayMm * curvatureBias)
    );
    const P2 = addVec(
      addVec(P0, scaleVec(T, lengthMm)),
      scaleVec(N, swayMm * 0.4)
    );

    // Use John Hobby's minimal-mock-curvature spline to establish organic S-curve rhythm
    const hobbySeed = fitHobbySpline([P0, K1, P2], 1.06, 0.9);
    const midSlope = swayDir * Math.min(0.42, (absSway / Math.max(14, lengthMm)) * 1.38);
    const Tmid = normVec(addVec(scaleVec(T, 1), scaleVec(N, midSlope)));

    const h0 =
      hobbySeed.length >= 1
        ? Math.max(1.5, Math.min(lengthMm * 0.24, distVec(hobbySeed[0].p0, hobbySeed[0].p1) * 0.92))
        : Math.max(1.5, lengthMm * 0.19);

    const seg0: CubicBezier = {
      p0: P0,
      p1: addVec(P0, scaleVec(T, h0)),
      p2: addVec(
        subVec(K1, scaleVec(Tmid, lengthMm * 0.175)),
        scaleVec(N, -swayMm * 0.5)
      ),
      p3: K1,
    };

    // Match incoming socket curvature exactly when G2-chained onto a curved ancestor
    if (continuity === 'G2' && Math.abs(origin.curvature) > 1e-6) {
      const along = Math.max(h0 * 0.35, lengthMm * 0.16);
      const lat = Math.max(
        -absSway * 0.92,
        Math.min(absSway * 0.92, 1.5 * origin.curvature * h0 * h0)
      );
      seg0.p2 = addVec(seg0.p1, addVec(scaleVec(T, along), scaleVec(N, lat)));
    }

    const Tend = normVec(addVec(scaleVec(T, 1), scaleVec(N, -midSlope * 0.28)));
    const rawSeg1: CubicBezier = {
      p0: K1,
      p1: addVec(K1, scaleVec(Tmid, lengthMm * 0.185)),
      p2: addVec(
        subVec(P2, scaleVec(Tend, lengthMm * 0.195)),
        scaleVec(N, swayMm * 0.32)
      ),
      p3: P2,
    };

    const seg1 = enforceChainContinuity(seg0, rawSeg1, continuity);
    pureSpine = [seg0, seg1];
  }

  const seg1 = pureSpine[pureSpine.length - 1];

  // Strictly read-only arc-length division along the pure spine
  const stations = dividePureSpine(pureSpine, divisionCount, 0.15, 0.16);
  const divisionDots = stations.map((st, idx) => ({
    pos: { x: st.pos.x, y: st.pos.y },
    label: `dot-${idx + 1}`,
  }));

  // Organic tapered basal stem flare (root-to-neck botanical taper)
  const isBasal = params.isBasalRoot ?? Math.abs(origin.curvature) < 1e-6;
  const stemWidthProfile =
    params.taperFlare === false
      ? undefined
      : isBasal
        ? [
            { u: 0.0, widthMm: baseW * 1.62 },
            { u: 0.14, widthMm: baseW * 1.18 },
            { u: 0.52, widthMm: baseW * 0.96 },
            { u: 1.0, widthMm: baseW * 0.76 },
          ]
        : [
            { u: 0.0, widthMm: baseW * 0.82 },
            { u: 0.5, widthMm: baseW * 0.78 },
            { u: 1.0, widthMm: baseW * 0.68 },
          ];

  const strokes: Stroke[] = [
    {
      id: `${prefix}-stem`,
      spine: pureSpine,
      direction: 1,
      order: 0,
      seed: `${seed}:stem`,
      penId,
      inkColor,
      penUpBefore: false,
      ...(stemWidthProfile ? { widthProfile: stemWidthProfile } : {}),
      ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
      meta: { role: 'stem', module: 'Gambo_S' },
    },
  ];

  // Optional delicate Hobby-smoothed outward-arching basal stipule blades anchoring root into earth
  if (params.includeBasalSheath) {
    const sheathLen = Math.max(3.8, Math.min(8.2, lengthMm * 0.13));
    for (const side of [-1, 1] as const) {
      const asym = side > 0 ? 1.08 : 0.86;
      const b0 = addVec(P0, scaleVec(N, side * baseW * 0.55));
      const b1 = addVec(
        addVec(P0, scaleVec(T, sheathLen * 0.52 * asym)),
        scaleVec(N, side * sheathLen * 0.24)
      );
      const b2 = addVec(
        addVec(P0, scaleVec(T, sheathLen * 0.74 * asym)),
        scaleVec(N, side * sheathLen * 0.68)
      );
      const b3 = addVec(
        addVec(P0, scaleVec(T, sheathLen * 0.66 * asym)),
        scaleVec(N, side * sheathLen * 1.02)
      );
      const sheathSpine = fitHobbySpline([b0, b1, b2, b3], 1.12, 0.9);
      if (sheathSpine.length > 0) {
        strokes.push({
          id: `${prefix}-basal-${side > 0 ? 'l' : 'r'}`,
          spine: sheathSpine,
          direction: 1,
          order: strokes.length,
          seed: `${seed}:basal:${side}`,
          penId,
          inkColor,
          penUpBefore: true,
          widthProfile: [
            { u: 0.0, widthMm: baseW * 0.82 },
            { u: 0.5, widthMm: baseW * 0.58 },
            { u: 1.0, widthMm: Math.max(0.1, baseW * 0.3) },
          ],
          meta: { role: 'basal-flare', module: 'Gambo_S' },
        });
      }
    }
  }

  if (params.includeLeaves !== false && stations.length > 0) {
    const baseLeafLen = params.leafLengthMm ?? Math.max(8, Math.min(16, lengthMm * 0.27));
    const baseLeafWidth = params.leafWidthMm ?? baseLeafLen * 0.34;
    const flipStart = rng() > 0.5 ? 1 : -1;

    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const side: 1 | -1 =
        leafPattern === 'left'
          ? 1
          : leafPattern === 'right'
            ? -1
            : (((i % 2 === 0 ? 1 : -1) * flipStart) as 1 | -1);

      const taper = 1.08 - 0.42 * st.u;
      const builtLeaf = buildFoglia(
        st,
        side,
        {
          lengthMm: baseLeafLen * taper,
          widthMm: baseLeafWidth * taper,
          angleDeg: 35 + (1 - st.u) * 11,
          penId,
          inkColor,
          continuity: continuity === 'G0' ? 'G0' : 'G1',
          wobble: params.wobble,
          idPrefix: `${prefix}-leaf-${i}`,
        },
        `${seed}:leaf:${i}`
      );
      for (const ls of builtLeaf.strokes) {
        ls.order = strokes.length;
        strokes.push(ls);
      }
    }
  }

  const exitTan = normVec(evalCubicDeriv1(seg1, 1));
  const exitKappa = evalCubicCurvature(seg1, 1);
  const exit = createSocket(seg1.p3, exitTan, 'free', continuity, exitKappa);

  return {
    strokes,
    exit,
    divisionDots,
    spine: pureSpine,
  };
}

/**
 * Convenience `NamedModule` adapter so `Gambo_S` chains cleanly inside `composeModuleChain`.
 */
export function createGamboSModule(
  name = 'Gambo_S',
  params: GamboSParams = {}
): NamedModule {
  return {
    name,
    build: (input, seed) => {
      const built = buildGamboS(input, params, seed);
      return {
        strokes: built.strokes,
        exit: built.exit,
        divisionDots: built.divisionDots,
      };
    },
  };
}

/**
 * Builds an elevated layered radial botanical blossom (`FioreRadiale`: daisy, anemone,
 * or cosmos) with calyx receptacle sepals, organic Hobby-ruffled petals, fine central
 * petal fold veins, layered overlapping depth, subtle basal pigment flushes, and
 * pollen-tipped stamen filaments ringing a Fibonacci stippled disc.
 */
export function buildFioreRadiale(
  socket: SocketFrame,
  params: FioreRadialeParams = {},
  seed: string | number = 'fiore-radiale'
): FioreResult {
  const rng = mulberry32(hashSeed(seed));
  const penId: PenStrategyId = params.penId ?? 's1-fineliner-308';
  const accentPenId: PenStrategyId = params.accentPenId ?? penId;
  const inkColor = getInk(penId, params.inkColor);
  const accentColor = params.accentColor ?? '#1533A8';
  const petalCount = Math.max(5, Math.round(params.petalCount ?? 10));
  const radiusMm = Math.max(4, params.radiusMm ?? 13.5);
  const layers = Math.max(1, Math.min(3, Math.round(params.layers ?? 2)));
  const droopRad = ((params.droopDeg ?? 0) * Math.PI) / 180;
  const petalShape = params.petalShape ?? 'daisy';
  const prefix = params.idPrefix ?? `fiore-rad-${hashSeed(seed)}`;
  const baseW = getBaseWidthMm(penId);

  const axis = rotVec(normVec(socket.tangent), droopRad);
  const center = addVec(socket.pos, scaleVec(axis, radiusMm * 0.3));
  const discR = radiusMm * 0.23;
  const strokes: Stroke[] = [];

  // 1. Subtle sculpted calyx receptacle & reflexed sepals where stem meets floral head
  const calyxBase = subVec(center, scaleVec(axis, discR * 0.72));
  strokes.push(
    ...buildCalyxReceptacle(
      socket,
      calyxBase,
      axis,
      radiusMm * 0.78,
      penId,
      inkColor,
      prefix,
      seed,
      'FioreRadiale',
      strokes.length
    )
  );

  const accentPreset = PEN_PRESETS[accentPenId];
  const wideAccent = (accentPreset?.baseWidthMm ?? 0.35) > 1.2;

  // 2. Soft translucent pigment blush strokes tucked delicately at inner petal throats (under ink!)
  const blushCount = Math.min(petalCount, Math.max(5, Math.round(petalCount * 0.65)));
  for (let b = 0; b < blushCount; b++) {
    const angle =
      Math.atan2(axis.y, axis.x) +
      (b / blushCount) * Math.PI * 2 +
      (rng() - 0.5) * 0.16;
    const bDir: Vec2 = { x: Math.cos(angle), y: Math.sin(angle) };
    const bNorm = perpLeft(bDir);
    const blushStart = addVec(center, scaleVec(bDir, discR * 0.96));
    const blushMid = addVec(
      addVec(center, scaleVec(bDir, radiusMm * 0.39)),
      scaleVec(bNorm, (rng() - 0.5) * radiusMm * 0.08)
    );
    const blushEnd = addVec(center, scaleVec(bDir, radiusMm * (0.5 + rng() * 0.12)));
    const blushSpine = fitHobbySpline([blushStart, blushMid, blushEnd], 1.0, 0.9);
    if (blushSpine.length > 0) {
      const targetW = Math.min(1.15, Math.max(0.42, radiusMm * 0.075));
      strokes.push({
        id: `${prefix}-blush-${b}`,
        spine: blushSpine,
        direction: 1,
        order: strokes.length,
        seed: `${seed}:blush:${b}`,
        penId: accentPenId,
        inkColor: accentColor,
        penUpBefore: true,
        ...(wideAccent
          ? {
              penOverrides: {
                baseWidthMm: targetW,
                minWidthMm: targetW * 0.6,
                maxWidthMm: targetW * 1.28,
              },
            }
          : {}),
        meta: { role: 'petal-accent', module: 'FioreRadiale' },
      });
    }
  }

  // 3. Layered organic Hobby-ruffled petals with delicate central fold veins
  for (let layer = 0; layer < layers; layer++) {
    const isOuter = layer === 0;
    const layerScale = 1 - layer * 0.17;
    const count = isOuter ? petalCount : Math.max(5, petalCount - 2);
    const phaseShift = layer * (Math.PI / count);

    for (let p = 0; p < count; p++) {
      const baseAngle =
        Math.atan2(axis.y, axis.x) +
        phaseShift +
        (p / count) * Math.PI * 2 +
        (rng() - 0.5) * 0.1;
      const pDir: Vec2 = { x: Math.cos(baseAngle), y: Math.sin(baseAngle) };
      const pNorm = perpLeft(pDir);

      const lenJitter = 0.89 + rng() * 0.2;
      const pLen = radiusMm * layerScale * lenJitter;
      const baseSpread =
        petalShape === 'anemone'
          ? 0.52
          : petalShape === 'cosmos'
            ? 0.45
            : 0.31;
      const halfW = Math.min(
        radiusMm * 0.36,
        ((Math.PI * radiusMm) / count) * baseSpread * layerScale * (0.9 + rng() * 0.18)
      );

      const pBaseL = addVec(
        addVec(center, scaleVec(pDir, discR * 0.88)),
        scaleVec(pNorm, halfW * 0.28)
      );
      const pBaseR = addVec(
        addVec(center, scaleVec(pDir, discR * 0.88)),
        scaleVec(pNorm, -halfW * 0.28)
      );
      const swayTip = (rng() - 0.5) * halfW * 0.52;
      const ruffleWave = (rng() - 0.5) * halfW * 0.18;
      const tipPos = addVec(
        addVec(center, scaleVec(pDir, pLen)),
        scaleVec(pNorm, swayTip)
      );

      let leftEdge: CubicBezier[];
      let rightEdge: CubicBezier[];

      if (petalShape === 'cosmos') {
        // Classic 3-toothed scalloped cosmos petal lip
        const lMid = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.56)),
          scaleVec(pNorm, halfW * 0.96 + swayTip * 0.3)
        );
        const rMid = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.56)),
          scaleVec(pNorm, -halfW * 0.96 + swayTip * 0.3)
        );
        const lShoulder = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.97)),
          scaleVec(pNorm, halfW * 0.58 + swayTip)
        );
        const rShoulder = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.97)),
          scaleVec(pNorm, -halfW * 0.58 + swayTip)
        );
        const lSinus = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.88)),
          scaleVec(pNorm, halfW * 0.24 + swayTip)
        );
        const rSinus = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.88)),
          scaleVec(pNorm, -halfW * 0.24 + swayTip)
        );
        const centerTooth = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.96)),
          scaleVec(pNorm, swayTip)
        );
        leftEdge = fitHobbySpline([pBaseL, lMid, lShoulder, lSinus, centerTooth], 1.15, 0.9);
        rightEdge = fitHobbySpline([pBaseR, rMid, rShoulder, rSinus, centerTooth], 1.15, 0.9);
      } else if (petalShape === 'anemone') {
        // Broad overlapping silky obovate anemone petal with softly ruffled rounded crown
        const lLow = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.44)),
          scaleVec(pNorm, halfW * 0.86 + swayTip * 0.22 + ruffleWave)
        );
        const lHigh = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.8)),
          scaleVec(pNorm, halfW * 0.88 + swayTip * 0.65 - ruffleWave * 0.7)
        );
        const rLow = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.44)),
          scaleVec(pNorm, -halfW * 0.86 + swayTip * 0.22 - ruffleWave)
        );
        const rHigh = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.8)),
          scaleVec(pNorm, -halfW * 0.88 + swayTip * 0.65 + ruffleWave * 0.7)
        );
        leftEdge = fitHobbySpline([pBaseL, lLow, lHigh, tipPos], 1.06, 0.95);
        rightEdge = fitHobbySpline([pBaseR, rLow, rHigh, tipPos], 1.06, 0.95);
      } else {
        // Slender organically-curved daisy ligulate petal with subtle ruffle undulation
        const lMid = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.48)),
          scaleVec(pNorm, halfW * 0.95 + swayTip * 0.26 + ruffleWave)
        );
        const lUpper = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.8)),
          scaleVec(pNorm, halfW * 0.68 + swayTip * 0.68)
        );
        const rMid = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.48)),
          scaleVec(pNorm, -halfW * 0.95 + swayTip * 0.26 - ruffleWave)
        );
        const rUpper = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.8)),
          scaleVec(pNorm, -halfW * 0.68 + swayTip * 0.68)
        );
        leftEdge = fitHobbySpline([pBaseL, lMid, lUpper, tipPos], 1.08, 0.92);
        rightEdge = fitHobbySpline([pBaseR, rMid, rUpper, tipPos], 1.08, 0.92);
      }

      const petalLineScale = isOuter ? 0.94 : 0.78;
      strokes.push({
        id: `${prefix}-L${layer}-P${p}-l`,
        spine: leftEdge,
        direction: 1,
        order: strokes.length,
        seed: `${seed}:p:${layer}:${p}:l`,
        penId,
        inkColor,
        penUpBefore: true,
        widthProfile: [
          { u: 0.0, widthMm: baseW * petalLineScale },
          { u: 0.65, widthMm: baseW * petalLineScale * 0.92 },
          { u: 1.0, widthMm: Math.max(0.12, baseW * petalLineScale * 0.64) },
        ],
        ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
        meta: { role: 'petal', module: 'FioreRadiale' },
      });
      strokes.push({
        id: `${prefix}-L${layer}-P${p}-r`,
        spine: rightEdge,
        direction: 1,
        order: strokes.length,
        seed: `${seed}:p:${layer}:${p}:r`,
        penId,
        inkColor,
        penUpBefore: true,
        widthProfile: [
          { u: 0.0, widthMm: baseW * petalLineScale },
          { u: 0.65, widthMm: baseW * petalLineScale * 0.92 },
          { u: 1.0, widthMm: Math.max(0.12, baseW * petalLineScale * 0.64) },
        ],
        ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
        meta: { role: 'petal', module: 'FioreRadiale' },
      });

      // Delicate hair-fine central petal fold vein in primary ink
      if (isOuter || p % 2 === 0) {
        const foldStart = addVec(center, scaleVec(pDir, discR * 1.04));
        const foldMid = addVec(
          addVec(center, scaleVec(pDir, pLen * 0.38)),
          scaleVec(pNorm, swayTip * 0.25 + ruffleWave * 0.35)
        );
        const foldEnd = addVec(
          addVec(center, scaleVec(pDir, pLen * (isOuter ? 0.64 : 0.48))),
          scaleVec(pNorm, swayTip * 0.52)
        );
        const foldSpine = fitHobbySpline([foldStart, foldMid, foldEnd], 1.05, 0.9);
        if (foldSpine.length > 0) {
          strokes.push({
            id: `${prefix}-L${layer}-P${p}-vein`,
            spine: foldSpine,
            direction: 1,
            order: strokes.length,
            seed: `${seed}:vein:${layer}:${p}`,
            penId,
            inkColor,
            penUpBefore: true,
            widthProfile: [
              { u: 0.0, widthMm: Math.max(0.13, baseW * 0.46) },
              { u: 0.65, widthMm: Math.max(0.11, baseW * 0.34) },
              { u: 1.0, widthMm: 0.09 },
            ],
            penOverrides: {
              baseWidthMm: Math.max(0.13, baseW * 0.44),
              minWidthMm: 0.09,
              maxWidthMm: Math.max(0.18, baseW * 0.5),
            },
            meta: { role: 'petal-vein', module: 'FioreRadiale' },
          });
        }
      }
    }
  }

  // 4. Disc center ring (organic slightly-wobbled Hobby circle)
  const discRingPts: Vec2[] = [];
  const discSegs = 8;
  for (let i = 0; i <= discSegs; i++) {
    const a = (i / discSegs) * Math.PI * 2;
    const rJit = discR * (0.95 + (i % discSegs === 0 ? 0.03 : rng() * 0.09));
    discRingPts.push({ x: center.x + Math.cos(a) * rJit, y: center.y + Math.sin(a) * rJit });
  }
  discRingPts[discSegs] = { ...discRingPts[0] };
  strokes.push({
    id: `${prefix}-disc`,
    spine: fitHobbySpline(discRingPts, 1.0, 1.0),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:disc`,
    penId,
    inkColor,
    penUpBefore: true,
    meta: { role: 'disc-ring', module: 'FioreRadiale' },
  });

  // 5. Crisp radiating pollen-tipped stamen filaments around the disc rim
  const stamenRingCount = Math.max(7, Math.min(12, Math.round(radiusMm * 0.72)));
  for (let s = 0; s < stamenRingCount; s++) {
    const ang = (s / stamenRingCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const sDir: Vec2 = { x: Math.cos(ang), y: Math.sin(ang) };
    const sNorm = perpLeft(sDir);
    const fStart = addVec(center, scaleVec(sDir, discR * 0.76));
    const fLen = discR * (0.58 + rng() * 0.34);
    const fMid = addVec(
      addVec(fStart, scaleVec(sDir, fLen * 0.55)),
      scaleVec(sNorm, (rng() - 0.5) * discR * 0.24)
    );
    const fTip = addVec(fStart, scaleVec(sDir, fLen));
    const filamentSpine = fitHobbySpline([fStart, fMid, fTip], 1.0, 0.9);
    strokes.push({
      id: `${prefix}-stamen-f-${s}`,
      spine: filamentSpine,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:stamen-f:${s}`,
      penId,
      inkColor,
      penUpBefore: true,
      penOverrides: { baseWidthMm: 0.15, minWidthMm: 0.1, maxWidthMm: 0.19 },
      meta: { role: 'stamen', module: 'FioreRadiale' },
    });
    strokes.push({
      id: `${prefix}-stamen-a-${s}`,
      spine: buildPollenAntherSpine(fTip, sNorm, Math.max(0.24, discR * 0.13)),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:stamen-a:${s}`,
      penId,
      inkColor: accentColor,
      penUpBefore: true,
      penOverrides: { baseWidthMm: 0.22, minWidthMm: 0.15, maxWidthMm: 0.28 },
      meta: { role: 'anther', module: 'FioreRadiale' },
    });
  }

  // 6. Refined Fibonacci phyllotaxis stippled seed heart inside disc (crisp compact points)
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const seedCount = Math.max(8, Math.min(20, Math.round(discR * 4.2)));
  for (let i = 1; i <= seedCount; i++) {
    const r = discR * 0.66 * Math.sqrt(i / seedCount);
    const a = i * goldenAngle;
    const dotPos: Vec2 = { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
    const dotR = Math.max(0.06, Math.min(0.11, discR * 0.032));
    strokes.push({
      id: `${prefix}-seed-${i}`,
      spine: [
        {
          p0: { x: dotPos.x - dotR, y: dotPos.y },
          p1: { x: dotPos.x - dotR * 0.35, y: dotPos.y + dotR * 0.4 },
          p2: { x: dotPos.x + dotR * 0.35, y: dotPos.y - dotR * 0.4 },
          p3: { x: dotPos.x + dotR, y: dotPos.y },
        },
      ],
      direction: 1,
      order: strokes.length,
      seed: `${seed}:seed:${i}`,
      penId: wideAccent ? penId : accentPenId,
      inkColor: i % 3 === 0 ? inkColor : accentColor,
      penUpBefore: true,
      penOverrides: {
        baseWidthMm: Math.min(0.46, Math.max(0.24, discR * 0.13)),
        minWidthMm: 0.2,
        maxWidthMm: Math.min(0.54, Math.max(0.28, discR * 0.16)),
      },
      meta: { role: 'disc-seed', module: 'FioreRadiale' },
    });
  }

  const circle = computeEnclosingCircle(strokes, center);
  return {
    strokes,
    center: circle.center,
    radiusMm: circle.radiusMm,
  };
}

/**
 * Builds an expressive nodding bellflower / poppy cup (`FioreCampana`) featuring a
 * sculpted calyx receptacle cup with reflexed sepals, Hobby-ruffled layered silky petals,
 * radial interior fold veins, delicate inner cup pigment blushes, central ovary crown,
 * and arcing pollen-tipped stamens.
 */
export function buildFioreCampana(
  socket: SocketFrame,
  params: FioreCampanaParams = {},
  seed: string | number = 'fiore-campana'
): FioreResult {
  const rng = mulberry32(hashSeed(seed));
  const penId: PenStrategyId = params.penId ?? 's1-fineliner-308';
  const accentPenId: PenStrategyId = params.accentPenId ?? penId;
  const inkColor = getInk(penId, params.inkColor);
  const accentColor = params.accentColor ?? '#1533A8';
  const radiusMm = Math.max(4.5, params.radiusMm ?? 12.5);
  const droopRad = ((params.droopDeg ?? 24) * Math.PI) / 180;
  const prefix = params.idPrefix ?? `fiore-camp-${hashSeed(seed)}`;
  const baseW = getBaseWidthMm(penId);

  const tIn = normVec(socket.tangent);
  const cupAxis = normVec(rotVec(tIn, droopRad));
  const cupN = perpLeft(cupAxis);
  const strokes: Stroke[] = [];

  const cupBase = addVec(
    addVec(socket.pos, scaleVec(tIn, radiusMm * 0.18)),
    scaleVec(cupAxis, radiusMm * 0.24)
  );
  const cupH = radiusMm * 1.44;
  const cupW = radiusMm * 0.88;

  const toCup = (alongFrac: number, acrossFrac: number): Vec2 =>
    addVec(
      addVec(cupBase, scaleVec(cupAxis, cupH * alongFrac)),
      scaleVec(cupN, cupW * acrossFrac)
    );

  // 1. Sculpted calyx receptacle cup + twin reflexed sepals at the neck-cup junction
  strokes.push(
    ...buildCalyxReceptacle(
      socket,
      cupBase,
      cupAxis,
      radiusMm,
      penId,
      inkColor,
      prefix,
      seed,
      'FioreCampana',
      strokes.length
    )
  );

  const campWide = (PEN_PRESETS[accentPenId]?.baseWidthMm ?? 0.35) > 1.2;

  // 2. Soft asymmetric watercolor washes tucked organically inside the silky poppy cup throat
  const washConfigs: Array<{ pts: Vec2[]; scaleW: number; tag: string }> = [
    {
      pts: [toCup(0.14, 0.16), toCup(0.46, 0.52), toCup(0.82, 0.44)],
      scaleW: 0.15,
      tag: 'l',
    },
    {
      pts: [toCup(0.16, -0.1), toCup(0.42, -0.44), toCup(0.7, -0.52)],
      scaleW: 0.13,
      tag: 'r',
    },
  ];
  for (const wc of washConfigs) {
    const washSpine = fitHobbySpline(wc.pts, 1.05, 0.9);
    const washW = Math.min(2.6, Math.max(0.85, radiusMm * wc.scaleW));
    strokes.push({
      id: `${prefix}-cup-wash-${wc.tag}`,
      spine: washSpine,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:cupwash:${wc.tag}`,
      penId: accentPenId,
      inkColor: accentColor,
      penUpBefore: true,
      ...(campWide
        ? {
            penOverrides: {
              baseWidthMm: washW,
              minWidthMm: washW * 0.65,
              maxWidthMm: washW * 1.28,
              edgeDarkening: 0.52,
              pressureFill: 0.58,
            },
          }
        : {}),
      meta: { role: 'petal-inner', module: 'FioreCampana' },
    });
  }

  // 3. Back overlapping ruffled silk crown petal rising gracefully behind the stamens
  const backRimPts: Vec2[] = [
    toCup(0.78, -0.58),
    toCup(1.06 + (rng() - 0.5) * 0.06, -0.34),
    toCup(0.98 + (rng() - 0.5) * 0.05, -0.04),
    toCup(1.1 + (rng() - 0.5) * 0.06, 0.24),
    toCup(0.82, 0.56),
  ];
  strokes.push({
    id: `${prefix}-back-crown`,
    spine: fitHobbySpline(backRimPts, 1.08, 0.9),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:back-crown`,
    penId,
    inkColor,
    penUpBefore: true,
    widthProfile: [
      { u: 0.0, widthMm: baseW * 0.72 },
      { u: 0.5, widthMm: baseW * 0.88 },
      { u: 1.0, widthMm: baseW * 0.72 },
    ],
    ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
    meta: { role: 'petal-back', module: 'FioreCampana' },
  });

  // 4. Outer left & right flaring silk cup petals with multi-wave ruffled upper lips
  for (const side of [-1, 1] as const) {
    const lipFlare = 0.96 + rng() * 0.1;
    const lipH = 0.92 + rng() * 0.08;
    const outerPts: Vec2[] = [
      cupBase,
      toCup(0.24, side * 0.62),
      toCup(0.58, side * 0.84),
      toCup(lipH, side * lipFlare),
    ];
    const outerSpine = fitHobbySpline(outerPts, 1.06, 0.9);
    strokes.push({
      id: `${prefix}-outer-${side > 0 ? 'l' : 'r'}`,
      spine: outerSpine,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:outer:${side}`,
      penId,
      inkColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: baseW * 1.12 },
        { u: 0.55, widthMm: baseW * 0.98 },
        { u: 1.0, widthMm: baseW * 0.84 },
      ],
      ...(params.wobble ? { wobble: { ...params.wobble } } : {}),
      meta: { role: 'petal-outer', module: 'FioreCampana' },
    });

    // Silky ruffled upper petal rim waving softly inward across the front lip
    const rimPts: Vec2[] = [
      toCup(lipH, side * lipFlare),
      toCup(lipH + 0.08, side * 0.68),
      toCup(lipH - 0.03, side * 0.42),
      toCup(lipH + 0.05, side * 0.14),
      toCup(lipH - 0.12, -side * 0.12),
    ];
    strokes.push({
      id: `${prefix}-rim-${side > 0 ? 'l' : 'r'}`,
      spine: fitHobbySpline(rimPts, 1.12, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:rim:${side}`,
      penId,
      inkColor,
      penUpBefore: false,
      widthProfile: [
        { u: 0.0, widthMm: baseW * 0.86 },
        { u: 0.5, widthMm: baseW * 0.95 },
        { u: 1.0, widthMm: Math.max(0.14, baseW * 0.62) },
      ],
      meta: { role: 'petal-rim', module: 'FioreCampana' },
    });
  }

  // 5. Overlapping front inner cupped petal fold + delicate radial crinkle veins
  const frontFoldCount = Math.max(2, Math.min(4, Math.round(params.petalCount ?? 3)));
  for (let i = 0; i < frontFoldCount; i++) {
    const frac = frontFoldCount === 1 ? 0 : (i / (frontFoldCount - 1)) * 2 - 1;
    const isOuterFold = Math.abs(frac) > 0.65;
    const veinPts: Vec2[] = [
      toCup(0.06, frac * 0.14),
      toCup(0.38, frac * 0.44 + (rng() - 0.5) * 0.06),
      toCup(isOuterFold ? 0.78 : 0.86, frac * (isOuterFold ? 0.56 : 0.28)),
    ];
    strokes.push({
      id: `${prefix}-fold-${i}`,
      spine: fitHobbySpline(veinPts, 1.05, 0.9),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:fold:${i}`,
      penId,
      inkColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: Math.max(0.14, baseW * 0.64) },
        { u: 0.6, widthMm: Math.max(0.12, baseW * 0.44) },
        { u: 1.0, widthMm: 0.1 },
      ],
      penOverrides: {
        baseWidthMm: Math.max(0.15, baseW * 0.54),
        minWidthMm: 0.09,
        maxWidthMm: Math.max(0.22, baseW * 0.64),
      },
      meta: { role: 'petal-vein', module: 'FioreCampana' },
    });
  }

  // 6. Miniature central poppy ovary / stigma crown nested at heart of cup
  const ovaryPts: Vec2[] = [
    toCup(0.14, -0.11),
    toCup(0.32, -0.14),
    toCup(0.4, 0),
    toCup(0.32, 0.14),
    toCup(0.14, 0.11),
  ];
  strokes.push({
    id: `${prefix}-ovary`,
    spine: fitHobbySpline(ovaryPts, 1.1, 0.9),
    direction: 1,
    order: strokes.length,
    seed: `${seed}:ovary`,
    penId,
    inkColor,
    penUpBefore: true,
    penOverrides: { baseWidthMm: Math.max(0.18, baseW * 0.72), minWidthMm: 0.12, maxWidthMm: 0.28 },
    meta: { role: 'ovary', module: 'FioreCampana' },
  });

  // 7. Graceful arcing botanical filaments tipped with crisp elliptical pollen anthers
  const stamenCount = 6;
  for (let s = 0; s < stamenCount; s++) {
    const spread = ((s / (stamenCount - 1)) * 2 - 1) * 0.52;
    const heightBoost = 1.06 + (1 - Math.abs(spread)) * 0.18 + ((s % 2) * 0.06 - 0.03);
    const stStart = toCup(0.28, spread * 0.22);
    const stMid = toCup(0.72, spread * 0.68);
    const stTip = toCup(heightBoost, spread * 0.96);
    const filSpine = fitHobbySpline([stStart, stMid, stTip], 1.02, 0.9);
    strokes.push({
      id: `${prefix}-stamen-${s}`,
      spine: filSpine,
      direction: 1,
      order: strokes.length,
      seed: `${seed}:stamen:${s}`,
      penId: campWide ? penId : accentPenId,
      inkColor: s % 2 === 0 ? inkColor : accentColor,
      penUpBefore: true,
      widthProfile: [
        { u: 0.0, widthMm: 0.18 },
        { u: 0.75, widthMm: 0.14 },
        { u: 1.0, widthMm: 0.12 },
      ],
      penOverrides: {
        baseWidthMm: 0.16,
        minWidthMm: 0.11,
        maxWidthMm: 0.22,
      },
      meta: { role: 'stamen', module: 'FioreCampana' },
    });

    const antherAxis = rotVec(cupN, spread * 0.7);
    strokes.push({
      id: `${prefix}-anther-${s}`,
      spine: buildPollenAntherSpine(stTip, antherAxis, Math.max(0.4, radiusMm * 0.044)),
      direction: 1,
      order: strokes.length,
      seed: `${seed}:anther:${s}`,
      penId,
      inkColor: accentColor,
      penUpBefore: true,
      penOverrides: {
        baseWidthMm: 0.28,
        minWidthMm: 0.18,
        maxWidthMm: 0.36,
      },
      meta: { role: 'anther', module: 'FioreCampana' },
    });
  }

  const approxCenter = addVec(cupBase, scaleVec(cupAxis, cupH * 0.56));
  const circle = computeEnclosingCircle(strokes, approxCenter);
  return {
    strokes,
    center: circle.center,
    radiusMm: circle.radiusMm,
  };
}

/**
 * Builds a nested `Gambo_S` branching spray (`Infiorescenza`) using `composeModuleChain`
 * and `dividePureSpine` branching stations.
 */
export function buildInfiorescenza(
  origin: SocketFrame,
  params: InfiorescenzaParams = {},
  seed: string | number = 'infiorescenza'
): {
  strokes: Stroke[];
  headBounds: Array<{ center: Vec2; radiusMm: number; label?: string }>;
  divisionDots: Array<{ pos: Vec2; label?: string }>;
  exit: SocketFrame;
} {
  const penId: PenStrategyId = params.penId ?? 's1-fineliner-308';
  const accentPenId: PenStrategyId = params.accentPenId ?? 's3-woody-wet';
  const inkColor = getInk(penId, params.inkColor);
  const accentColor = params.accentColor ?? '#1533A8';
  const continuity: Continuity = params.continuity ?? origin.continuity ?? 'G2';
  const mainLen = params.mainLengthMm ?? 54;
  const branchCount = Math.max(1, Math.min(4, params.branchCount ?? 2));
  const prefix = params.idPrefix ?? `infior-${hashSeed(seed)}`;

  const modPrimary = createGamboSModule(`${prefix}-main`, {
    lengthMm: mainLen * 0.62,
    swayMm: 6.2,
    divisionCount: Math.max(4, branchCount + 3),
    penId,
    inkColor,
    continuity,
    isBasalRoot: true,
    includeBasalSheath: true,
    idPrefix: `${prefix}-m1`,
  });
  const modUpper = createGamboSModule(`${prefix}-upper`, {
    lengthMm: mainLen * 0.42,
    swayMm: -3.8,
    divisionCount: 3,
    penId,
    inkColor,
    continuity,
    isBasalRoot: false,
    idPrefix: `${prefix}-m2`,
  });

  const chain = composeModuleChain(origin, [modPrimary, modUpper], continuity, seed);
  const allStrokes: Stroke[] = [...chain.strokes];
  const headBounds: Array<{ center: Vec2; radiusMm: number; label?: string }> = [];

  // Terminal blossom on top of the chained stem
  const topFlower = buildFioreRadiale(
    chain.finalExit,
    {
      petalCount: 9,
      radiusMm: 10.5,
      layers: 2,
      penId,
      accentPenId,
      inkColor,
      accentColor,
      petalShape: 'cosmos',
      idPrefix: `${prefix}-top-fiore`,
    },
    `${seed}:top`
  );
  for (const s of topFlower.strokes) {
    s.order = allStrokes.length;
    allStrokes.push(s);
  }
  headBounds.push({
    center: topFlower.center,
    radiusMm: topFlower.radiusMm,
    label: 'terminal',
  });

  // Lateral flowering shoots branching cleanly from primary stem spine
  const primaryStem = chain.strokes.find((s) => s.meta?.role === 'stem');
  if (primaryStem) {
    const stations = dividePureSpine(primaryStem.spine, branchCount, 0.34, 0.25);
    for (let b = 0; b < stations.length; b++) {
      const st = stations[b];
      const side = b % 2 === 0 ? 1 : -1;
      const branchTan = normVec(rotVec(st.tangent, side * 0.52));
      const branchSocket = createSocket(st.pos, branchTan, 'free', continuity, st.curvature * 0.5);

      const subStem = buildGamboS(
        branchSocket,
        {
          lengthMm: mainLen * 0.38,
          swayMm: side * 3.6,
          divisionCount: 2,
          leafLengthMm: 7.5,
          leafWidthMm: 2.8,
          penId,
          inkColor,
          continuity,
          isBasalRoot: false,
          idPrefix: `${prefix}-br-${b}`,
        },
        `${seed}:br:${b}`
      );
      for (const s of subStem.strokes) {
        s.order = allStrokes.length;
        allStrokes.push(s);
      }

      const bud = buildFioreCampana(
        subStem.exit,
        {
          radiusMm: 7.5,
          droopDeg: side * 22,
          penId,
          accentPenId,
          inkColor,
          accentColor,
          idPrefix: `${prefix}-bud-${b}`,
        },
        `${seed}:bud:${b}`
      );
      for (const s of bud.strokes) {
        s.order = allStrokes.length;
        allStrokes.push(s);
      }
      headBounds.push({
        center: bud.center,
        radiusMm: bud.radiusMm,
        label: `branch-${b + 1}`,
      });
    }
  }

  return {
    strokes: allStrokes,
    headBounds,
    divisionDots: chain.divisionDots,
    exit: chain.finalExit,
  };
}
