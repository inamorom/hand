import type { CubicBezier, HeightClass, PenStrategyId, Stroke, Vec2 } from '../core/types';
import {
  addVec,
  distVec,
  evalCubicDeriv1,
  hashSeed,
  mulberry32,
  normVec,
  scaleVec,
  subVec,
} from '../core/index';
import {
  ACCENTED_BASE_MAP,
  CALLIGRAPHY_SCALES,
  type CalligraphyScale,
  HIGH_EXIT_LETTERS,
  HIGH_JOIN,
  LOW_JOIN,
  SEGNO_B1_METRICS,
  getBaseCursiveChar,
  slantTangent,
  unitsPointToMm,
} from './metrics';

export interface GlyphSubStrokeU {
  spine: CubicBezier[];
  penUpBefore: boolean;
  role: 'body' | 'dot' | 'crossbar' | 'accent' | 'capital' | 'missing';
}

export interface GlyphRecipeU {
  char: string;
  baseChar: string;
  glyphName: string;
  advanceWidth: number;
  entryLow: { pos: Vec2; tangent: Vec2 };
  entryHigh?: { pos: Vec2; tangent: Vec2 };
  exit: { pos: Vec2; tangent: Vec2; heightClass: HeightClass };
  strokes: GlyphSubStrokeU[];
  /** True when this character has no shape yet and the "missing letter" sign stands in for it. */
  missing?: boolean;
}

export interface GlyphBuildOptions {
  highEntry?: boolean;
  variantIndex?: number;
  seed?: string | number;
}

interface KnotSpec {
  x: number;
  y: number;
  /** Outgoing direction from this knot (unit normalized internally). */
  outDir?: Vec2;
  /** Incoming direction into this knot; defaults to `outDir` for smooth G1/G2 flow. */
  inDir?: Vec2;
  /** Explicit handle length for outgoing segment (defaults to ~0.37 * chord). */
  outLen?: number;
  /** Explicit handle length for incoming segment (defaults to ~0.37 * chord). */
  inLen?: number;
}

const ENTRY_X = 8;
const LOW_EXIT_Y = 95;
const HIGH_EXIT_Y = 398;
const LOW_BRIDGE_TAN = normVec({ x: 0.86, y: 0.51 });
const HIGH_BRIDGE_TAN = normVec({ x: 0.98, y: 0.14 });

function knot(
  x: number,
  y: number,
  outDir?: Vec2,
  inDir?: Vec2,
  outLen?: number,
  inLen?: number
): KnotSpec {
  return { x, y, outDir, inDir, outLen, inLen };
}

/**
 * Converts a sequence of Hermite-style knots into clean cubic Beziers.
 * Knots with identical `inDir` & `outDir` form smooth tangent-continuous joins;
 * knots with distinct `inDir` & `outDir` form deliberate calligraphic reversals (`G0` cusps).
 */
function knotsToCubics(knots: KnotSpec[]): CubicBezier[] {
  if (knots.length < 2) return [];
  const cubics: CubicBezier[] = [];

  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[i];
    const b = knots[i + 1];
    const p0: Vec2 = { x: a.x, y: a.y };
    const p3: Vec2 = { x: b.x, y: b.y };
    const chordVec = subVec(p3, p0);
    const chord = Math.max(1e-4, distVec(p0, p3));

    const nextVec =
      i + 2 < knots.length
        ? subVec({ x: knots[i + 2].x, y: knots[i + 2].y }, p0)
        : chordVec;
    const prevVec =
      i > 0
        ? subVec(p3, { x: knots[i - 1].x, y: knots[i - 1].y })
        : chordVec;

    const outDir = normVec(a.outDir ?? prevVec);
    const inDir = normVec(b.inDir ?? b.outDir ?? nextVec);

    const outLen = a.outLen ?? chord * 0.37;
    const inLen = b.inLen ?? chord * 0.37;

    const p1 = addVec(p0, scaleVec(outDir, outLen));
    const p2 = subVec(p3, scaleVec(inDir, inLen));
    cubics.push({ p0, p1, p2, p3 });
  }

  return cubics;
}

/**
 * Compact calligraphic teardrop dot drawn downward-left so both monoline fineliners
 * and pointed flex nibs render a clean, legible point rather than an open crescent.
 */
function makeDotStroke(cx: number, cy: number, scale = 1): GlyphSubStrokeU {
  const r = 11 * scale;
  const spine = knotsToCubics([
    knot(cx + r * 0.45, cy + r * 0.85, { x: -0.35, y: -0.94 }, undefined, r * 0.55, r * 0.45),
    knot(cx - r * 0.15, cy - r * 0.75, { x: -0.82, y: 0.42 }, { x: -0.22, y: -0.97 }, r * 0.45, r * 0.55),
    knot(cx - r * 0.65, cy + r * 0.15, undefined, { x: 0.45, y: 0.89 }, undefined, r * 0.45),
  ]);
  return { spine, penUpBefore: true, role: 'dot' };
}

function makeGraveAccent(cx: number, cy: number): GlyphSubStrokeU {
  const spine = knotsToCubics([
    knot(cx - 46, cy + 88, { x: 0.78, y: -0.62 }, undefined, 30, 30),
    knot(cx + 38, cy - 2, undefined, { x: 0.74, y: -0.67 }, undefined, 30),
  ]);
  return { spine, penUpBefore: true, role: 'accent' };
}

/**
 * Drawn top-right to bottom-left (authentic calligraphic downstroke) so pointed-flex
 * nibs produce matching weight on `é` alongside `à è ì ò ù`.
 */
function makeAcuteAccent(cx: number, cy: number): GlyphSubStrokeU {
  const spine = knotsToCubics([
    knot(cx + 50, cy + 90, { x: -0.78, y: -0.62 }, undefined, 30, 30),
    knot(cx - 36, cy - 2, undefined, { x: -0.74, y: -0.67 }, undefined, 30),
  ]);
  return { spine, penUpBefore: true, role: 'accent' };
}

interface VariationProfile {
  widthScale: number;
  bowlBulge: number;
  loopBoost: number;
  exitXOffset: number;
  exitYJitter: number;
}

function getVariationProfile(
  char: string,
  variantIndex: number,
  seed: string | number
): VariationProfile {
  const idx = ((variantIndex % 4) + 4) % 4;
  if (idx === 0 && seed === 'canonical') {
    return {
      widthScale: 1,
      bowlBulge: 0,
      loopBoost: 0,
      exitXOffset: 0,
      exitYJitter: 0,
    };
  }
  const rng = mulberry32(hashSeed(`${seed}:${char}:v${idx}`));
  // Subtle structural breathing so v0..v3 are visibly organic yet rhythmically unified
  const slotWidthBias = [0.0, 0.036, -0.032, 0.018][idx];
  const slotBowlBias = [0, 10, -8, 5][idx];
  const slotLoopBias = [0, 12, -10, 7][idx];
  const slotExitY = [0, 1.8, -1.8, 0.9][idx];

  return {
    widthScale: 1 + slotWidthBias + (rng() - 0.5) * 0.018,
    bowlBulge: slotBowlBias + (rng() - 0.5) * 4,
    loopBoost: slotLoopBias + (rng() - 0.5) * 5,
    exitXOffset: (rng() - 0.5) * 6,
    exitYJitter: Math.max(-2.6, Math.min(2.6, slotExitY + (rng() - 0.5) * 1.4)),
  };
}

/**
 * Applies deterministic per-variant structural modulation while pinning the entry knot
 * (`idx === 0`) to its exact socket coordinates so inter-glyph joins never step or gap.
 */
function scaleKnots(
  knots: KnotSpec[],
  v: VariationProfile,
  pinFirst = true,
  anchorX = ENTRY_X
): KnotSpec[] {
  return knots.map((k, idx) => {
    if (pinFirst && idx === 0) {
      return { ...k };
    }
    let x = anchorX + (k.x - anchorX) * v.widthScale;
    let y = k.y;
    const isLast = idx === knots.length - 1;

    if (!isLast) {
      if (k.y > 460) y += v.loopBoost * 0.82;
      if (k.y < -80) y -= v.loopBoost * 0.82;
      if (k.x < 105 && k.y > 110 && k.y < 330) x -= v.bowlBulge * 0.5;
      if (k.x > 130 && k.x < 230 && k.y > 350 && k.y < 430) y += v.bowlBulge * 0.25;
    } else {
      x += v.exitXOffset;
    }
    return { ...k, x, y };
  });
}

