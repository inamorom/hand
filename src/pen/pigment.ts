import type { PaperSheetTone } from '../core/types';

export interface PaperSheetToneSpec {
  name: string;
  hex: string;
  rgb: [number, number, number];
  isDark: boolean;
}

export const PAPER_SHEET_TONES: Record<PaperSheetTone, PaperSheetToneSpec> = {
  white: {
    name: 'Pure White',
    hex: '#FFFFFF',
    rgb: [255, 255, 255],
    isDark: false,
  },
  cotton: {
    name: 'Cotton Cream',
    hex: '#FAF7F0',
    rgb: [250, 247, 240],
    isDark: false,
  },
  bristol: {
    name: 'Bristol Plate',
    hex: '#F7F9FC',
    rgb: [247, 249, 252],
    isDark: false,
  },
  kraft: {
    name: 'Warm Kraft',
    hex: '#DFCFAF',
    rgb: [223, 207, 175],
    isDark: false,
  },
  slate: {
    name: 'Drafting Slate',
    hex: '#1F242E',
    rgb: [31, 36, 46],
    isDark: true,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

const KM_R_MIN = 0.015;
const KM_R_MAX = 0.992;

/**
 * Parses hex (`#RGB`, `#RRGGBB`, `#RRGGBBAA`) or `rgb(...)` / `rgba(...)` strings into 8-bit RGB.
 */
export function parseInkColorRgb(color: string): [number, number, number] {
  const trimmed = (color || '').trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
    } else if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
    }
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    return [
      clamp(Math.round(Number(rgbMatch[1])), 0, 255),
      clamp(Math.round(Number(rgbMatch[2])), 0, 255),
      clamp(Math.round(Number(rgbMatch[3])), 0, 255),
    ];
  }
  // STABILO woody 880/405 ultramarine blue fallback
  return [21, 51, 168];
}

/**
 * Converts 8-bit RGB channels to an uppercase `#RRGGBB` hex string.
 */
