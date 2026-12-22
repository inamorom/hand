/**
 * Paradigm #2: Derivative-Graph Chain (`derivative-graph-chain`)
 *
 * Forward-growing multi-segment chained pure spine controlled strictly from the
 * starting point via interactive 1D derivative graphs (zero wobble / zero jaggedness).
 *
 * Each link drives one differential order along its normalized arc-length `u in [0, 1]`:
 * - `angle`           : theta(u) in deg
 * - `curvature`       : kappa(u) in deg/cm
 * - `curvature-rate`  : d(kappa)/ds(u) in deg/cm^2 ("rate of change of the rate of change")
 * - `curvature-accel` : d^2(kappa)/ds^2(u) in deg/cm^3
 *
 * Consecutive links join with explicit geometric continuity `G0 | G1 | G2 | G3`:
 * - `G0`: adds sharp `cornerTurnDeg` (splitting fitted cubics cleanly) & resets higher orders
 * - `G1`: preserves tangent angle `theta` & resets `kappa` / `dkappaDs`
 * - `G2`: preserves `theta` AND `kappa` smoothly across the junction
 * - `G3`: preserves `theta`, `kappa`, AND `dkappaDs` smoothly across the junction
 *
 * Coordinate space: right-handed y-up millimeters (`+x` right, `+y` up).
 */

import type { Vec2 } from './types';
import type { EnvelopeKnot } from './envelopes';
import {
  buildGeneratedCurveResult,
  registerCurveGenerator,
  type CurveGenerateOptions,
  type CurveGeneratorDescriptor,
  type GeneratedCurveResult,
} from './curveGenerators';
import {
  compileSpineGraph,
  DEG_PER_CM_TO_RAD_MM,
  evalCompiledSpineGraph,
  finalizePureSpineFromTelemetry,
  RAD_MM_TO_DEG_PER_CM,
  type PureSpineResult,
  type SpineConstructionGuide,
  type SpineInflectionPoint,
  type SpineTelemetryPoint,
} from './spineRules';

const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
/** 1 deg/cm^2 in rad/mm^2: `(pi / 180) / 100`. */
const DEG_PER_CM2_TO_RAD_MM2 = DEG / 100;
/** 1 deg/cm^3 in rad/mm^3: `(pi / 180) / 1000`. */
const DEG_PER_CM3_TO_RAD_MM3 = DEG / 1000;

/** Generous numerical guards so artistic & polynomial inputs stay finite without clipping. */
const MAX_ABS_KAPPA = 2.5;
const MAX_ABS_DKAPPA = 1.0;

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export type DerivativeDriveOrder =
  | 'angle'
  | 'curvature'
  | 'curvature-rate'
  | 'curvature-accel';

export type ChainJoinContinuity = 'G0' | 'G1' | 'G2' | 'G3';

export interface SpineChainLink {
  id: string;
  label: string;
  /** Arc length of this link in millimeters (clamped to 5..240). */
  lengthMm: number;
  driveOrder: DerivativeDriveOrder;
  /** Multiplier applied to graph values (intuitive artist slider range -3..3). */
  scale: number;
  /** Rule-3 1D knots in artist units: deg, deg/cm, deg/cm^2, or deg/cm^3. */
  knots: EnvelopeKnot[];
  /** How link `i > 0` joins link `i - 1` (`G0 | G1 | G2 | G3`). */
  joinContinuity: ChainJoinContinuity;
  /**
   * Explicit artist choice for link `i > 0`:
   * - `true` (default for smooth continuation on `G2`/`G3`, and `angle` on `G1`+):
   *   shifts/anchors the driven graph so it begins smoothly from link `i - 1`'s end state.
   * - `false`: evaluates the drawn graph raw/absolute without shifting, honoring explicit
   *   `startKappaOverrideDegPerCm` / `startKappaRateOverrideDegPerCm2` when supplied.
   */
  anchorGraphToJoin?: boolean;
  /** Sharp corner turn in degrees applied when `joinContinuity === 'G0'`. */
  cornerTurnDeg?: number;
  /** Initial curvature (deg/cm) for link 0 or after `G0`/`G1` reset (`curvature-rate` / `curvature-accel`). */
  startKappaDegPerCm?: number;
  /** Initial curvature rate (deg/cm^2) for link 0 or after `G0`/`G1`/`G2` reset (`curvature-accel`). */
  startKappaRateDegPerCm2?: number;
  /** Explicit override for initial curvature (deg/cm) on link `i > 0`, independent of link `i - 1`. */
  startKappaOverrideDegPerCm?: number;
  /** Explicit override for initial curvature rate (deg/cm^2) on link `i > 0`, independent of link `i - 1`. */
  startKappaRateOverrideDegPerCm2?: number;
  /**
   * Over how many mm a link that joins `G2` / `G3` takes over what its own graph does not carry
   * (the curvature for an `angle` graph, the curvature rate for an `angle` or `curvature` graph):
   * the link starts turning as the previous one was turning and comes back to its own graph within
   * this length (default 5 mm, never more than half the link). `0` switches it off: the join then
   * keeps only what the graph carries, and `achievedContinuity` says so.
   */
  joinBlendMm?: number;
}

export interface DerivativeChainParams {
  startAngleDeg: number;
  /** 1..6 forward-chained links. */
  links: SpineChainLink[];
}

export interface ChainLinkBoundary {
  linkIndex: number;
  linkId: string;
  label: string;
  u: number;
  sMm: number;
  pos: Vec2;
  joinContinuity: ChainJoinContinuity;
  /**
   * What the line really does at this join, measured on the two sides. It can be less than
   * `joinContinuity` (an explicit start value, a graph left absolute, a blend switched off);
   * it is never shown higher than what was asked.
   */
  achievedContinuity: ChainJoinContinuity;
  /** Whether this link's driven graph was anchored/shifted to the incoming join state. */
  anchoredToJoin?: boolean;
  thetaDeg: number;
  kappaRadMm: number;
  dkappaDsRadMm2: number;
  /** Incoming state at the end of link `linkIndex - 1` (before any G0 turn). */
  prevThetaRad?: number;
  prevKappaRadMm?: number;
  prevDkappaDsRadMm2?: number;
}

export interface DerivativeChainResult extends PureSpineResult {
  linkBoundaries: ChainLinkBoundary[];
  cornerIndices: number[];
}

export interface DerivativeChainPreset {
  label: string;
  description: string;
  params: DerivativeChainParams;
}

// ---------------------------------------------------------------------------
// Internal Utilities
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function cloneChainParams(params: DerivativeChainParams): DerivativeChainParams {
  return {
    startAngleDeg: params.startAngleDeg,
    links: params.links.map((link) => ({
      ...link,
      knots: link.knots.map((k) => ({ ...k })),
    })),
  };
}

// ---------------------------------------------------------------------------
// 6 Inspiring Presets
// ---------------------------------------------------------------------------

