/**
 * One place for the rules that decide which colour the ink has on a given paper.
 *
 * The screen (`renderer.ts`), the exported SVG (`exportSvg.ts`), the exported PNG
 * (`exportScene.ts`) and every page (Studio, compositore, segno) read the rules
 * from here, so a file can never show a different ink from the one on screen
 * (lista unica 56 / E30, E31) and no page keeps a private copy of the rules.
 */
import type { PaperSheetTone, PenStrategyId } from '../core/types';
import { PAPER_SHEET_TONES, parseInkColorRgb } from './pigment';

/** Gio's default ink (rule 2: pure black on pure white). */
export const MONOCHROME_INK = '#111214';
/** Second tone used by two-tone pens while black-on-white is active. */
export const MONOCHROME_SECONDARY_INK = '#3A3D45';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function hexLuminance(color: string): number | null {
  const c = (color || '').trim();
  if (!c.startsWith('#') || c.length < 7) return null;
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function isNearWhiteHex(color: string): boolean {
  const lum = hexLuminance(color);
  return lum !== null && lum > 0.82;
}

export function isNearBlackHex(color: string): boolean {
  const lum = hexLuminance(color);
  return lum !== null && lum < 0.14;
}

export function isDarkSheetTone(tone: PaperSheetTone): boolean {
  return PAPER_SHEET_TONES[tone]?.isDark ?? false;
}

/**
 * The colour a pen really gets on a sheet: black when black-on-white is active on a
 * light sheet, a light chalk instead of a black chalk on a dark sheet, a visible
 * instrument colour instead of a white ink on a light sheet.
 */
export function resolveVisibleInkColor(
  penId: PenStrategyId,
  rawColor: string,
  sheetTone: PaperSheetTone,
  monochromeBlack: boolean,
): string {
  const isDarkGround = isDarkSheetTone(sheetTone);
  if (monochromeBlack && !isDarkGround) {
    return MONOCHROME_INK;
  }
  if (isDarkGround) {
    // Never let dark/black chalk turn invisible on dark slate paper
    if ((penId === 's-gesso-pastel' || penId === 's-gesso-conte') && isNearBlackHex(rawColor)) {
      return '#F4F0E6';
    }
    return rawColor;
  }
  if (isNearWhiteHex(rawColor)) {
    return penId === 's-gesso-conte' ? '#C95A3A' : '#1533A8';
  }
  return rawColor;
}

/**
 * Vector ink on a dark sheet: near-black becomes a light chalk tone, dark hues are
 * lifted while keeping their hue. On a light sheet the colour is returned as is.
 */
export function adjustInkForDarkMode(color: string, dark: boolean): string {
  if (!dark) return color;
  const [r, g, b] = parseInkColorRgb(color);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum < 0.14) {
    // Lift near-black pigment inks cleanly onto drafting slate
    return '#EAE6DC';
  }
  if (lum < 0.32) {
    // Preserve hue (e.g. STABILO ultramarine #1533A8) while boosting legibility
    const lr = Math.min(255, Math.round(r + (235 - r) * 0.34));
    const lg = Math.min(255, Math.round(g + (240 - g) * 0.32));
    const lb = Math.min(255, Math.round(b + (255 - b) * 0.38));
    return `rgb(${lr}, ${lg}, ${lb})`;
  }
  return color;
}

/**
 * Raster ink on a dark sheet: the same lift the screen applies before compositing a
 * translucent raster layer with `screen`. Opaque layers (`blendMode: 'normal'`,
 * chalks and charcoal) are never lifted: callers must not pass them here.
 */
export function liftRasterRgbaForDarkGround(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray = new Uint8ClampedArray(src.length),
): Uint8ClampedArray {
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (a === 0) {
      dst[i] = 0;
      dst[i + 1] = 0;
      dst[i + 2] = 0;
      dst[i + 3] = 0;
      continue;
    }
    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

    if (sat < 0.25 && lum < 0.45) {
      // Near-black sumi / ink -> crisp luminous archival chalk on dark ground
      const inv = 1 - lum;
      dst[i] = clampByte(Math.round(140 + inv * 98));
      dst[i + 1] = clampByte(Math.round(138 + inv * 96));
      dst[i + 2] = clampByte(Math.round(134 + inv * 92));
    } else if (lum < 0.45) {
      // Chromatic dark inks (e.g. STABILO ultramarine #1533A8) -> bright vibrant cobalt lift
      dst[i] = clampByte(Math.round(r + (235 - r) * 0.42));
      dst[i + 1] = clampByte(Math.round(g + (242 - g) * 0.4));
      dst[i + 2] = clampByte(Math.round(b + (255 - b) * 0.48));
    } else {
      dst[i] = r;
      dst[i + 1] = g;
      dst[i + 2] = b;
    }
    dst[i + 3] = a;
  }
  return dst;
}

/**
 * Black-on-white and the paper tone, kept together.
 *
 * A dark sheet cannot show black ink, so choosing one suspends black-on-white.
 * `suspendedByDarkPaper` remembers that it was the paper, not Gio, that switched it
 * off: going back to a light sheet gives the black back (lista unica 164 / E32, B15).
 */
export interface InkModeState {
  monochromeBlack: boolean;
  suspendedByDarkPaper: boolean;
}

export function inkModeAfterToneChange(
  state: InkModeState,
  nextTone: PaperSheetTone,
): InkModeState {
  const dark = isDarkSheetTone(nextTone);
  if (dark) {
    if (state.monochromeBlack) {
      return { monochromeBlack: false, suspendedByDarkPaper: true };
    }
    return state;
  }
  if (state.suspendedByDarkPaper) {
    return { monochromeBlack: true, suspendedByDarkPaper: false };
  }
  return state;
}

/** Gio pressing the black-on-white switch himself always wins over the memory. */
export function inkModeAfterManualChoice(monochromeBlack: boolean): InkModeState {
  return { monochromeBlack, suspendedByDarkPaper: false };
}
