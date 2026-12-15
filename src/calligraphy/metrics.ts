import type { Vec2 } from '../core/types';
import { normVec } from '../core/index';

export type CalligraphyScale = 'S' | 'M' | 'L';

export interface CalligraphyScaleSpec {
  id: CalligraphyScale;
  label: string;
  xMm: number;
  unitsPerMm: number;
}

/**
 * Canonical Segno B1 vertical grid in UPM=1000 units (y-up, baseline = 0).
 */
export const SEGNO_B1_METRICS = {
  UPM: 1000,
  xHeight: 400,
  ascender: 700,
  capHeight: 620,
  descender: -300,
  baseline: 0,
  lowJoin: 100,
  highJoin: 400,
  overshoot: 12,
  defaultSlantDeg: 9,
  wordSpaceU: 260,
  lineAdvanceU: 1160,
} as const;

export const UPM = SEGNO_B1_METRICS.UPM;
export const X_HEIGHT = SEGNO_B1_METRICS.xHeight;
export const ASCENDER = SEGNO_B1_METRICS.ascender;
export const CAP_HEIGHT = SEGNO_B1_METRICS.capHeight;
export const DESCENDER = SEGNO_B1_METRICS.descender;
export const BASELINE = SEGNO_B1_METRICS.baseline;
export const LOW_JOIN = SEGNO_B1_METRICS.lowJoin;
export const HIGH_JOIN = SEGNO_B1_METRICS.highJoin;
export const OVERSHOOT = SEGNO_B1_METRICS.overshoot;

export const CALLIGRAPHY_SCALES: Record<CalligraphyScale, CalligraphyScaleSpec> = {
  S: {
    id: 'S',
    label: 'S · 8mm x-height (50 u/mm)',
    xMm: 8,
    unitsPerMm: 50,
  },
  M: {
    id: 'M',
    label: 'M · 12mm x-height (33.33 u/mm)',
    xMm: 12,
    unitsPerMm: 33.3333,
  },
  L: {
    id: 'L',
    label: 'L · 22mm x-height (18.18 u/mm)',
    xMm: 22,
    unitsPerMm: 18.1818,
  },
};

/** Letters whose exit socket leaves near x-height (`y ≈ 400u`) triggering `.alta` high entry on the following letter. */
export const HIGH_EXIT_LETTERS = new Set<string>(['b', 'o', 'v', 'w', 'r']);

/** Letters featuring a canonical descending loop (`y ≈ -300u`). */
export const DESC_LOOP_LETTERS = new Set<string>(['g', 'j', 'q', 'y']);

/** Letters whose body begins with an anti-clockwise oval curve. */
export const OVAL_ENTRY_LETTERS = new Set<string>(['a', 'c', 'd', 'g', 'o', 'q']);

/** Accented lowercase letters mapped to their base glyph for join/class rules. */
export const ACCENTED_BASE_MAP: Record<string, string> = {
  à: 'a',
  è: 'e',
  é: 'e',
  ì: 'i',
  ò: 'o',
  ù: 'u',
};

export function getBaseCursiveChar(ch: string): string {
  return ACCENTED_BASE_MAP[ch] ?? ch;
}

export function isHighExitChar(ch: string): boolean {
  return HIGH_EXIT_LETTERS.has(getBaseCursiveChar(ch));
}

export function unitsToMm(units: number, scale: CalligraphyScale): number {
  return units / CALLIGRAPHY_SCALES[scale].unitsPerMm;
}

export function slantShearX(xU: number, yU: number, slantDeg: number): number {
  if (Math.abs(slantDeg) < 1e-6) return xU;
  const tanSlant = Math.tan((slantDeg * Math.PI) / 180);
  return xU + yU * tanSlant;
}

export function slantPointU(ptU: Vec2, slantDeg: number): Vec2 {
  return {
    x: slantShearX(ptU.x, ptU.y, slantDeg),
    y: ptU.y,
  };
}

export function slantTangent(tangent: Vec2, slantDeg: number): Vec2 {
  if (Math.abs(slantDeg) < 1e-6) return normVec(tangent);
  const tanSlant = Math.tan((slantDeg * Math.PI) / 180);
  return normVec({
    x: tangent.x + tangent.y * tanSlant,
    y: tangent.y,
  });
}

export function unitsPointToMm(
  ptU: Vec2,
  cursorX_u: number,
  originMm: Vec2,
  scale: CalligraphyScale,
  slantDeg: number = SEGNO_B1_METRICS.defaultSlantDeg
): Vec2 {
  const uPerMm = CALLIGRAPHY_SCALES[scale].unitsPerMm;
  const slanted = slantPointU(ptU, slantDeg);
  return {
    x: originMm.x + (cursorX_u + slanted.x) / uPerMm,
    y: originMm.y + slanted.y / uPerMm,
  };
}

export interface MetricGuideLine {
  y: number;
  label: string;
  kind: 'asc' | 'cap' | 'x' | 'low' | 'base' | 'desc';
}

export function buildMetricLinesMm(
  baselineYmm: number,
  scale: CalligraphyScale,
  prefix = ''
): MetricGuideLine[] {
  const uPerMm = CALLIGRAPHY_SCALES[scale].unitsPerMm;
  const tag = prefix ? `${prefix} · ` : '';
  return [
    { y: baselineYmm + ASCENDER / uPerMm, label: `${tag}asc (700)`, kind: 'asc' },
    { y: baselineYmm + CAP_HEIGHT / uPerMm, label: `${tag}cap (620)`, kind: 'cap' },
    { y: baselineYmm + X_HEIGHT / uPerMm, label: `${tag}x / alta (400)`, kind: 'x' },
    { y: baselineYmm + LOW_JOIN / uPerMm, label: `${tag}bassa (100)`, kind: 'low' },
    { y: baselineYmm + BASELINE / uPerMm, label: `${tag}base (0)`, kind: 'base' },
    { y: baselineYmm + DESCENDER / uPerMm, label: `${tag}desc (-300)`, kind: 'desc' },
  ];
}