export const DERIVATIVE_CHAIN_PRESETS: Record<string, DerivativeChainPreset> = {
  'straight-to-bend': {
    label: 'Dritto → Curva dolce',
    description:
      'Parte rettilineo (κ = 0) poi apre progressivamente in una curva armoniosa controllata dal grafo κ(u).',
    params: {
      startAngleDeg: 85,
      links: [
        {
          id: 'link-1',
          label: 'Stelo → Arco',
          lengthMm: 85,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G2',
          knots: [
            { u: 0, v: 0, continuity: 'C0', spanMode: 'linear' },
            { u: 0.3, v: 0, continuity: 'C1', spanMode: 'auto', slope: 0, outSlope: 0 },
            { u: 0.72, v: 26, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 42, continuity: 'C2', spanMode: 'auto' },
          ],
        },
      ],
    },
  },

  'accelerating-hook': {
    label: 'Accelerazione della piega κ′',
    description:
      'Controlla direttamente il tasso di variazione della curvatura κ′(u): la piega accelera in un uncino botanico puro.',
    params: {
      startAngleDeg: 78,
      links: [
        {
          id: 'link-1',
          label: 'Uncino κ′',
          lengthMm: 82,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          startKappaDegPerCm: 2,
          knots: [
            { u: 0, v: 1, continuity: 'C2', spanMode: 'auto' },
            { u: 0.45, v: 5, continuity: 'C2', spanMode: 'auto' },
            { u: 0.8, v: 13, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 18, continuity: 'C2', spanMode: 'auto' },
          ],
        },
      ],
    },
  },

  'chain-g2-g0-g3': {
    label: 'Catena 3 tratti G2 → G0 → G3',
    description:
      'Catena multi-tratto che mette a confronto tutte le giunzioni: raccordo continuo G2, spigolo vivo G0 e accelerazione G3.',
    params: {
      startAngleDeg: 80,
      links: [
        {
          id: 'link-1',
          label: 'Base arco',
          lengthMm: 42,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G1',
          knots: [
            { u: 0, v: 4, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 24, continuity: 'C2', spanMode: 'auto' },
          ],
        },
        {
          id: 'link-2',
          label: 'Raccordo G2',
          lengthMm: 38,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G2',
          anchorGraphToJoin: true,
          knots: [
            { u: 0, v: 24, continuity: 'C2', spanMode: 'auto' },
            { u: 0.55, v: 14, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: -8, continuity: 'C2', spanMode: 'auto' },
          ],
        },
        {
          id: 'link-3',
          label: 'Spigolo G0',
          lengthMm: 36,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G0',
          anchorGraphToJoin: false,
          cornerTurnDeg: -68,
          startKappaDegPerCm: 10,
          knots: [
            { u: 0, v: 4, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 10, continuity: 'C2', spanMode: 'auto' },
          ],
        },
        {
          id: 'link-4',
          label: 'Coda G3',
          lengthMm: 40,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          anchorGraphToJoin: true,
          knots: [
            { u: 0, v: 10, continuity: 'C2', spanMode: 'auto' },
            { u: 0.6, v: 2, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: -6, continuity: 'C2', spanMode: 'auto' },
          ],
        },
      ],
    },
  },

  's-wave-kappa-rate': {
    label: 'Onda a S da κ′',
    description:
      'Onda a S bilanciata generata da una campana negativa di κ′(u): la curvatura attraversa lo zero con flesso morbido.',
    params: {
      startAngleDeg: 38,
      links: [
        {
          id: 'link-1',
          label: 'Onda S (κ′)',
          lengthMm: 92,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          startKappaDegPerCm: 36,
          knots: [
            { u: 0, v: -2, continuity: 'C2', spanMode: 'auto' },
            { u: 0.5, v: -12, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: -2, continuity: 'C2', spanMode: 'auto' },
          ],
        },
      ],
    },
  },

  'teardrop-loop': {
    label: 'Occhiello continuo da κ',
    description:
      'Profilo κ(u) a campana che stringe il raggio al culmine e si riapre fluidamente formando un occhiello continuo.',
    params: {
      startAngleDeg: 50,
      links: [
        {
          id: 'link-1',
          label: 'Occhiello κ',
          lengthMm: 115,
          driveOrder: 'curvature',
          scale: 1,
          joinContinuity: 'G2',
          knots: [
            { u: 0, v: 6, continuity: 'C2', spanMode: 'auto' },
            { u: 0.35, v: 26, continuity: 'C2', spanMode: 'auto' },
            { u: 0.56, v: 58, continuity: 'C2', spanMode: 'auto' },
            { u: 0.78, v: 22, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 4, continuity: 'C2', spanMode: 'auto' },
          ],
        },
      ],
    },
  },

  'stem-to-curl-g3': {
    label: 'Gambo dritto → Cima riccia G3',
    description:
      'Due tratti in continuità G3: gambo rettilineo che risveglia dolcemente κ′ e si innesta senza stacchi in una cima riccia.',
    params: {
      startAngleDeg: 86,
      links: [
        {
          id: 'link-1',
          label: 'Gambo',
          lengthMm: 54,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G1',
          startKappaDegPerCm: 0,
          knots: [
            { u: 0, v: 0, continuity: 'C0', spanMode: 'linear' },
            { u: 0.55, v: 0, continuity: 'C1', spanMode: 'auto', slope: 0, outSlope: 0 },
            { u: 1, v: 6, continuity: 'C2', spanMode: 'auto' },
          ],
        },
        {
          id: 'link-2',
          label: 'Cima riccia',
          lengthMm: 52,
          driveOrder: 'curvature-rate',
          scale: 1,
          joinContinuity: 'G3',
          anchorGraphToJoin: true,
          knots: [
            { u: 0, v: 6, continuity: 'C2', spanMode: 'auto' },
            { u: 0.5, v: 18, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 26, continuity: 'C2', spanMode: 'auto' },
          ],
        },
      ],
    },
  },
};

export const DEFAULT_DERIVATIVE_CHAIN_PARAMS: DerivativeChainParams = cloneChainParams(
  DERIVATIVE_CHAIN_PRESETS['stem-to-curl-g3'].params,
);

// ---------------------------------------------------------------------------
// Core Multi-Link RK4 Integrator
// ---------------------------------------------------------------------------

interface LinkIntegrationState {
  x: number;
  y: number;
  sMm: number;
  thetaRad: number;
  kappa: number;
  dkappaDs: number;
}

function buildAngleSampleGrid(
  steps: number,
  stepJumpUs: number[],
): number[] {
  const raw: number[] = [];
  for (let j = 0; j <= steps; j++) {
    raw.push(j / steps);
  }
  for (const u of stepJumpUs) {
    if (u > 1e-6 && u < 1 - 1e-6) {
      raw.push(u);
    }
  }
  raw.sort((a, b) => a - b);
  const dedup: number[] = [];
  for (const u of raw) {
    if (dedup.length === 0 || u - dedup[dedup.length - 1] > 1e-7) {
      dedup.push(u);
    }
  }
  if (dedup[dedup.length - 1] < 1) {
    dedup.push(1);
  } else {
    dedup[dedup.length - 1] = 1;
  }
  return dedup;
}

