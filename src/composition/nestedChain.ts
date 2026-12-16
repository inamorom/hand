/**
 * Sizes of the repeated modules of the Studio's nested chain
 * (`Gambo_S → Gambo_S → … → Fiore`).
 *
 * Gio (`INTENTO.md` #50) asked that repeating an object does not shrink it:
 * every repetition is 1:1 by default (`CLAUDE.md` rule 7). A different size
 * per repetition exists only as an explicit, visible choice (`repeatScale`).
 */

export interface NestedChainModuleSize {
  lengthMm: number;
  swayMm: number;
}

export const NESTED_CHAIN_BASE_LENGTH_MM = 42;
export const NESTED_CHAIN_BASE_SWAY_MM = 9.5;
export const NESTED_CHAIN_DEFAULT_REPEAT_SCALE = 1;

/**
 * One size per module. With `repeatScale = 1` (the default) every module has
 * exactly the same length and the same sway, alternating side. Any other value
 * multiplies each further repetition by that factor: it is never applied on
 * its own.
 */
export function nestedChainModuleSizes(
  count: number,
  repeatScale: number = NESTED_CHAIN_DEFAULT_REPEAT_SCALE,
): NestedChainModuleSize[] {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const k =
    Number.isFinite(repeatScale) && repeatScale > 0
      ? repeatScale
      : NESTED_CHAIN_DEFAULT_REPEAT_SCALE;
  const out: NestedChainModuleSize[] = [];
  for (let i = 0; i < n; i++) {
    const factor = Math.pow(k, i);
    out.push({
      lengthMm: NESTED_CHAIN_BASE_LENGTH_MM * factor,
      swayMm: (i % 2 === 0 ? 1 : -1) * NESTED_CHAIN_BASE_SWAY_MM * factor,
    });
  }
  return out;
}