/**
 * Glides around the UPPER-LEFT EXTERIOR shoulder of oval-entry letters (`a, c, d, g, o, q`)
 * so the counter remains 100% open and unslashed across fineliner, flex, and broad-nib pens.
 */
function buildOvalEntryPath(
  highEntry: boolean,
  topCrownX: number,
  topCrownY: number,
  topRightX: number,
  topRightY: number
): KnotSpec[] {
  if (highEntry) {
    return [
      knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 48, 30),
      knot(topCrownX, topCrownY + 2, { x: 1, y: -0.04 }, { x: 1, y: 0.06 }, 40, 48),
      knot(topRightX, topRightY, undefined, { x: 0.72, y: -0.68 }, undefined, 32),
    ];
  }
  return [
    knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 48, 30),
    knot(64, 268, { x: 0.42, y: 0.91 }, { x: 0.32, y: 0.95 }, 60, 56),
    knot(topCrownX, topCrownY, { x: 1, y: -0.04 }, { x: 0.98, y: 0.16 }, 40, 46),
    knot(topRightX, topRightY, undefined, { x: 0.72, y: -0.68 }, undefined, 32),
  ];
}

function buildLowercaseRecipe(
  rawChar: string,
  highEntry: boolean,
  variantIndex: number,
  seed: string | number
): GlyphRecipeU {
  const baseChar = getBaseCursiveChar(rawChar);
  const v = getVariationProfile(baseChar, variantIndex, seed);
  const isHighExit = HIGH_EXIT_LETTERS.has(baseChar);
  const exitY = (isHighExit ? HIGH_EXIT_Y : LOW_EXIT_Y) + v.exitYJitter;

  const wrap = (knots: KnotSpec[]) => knotsToCubics(scaleKnots(knots, v, true, ENTRY_X));
  const wrapFree = (knots: KnotSpec[]) => knotsToCubics(scaleKnots(knots, v, false, 160));

  let strokes: GlyphSubStrokeU[] = [];

  switch (baseChar) {
    case 'a': {
      const topCrownX = 166;
      const topCrownY = 408;
      const topRightX = 250;
      const topRightY = 364;
      const lead = buildOvalEntryPath(highEntry, topCrownX, topCrownY, topRightX, topRightY);
      const leadLast = lead[lead.length - 1];
      leadLast.outDir = { x: -0.72, y: 0.68 };
      leadLast.outLen = 32;

      const body: KnotSpec[] = [
        ...lead,
        knot(topCrownX, topCrownY, { x: -1, y: -0.05 }, { x: -1, y: 0.04 }, 48, 40),
        knot(54, 198, { x: -0.03, y: -1 }, undefined, 82, 80),
        knot(158, -10, { x: 1, y: 0.06 }, undefined, 54, 48),
        knot(264, 378, { x: 0.02, y: -1 }, { x: 0.24, y: 0.97 }, 118, 76), // crisp top-right stem cusp
        knot(264, 92, { x: 0.04, y: -1 }, undefined, 40, 56),
        knot(302, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(364, exitY, undefined, LOW_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'b': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 46, 28),
            knot(126, 488, { x: 0.62, y: 0.88 }, undefined, 54, 48),
          ]
        : [
            knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30),
            knot(134, 382, { x: 0.56, y: 0.9 }, undefined, 76, 72),
          ];
      const body: KnotSpec[] = [
        ...start,
        knot(192, 646, { x: -0.14, y: 1 }, undefined, 36, 48),
        knot(152, 708, { x: -1, y: -0.12 }, undefined, 30, 28),
        knot(100, 604, { x: -0.1, y: -1 }, undefined, 88, 44),
        knot(96, 190, { x: -0.02, y: -1 }, undefined, 74, 86),
        knot(174, -10, { x: 1, y: 0.06 }, undefined, 58, 48),
        knot(272, 200, { x: 0.02, y: 1 }, undefined, 68, 76),
        knot(246, 356, { x: 0.72, y: -0.52 }, { x: -0.45, y: 0.89 }, 14, 30), // graceful light italic b tuck
        knot(278, 352, { x: 0.96, y: 0.28 }, undefined, 22, 14),
        knot(344, exitY, undefined, HIGH_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'c': {
      const topCrownX = 166;
      const topCrownY = 408;
      const topRightX = 240;
      const topRightY = 352;
      const lead = buildOvalEntryPath(highEntry, topCrownX, topCrownY, topRightX, topRightY);
      const last = lead[lead.length - 1];
      last.outDir = { x: -0.64, y: 0.76 };
      last.outLen = 30;

      const body: KnotSpec[] = [
        ...lead,
        knot(topCrownX, topCrownY, { x: -1, y: -0.05 }, { x: -1, y: 0.04 }, 48, 38),
        knot(54, 202, { x: -0.02, y: -1 }, undefined, 82, 80),
        knot(164, -10, { x: 1, y: 0.08 }, undefined, 56, 48),
        knot(308, exitY, undefined, LOW_BRIDGE_TAN, undefined, 36),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'd': {
      const topCrownX = 164;
      const topCrownY = 408;
      const topRightX = 248;
      const topRightY = 364;
      const lead = buildOvalEntryPath(highEntry, topCrownX, topCrownY, topRightX, topRightY);
      const last = lead[lead.length - 1];
      last.outDir = { x: -0.72, y: 0.68 };
      last.outLen = 32;

      const body: KnotSpec[] = [
        ...lead,
        knot(topCrownX, topCrownY, { x: -1, y: -0.05 }, { x: -1, y: 0.04 }, 48, 40),
        knot(54, 198, { x: -0.03, y: -1 }, undefined, 82, 80),
        knot(158, -10, { x: 1, y: 0.06 }, undefined, 54, 48),
        knot(262, 384, { x: 0.08, y: 1 }, { x: 0.24, y: 0.97 }, 104, 76),
        knot(274, 698, { x: -0.03, y: -1 }, { x: 0.04, y: 1 }, 120, 96), // tall Italian retrace ascender
        knot(266, 92, { x: 0.04, y: -1 }, undefined, 40, 74),
        knot(304, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(370, exitY, undefined, LOW_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'e': {
      const body: KnotSpec[] = highEntry
        ? [
            // Smooth high entry sweeping across and closing cleanly into a classic cursive e eye
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 40, 24),
            knot(118, 304, { x: 0.96, y: 0.14 }, { x: 0.86, y: -0.51 }, 34, 42),
            knot(218, 354, { x: -0.18, y: 0.98 }, { x: 0.42, y: 0.91 }, 26, 28),
            knot(160, 412, { x: -1, y: -0.05 }, undefined, 46, 36),
            knot(56, 204, { x: -0.02, y: -1 }, undefined, 82, 78),
            knot(168, -10, { x: 1, y: 0.08 }, undefined, 56, 48),
            knot(310, exitY, undefined, LOW_BRIDGE_TAN, undefined, 36),
          ]
        : [
            knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 54, 30),
            knot(146, 218, { x: 0.78, y: 0.64 }, undefined, 44, 46),
            knot(224, 342, { x: -0.18, y: 0.98 }, undefined, 30, 36),
            knot(164, 412, { x: -1, y: -0.05 }, undefined, 46, 36),
            knot(56, 204, { x: -0.02, y: -1 }, undefined, 82, 78),
            knot(168, -10, { x: 1, y: 0.08 }, undefined, 56, 48),
            knot(310, exitY, undefined, LOW_BRIDGE_TAN, undefined, 36),
          ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'f': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 46, 28),
            knot(130, 492, { x: 0.6, y: 0.88 }, undefined, 52, 48),
          ]
        : [
            knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30),
            knot(134, 384, { x: 0.56, y: 0.9 }, undefined, 74, 72),
          ];
      const body: KnotSpec[] = [
        ...start,
        knot(192, 648, { x: -0.14, y: 1 }, undefined, 34, 46),
        knot(152, 708, { x: -1, y: -0.14 }, undefined, 28, 28),
        knot(104, 606, { x: -0.07, y: -1 }, undefined, 90, 42),
        knot(104, 180, { x: -0.02, y: -1 }, undefined, 95, 95),
        knot(102, -236, { x: 0.06, y: -1 }, undefined, 36, 95),
        knot(148, -300, { x: 1, y: 0.12 }, undefined, 34, 26),
        knot(204, -214, { x: -0.16, y: 1 }, undefined, 68, 36),
        knot(142, 4, { x: 0.52, y: 0.85 }, { x: -0.34, y: 0.94 }, 36, 46),
        knot(198, 52, { x: 0.92, y: 0.36 }, undefined, 34, 30),
        knot(298, exitY, undefined, LOW_BRIDGE_TAN, undefined, 32),
      ];
      const crossbar = wrapFree([
        knot(36, 372, { x: 0.98, y: 0.14 }, undefined, 62, 36),
        knot(142, 386, { x: 0.99, y: 0.09 }, undefined, 46, 46),
        knot(252, 394, undefined, { x: 0.98, y: 0.06 }, undefined, 46),
      ]);
      strokes = [
        { spine: wrap(body), penUpBefore: false, role: 'body' },
        { spine: crossbar, penUpBefore: true, role: 'crossbar' },
      ];
      break;
    }

    case 'g': {
      const topCrownX = 164;
      const topCrownY = 408;
      const topRightX = 248;
      const topRightY = 364;
      const lead = buildOvalEntryPath(highEntry, topCrownX, topCrownY, topRightX, topRightY);
      const last = lead[lead.length - 1];
      last.outDir = { x: -0.72, y: 0.68 };
      last.outLen = 32;

      const body: KnotSpec[] = [
        ...lead,
        knot(topCrownX, topCrownY, { x: -1, y: -0.05 }, { x: -1, y: 0.04 }, 48, 40),
        knot(54, 198, { x: -0.03, y: -1 }, undefined, 82, 80),
        knot(158, -10, { x: 1, y: 0.06 }, undefined, 54, 48),
        knot(262, 378, { x: 0.02, y: -1 }, { x: 0.24, y: 0.97 }, 118, 76),
        knot(248, -236, { x: -0.1, y: -1 }, undefined, 36, 96),
        knot(174, -300, { x: -1, y: 0.1 }, undefined, 38, 36),
        knot(106, -220, { x: 0.26, y: 0.96 }, undefined, 62, 36),
        knot(222, -10, { x: 0.82, y: 0.57 }, undefined, 56, 60),
        knot(368, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'h': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 46, 28),
            knot(126, 492, { x: 0.62, y: 0.88 }, undefined, 52, 48),
          ]
        : [
            knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30),
            knot(134, 384, { x: 0.56, y: 0.9 }, undefined, 76, 72),
          ];
      const body: KnotSpec[] = [
        ...start,
        knot(190, 648, { x: -0.14, y: 1 }, undefined, 34, 46),
        knot(150, 708, { x: -1, y: -0.14 }, undefined, 28, 28),
        knot(102, 606, { x: -0.06, y: -1 }, undefined, 90, 42),
        knot(100, 2, { x: 0.14, y: 0.99 }, { x: -0.03, y: -1 }, 96, 95),
        knot(204, 408, { x: 1, y: 0.02 }, undefined, 46, 56),
        knot(290, 256, { x: 0.03, y: -1 }, undefined, 64, 52),
        knot(294, 82, { x: 0.04, y: -1 }, undefined, 36, 46),
        knot(332, -8, { x: 0.98, y: 0.22 }, undefined, 28, 20),
        knot(410, exitY, undefined, LOW_BRIDGE_TAN, undefined, 30),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'i': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 32, 20),
            knot(72, 370, { x: 0.84, y: 0.54 }, undefined, 26, 24),
          ]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 56, 30)];
      const body: KnotSpec[] = [
        ...start,
        knot(126, 404, { x: 0.02, y: -1 }, { x: 0.44, y: 0.9 }, 92, 54),
        knot(130, 86, { x: 0.05, y: -1 }, undefined, 38, 56),
        knot(168, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(244, exitY, undefined, LOW_BRIDGE_TAN, undefined, 28),
      ];
      const dot = makeDotStroke(130 + v.bowlBulge * 0.2, 514 + v.loopBoost * 0.35);
      strokes = [
        { spine: wrap(body), penUpBefore: false, role: 'body' },
        dot,
      ];
      break;
    }

    case 'j': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 32, 20),
            knot(74, 370, { x: 0.84, y: 0.54 }, undefined, 26, 24),
          ]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 56, 30)];
      const body: KnotSpec[] = [
        ...start,
        knot(134, 404, { x: 0, y: -1 }, { x: 0.44, y: 0.9 }, 114, 54),
        knot(124, -236, { x: -0.08, y: -1 }, undefined, 36, 96),
        knot(64, -300, { x: -1, y: 0.1 }, undefined, 32, 30),
        knot(8, -220, { x: 0.24, y: 0.97 }, undefined, 58, 32),
        knot(116, -12, { x: 0.82, y: 0.57 }, undefined, 52, 56),
        knot(252, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      const dot = makeDotStroke(134 + v.bowlBulge * 0.2, 514 + v.loopBoost * 0.35);
      strokes = [
        { spine: wrap(body), penUpBefore: false, role: 'body' },
        dot,
      ];
      break;
    }

    case 'k': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 46, 28),
            knot(126, 492, { x: 0.62, y: 0.88 }, undefined, 52, 48),
          ]
        : [
            knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30),
            knot(134, 384, { x: 0.56, y: 0.9 }, undefined, 76, 72),
          ];
      const body: KnotSpec[] = [
        ...start,
        knot(188, 648, { x: -0.14, y: 1 }, undefined, 34, 46),
        knot(150, 708, { x: -1, y: -0.14 }, undefined, 28, 28),
        knot(100, 606, { x: -0.06, y: -1 }, undefined, 90, 42),
        knot(98, 2, { x: 0.16, y: 0.98 }, { x: -0.03, y: -1 }, 96, 95),
        knot(208, 406, { x: 1, y: -0.05 }, undefined, 38, 48),
        knot(264, 314, { x: -0.12, y: -1 }, undefined, 38, 36),
        knot(134, 214, { x: 0.78, y: -0.62 }, { x: -0.94, y: -0.16 }, 44, 46),
        knot(258, 24, { x: 0.44, y: -0.88 }, undefined, 16, 48),
        knot(302, -8, { x: 0.98, y: 0.22 }, undefined, 26, 18),
        knot(380, exitY, undefined, LOW_BRIDGE_TAN, undefined, 30),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'l': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 46, 28),
            knot(124, 492, { x: 0.62, y: 0.88 }, undefined, 50, 48),
          ]
        : [
            knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30),
            knot(132, 384, { x: 0.56, y: 0.9 }, undefined, 74, 70),
          ];
      const body: KnotSpec[] = [
        ...start,
        knot(186, 646, { x: -0.14, y: 1 }, undefined, 36, 46),
        knot(146, 708, { x: -1, y: -0.12 }, undefined, 30, 28),
        knot(94, 604, { x: -0.06, y: -1 }, undefined, 90, 44),
        knot(96, 180, { x: -0.02, y: -1 }, undefined, 72, 84),
        knot(152, -10, { x: 0.98, y: 0.22 }, undefined, 38, 36),
        knot(256, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'm': {
      const archStart = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 62, 32)];
      const body: KnotSpec[] = [
        ...archStart,
        knot(100, 408, { x: 1, y: -0.02 }, undefined, 34, 38),
        knot(148, 240, { x: 0.02, y: -1 }, undefined, 68, 54),
        knot(146, 2, { x: 0.14, y: 0.99 }, { x: -0.02, y: -1 }, 96, 72),
        knot(244, 408, { x: 1, y: -0.02 }, undefined, 34, 46),
        knot(290, 240, { x: 0.02, y: -1 }, undefined, 68, 54),
        knot(288, 2, { x: 0.14, y: 0.99 }, { x: -0.02, y: -1 }, 96, 72),
        knot(386, 408, { x: 1, y: -0.02 }, undefined, 34, 46),
        knot(432, 240, { x: 0.02, y: -1 }, undefined, 68, 54),
        knot(434, 76, { x: 0.04, y: -1 }, undefined, 32, 42),
        knot(470, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(538, exitY, undefined, LOW_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'n': {
      const archStart = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 62, 32)];
      const body: KnotSpec[] = [
        ...archStart,
        knot(102, 408, { x: 1, y: -0.02 }, undefined, 36, 38),
        knot(150, 240, { x: 0.02, y: -1 }, undefined, 68, 54),
        knot(148, 2, { x: 0.14, y: 0.99 }, { x: -0.02, y: -1 }, 96, 72),
        knot(248, 408, { x: 1, y: -0.02 }, undefined, 36, 48),
        knot(294, 240, { x: 0.02, y: -1 }, undefined, 68, 54),
        knot(296, 76, { x: 0.04, y: -1 }, undefined, 32, 42),
        knot(332, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(400, exitY, undefined, LOW_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'o': {
      const topCrownX = 162;
      const topCrownY = 408;
      const topRightX = 242;
      const topRightY = 368;
      const lead = buildOvalEntryPath(highEntry, topCrownX, topCrownY, topRightX, topRightY);
      const last = lead[lead.length - 1];
      last.outDir = { x: -0.72, y: 0.68 };
      last.outLen = 30;

      const body: KnotSpec[] = [
        ...lead,
        knot(topCrownX, topCrownY, { x: -1, y: -0.05 }, { x: -1, y: 0.04 }, 48, 40),
        knot(52, 198, { x: -0.03, y: -1 }, undefined, 82, 80),
        knot(160, -10, { x: 1, y: 0.06 }, undefined, 54, 48),
        knot(264, 208, { x: -0.02, y: 1 }, undefined, 62, 78),
        knot(232, 382, { x: 0.36, y: -0.92 }, { x: -0.52, y: 0.85 }, 18, 30), // clean inner closure & upper o-tie
        knot(266, 356, { x: 0.96, y: 0.28 }, undefined, 26, 18),
        knot(344, exitY, undefined, HIGH_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'p': {
      const start = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 38, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30)];
      const body: KnotSpec[] = [
        ...start,
        knot(126, 404, { x: -0.02, y: -1 }, { x: 0.44, y: 0.9 }, 112, 48),
        knot(120, -295, { x: 0.04, y: 1 }, { x: -0.03, y: -1 }, 125, 112), // clean retrace stem up
        knot(134, 272, { x: 0.32, y: 0.95 }, undefined, 54, 76),
        knot(226, 408, { x: 1, y: -0.04 }, undefined, 42, 42),
        knot(296, 204, { x: 0.02, y: -1 }, undefined, 72, 76),
        knot(204, -10, { x: -1, y: 0.06 }, undefined, 40, 48),
        knot(144, 44, { x: 0.92, y: -0.36 }, { x: -0.74, y: 0.67 }, 36, 24), // gentle bottom-left curl
        knot(260, 0, { x: 0.95, y: 0.31 }, undefined, 38, 38),
        knot(376, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'q': {
      const topCrownX = 164;
      const topCrownY = 408;
      const topRightX = 248;
      const topRightY = 364;
      const lead = buildOvalEntryPath(highEntry, topCrownX, topCrownY, topRightX, topRightY);
      const last = lead[lead.length - 1];
      last.outDir = { x: -0.72, y: 0.68 };
      last.outLen = 32;

      const body: KnotSpec[] = [
        ...lead,
        knot(topCrownX, topCrownY, { x: -1, y: -0.05 }, { x: -1, y: 0.04 }, 48, 40),
        knot(54, 198, { x: -0.03, y: -1 }, undefined, 82, 80),
        knot(158, -10, { x: 1, y: 0.06 }, undefined, 54, 48),
        knot(262, 378, { x: 0.02, y: -1 }, { x: 0.24, y: 0.97 }, 118, 76),
        knot(260, -242, { x: 0.14, y: -1 }, undefined, 32, 96),
        knot(308, -300, { x: 1, y: 0.16 }, undefined, 26, 22),
        knot(352, -206, { x: -0.32, y: 0.95 }, undefined, 56, 34),
        knot(272, 2, { x: 0.92, y: 0.38 }, undefined, 36, 40),
        knot(382, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'r': {
      // Unmistakable classic Italian cursive `r`: crisp left downstem + balanced rising shoulder arch
      // exiting naturally at `y ≈ 400` (high exit) — zero confusion with `v` or `n`!
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 28, 20),
            knot(56, 386, { x: 0.88, y: 0.46 }, undefined, 24, 22),
          ]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30)];
      const body: KnotSpec[] = [
        ...start,
        knot(104, 408, { x: -0.02, y: -1 }, { x: 0.42, y: 0.91 }, 110, 44), // crisp top-left stem peak
        knot(100, 2, { x: 0.1, y: 0.99 }, { x: -0.03, y: -1 }, 96, 98), // primary downstroke + smooth foot retrace
        knot(124, 268, { x: 0.3, y: 0.95 }, undefined, 52, 62),
        knot(196, 408, { x: 1, y: -0.06 }, { x: 0.96, y: 0.26 }, 30, 40), // balanced cursive r top-right arch
        knot(242, 374, { x: 0.94, y: 0.34 }, { x: 0.7, y: -0.71 }, 22, 18), // signature subtle cursive r dip/lip
        knot(302, exitY, undefined, HIGH_BRIDGE_TAN, undefined, 24),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 's': {
      const start = highEntry
        ? [
            // Smooth high hairline glide with delicate dip rising cleanly into the s peak
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 40, 22),
            knot(104, 372, { x: 0.94, y: 0.34 }, { x: 0.94, y: -0.32 }, 34, 36),
          ]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 60, 32)];
      const body: KnotSpec[] = [
        ...start,
        knot(174, 414, { x: 0.84, y: -0.54 }, { x: 0.42, y: 0.91 }, 48, 48), // crisp slightly-proud top peak
        knot(232, 184, { x: -0.06, y: -1 }, undefined, 68, 66), // generous rounded S belly
        knot(146, -10, { x: -1, y: 0.05 }, undefined, 36, 46),
        knot(72, 46, { x: 0.76, y: -0.58 }, { x: -0.62, y: 0.78 }, 38, 26), // soft inward teardrop turn
        knot(190, 12, { x: 0.95, y: 0.3 }, undefined, 40, 40),
        knot(312, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 't': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 40, 22),
            knot(94, 488, { x: 0.56, y: 0.83 }, undefined, 42, 40),
          ]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 66, 34)];
      const body: KnotSpec[] = [
        ...start,
        knot(144, 602, { x: 0, y: -1 }, { x: 0.26, y: 0.97 }, 118, 76), // 3/4 ascender retrace
        knot(148, 86, { x: 0.04, y: -1 }, undefined, 38, 66),
        knot(186, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(272, exitY, undefined, LOW_BRIDGE_TAN, undefined, 30),
      ];
      const crossbar = wrapFree([
        knot(46, 368, { x: 0.98, y: 0.16 }, undefined, 54, 30),
        knot(152, 384, { x: 0.99, y: 0.12 }, undefined, 42, 42),
        knot(254, 396, undefined, { x: 0.98, y: 0.08 }, undefined, 40),
      ]);
      strokes = [
        { spine: wrap(body), penUpBefore: false, role: 'body' },
        { spine: crossbar, penUpBefore: true, role: 'crossbar' },
      ];
      break;
    }

    case 'u': {
      const start = highEntry
        ? [
            knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 32, 20),
            knot(72, 372, { x: 0.84, y: 0.54 }, undefined, 26, 24),
          ]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 58, 30)];
      const body: KnotSpec[] = [
        ...start,
        knot(124, 404, { x: 0.02, y: -1 }, { x: 0.42, y: 0.91 }, 96, 52),
        knot(132, 92, { x: 0.05, y: -1 }, undefined, 38, 56),
        knot(202, -10, { x: 1, y: 0.1 }, undefined, 42, 34),
        knot(286, 404, { x: 0.02, y: -1 }, { x: 0.34, y: 0.94 }, 96, 86),
        knot(290, 86, { x: 0.04, y: -1 }, undefined, 36, 58),
        knot(328, -8, { x: 0.98, y: 0.22 }, undefined, 26, 20),
        knot(396, exitY, undefined, LOW_BRIDGE_TAN, undefined, 28),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'v': {
      const start = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 60, 32)];
      const body: KnotSpec[] = [
        ...start,
        knot(96, 408, { x: 0.98, y: -0.14 }, undefined, 36, 36),
        knot(146, 175, { x: 0.04, y: -1 }, undefined, 72, 64),
        knot(204, -10, { x: 1, y: 0.1 }, undefined, 42, 34),
        knot(284, 228, { x: 0.16, y: 0.99 }, undefined, 62, 62),
        knot(272, 368, { x: 0.72, y: -0.58 }, { x: -0.35, y: 0.94 }, 16, 24), // crisp cursive v top-right tuck
        knot(296, 362, { x: 0.94, y: 0.34 }, undefined, 20, 14),
        knot(346, exitY, undefined, HIGH_BRIDGE_TAN, undefined, 24),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'w': {
      const start = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 60, 32)];
      const body: KnotSpec[] = [
        ...start,
        knot(92, 408, { x: 0.98, y: -0.14 }, undefined, 34, 34),
        knot(138, 168, { x: 0.05, y: -1 }, undefined, 68, 56),
        knot(190, -10, { x: 1, y: 0.1 }, undefined, 36, 28),
        knot(266, 402, { x: 0.02, y: -1 }, { x: 0.28, y: 0.96 }, 86, 76),
        knot(276, 140, { x: 0.06, y: -1 }, undefined, 54, 48),
        knot(334, -10, { x: 1, y: 0.1 }, undefined, 38, 32),
        knot(426, 230, { x: 0.16, y: 0.99 }, undefined, 62, 62),
        knot(416, 368, { x: 0.72, y: -0.58 }, { x: -0.35, y: 0.94 }, 16, 24), // crisp cursive w top-right tuck
        knot(440, 362, { x: 0.94, y: 0.34 }, undefined, 20, 14),
        knot(490, exitY, undefined, HIGH_BRIDGE_TAN, undefined, 24),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'x': {
      const start = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 60, 32)];
      const body: KnotSpec[] = [
        ...start,
        knot(106, 406, { x: 0.96, y: -0.25 }, undefined, 38, 36),
        knot(184, 198, { x: 0.56, y: -0.82 }, undefined, 56, 56),
        knot(268, -6, { x: 0.96, y: 0.32 }, undefined, 36, 36),
        knot(364, exitY, undefined, LOW_BRIDGE_TAN, undefined, 32),
      ];
      const cross = wrapFree([
        knot(296, 406, { x: -0.78, y: -0.62 }, undefined, 48, 30),
        knot(184, 198, { x: -0.58, y: -0.82 }, undefined, 54, 54),
        knot(76, -8, undefined, { x: -0.78, y: -0.62 }, undefined, 42),
      ]);
      strokes = [
        { spine: wrap(body), penUpBefore: false, role: 'body' },
        { spine: cross, penUpBefore: true, role: 'crossbar' },
      ];
      break;
    }

    case 'y': {
      const start = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 60, 32)];
      const body: KnotSpec[] = [
        ...start,
        knot(96, 408, { x: 0.98, y: -0.14 }, undefined, 36, 36),
        knot(144, 165, { x: 0.04, y: -1 }, undefined, 68, 56),
        knot(200, -10, { x: 1, y: 0.1 }, undefined, 40, 34),
        knot(270, 404, { x: 0.02, y: -1 }, { x: 0.34, y: 0.94 }, 118, 86),
        knot(252, -236, { x: -0.1, y: -1 }, undefined, 36, 96),
        knot(176, -300, { x: -1, y: 0.1 }, undefined, 36, 36),
        knot(106, -220, { x: 0.26, y: 0.96 }, undefined, 62, 36),
        knot(222, -12, { x: 0.82, y: 0.57 }, undefined, 56, 60),
        knot(372, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    case 'z': {
      const start = highEntry
        ? [knot(ENTRY_X, HIGH_JOIN, HIGH_BRIDGE_TAN, undefined, 36, 22)]
        : [knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 60, 32)];
      const body: KnotSpec[] = [
        ...start,
        knot(116, 408, { x: 1, y: -0.02 }, undefined, 42, 38),
        knot(220, 388, { x: -0.58, y: -0.82 }, { x: 0.88, y: -0.46 }, 48, 34),
        knot(126, 188, { x: 0.94, y: 0.18 }, { x: -0.78, y: -0.62 }, 40, 44), // refined cursive z waist
        knot(226, 92, { x: -0.04, y: -1 }, undefined, 66, 42),
        knot(200, -240, { x: -0.12, y: -1 }, undefined, 34, 84),
        knot(136, -300, { x: -1, y: 0.12 }, undefined, 34, 32),
        knot(76, -220, { x: 0.28, y: 0.96 }, undefined, 58, 34),
        knot(192, -10, { x: 0.82, y: 0.57 }, undefined, 54, 56),
        knot(346, exitY, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }

    default: {
      const body: KnotSpec[] = [
        knot(ENTRY_X, LOW_JOIN, LOW_BRIDGE_TAN, undefined, 64, 34),
        knot(160, 400, { x: 0.8, y: -0.6 }, undefined, 68, 68),
        knot(316, LOW_EXIT_Y, undefined, LOW_BRIDGE_TAN, undefined, 52),
      ];
      strokes = [{ spine: wrap(body), penUpBefore: false, role: 'body' }];
      break;
    }
  }

  // Handle accented Italian vowels cleanly (visual optical centering above slanted x-height)
  if (rawChar === 'à' || rawChar === 'è' || rawChar === 'ò' || rawChar === 'ù') {
    const cx = baseChar === 'a' || baseChar === 'o' ? 166 : baseChar === 'u' ? 202 : 168;
    strokes.push(makeGraveAccent(cx, 502));
  } else if (rawChar === 'é') {
    strokes.push(makeAcuteAccent(168, 502));
  } else if (rawChar === 'ì') {
    strokes = strokes.filter((s) => s.role !== 'dot');
    strokes.push(makeGraveAccent(132, 502));
  }

  const firstBody = strokes[0].spine[0];
  const lastBody = strokes[0].spine[strokes[0].spine.length - 1];
  const actualStartPos = firstBody ? { ...firstBody.p0 } : { x: ENTRY_X, y: highEntry ? HIGH_JOIN : LOW_JOIN };
  const actualStartTan = firstBody
    ? normVec(evalCubicDeriv1(firstBody, 0))
    : highEntry
      ? HIGH_BRIDGE_TAN
      : LOW_BRIDGE_TAN;
  const exitPos = lastBody ? { ...lastBody.p3 } : { x: 340, y: exitY };
  const exitTan = lastBody
    ? normVec(evalCubicDeriv1(lastBody, 1))
    : isHighExit
      ? HIGH_BRIDGE_TAN
      : LOW_BRIDGE_TAN;

  // Consistent positive inter-glyph bridge span (~14u at tracking=1.0) across all variants
  const advanceWidth = Math.max(160, exitPos.x + 6);

  return {
    char: rawChar,
    baseChar,
    glyphName: highEntry
      ? `${rawChar}.alta`
      : variantIndex > 0
        ? `${rawChar}.v${variantIndex + 1}`
        : rawChar,
    advanceWidth,
    entryLow: highEntry
      ? { pos: { x: ENTRY_X, y: LOW_JOIN }, tangent: LOW_BRIDGE_TAN }
      : { pos: actualStartPos, tangent: actualStartTan },
    entryHigh: highEntry
      ? { pos: actualStartPos, tangent: actualStartTan }
      : { pos: { x: ENTRY_X, y: HIGH_JOIN }, tangent: HIGH_BRIDGE_TAN },
    exit: {
      pos: exitPos,
      tangent: exitTan,
      heightClass: isHighExit ? 'high' : 'low',
    },
    strokes,
  };
}

function buildUppercaseRecipe(
  rawChar: string,
  variantIndex: number,
  seed: string | number
): GlyphRecipeU {
  const v = getVariationProfile(rawChar, variantIndex, seed);
  const wrap = (knots: KnotSpec[], anchorX = 240) =>
    knotsToCubics(scaleKnots(knots, v, false, anchorX));

  switch (rawChar) {
    case 'A': {
      const leg = wrap([
        knot(48, 46, { x: 0.72, y: -0.69 }, undefined, 28, 20),
        knot(94, 0, { x: 0.92, y: 0.4 }, undefined, 46, 26),
        knot(214, 290, { x: 0.52, y: 0.85 }, undefined, 90, 86),
        knot(338, 626, { x: 0.04, y: -1 }, { x: 0.42, y: 0.91 }, 155, 86),
        knot(356, 128, { x: 0.08, y: -1 }, undefined, 48, 95),
        knot(406, -8, { x: 0.98, y: 0.3 }, undefined, 36, 28),
        knot(530, LOW_EXIT_Y, undefined, LOW_BRIDGE_TAN, undefined, 42),
      ]);
      const bar: GlyphSubStrokeU = {
        spine: wrap([
          knot(138, 232, { x: 0.96, y: 0.18 }, undefined, 68, 40),
          knot(296, 254, { x: 0.98, y: 0.08 }, undefined, 54, 54),
          knot(425, 242, undefined, { x: 0.92, y: -0.22 }, undefined, 48),
        ]),
        penUpBefore: true,
        role: 'crossbar',
      };
      const exitPos = leg[leg.length - 1].p3;
      const exitTan = normVec(evalCubicDeriv1(leg[leg.length - 1], 1));
      return {
        char: 'A',
        baseChar: 'A',
        glyphName: 'A',
        advanceWidth: exitPos.x + 6,
        entryLow: { pos: leg[0].p0, tangent: normVec(evalCubicDeriv1(leg[0], 0)) },
        exit: { pos: exitPos, tangent: exitTan, heightClass: 'low' },
        strokes: [{ spine: leg, penUpBefore: false, role: 'capital' }, bar],
      };
    }

    case 'F': {
      // Clean regal calligraphic F: flowing S-stem + distinct top roof flourish + crisp midbar
      const stem = wrap([
        knot(222, 608, { x: -0.18, y: -0.98 }, undefined, 96, 40),
        knot(170, 290, { x: -0.16, y: -0.98 }, undefined, 92, 92),
        knot(116, 4, { x: -0.96, y: 0.24 }, undefined, 32, 38),
        knot(48, 52, undefined, { x: -0.24, y: 0.97 }, undefined, 26),
      ]);
      const capRoof: GlyphSubStrokeU = {
        spine: wrap([
          knot(104, 578, { x: 0.68, y: 0.73 }, undefined, 42, 26),
          knot(226, 632, { x: 0.98, y: -0.1 }, undefined, 62, 56),
          knot(384, 606, { x: 0.96, y: 0.24 }, undefined, 42, 54),
          knot(446, 632, undefined, { x: 0.72, y: 0.68 }, undefined, 24),
        ]),
        penUpBefore: true,
        role: 'crossbar',
      };
      const midBar: GlyphSubStrokeU = {
        spine: wrap([
          knot(112, 336, { x: 0.98, y: 0.12 }, undefined, 56, 36),
          knot(320, 344, undefined, { x: 0.96, y: -0.14 }, undefined, 48),
        ]),
        penUpBefore: true,
        role: 'crossbar',
      };
      return {
        char: 'F',
        baseChar: 'F',
        glyphName: 'F',
        advanceWidth: 458 * v.widthScale,
        entryLow: { pos: stem[0].p0, tangent: normVec(evalCubicDeriv1(stem[0], 0)) },
        exit: { pos: { x: 400, y: LOW_JOIN }, tangent: { x: 1, y: 0.2 }, heightClass: 'free' },
        strokes: [{ spine: stem, penUpBefore: false, role: 'capital' }, capRoof, midBar],
      };
    }

    case 'G': {
      // Authentic calligraphic cursive capital G: bold rounded C-bowl + iconic horizontal inward shelf + crisp drop stem
      const body = wrap([
        knot(374, 544, { x: -0.52, y: 0.85 }, undefined, 46, 30),
        knot(246, 626, { x: -1, y: -0.04 }, undefined, 78, 62),
        knot(82, 312, { x: -0.04, y: -1 }, undefined, 118, 118),
        knot(218, -10, { x: 1, y: 0.04 }, undefined, 78, 72),
        knot(376, 174, { x: 0.08, y: 0.99 }, undefined, 58, 74),
        knot(378, 306, { x: -1, y: 0.02 }, { x: 0.02, y: 1 }, 42, 46), // G shelf corner
        knot(268, 308, { x: 1, y: -0.02 }, { x: -1, y: 0.02 }, 44, 34), // inward horizontal spur
        knot(378, 306, { x: -0.02, y: -1 }, { x: 1, y: -0.02 }, 98, 32), // exact single-track drop down right leg
        knot(374, 54, { x: 0.06, y: -1 }, undefined, 32, 68),
        knot(418, -8, { x: 0.98, y: 0.22 }, undefined, 32, 22),
        knot(520, LOW_EXIT_Y, undefined, LOW_BRIDGE_TAN, undefined, 36),
      ]);
      const exitPos = body[body.length - 1].p3;
      const exitTan = normVec(evalCubicDeriv1(body[body.length - 1], 1));
      return {
        char: 'G',
        baseChar: 'G',
        glyphName: 'G',
        advanceWidth: exitPos.x + 6,
        entryLow: { pos: body[0].p0, tangent: normVec(evalCubicDeriv1(body[0], 0)) },
        exit: { pos: exitPos, tangent: exitTan, heightClass: 'low' },
        strokes: [{ spine: body, penUpBefore: false, role: 'capital' }],
      };
    }

    case 'L': {
      const body = wrap([
        knot(146, 488, { x: 0.86, y: 0.51 }, undefined, 58, 30),
        knot(308, 622, { x: -0.82, y: 0.56 }, undefined, 58, 46),
        knot(172, 588, { x: -0.42, y: -0.91 }, undefined, 80, 54),
        knot(114, 134, { x: -0.22, y: -0.97 }, undefined, 48, 86),
        knot(58, 12, { x: 0.9, y: 0.44 }, { x: -0.94, y: -0.34 }, 46, 26),
        knot(216, -10, { x: 1, y: 0.14 }, undefined, 70, 64),
        knot(372, 18, { x: 0.92, y: 0.42 }, undefined, 42, 46),
        knot(468, LOW_EXIT_Y, undefined, LOW_BRIDGE_TAN, undefined, 34),
      ]);
      const exitPos = body[body.length - 1].p3;
      const exitTan = normVec(evalCubicDeriv1(body[body.length - 1], 1));
      return {
        char: 'L',
        baseChar: 'L',
        glyphName: 'L',
        advanceWidth: exitPos.x + 6,
        entryLow: { pos: body[0].p0, tangent: normVec(evalCubicDeriv1(body[0], 0)) },
        exit: { pos: exitPos, tangent: exitTan, heightClass: 'low' },
        strokes: [{ spine: body, penUpBefore: false, role: 'capital' }],
      };
    }

    case 'P': {
      const stem = wrap([
        knot(96, 536, { x: 0.64, y: 0.77 }, undefined, 32, 20),
        knot(172, 616, { x: -0.08, y: -1 }, { x: 0.92, y: 0.36 }, 122, 34),
        knot(138, 120, { x: -0.14, y: -0.99 }, undefined, 52, 95),
        knot(92, 4, { x: -0.98, y: 0.25 }, undefined, 28, 28),
        knot(44, 48, undefined, { x: -0.22, y: 0.97 }, undefined, 22),
      ]);
      const bowl: GlyphSubStrokeU = {
        spine: wrap([
          knot(144, 566, { x: 0.65, y: 0.76 }, undefined, 44, 30),
          knot(278, 624, { x: 1, y: -0.05 }, undefined, 62, 54),
          knot(404, 468, { x: -0.02, y: -1 }, undefined, 62, 58),
          knot(264, 322, { x: -1, y: 0.08 }, undefined, 60, 56),
          knot(162, 358, undefined, { x: -0.62, y: 0.78 }, undefined, 26),
        ]),
        penUpBefore: true,
        role: 'capital',
      };
      return {
        char: 'P',
        baseChar: 'P',
        glyphName: 'P',
        advanceWidth: 462 * v.widthScale,
        entryLow: { pos: stem[0].p0, tangent: normVec(evalCubicDeriv1(stem[0], 0)) },
        exit: { pos: { x: 420, y: LOW_JOIN }, tangent: { x: 1, y: 0.2 }, heightClass: 'free' },
        strokes: [{ spine: stem, penUpBefore: false, role: 'capital' }, bowl],
      };
    }

    case 'S': {
      // Grand balanced Italian cursive capital S with generous upper loop and un-pinched lower belly
      const body = wrap([
        knot(56, 122, { x: 0.64, y: 0.77 }, undefined, 88, 40),
        knot(284, 536, { x: 0.36, y: 0.93 }, undefined, 44, 74),
        knot(236, 628, { x: -0.98, y: 0.14 }, undefined, 48, 38),
        knot(152, 520, { x: 0.22, y: -0.97 }, undefined, 50, 48),
        knot(320, 212, { x: 0.08, y: -0.99 }, undefined, 82, 82),
        knot(186, -12, { x: -1, y: 0.04 }, undefined, 58, 62),
        knot(68, 72, { x: 0.56, y: -0.82 }, { x: -0.42, y: 0.91 }, 36, 36),
        knot(214, 6, { x: 0.96, y: 0.28 }, undefined, 52, 48),
        knot(436, LOW_EXIT_Y, undefined, LOW_BRIDGE_TAN, undefined, 44),
      ]);
      const exitPos = body[body.length - 1].p3;
      const exitTan = normVec(evalCubicDeriv1(body[body.length - 1], 1));
      return {
        char: 'S',
        baseChar: 'S',
        glyphName: 'S',
        advanceWidth: exitPos.x + 6,
        entryLow: { pos: body[0].p0, tangent: normVec(evalCubicDeriv1(body[0], 0)) },
        exit: { pos: exitPos, tangent: exitTan, heightClass: 'low' },
        strokes: [{ spine: body, penUpBefore: false, role: 'capital' }],
      };
    }

    default: {
      const lower = rawChar.toLowerCase();
      const base = buildLowercaseRecipe(lower, false, variantIndex, seed);
      const scaleX = 1.38;
      const scaleY = 1.48;
      const scaledStrokes: GlyphSubStrokeU[] = base.strokes.map((st, idx) => ({
        ...st,
        role: idx === 0 ? 'capital' : st.role,
        spine: st.spine.map((seg) => ({
          p0: { x: seg.p0.x * scaleX, y: seg.p0.y * scaleY },
          p1: { x: seg.p1.x * scaleX, y: seg.p1.y * scaleY },
          p2: { x: seg.p2.x * scaleX, y: seg.p2.y * scaleY },
          p3: { x: seg.p3.x * scaleX, y: seg.p3.y * scaleY },
        })),
      }));
      return {
        char: rawChar,
        baseChar: rawChar,
        glyphName: rawChar,
        advanceWidth: base.advanceWidth * scaleX,
        entryLow: {
          pos: { x: base.entryLow.pos.x * scaleX, y: base.entryLow.pos.y * scaleY },
          tangent: base.entryLow.tangent,
        },
        exit: {
          pos: { x: base.exit.pos.x * scaleX, y: Math.min(LOW_JOIN, base.exit.pos.y) },
          tangent: base.exit.tangent,
          heightClass: 'free',
        },
        strokes: scaledStrokes,
      };
    }
  }
}

function buildPunctuationRecipe(rawChar: string): GlyphRecipeU {
  switch (rawChar) {
    case '·': {
      const dot = makeDotStroke(95, 225, 0.9);
      return {
        char: '·',
        baseChar: '·',
        glyphName: 'periodcentered',
        advanceWidth: 210,
        entryLow: { pos: { x: 95, y: 225 }, tangent: { x: 1, y: 0 } },
        exit: { pos: { x: 185, y: LOW_JOIN }, tangent: { x: 1, y: 0 }, heightClass: 'free' },
        strokes: [dot],
      };
    }
    case '.': {
      const dot = makeDotStroke(85, 22, 0.9);
      return {
        char: '.',
        baseChar: '.',
        glyphName: 'period',
        advanceWidth: 190,
        entryLow: { pos: { x: 85, y: 22 }, tangent: { x: 1, y: 0 } },
        exit: { pos: { x: 170, y: LOW_JOIN }, tangent: { x: 1, y: 0 }, heightClass: 'free' },
        strokes: [dot],
      };
    }
    case ',': {
      const spine = knotsToCubics([
        knot(88, 36, { x: 0.7, y: -0.7 }, undefined, 18, 14),
        knot(96, -18, { x: -0.4, y: -0.9 }, undefined, 22, 18),
        knot(48, -96, undefined, { x: -0.78, y: -0.62 }, undefined, 18),
      ]);
      return {
        char: ',',
        baseChar: ',',
        glyphName: 'comma',
        advanceWidth: 195,
        entryLow: { pos: { x: 88, y: 36 }, tangent: { x: 1, y: 0 } },
        exit: { pos: { x: 175, y: LOW_JOIN }, tangent: { x: 1, y: 0 }, heightClass: 'free' },
        strokes: [{ spine, penUpBefore: true, role: 'dot' }],
      };
    }
    case '-': {
      const spine = knotsToCubics([
        knot(45, 210, { x: 0.99, y: 0.08 }, undefined, 48, 30),
        knot(195, 218, undefined, { x: 0.99, y: 0.05 }, undefined, 48),
      ]);
      return {
        char: '-',
        baseChar: '-',
        glyphName: 'hyphen',
        advanceWidth: 250,
        entryLow: { pos: { x: 45, y: 210 }, tangent: { x: 1, y: 0 } },
        exit: { pos: { x: 220, y: LOW_JOIN }, tangent: { x: 1, y: 0 }, heightClass: 'free' },
        strokes: [{ spine, penUpBefore: true, role: 'crossbar' }],
      };
    }
    default: {
      const dot = makeDotStroke(85, 200, 0.85);
      return {
        char: rawChar,
        baseChar: rawChar,
        glyphName: rawChar,
        advanceWidth: 195,
        entryLow: { pos: { x: 85, y: 200 }, tangent: { x: 1, y: 0 } },
        exit: { pos: { x: 175, y: LOW_JOIN }, tangent: { x: 1, y: 0 }, heightClass: 'free' },
        strokes: [dot],
      };
    }
  }
}

/** Punctuation that has a drawn shape. The other marks (`: ; ! ?`) are still missing letters. */
const DRAWN_PUNCTUATION = new Set(['·', '.', ',', '-']);

/** Accented capitals: the capital with the accent of the lowercase letter above it. */
const ACCENTED_CAPITALS: Record<string, { base: string; accent: 'grave' | 'acute' }> = {
  À: { base: 'A', accent: 'grave' },
  È: { base: 'E', accent: 'grave' },
  É: { base: 'E', accent: 'acute' },
  Ì: { base: 'I', accent: 'grave' },
  Ò: { base: 'O', accent: 'grave' },
  Ù: { base: 'U', accent: 'grave' },
};

/** Name of the "missing letter" sign, the same a font uses. */
export const MISSING_GLYPH_NAME = '.notdef';

/** Gap in units between the top of a capital and its accent. */
const CAPITAL_ACCENT_GAP_U = 70;

/**
 * True when the handwriting has a real shape for this character. Everything else
 * (digits, symbols, letters of other alphabets) is drawn as the "missing letter" sign.
 */
export function isGlyphAvailable(ch: string): boolean {
  if (ch.length !== 1) return false;
  if (ch >= 'a' && ch <= 'z') return true;
  if (ch >= 'A' && ch <= 'Z') return true;
  if (ACCENTED_BASE_MAP[ch] !== undefined) return true;
  if (ACCENTED_CAPITALS[ch] !== undefined) return true;
  return DRAWN_PUNCTUATION.has(ch);
}

function straightSegment(a: Vec2, b: Vec2): CubicBezier {
  return {
    p0: { ...a },
    p1: { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 },
    p2: { x: a.x + ((b.x - a.x) * 2) / 3, y: a.y + ((b.y - a.y) * 2) / 3 },
    p3: { ...b },
  };
}

/**
 * The "missing letter" sign: an upright box with a diagonal through it, tall enough not to be
 * mistaken for a letter. It never joins its neighbours, so it cannot pass for part of a word.
 */
function buildMissingGlyphRecipe(rawChar: string): GlyphRecipeU {
  const left = 70;
  const right = 300;
  const bottom = 0;
  const top = 560;
  const box: CubicBezier[] = [
    straightSegment({ x: left, y: bottom }, { x: left, y: top }),
    straightSegment({ x: left, y: top }, { x: right, y: top }),
    straightSegment({ x: right, y: top }, { x: right, y: bottom }),
    straightSegment({ x: right, y: bottom }, { x: left, y: bottom }),
  ];
  const slash: CubicBezier[] = [straightSegment({ x: left, y: bottom }, { x: right, y: top })];
  return {
    char: rawChar,
    baseChar: rawChar,
    glyphName: MISSING_GLYPH_NAME,
    advanceWidth: 380,
    entryLow: { pos: { x: left, y: bottom }, tangent: { x: 0, y: 1 } },
    exit: { pos: { x: right, y: bottom }, tangent: { x: 1, y: 0 }, heightClass: 'free' },
    strokes: [
      { spine: box, penUpBefore: true, role: 'missing' },
      { spine: slash, penUpBefore: true, role: 'missing' },
    ],
    missing: true,
  };
}

/** A capital with its accent above: the dot of the I goes away, as on the lowercase letter. */
function buildAccentedCapitalRecipe(
  rawChar: string,
  variantIndex: number,
  seed: string | number,
): GlyphRecipeU {
  const spec = ACCENTED_CAPITALS[rawChar];
  const capital = buildUppercaseRecipe(spec.base, variantIndex, seed);
  const strokes = capital.strokes.filter((st) => st.role !== 'dot');
  let minX = Infinity;
  let maxX = -Infinity;
  let top = -Infinity;
  for (const st of strokes) {
    for (const seg of st.spine) {
      for (const pt of [seg.p0, seg.p3]) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > top) top = pt.y;
      }
    }
  }
  const cx = Number.isFinite(minX) ? (minX + maxX) / 2 : capital.advanceWidth / 2;
  const cy = (Number.isFinite(top) ? top : SEGNO_B1_METRICS.capHeight) + CAPITAL_ACCENT_GAP_U;
  strokes.push(spec.accent === 'acute' ? makeAcuteAccent(cx, cy) : makeGraveAccent(cx, cy));
  return { ...capital, char: rawChar, baseChar: rawChar, glyphName: rawChar, strokes };
}

export function isPunctuationChar(ch: string): boolean {
  return (
    ch === '·' ||
    ch === ',' ||
    ch === '.' ||
    ch === '-' ||
    ch === ':' ||
    ch === ';' ||
    ch === '!' ||
    ch === '?'
  );
}

export function isUppercaseLetter(ch: string): boolean {
  return ch.length === 1 && ((ch >= 'A' && ch <= 'Z') || ACCENTED_CAPITALS[ch] !== undefined);
}

export function buildGlyphRecipe(char: string, options: GlyphBuildOptions = {}): GlyphRecipeU {
  const highEntry = options.highEntry ?? false;
  const variantIndex = options.variantIndex ?? 0;
  const seed = options.seed ?? 'segno-glyph';

  // A character with no shape yet gets the "missing letter" sign, never a stand-in wave or dot
  // that would read as a letter drawn badly (lista 144).
  if (!isGlyphAvailable(char)) {
    return buildMissingGlyphRecipe(char);
  }
  if (isPunctuationChar(char)) {
    return buildPunctuationRecipe(char);
  }
  if (ACCENTED_CAPITALS[char] !== undefined) {
    return buildAccentedCapitalRecipe(char, variantIndex, seed);
  }
  if (isUppercaseLetter(char)) {
    return buildUppercaseRecipe(char, variantIndex, seed);
  }
  return buildLowercaseRecipe(char, highEntry, variantIndex, seed);
}

/**
 * Generates the B1 §5 8-glyph OTF proof-of-concept spine set in mm coordinates:
 * `.notdef`, `space`, `a`, `a.v2`, `a.v3`, `o`, `n`, `n.alta`.
 */
export interface TestFontGlyphSpineEntry {
  glyphName: string;
  unicode?: number;
  advanceWidthU: number;
  strokes: Stroke[];
}

export function getTestFontGlyphSpines(
  penId: PenStrategyId = 's5-broad-nib',
  scale: CalligraphyScale = 'S'
): {
  mmToUnits: number;
  scale: CalligraphyScale;
  penId: PenStrategyId;
  glyphs: Record<string, TestFontGlyphSpineEntry>;
} {
  const mmToUnits = CALLIGRAPHY_SCALES[scale].unitsPerMm;
  const slantDeg = SEGNO_B1_METRICS.defaultSlantDeg;
  const inkColor = '#1B1917';
  const originMm: Vec2 = { x: 0, y: 0 };

  // Scale nib width cleanly for S-scale OTF outlines so counters remain wide open at text sizes
  const otfPenOverrides =
    penId === 's5-broad-nib'
      ? {
          baseWidthMm: scale === 'S' ? 1.15 : scale === 'M' ? 1.65 : 2.2,
          minWidthMm: scale === 'S' ? 0.95 : scale === 'M' ? 1.35 : 1.85,
          maxWidthMm: scale === 'S' ? 1.3 : scale === 'M' ? 1.85 : 2.45,
          nibThicknessRatio: 0.16,
          edgeRoughnessMm: 0.008,
        }
      : undefined;

  const convertRecipeToStrokes = (
    recipe: GlyphRecipeU,
    glyphKey: string
  ): Stroke[] =>
    recipe.strokes.map((sub, idx) => ({
      id: `otf-${glyphKey}-${idx}`,
      spine: sub.spine.map((seg) => ({
        p0: unitsPointToMm(seg.p0, 0, originMm, scale, slantDeg),
        p1: unitsPointToMm(seg.p1, 0, originMm, scale, slantDeg),
        p2: unitsPointToMm(seg.p2, 0, originMm, scale, slantDeg),
        p3: unitsPointToMm(seg.p3, 0, originMm, scale, slantDeg),
      })),
      direction: 1,
      order: idx,
      seed: `otf-${glyphKey}-${idx}`,
      penId,
      inkColor,
      penUpBefore: sub.penUpBefore,
      ...(otfPenOverrides ? { penOverrides: otfPenOverrides } : {}),
      meta: { glyph: glyphKey, role: sub.role },
    }));

  // .notdef clean hollow-frame stroke
  const notdefBox: CubicBezier[] = [
    { p0: { x: 80, y: 0 }, p1: { x: 80, y: 210 }, p2: { x: 80, y: 420 }, p3: { x: 80, y: 620 } },
    { p0: { x: 80, y: 620 }, p1: { x: 200, y: 620 }, p2: { x: 320, y: 620 }, p3: { x: 440, y: 620 } },
    { p0: { x: 440, y: 620 }, p1: { x: 440, y: 420 }, p2: { x: 440, y: 210 }, p3: { x: 440, y: 0 } },
    { p0: { x: 440, y: 0 }, p1: { x: 320, y: 0 }, p2: { x: 200, y: 0 }, p3: { x: 80, y: 0 } },
  ];

  const a1 = buildGlyphRecipe('a', { variantIndex: 0, seed: 'otf-calt' });
  const a2 = buildGlyphRecipe('a', { variantIndex: 1, seed: 'otf-calt' });
  const a3 = buildGlyphRecipe('a', { variantIndex: 2, seed: 'otf-calt' });
  const o1 = buildGlyphRecipe('o', { variantIndex: 0, seed: 'otf-calt' });
  const nLow = buildGlyphRecipe('n', { highEntry: false, variantIndex: 0, seed: 'otf-calt' });
  const nAlta = buildGlyphRecipe('n', { highEntry: true, variantIndex: 0, seed: 'otf-calt' });

  const glyphs: Record<string, TestFontGlyphSpineEntry> = {
    '.notdef': {
      glyphName: '.notdef',
      advanceWidthU: 520,
      strokes: [
        {
          id: 'otf-.notdef-0',
          spine: notdefBox.map((seg) => ({
            p0: unitsPointToMm(seg.p0, 0, originMm, scale, 0),
            p1: unitsPointToMm(seg.p1, 0, originMm, scale, 0),
            p2: unitsPointToMm(seg.p2, 0, originMm, scale, 0),
            p3: unitsPointToMm(seg.p3, 0, originMm, scale, 0),
          })),
          direction: 1,
          order: 0,
          seed: 'otf-.notdef',
          penId,
          inkColor,
          penUpBefore: true,
          ...(otfPenOverrides ? { penOverrides: otfPenOverrides } : {}),
          meta: { glyph: '.notdef', role: 'notdef' },
        },
      ],
    },
    space: {
      glyphName: 'space',
      unicode: 0x0020,
      advanceWidthU: SEGNO_B1_METRICS.wordSpaceU,
      strokes: [],
    },
    a: {
      glyphName: 'a',
      unicode: 0x0061,
      advanceWidthU: Math.round(a1.advanceWidth),
      strokes: convertRecipeToStrokes(a1, 'a'),
    },
    'a.v2': {
      glyphName: 'a.v2',
      advanceWidthU: Math.round(a2.advanceWidth),
      strokes: convertRecipeToStrokes(a2, 'a.v2'),
    },
    'a.v3': {
      glyphName: 'a.v3',
      advanceWidthU: Math.round(a3.advanceWidth),
      strokes: convertRecipeToStrokes(a3, 'a.v3'),
    },
    o: {
      glyphName: 'o',
      unicode: 0x006f,
      advanceWidthU: Math.round(o1.advanceWidth),
      strokes: convertRecipeToStrokes(o1, 'o'),
    },
    n: {
      glyphName: 'n',
      unicode: 0x006e,
      advanceWidthU: Math.round(nLow.advanceWidth),
      strokes: convertRecipeToStrokes(nLow, 'n'),
    },
    'n.alta': {
      glyphName: 'n.alta',
      advanceWidthU: Math.round(nAlta.advanceWidth),
      strokes: convertRecipeToStrokes(nAlta, 'n.alta'),
    },
  };

  return {
    mmToUnits,
    scale,
    penId,
    glyphs,
  };
}

/**
 * Helper to transform any UPM point & tangent into mm-space `SocketFrame` coordinates.
 */
export function recipeSocketToMm(
  posU: Vec2,
  tangentU: Vec2,
  cursorX_u: number,
  originMm: Vec2,
  scale: CalligraphyScale,
  slantDeg: number
): { pos: Vec2; tangent: Vec2 } {
  return {
    pos: unitsPointToMm(posU, cursorX_u, originMm, scale, slantDeg),
    tangent: slantTangent(tangentU, slantDeg),
  };
}