const JOIN_ORDER: readonly ChainJoinContinuity[] = ['G0', 'G1', 'G2', 'G3'];

/** The lower of two continuities: a join asked G1 that happens to be G3 is still shown as G1. */
function lowerContinuity(a: ChainJoinContinuity, b: ChainJoinContinuity): ChainJoinContinuity {
  return JOIN_ORDER[Math.min(JOIN_ORDER.indexOf(a), JOIN_ORDER.indexOf(b))];
}

/** Default length, in mm, of the stretch where a `G2` / `G3` link takes over the turning of the previous one. */
export const DEFAULT_JOIN_BLEND_MM = 5;

/**
 * Weight of the join correction along the blend: 1 at the join with flat first and second
 * derivative (so the correction gives exactly the asked curvature and rate there), 0 with
 * flat derivatives at the end (so the link goes back to its own graph without a jump).
 */
function joinEase(t: number): { w: number; d1: number; d2: number } {
  if (t >= 1) return { w: 0, d1: 0, d2: 0 };
  const m = 1 - t;
  return { w: m * m * m * (1 + 3 * t + 6 * t * t), d1: -30 * t * t * m * m, d2: -60 * t * m * (1 - 2 * t) };
}

/**
 * Length of the blend for one link: its own value or the default, at most half the link, and
 * short enough that the correction never swings the line by more than about 45 degrees
 * (`calmMm`, from the size of the jump it has to take over).
 */
function resolveJoinBlendMm(link: SpineChainLink, lengthMm: number, calmMm: number): number {
  const asked = finiteOr(link.joinBlendMm, DEFAULT_JOIN_BLEND_MM);
  if (!(asked > 0)) return 0;
  return Math.max(0, Math.min(asked, lengthMm / 2, calmMm));
}

/** What a join really keeps, from the state on its two sides. */
export function measureJoinContinuity(
  thetaBefore: number,
  kappaBefore: number,
  dkappaBefore: number,
  thetaAfter: number,
  kappaAfter: number,
  dkappaAfter: number,
): ChainJoinContinuity {
  if (Math.abs(wrapAngle(thetaAfter - thetaBefore)) > 1e-3) return 'G0';
  if (Math.abs(kappaAfter - kappaBefore) > 1e-4) return 'G1';
  if (Math.abs(dkappaAfter - dkappaBefore) > 1e-5) return 'G2';
  return 'G3';
}

function resolveAnchorToJoin(link: SpineChainLink, join: ChainJoinContinuity): boolean {
  if (typeof link.anchorGraphToJoin === 'boolean') {
    return link.anchorGraphToJoin;
  }
  if (join === 'G2' || join === 'G3') return true;
  if (join === 'G1' && link.driveOrder === 'angle') return true;
  return false;
}