export function rgbToHex(r: number, g: number, b: number): string {
  const cr = clamp(Math.round(r), 0, 255);
  const cg = clamp(Math.round(g), 0, 255);
  const cb = clamp(Math.round(b), 0, 255);
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(cr)}${toHex(cg)}${toHex(cb)}`;
}

/**
 * Converts a normalized sRGB channel in [0, 1] to linear light reflectance.
 */
export function srgbToLinear(c: number): number {
  const s = clamp01(c);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Converts a linear light reflectance channel in [0, 1] back to normalized sRGB.
 */
export function linearToSrgb(l: number): number {
  const v = clamp01(l);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/**
 * Kubelka-Munk absorption-to-scattering ratio K/S from clamped linear reflectance R in [0.015, 0.992]:
 *   K/S = (1 - R)^2 / (2 * R)
 */
export function reflectanceToKS(rLinear: number): number {
  const R = clamp(rLinear, KM_R_MIN, KM_R_MAX);
  const oneMinusR = 1 - R;
  return (oneMinusR * oneMinusR) / (2 * R);
}

/**
 * Reconstructs linear reflectance R from Kubelka-Munk K/S ratio:
 *   R = 1 + (K/S) - sqrt((K/S)^2 + 2*(K/S))
 * Evaluated via the algebraically identical cancellation-free form:
 *   R = 1 / (1 + ks + sqrt(ks^2 + 2*ks))
 */
export function ksToReflectance(ks: number): number {
  const k = Math.max(0, ks);
  const b = Math.sqrt(k * k + 2 * k);
  return clamp01(1 / (1 + k + b));
}

/**
 * Mixes two pigments in physical Kubelka-Munk K/S reflectance space.
 * Unlike additive sRGB blending, subtractive pigment mixtures such as Ultramarine Blue
 * (`[21, 51, 168]`) + Warm Ochre/Yellow (`[235, 190, 40]`) bend cleanly into rich teal/green.
 */
export function mixPigmentsKM(
  rgbA: readonly [number, number, number],
  rgbB: readonly [number, number, number],
  t: number,
): [number, number, number] {
  const w = clamp01(t);
  if (w <= 0) return [clamp(Math.round(rgbA[0]), 0, 255), clamp(Math.round(rgbA[1]), 0, 255), clamp(Math.round(rgbA[2]), 0, 255)];
  if (w >= 1) return [clamp(Math.round(rgbB[0]), 0, 255), clamp(Math.round(rgbB[1]), 0, 255), clamp(Math.round(rgbB[2]), 0, 255)];

  const invW = 1 - w;
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const ksA = reflectanceToKS(srgbToLinear(rgbA[c] / 255));
    const ksB = reflectanceToKS(srgbToLinear(rgbB[c] / 255));
    const ksMix = invW * ksA + w * ksB;
    const rMix = ksToReflectance(ksMix);
    out[c] = clamp(Math.round(linearToSrgb(rMix) * 255), 0, 255);
  }
  return out;
}

/**
 * Weighted multi-pigment Kubelka-Munk K/S mixture across an arbitrary list of pigments.
 */
export function mixMultiPigmentsKM(
  pigments: ReadonlyArray<{ rgb: readonly [number, number, number]; weight: number }>,
): [number, number, number] {
  let wSum = 0;
  let ksR = 0;
  let ksG = 0;
  let ksB = 0;

  for (let i = 0; i < pigments.length; i++) {
    const w = Math.max(0, pigments[i].weight);
    if (w <= 0) continue;
    const rgb = pigments[i].rgb;
    ksR += w * reflectanceToKS(srgbToLinear(rgb[0] / 255));
    ksG += w * reflectanceToKS(srgbToLinear(rgb[1] / 255));
    ksB += w * reflectanceToKS(srgbToLinear(rgb[2] / 255));
    wSum += w;
  }

  if (wSum <= 1e-9) return [0, 0, 0];
  const inv = 1 / wSum;
  return [
    clamp(Math.round(linearToSrgb(ksToReflectance(ksR * inv)) * 255), 0, 255),
    clamp(Math.round(linearToSrgb(ksToReflectance(ksG * inv)) * 255), 0, 255),
    clamp(Math.round(linearToSrgb(ksToReflectance(ksB * inv)) * 255), 0, 255),
  ];
}

/**
 * Physically models a translucent Kubelka-Munk pigment glaze of optical density `density`
 * layered over an opaque paper substrate `paperRgb` (Curtis et al., SIGGRAPH 1997 two-flux K-M):
 *   R_layer = sinh(b * S * d) / (a * sinh(b * S * d) + b * cosh(b * S * d))
 *   T_layer = b / (a * sinh(b * S * d) + b * cosh(b * S * d))
 *   R_total = R_layer + (T_layer^2 * R_bg) / (1 - R_layer * R_bg)
 * Preserves luminous mid-density chroma over bright paper and opaque scattering for chalks.
 */
export function glazeOverPaperKM(
  paperRgb: readonly [number, number, number],
  pigmentRgb: readonly [number, number, number],
  density: number,
): [number, number, number] {
  const d = clamp(density, 0, 6);
  if (d <= 1e-6) {
    return [
      clamp(Math.round(paperRgb[0]), 0, 255),
      clamp(Math.round(paperRgb[1]), 0, 255),
      clamp(Math.round(paperRgb[2]), 0, 255),
    ];
  }

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const rBg = clamp(srgbToLinear(paperRgb[c] / 255), 0.004, 0.998);
    const rInf = clamp(srgbToLinear(pigmentRgb[c] / 255), KM_R_MIN, KM_R_MAX);
    const ks = reflectanceToKS(rInf);
    const a = 1 + ks;
    const b = Math.sqrt(ks * ks + 2 * ks);

    // Higher scattering for opaque bright pigments (chalk/ochre), higher transparency for deep lakes
    const S = 0.65 + 1.65 * rInf;
    const arg = Math.min(28, b * S * d);
    const sh = Math.sinh(arg);
    const ch = Math.cosh(arg);
    const denom = Math.max(1e-8, a * sh + b * ch);

    const rLayer = sh / denom;
    const tLayer = b / denom;
    const rTotal = rLayer + (tLayer * tLayer * rBg) / Math.max(1e-5, 1 - rLayer * rBg);
    out[c] = clamp(Math.round(linearToSrgb(rTotal) * 255), 0, 255);
  }
  return out;
}

/**
 * Optical K-M concentration deepening (increases K/S thickness factor by `1 + boost`
 * while preserving authentic subtractive pigment chroma rather than dulling toward gray).
 */
export function deepenPigmentKM(
  rgb: readonly [number, number, number],
  boost: number,
): [number, number, number] {
  const mul = Math.max(0.15, 1 + boost);
  if (Math.abs(mul - 1) < 1e-4) {
    return [
      clamp(Math.round(rgb[0]), 0, 255),
      clamp(Math.round(rgb[1]), 0, 255),
      clamp(Math.round(rgb[2]), 0, 255),
    ];
  }

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const ks = reflectanceToKS(srgbToLinear(rgb[c] / 255));
    const rDeep = ksToReflectance(ks * mul);
    out[c] = clamp(Math.round(linearToSrgb(rDeep) * 255), 0, 255);
  }
  return out;
}