function resolveStartKappaRadMm(
  linkIdx: number,
  link: SpineChainLink,
  join: ChainJoinContinuity,
  anchor: boolean,
  prevKappa: number,
): number {
  if (linkIdx === 0) {
    const rawK = link.startKappaOverrideDegPerCm ?? link.startKappaDegPerCm;
    return clamp(finiteOr(rawK, 0) * DEG_PER_CM_TO_RAD_MM, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
  }
  // Explicit artist override ALWAYS wins (never force inherited curvature against user choice)
  if (link.startKappaOverrideDegPerCm !== undefined) {
    return clamp(link.startKappaOverrideDegPerCm * DEG_PER_CM_TO_RAD_MM, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
  }
  if (join === 'G0') {
    return clamp(finiteOr(link.startKappaDegPerCm, 0) * DEG_PER_CM_TO_RAD_MM, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
  }
  if (join === 'G1') {
    if (link.anchorGraphToJoin === true) {
      return clamp(prevKappa, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
    }
    if (link.startKappaDegPerCm !== undefined) {
      return clamp(link.startKappaDegPerCm * DEG_PER_CM_TO_RAD_MM, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
    }
    if (link.anchorGraphToJoin === false) {
      return 0;
    }
    return clamp(prevKappa, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
  }
  // G2 or G3
  if (!anchor && link.startKappaDegPerCm !== undefined) {
    return clamp(link.startKappaDegPerCm * DEG_PER_CM_TO_RAD_MM, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
  }
  return clamp(prevKappa, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
}

function resolveStartDkappaRadMm2(
  linkIdx: number,
  link: SpineChainLink,
  join: ChainJoinContinuity,
  anchor: boolean,
  prevDkappa: number,
): number {
  if (linkIdx === 0) {
    const rawDk = link.startKappaRateOverrideDegPerCm2 ?? link.startKappaRateDegPerCm2;
    return clamp(finiteOr(rawDk, 0) * DEG_PER_CM2_TO_RAD_MM2, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA);
  }
  // Explicit artist override ALWAYS wins
  if (link.startKappaRateOverrideDegPerCm2 !== undefined) {
    return clamp(
      link.startKappaRateOverrideDegPerCm2 * DEG_PER_CM2_TO_RAD_MM2,
      -MAX_ABS_DKAPPA,
      MAX_ABS_DKAPPA,
    );
  }
  if (join === 'G3') {
    if (!anchor && link.startKappaRateDegPerCm2 !== undefined) {
      return clamp(
        link.startKappaRateDegPerCm2 * DEG_PER_CM2_TO_RAD_MM2,
        -MAX_ABS_DKAPPA,
        MAX_ABS_DKAPPA,
      );
    }
    return clamp(prevDkappa, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA);
  }
  return clamp(
    finiteOr(link.startKappaRateDegPerCm2, 0) * DEG_PER_CM2_TO_RAD_MM2,
    -MAX_ABS_DKAPPA,
    MAX_ABS_DKAPPA,
  );
}

export function generateDerivativeChainSpine(
  raw: Partial<DerivativeChainParams> = {},
  selectedLinkIndex = 0,
): DerivativeChainResult {
  const startAngleDeg = finiteOr(raw.startAngleDeg, DEFAULT_DERIVATIVE_CHAIN_PARAMS.startAngleDeg);
  const rawLinks =
    Array.isArray(raw.links) && raw.links.length > 0
      ? raw.links.slice(0, 6)
      : DEFAULT_DERIVATIVE_CHAIN_PARAMS.links;

  const normalizedLinks: SpineChainLink[] = rawLinks.map((link, idx) => ({
    id: link.id || `link-${idx + 1}`,
    label: link.label || `Tratto ${idx + 1}`,
    lengthMm: clamp(finiteOr(link.lengthMm, 50), 5, 240),
    driveOrder:
      link.driveOrder === 'angle' ||
      link.driveOrder === 'curvature' ||
      link.driveOrder === 'curvature-rate' ||
      link.driveOrder === 'curvature-accel'
        ? link.driveOrder
        : 'curvature',
    scale: clamp(finiteOr(link.scale, 1), -20, 20),
    knots:
      Array.isArray(link.knots) && link.knots.length > 0
        ? link.knots.map((k) => ({ ...k }))
        : [
            { u: 0, v: 0, continuity: 'C2', spanMode: 'auto' },
            { u: 1, v: 0, continuity: 'C2', spanMode: 'auto' },
          ],
    joinContinuity:
      link.joinContinuity === 'G0' ||
      link.joinContinuity === 'G1' ||
      link.joinContinuity === 'G2' ||
      link.joinContinuity === 'G3'
        ? link.joinContinuity
        : 'G2',
    anchorGraphToJoin:
      typeof link.anchorGraphToJoin === 'boolean' ? link.anchorGraphToJoin : undefined,
    joinBlendMm:
      typeof link.joinBlendMm === 'number' && Number.isFinite(link.joinBlendMm)
        ? clamp(link.joinBlendMm, 0, 120)
        : undefined,
    cornerTurnDeg:
      typeof link.cornerTurnDeg === 'number' && Number.isFinite(link.cornerTurnDeg)
        ? link.cornerTurnDeg
        : undefined,
    startKappaDegPerCm:
      typeof link.startKappaDegPerCm === 'number' && Number.isFinite(link.startKappaDegPerCm)
        ? link.startKappaDegPerCm
        : undefined,
    startKappaRateDegPerCm2:
      typeof link.startKappaRateDegPerCm2 === 'number' &&
      Number.isFinite(link.startKappaRateDegPerCm2)
        ? link.startKappaRateDegPerCm2
        : undefined,
    startKappaOverrideDegPerCm:
      typeof link.startKappaOverrideDegPerCm === 'number' &&
      Number.isFinite(link.startKappaOverrideDegPerCm)
        ? link.startKappaOverrideDegPerCm
        : undefined,
    startKappaRateOverrideDegPerCm2:
      typeof link.startKappaRateOverrideDegPerCm2 === 'number' &&
      Number.isFinite(link.startKappaRateOverrideDegPerCm2)
        ? link.startKappaRateOverrideDegPerCm2
        : undefined,
  }));

  const telemetry: SpineTelemetryPoint[] = [];
  const linkBoundaries: ChainLinkBoundary[] = [];
  const cornerIndices: number[] = [];

  let state: LinkIntegrationState = {
    x: 0,
    y: 0,
    sMm: 0,
    thetaRad: startAngleDeg * DEG,
    kappa: 0,
    dkappaDs: 0,
  };

  for (let linkIdx = 0; linkIdx < normalizedLinks.length; linkIdx++) {
    const link = normalizedLinks[linkIdx];
    const L = link.lengthMm;
    const scale = link.scale;
    const join = link.joinContinuity;
    const anchor = linkIdx > 0 ? resolveAnchorToJoin(link, join) : false;
    const steps = Math.max(16, Math.min(720, Math.ceil(L / 0.4)));
    const h = L / steps;
    const compiled = compileSpineGraph(link.knots);

    const prevTheta = state.thetaRad;
    const prevKappa = state.kappa;
    const prevDkappa = state.dkappaDs;
    const sStart = state.sMm;
    let x = state.x;
    let y = state.y;

    const cornerTurnDeg = linkIdx > 0 && join === 'G0' ? finiteOr(link.cornerTurnDeg, 0) : 0;
    const thetaIn = linkIdx > 0 && join === 'G0' ? prevTheta + cornerTurnDeg * DEG : prevTheta;
    const linkStartTelemetryIdx = telemetry.length;

    let entryTheta = thetaIn;
    let entryKappa = 0;
    let entryDkappa = 0;

    if (link.driveOrder === 'angle') {
      const g0 = evalCompiledSpineGraph(compiled, 0, 0);
      const anchorVal = linkIdx > 0 && join !== 'G0' && anchor ? g0.value : 0;

      // An angle graph carries the direction, not the turning: asked for G2 or G3, the link takes the
      // curvature (and for G3 its rate) of the previous link at the join and goes back to its own
      // graph within the blend length. Without this the three labels G1, G2, G3 drew the same line.
      const joinsInCurvature = linkIdx > 0 && anchor && (join === 'G2' || join === 'G3');
      const kappaGap = joinsInCurvature
        ? prevKappa - clamp((scale * g0.dvDu * DEG) / L, -MAX_ABS_KAPPA, MAX_ABS_KAPPA)
        : 0;
      const rateGap =
        joinsInCurvature && join === 'G3'
          ? prevDkappa - clamp((scale * g0.d2vDu2 * DEG) / (L * L), -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA)
          : 0;
      // The correction turns the line by about a fifth of (jump of curvature x length).
      const blendMm = joinsInCurvature
        ? resolveJoinBlendMm(link, L, Math.abs(kappaGap) > 1e-12 ? Math.PI / 4 / (0.2 * Math.abs(kappaGap)) : Infinity)
        : 0;

      const evalAngleAt = (u: number): { theta: number; kappa: number; dkappaDs: number } => {
        const g = evalCompiledSpineGraph(compiled, u, 0);
        let theta = thetaIn + scale * (g.value - anchorVal) * DEG;
        let kappa = (scale * g.dvDu * DEG) / L;
        let dkappaDs = (scale * g.d2vDu2 * DEG) / (L * L);
        const s = u * L;
        if (blendMm > 0 && s < blendMm) {
          const e = joinEase(s / blendMm);
          const reach = kappaGap * s + 0.5 * rateGap * s * s;
          const reach1 = kappaGap + rateGap * s;
          theta += reach * e.w;
          kappa += reach1 * e.w + (reach * e.d1) / blendMm;
          dkappaDs += rateGap * e.w + (2 * reach1 * e.d1) / blendMm + (reach * e.d2) / (blendMm * blendMm);
        }
        return {
          theta,
          kappa: clamp(kappa, -MAX_ABS_KAPPA, MAX_ABS_KAPPA),
          dkappaDs: clamp(dkappaDs, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA),
        };
      };

      // Locate any interior step discontinuities so we split RK4 intervals cleanly at exact u
      const stepJumpUs: number[] = [];
      for (let m = 0; m < compiled.spanSlopes.length; m++) {
        if (compiled.spanSlopes[m].isStep) {
          const k0 = compiled.knots[m];
          const k1 = compiled.knots[m + 1];
          if (k1.u > 1e-6 && k1.u < 1 - 1e-6 && Math.abs((k1.v - k0.v) * scale) > 1e-6) {
            stepJumpUs.push(k1.u);
          }
        }
      }
      const uGrid = buildAngleSampleGrid(steps, stepJumpUs);

      const firstEv = evalAngleAt(0);
      entryTheta = firstEv.theta;
      entryKappa = firstEv.kappa;
      entryDkappa = firstEv.dkappaDs;

      telemetry.push({
        u: 0,
        sMm: sStart,
        x,
        y,
        thetaRad: firstEv.theta,
        kappa: firstEv.kappa,
        dkappaDs: firstEv.dkappaDs,
        linkIndex: linkIdx,
      });

      let lastEmittedTheta = firstEv.theta;
      let lastEmittedKappa = firstEv.kappa;
      let lastEmittedDkappa = firstEv.dkappaDs;

      for (let j = 0; j < uGrid.length - 1; j++) {
        const uA = uGrid[j];
        const uB = uGrid[j + 1];
        const du = uB - uA;
        if (du <= 1e-12) continue;
        const ds = du * L;
        const eps = Math.min(1e-7, du * 0.01);

        const evA = evalAngleAt(uA + eps);
        const evM = evalAngleAt(0.5 * (uA + uB));
        const evB = evalAngleAt(uB - eps);

        // Detect interior step jump right at uA (crossing from left limit to right limit)
        if (j > 0 && Math.abs(wrapAngle(evA.theta - lastEmittedTheta)) > 1 * DEG) {
          const jumpIdx = telemetry.length;
          telemetry.push({
            u: 0,
            sMm: sStart + uA * L,
            x,
            y,
            thetaRad: evA.theta,
            kappa: evA.kappa,
            dkappaDs: evA.dkappaDs,
            linkIndex: linkIdx,
          });
          cornerIndices.push(jumpIdx);
        }

        // RK4 (reduces to exact Simpson quadrature when theta = theta(u))
        x += (ds / 6) * (Math.cos(evA.theta) + 4 * Math.cos(evM.theta) + Math.cos(evB.theta));
        y += (ds / 6) * (Math.sin(evA.theta) + 4 * Math.sin(evM.theta) + Math.sin(evB.theta));

        // Use exact endpoint eval unless the interval ends at a step jump boundary
        const endsAtStep =
          stepJumpUs.some((su) => Math.abs(su - uB) < 1e-6) ||
          (uB >= 1 - 1e-9 &&
            compiled.spanSlopes.length > 0 &&
            compiled.spanSlopes[compiled.spanSlopes.length - 1].isStep);
        const endEv = endsAtStep ? evB : evalAngleAt(uB);

        telemetry.push({
          u: 0,
          sMm: sStart + uB * L,
          x,
          y,
          thetaRad: endEv.theta,
          kappa: endEv.kappa,
          dkappaDs: endEv.dkappaDs,
          linkIndex: linkIdx,
        });
        lastEmittedTheta = endEv.theta;
        lastEmittedKappa = endEv.kappa;
        lastEmittedDkappa = endEv.dkappaDs;
      }

      state = {
        x,
        y,
        sMm: sStart + L,
        thetaRad: lastEmittedTheta,
        kappa: lastEmittedKappa,
        dkappaDs: lastEmittedDkappa,
      };
    } else if (link.driveOrder === 'curvature') {
      const g0 = evalCompiledSpineGraph(compiled, 0, 0);
      const kRaw0 = scale * g0.value * DEG_PER_CM_TO_RAD_MM;
      const kOffset =
        linkIdx > 0 && (join === 'G2' || join === 'G3') && anchor ? prevKappa - kRaw0 : 0;

      // A curvature graph carries the curvature, not how fast it changes: asked for G3, the link
      // takes the rate of the previous link at the join and goes back to its own graph within the blend.
      const rateGapK =
        linkIdx > 0 && join === 'G3' && anchor
          ? prevDkappa - clamp((scale * g0.dvDu * DEG_PER_CM_TO_RAD_MM) / L, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA)
          : 0;
      // The correction turns the line by about a fourteenth of (jump of rate x length squared).
      const blendMmK =
        rateGapK !== 0 ? resolveJoinBlendMm(link, L, Math.sqrt(Math.PI / 4 / (0.07 * Math.abs(rateGapK)))) : 0;

      const evalK = (u: number): { k: number; dk: number } => {
        const g = evalCompiledSpineGraph(compiled, u, 0);
        let k = scale * g.value * DEG_PER_CM_TO_RAD_MM + kOffset;
        let dk = (scale * g.dvDu * DEG_PER_CM_TO_RAD_MM) / L;
        const s = u * L;
        if (blendMmK > 0 && s < blendMmK) {
          const e = joinEase(s / blendMmK);
          k += rateGapK * s * e.w;
          dk += rateGapK * (e.w + (s * e.d1) / blendMmK);
        }
        return {
          k: clamp(k, -MAX_ABS_KAPPA, MAX_ABS_KAPPA),
          dk: clamp(dk, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA),
        };
      };

      let th = thetaIn;
      const startEv = evalK(0);
      entryTheta = th;
      entryKappa = startEv.k;
      entryDkappa = startEv.dk;

      telemetry.push({
        u: 0,
        sMm: sStart,
        x,
        y,
        thetaRad: th,
        kappa: startEv.k,
        dkappaDs: startEv.dk,
        linkIndex: linkIdx,
      });

      let curEv = startEv;
      for (let j = 0; j < steps; j++) {
        const uMid = (j + 0.5) / steps;
        const uNext = (j + 1) / steps;
        const midEv = evalK(uMid);
        const nextEv = evalK(uNext);

        const k1X = Math.cos(th);
        const k1Y = Math.sin(th);
        const k1Th = curEv.k;

        const th2 = th + 0.5 * h * k1Th;
        const k2X = Math.cos(th2);
        const k2Y = Math.sin(th2);
        const k2Th = midEv.k;

        const th3 = th + 0.5 * h * k2Th;
        const k3X = Math.cos(th3);
        const k3Y = Math.sin(th3);
        const k3Th = midEv.k;

        const th4 = th + h * k3Th;
        const k4X = Math.cos(th4);
        const k4Y = Math.sin(th4);
        const k4Th = nextEv.k;

        x += (h / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
        y += (h / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);
        th += (h / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
        curEv = nextEv;

        telemetry.push({
          u: 0,
          sMm: sStart + (j + 1) * h,
          x,
          y,
          thetaRad: th,
          kappa: curEv.k,
          dkappaDs: curEv.dk,
          linkIndex: linkIdx,
        });
      }

      state = {
        x,
        y,
        sMm: sStart + L,
        thetaRad: th,
        kappa: curEv.k,
        dkappaDs: curEv.dk,
      };
    } else if (link.driveOrder === 'curvature-rate') {
      const g0 = evalCompiledSpineGraph(compiled, 0, 0);
      const dkRaw0 = scale * g0.value * DEG_PER_CM2_TO_RAD_MM2;
      const dkOffset = linkIdx > 0 && join === 'G3' && anchor ? prevDkappa - dkRaw0 : 0;

      const evalDk = (u: number): number => {
        const g = evalCompiledSpineGraph(compiled, u, 0);
        return clamp(
          scale * g.value * DEG_PER_CM2_TO_RAD_MM2 + dkOffset,
          -MAX_ABS_DKAPPA,
          MAX_ABS_DKAPPA,
        );
      };

      let th = thetaIn;
      let k = resolveStartKappaRadMm(linkIdx, link, join, anchor, prevKappa);
      let dkCur = evalDk(0);

      entryTheta = th;
      entryKappa = k;
      entryDkappa = dkCur;

      telemetry.push({
        u: 0,
        sMm: sStart,
        x,
        y,
        thetaRad: th,
        kappa: k,
        dkappaDs: dkCur,
        linkIndex: linkIdx,
      });

      // Coupled 4-state RK4: (x', y', theta', kappa') = (cos theta, sin theta, kappa, dk(u))
      for (let j = 0; j < steps; j++) {
        const uMid = (j + 0.5) / steps;
        const uNext = (j + 1) / steps;
        const dkMid = evalDk(uMid);
        const dkNext = evalDk(uNext);

        const k1X = Math.cos(th);
        const k1Y = Math.sin(th);
        const k1Th = k;
        const k1K = dkCur;

        const th2 = th + 0.5 * h * k1Th;
        const kk2 = clamp(k + 0.5 * h * k1K, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
        const k2X = Math.cos(th2);
        const k2Y = Math.sin(th2);
        const k2Th = kk2;
        const k2K = dkMid;

        const th3 = th + 0.5 * h * k2Th;
        const kk3 = clamp(k + 0.5 * h * k2K, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
        const k3X = Math.cos(th3);
        const k3Y = Math.sin(th3);
        const k3Th = kk3;
        const k3K = dkMid;

        const th4 = th + h * k3Th;
        const kk4 = clamp(k + h * k3K, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
        const k4X = Math.cos(th4);
        const k4Y = Math.sin(th4);
        const k4Th = kk4;
        const k4K = dkNext;

        x += (h / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
        y += (h / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);
        th += (h / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
        k = clamp(
          k + (h / 6) * (k1K + 2 * k2K + 2 * k3K + k4K),
          -MAX_ABS_KAPPA,
          MAX_ABS_KAPPA,
        );
        dkCur = dkNext;

        telemetry.push({
          u: 0,
          sMm: sStart + (j + 1) * h,
          x,
          y,
          thetaRad: th,
          kappa: k,
          dkappaDs: dkCur,
          linkIndex: linkIdx,
        });
      }

      state = {
        x,
        y,
        sMm: sStart + L,
        thetaRad: th,
        kappa: k,
        dkappaDs: dkCur,
      };
    } else {
      // curvature-accel: 5-state coupled RK4
      const evalDdk = (u: number): number => {
        const g = evalCompiledSpineGraph(compiled, u, 0);
        return scale * g.value * DEG_PER_CM3_TO_RAD_MM3;
      };

      let th = thetaIn;
      let k = resolveStartKappaRadMm(linkIdx, link, join, anchor, prevKappa);
      let dk = resolveStartDkappaRadMm2(linkIdx, link, join, anchor, prevDkappa);

      entryTheta = th;
      entryKappa = k;
      entryDkappa = dk;

      telemetry.push({
        u: 0,
        sMm: sStart,
        x,
        y,
        thetaRad: th,
        kappa: k,
        dkappaDs: dk,
        linkIndex: linkIdx,
      });

      // Coupled 5-state RK4: (x', y', theta', kappa', dk') = (cos theta, sin theta, kappa, dk, ddk(u))
      let ddkCur = evalDdk(0);
      for (let j = 0; j < steps; j++) {
        const uMid = (j + 0.5) / steps;
        const uNext = (j + 1) / steps;
        const ddkMid = evalDdk(uMid);
        const ddkNext = evalDdk(uNext);

        const k1X = Math.cos(th);
        const k1Y = Math.sin(th);
        const k1Th = k;
        const k1K = dk;
        const k1Dk = ddkCur;

        const th2 = th + 0.5 * h * k1Th;
        const kk2 = clamp(k + 0.5 * h * k1K, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
        const dk2 = clamp(dk + 0.5 * h * k1Dk, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA);
        const k2X = Math.cos(th2);
        const k2Y = Math.sin(th2);
        const k2Th = kk2;
        const k2K = dk2;
        const k2Dk = ddkMid;

        const th3 = th + 0.5 * h * k2Th;
        const kk3 = clamp(k + 0.5 * h * k2K, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
        const dk3 = clamp(dk + 0.5 * h * k2Dk, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA);
        const k3X = Math.cos(th3);
        const k3Y = Math.sin(th3);
        const k3Th = kk3;
        const k3K = dk3;
        const k3Dk = ddkMid;

        const th4 = th + h * k3Th;
        const kk4 = clamp(k + h * k3K, -MAX_ABS_KAPPA, MAX_ABS_KAPPA);
        const dk4 = clamp(dk + h * k3Dk, -MAX_ABS_DKAPPA, MAX_ABS_DKAPPA);
        const k4X = Math.cos(th4);
        const k4Y = Math.sin(th4);
        const k4Th = kk4;
        const k4K = dk4;
        const k4Dk = ddkNext;

        x += (h / 6) * (k1X + 2 * k2X + 2 * k3X + k4X);
        y += (h / 6) * (k1Y + 2 * k2Y + 2 * k3Y + k4Y);
        th += (h / 6) * (k1Th + 2 * k2Th + 2 * k3Th + k4Th);
        k = clamp(
          k + (h / 6) * (k1K + 2 * k2K + 2 * k3K + k4K),
          -MAX_ABS_KAPPA,
          MAX_ABS_KAPPA,
        );
        dk = clamp(
          dk + (h / 6) * (k1Dk + 2 * k2Dk + 2 * k3Dk + k4Dk),
          -MAX_ABS_DKAPPA,
          MAX_ABS_DKAPPA,
        );
        ddkCur = ddkNext;

        telemetry.push({
          u: 0,
          sMm: sStart + (j + 1) * h,
          x,
          y,
          thetaRad: th,
          kappa: k,
          dkappaDs: dk,
          linkIndex: linkIdx,
        });
      }

      state = {
        x,
        y,
        sMm: sStart + L,
        thetaRad: th,
        kappa: k,
        dkappaDs: dk,
      };
    }

    if (linkIdx > 0) {
      const boundaryPos: Vec2 = {
        x: telemetry[linkStartTelemetryIdx].x,
        y: telemetry[linkStartTelemetryIdx].y,
      };
      linkBoundaries.push({
        linkIndex: linkIdx,
        linkId: link.id,
        label: link.label,
        u: 0,
        sMm: sStart,
        pos: boundaryPos,
        joinContinuity: join,
        achievedContinuity: lowerContinuity(
          join,
          measureJoinContinuity(prevTheta, prevKappa, prevDkappa, entryTheta, entryKappa, entryDkappa),
        ),
        anchoredToJoin: anchor,
        thetaDeg: entryTheta * RAD_TO_DEG,
        kappaRadMm: entryKappa,
        dkappaDsRadMm2: entryDkappa,
        prevThetaRad: prevTheta,
        prevKappaRadMm: prevKappa,
        prevDkappaDsRadMm2: prevDkappa,
      });

      const hasAngleJump = Math.abs(wrapAngle(entryTheta - prevTheta)) > 1 * DEG;
      if ((join === 'G0' && Math.abs(cornerTurnDeg) > 1) || hasAngleJump) {
        cornerIndices.push(linkStartTelemetryIdx);
      }
    }
  }

  // Normalize global u in [0, 1] across the entire chain
  const totalL = Math.max(1e-6, state.sMm);
  for (let i = 0; i < telemetry.length; i++) {
    telemetry[i].u = telemetry[i].sMm / totalL;
  }
  for (let i = 0; i < linkBoundaries.length; i++) {
    linkBoundaries[i].u = linkBoundaries[i].sMm / totalL;
  }

  // Deduplicate & sort corner indices strictly within interior range
  const uniqueCorners = Array.from(
    new Set(cornerIndices.filter((idx) => idx > 0 && idx < telemetry.length - 1)),
  ).sort((a, b) => a - b);

  // Construction guides & direct-on-sign handles for derivative-graph-chain
  const activeIdx = clamp(Math.floor(selectedLinkIndex), 0, normalizedLinks.length - 1);
  const th0 = startAngleDeg * DEG;
  const rayLen = Math.min(24, Math.max(10, totalL * 0.24));
  const fmtSigned = (v: number, decimals = 0): string => {
    const clean = Math.abs(v) < Math.pow(10, -(decimals + 1)) ? 0 : v;
    const sign = clean > 0 ? '+' : '';
    return `${sign}${clean.toFixed(decimals)}`;
  };

  const guides: SpineConstructionGuide[] = [
    {
      kind: 'point',
      pos: { x: 0, y: 0 },
      role: 'start',
      linkIndex: 0,
    },
    {
      kind: 'ray',
      from: { x: 0, y: 0 },
      to: { x: Math.cos(th0) * rayLen, y: Math.sin(th0) * rayLen },
      role: 'start',
      draggableId: 'chain-start-angle',
      linkIndex: 0,
      handle: {
        id: 'chain-start-angle',
        kind: 'angle',
        shortLabel: 'Angolo',
        color: '#1D4ED8',
        baseAngleRad: 0,
        initialValue: startAngleDeg,
        paramKeys: ['startAngleDeg'],
        valueText: `θ₀ ${Math.round(startAngleDeg)}°`,
        hint: `Ruota l’angolo di partenza della catena (${Math.round(startAngleDeg)}° · Shift aggancia a 5°)`,
      },
    },
  ];

  // Clickable G0/G1/G2/G3 junction badges + direct G0 corner turn arrow handles
  for (const b of linkBoundaries) {
    guides.push({
      kind: 'point',
      pos: { ...b.pos },
      label: b.joinContinuity,
      role: 'junction',
      junctionAchieved: b.achievedContinuity,
      junctionLinkIndex: b.linkIndex,
      junctionAnchored: Boolean(b.anchoredToJoin),
      linkIndex: b.linkIndex,
    });

    if (b.joinContinuity === 'G0') {
      const linkObj = normalizedLinks[b.linkIndex];
      const cornerVal = finiteOr(linkObj?.cornerTurnDeg, 0);
      const entryRad = b.thetaDeg * DEG;
      const cornerRayLen = 16;
      guides.push({
        kind: 'ray',
        from: { ...b.pos },
        to: {
          x: b.pos.x + Math.cos(entryRad) * cornerRayLen,
          y: b.pos.y + Math.sin(entryRad) * cornerRayLen,
        },
        role: 'force',
        draggableId: `chain-corner-${b.linkIndex}`,
        linkIndex: b.linkIndex,
        handle: {
          id: `chain-corner-${b.linkIndex}`,
          kind: 'angle',
          shortLabel: 'Spigolo',
          color: '#BE123C',
          baseAngleRad: b.prevThetaRad ?? 0,
          initialValue: cornerVal,
          resetValue: 0,
          paramKeys: ['cornerTurnDeg'],
          valueText: `Spigolo ${fmtSigned(cornerVal, 0)}°`,
          hint: `Ruota lo spigolo G0 del tratto ${b.linkIndex + 1} (${fmtSigned(cornerVal, 0)}° · Shift 5° · doppio clic azzera)`,
        },
      });
    }
  }

  // Selected link direct handles: length (along exit tangent) & amplitude scale (along mid normal)
  const activeLink = normalizedLinks[activeIdx];
  const activePts = telemetry.filter((pt) => pt.linkIndex === activeIdx);
  if (activeLink && activePts.length >= 2) {
    const endPt = activePts[activePts.length - 1];
    const endT: Vec2 = { x: Math.cos(endPt.thetaRad), y: Math.sin(endPt.thetaRad) };
    const isInterior = activeIdx < normalizedLinks.length - 1;
    const lenPos: Vec2 = isInterior
      ? { x: endPt.x - endT.x * 6, y: endPt.y - endT.y * 6 }
      : { x: endPt.x, y: endPt.y };

    guides.push({
      kind: 'point',
      pos: lenPos,
      draggableId: 'chain-link-length',
      linkIndex: activeIdx,
      handle: {
        id: 'chain-link-length',
        kind: 'scalar',
        shortLabel: 'Lunghezza',
        color: '#1D4ED8',
        railOrigin: lenPos,
        railAxis: endT,
        railHalfSpanMm: 20,
        initialValue: activeLink.lengthMm,
        paramKeys: ['lengthMm'],
        valueText: `T${activeIdx + 1} · ${Math.round(activeLink.lengthMm)} mm`,
        hint: `Trascina lungo il tratto ${activeIdx + 1} per variarne la lunghezza (${Math.round(activeLink.lengthMm)} mm)`,
      },
    });

    const midPt = activePts[Math.floor(activePts.length * 0.5)];
    const midPos: Vec2 = { x: midPt.x, y: midPt.y };
    const midN: Vec2 = { x: -Math.sin(midPt.thetaRad), y: Math.cos(midPt.thetaRad) };
    const scaleOff = clamp(activeLink.scale * 10, -25, 25);
    const scalePos: Vec2 = {
      x: midPos.x + midN.x * scaleOff,
      y: midPos.y + midN.y * scaleOff,
    };

    guides.push({
      kind: 'point',
      pos: scalePos,
      draggableId: 'chain-link-scale',
      linkIndex: activeIdx,
      handle: {
        id: 'chain-link-scale',
        kind: 'scalar',
        shortLabel: 'Ampiezza',
        color: '#0E7490',
        railOrigin: midPos,
        railAxis: midN,
        railHalfSpanMm: 25,
        initialValue: activeLink.scale,
        resetValue: 1,
        paramKeys: ['scale'],
        valueText: `Scala ×${activeLink.scale.toFixed(2)}`,
        hint: `Trascina lateralmente per scalare l’ampiezza del tratto ${activeIdx + 1} (×${activeLink.scale.toFixed(2)} · doppio clic ripristina 1.0)`,
      },
    });
  }

  const normalizedParams: DerivativeChainParams = {
    startAngleDeg,
    links: normalizedLinks,
  };

  let maxAbsKappaRadMm = 0;
  for (let i = 0; i < telemetry.length; i++) {
    const ak = Math.abs(telemetry[i].kappa);
    if (ak > maxAbsKappaRadMm) maxAbsKappaRadMm = ak;
  }

  const base = finalizePureSpineFromTelemetry(
    'derivative-graph-chain',
    telemetry,
    guides,
    {
      params: normalizedParams,
      linkCount: normalizedLinks.length,
      selectedLinkIndex: activeIdx,
      cornerCount: uniqueCorners.length,
      linkBoundaries,
      maxAbsKappaDegPerCm: maxAbsKappaRadMm * RAD_MM_TO_DEG_PER_CM,
    },
    { cornerIndices: uniqueCorners },
  );

  const inflections: SpineInflectionPoint[] = [];
  const infEps = 1e-4;
  let lastSignedIdx = -1;
  let lastSign = 0;
  for (let i = 0; i < telemetry.length; i++) {
    const k = telemetry[i].kappa;
    const sign = k > infEps ? 1 : k < -infEps ? -1 : 0;
    if (sign === 0) continue;
    if (lastSign !== 0 && sign !== lastSign && lastSignedIdx >= 0) {
      let lo = lastSignedIdx;
      let hi = i;
      for (let m = lastSignedIdx; m < i; m++) {
        if (
          (telemetry[m].kappa >= 0 && telemetry[m + 1].kappa <= 0) ||
          (telemetry[m].kappa <= 0 && telemetry[m + 1].kappa >= 0)
        ) {
          lo = m;
          hi = m + 1;
          break;
        }
      }
      const a = telemetry[lo];
      const b = telemetry[hi];
      const f = Math.abs(a.kappa) / Math.max(1e-9, Math.abs(a.kappa) + Math.abs(b.kappa));
      inflections.push({
        u: a.u + (b.u - a.u) * f,
        sMm: a.sMm + (b.sMm - a.sMm) * f,
        pos: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f },
      });
    }
    lastSign = sign;
    lastSignedIdx = i;
  }

  return {
    ...base,
    inflections,
    linkBoundaries,
    cornerIndices: uniqueCorners,
  };
}

// ---------------------------------------------------------------------------
// CurveGeneratorRegistry Registration (`derivative-graph-chain`)
// ---------------------------------------------------------------------------

const numParam = (raw: Record<string, unknown>, key: string, fallback: number): number =>
  typeof raw[key] === 'number' && Number.isFinite(raw[key] as number)
    ? (raw[key] as number)
    : fallback;

const strParam = (raw: Record<string, unknown>, key: string, fallback: string): string =>
  typeof raw[key] === 'string' && (raw[key] as string).length > 0
    ? (raw[key] as string)
    : fallback;

const DEFAULT_PRESET_KEY = 'stem-to-curl-g3';

const presetDefaultsMap: Record<string, Record<string, unknown>> = {};
for (const [key, preset] of Object.entries(DERIVATIVE_CHAIN_PRESETS)) {
  presetDefaultsMap[key] = {
    startAngleDeg: preset.params.startAngleDeg,
    lengthScale: 1,
    scale: 1,
  };
}

const derivativeGraphChainDescriptor: CurveGeneratorDescriptor = {
  id: 'derivative-graph-chain',
  name: 'Catena a Grafi di Derivata (θ / κ / κ′ / κ″)',
  family: 'intrinsic',
  description:
    'Spina pura multi-tratto guidata dal punto di partenza tramite grafi 1D di angolo, curvatura, tasso di curvatura o accelerazione, con giunzioni G0/G1/G2/G3.',
  paramSchema: [
    {
      key: 'preset',
      label: 'Preset catena',
      type: 'select',
      default: DEFAULT_PRESET_KEY,
      options: Object.entries(DERIVATIVE_CHAIN_PRESETS).map(([value, preset]) => ({
        value,
        label: preset.label,
      })),
    },
    {
      key: 'lengthScale',
      label: 'Scala lunghezza',
      type: 'range',
      default: 1,
      min: 0.3,
      max: 2.5,
      step: 0.05,
      unit: '×',
    },
    {
      key: 'startAngleDeg',
      label: 'Direzione iniziale',
      type: 'range',
      default: DERIVATIVE_CHAIN_PRESETS[DEFAULT_PRESET_KEY].params.startAngleDeg,
      min: -180,
      max: 180,
      step: 1,
      unit: '°',
    },
    {
      key: 'scale',
      label: 'Scala ampiezza grafo',
      type: 'range',
      default: 1,
      min: -3,
      max: 3,
      step: 0.05,
      unit: '×',
    },
  ],
  presetDefaults: presetDefaultsMap,
  generate: (params, options?: CurveGenerateOptions): GeneratedCurveResult => {
    const presetKey = strParam(params, 'preset', DEFAULT_PRESET_KEY);
    const presetEntry =
      DERIVATIVE_CHAIN_PRESETS[presetKey] ?? DERIVATIVE_CHAIN_PRESETS[DEFAULT_PRESET_KEY];
    const baseParams = cloneChainParams(presetEntry.params);

    const lengthScale = clamp(numParam(params, 'lengthScale', 1), 0.2, 4);
    const ampScale = clamp(numParam(params, 'scale', 1), -10, 10);
    const startAngleDeg = numParam(params, 'startAngleDeg', baseParams.startAngleDeg);

    const sourceLinks: SpineChainLink[] =
      Array.isArray(params.links) && params.links.length > 0
        ? (params.links as SpineChainLink[])
        : baseParams.links;

    const scaledLinks: SpineChainLink[] = sourceLinks.map((link) => ({
      ...link,
      lengthMm: clamp(link.lengthMm * lengthScale, 5, 240),
      scale: link.scale * ampScale,
      knots: link.knots.map((k) => ({ ...k })),
    }));

    const res = generateDerivativeChainSpine({
      startAngleDeg,
      links: scaledLinks,
    });

    return buildGeneratedCurveResult(
      'derivative-graph-chain',
      res.spine,
      {
        paradigmId: res.paradigmId,
        preset: presetKey,
        maxAbsKappa: res.maxAbsKappa,
        totalTurningDeg: res.totalTurningDeg,
        inflectionCount: res.inflections.length,
        linkBoundaries: res.linkBoundaries,
        cornerIndices: res.cornerIndices,
        ...res.metadata,
      },
      options,
    );
  },
};

export function registerDerivativeChainGenerator(): void {
  registerCurveGenerator(derivativeGraphChainDescriptor);
}

registerDerivativeChainGenerator();
