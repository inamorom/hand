/**
 * Unified Bottom Interactive Graph Studio for Spine Lab (Rule 3 + Direct Control).
 *
 * Supports two seamless modes on a single persistent, pixel-exact (`ResizeObserver`)
 * SVG plot without losing pointer capture across external `update()` calls:
 *
 * 1. `mode: 'knots'` (Paradigm #1 — `derivative-graph-chain`):
 *    - Chain link tabs (`G0–G3` badges + `+`) & 4px Chain Context Bar `[uStart, uEnd]`
 *    - Instant derivative order switch `[θ | κ | κ′ | κ″]`
 *    - Honest Effective-Coordinate Display (`anchorContext`) with `← T{i}` seam tick,
 *      `⛓` lock ring on `knot[0]` when pinned by join continuity, and inline Gio-Freedom
 *      toggle (`⛓ Agganciato ⇄ 🔓 Indipendente`)
 *    - Direct plot manipulation (`● Nodi`): magnetic click-on-curve insert+drag in 1 gesture,
 *      double-click empty area insert, double-click knot continuity cycle (`C2→C1→C0→step`),
 *      magnetic `v=0` snap, `Shift` Y-grid snap, `Alt` u-lock, `Alt+drag` tangent split into
 *      broken `C0` tangents, `Delete`/`Backspace`/right-click interior knot removal, active
 *      outgoing span highlight halo
 *    - Freehand Sketch-to-Knots (`✏ Disegna`) with mouse & Apple Pencil support, 5-tap
 *      Gaussian smoothing, V-corner detection, iterative max-residual fitting, and partial
 *      overpaint splicing
 *    - Quick-Shape chips (`Piatto 0`, `Rampa ↗`, `Arco ⌒`, `Onda S ∿`, `Picco ⋀`, `Specchia ↕`)
 *
 * 2. `mode: 'pins'` (Paradigms #2–#8):
 *    - Channel tabs `[Curvatura κ(u)] | [Angolo θ(u)] | [Variazione κ′(u)]` with blue
 *      affordance dots on interactive channels
 *    - Native interactive parametric pins (`◎` ring, `◆` diamond, `●━○` slope lever)
 *      with frozen-frame delta drag events (`start | move | end`) and live value pills
 *    - Prominent 1-click escape hatch CTA (`Sblocca nel Grafico Libero →`)
 *
 * Shared across both modes:
 * - Multi-derivative Ghost Overlay (`θ` slate dashed, `κ` signed blue/crimson, `κ′` teal dotted)
 * - Live simultaneous multi-value hover readout (`u · θ · κ · κ′`)
 * - Signed curvature styling (`#1D4ED8` positive, `#BE123C` negative, white `κ=0` inflection rings)
 * - Auto-Y & Y-zoom (`− / +`) controls + collapsible header
 */

import type { EnvelopeKnot, KnotContinuity, SpanInterpMode } from '../core/envelopes';
import type { ChainJoinContinuity, DerivativeDriveOrder } from '../core/spineChains';
import {
  compileSpineGraph,
  evalCompiledSpineGraph,
  type CompiledSpineGraph,
} from '../core/spineRules';

const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export type GraphEditorMode = 'knots' | 'pins';
export type GraphChannelId = 'theta' | 'kappa' | 'dkappa';
export type GraphEditTool = 'knots' | 'sketch';
export type GraphQuickShapeId = 'flat' | 'ramp' | 'arch' | 's-wave' | 'peak' | 'mirror-y';

export interface GraphSamplePoint {
  u: number;
  v: number;
}

export interface GraphGhostSeries {
  channel: GraphChannelId;
  label: string;
  unit: string;
  samples: GraphSamplePoint[];
  visible?: boolean;
}

export interface GraphAnchorContext {
  incomingValue: number;
  anchored: boolean;
  /** True when the solver currently pins u=0 to incomingValue (e.g. G2/G3 on κ, G3 on κ′, G1+ on θ). */
  pinsStartKnot: boolean;
  /** Effective shift added after scale: vEffective = scale * vRaw + effectiveShift. */
  effectiveShift: number;
  scale: number;
  prevLinkLabel: string;
  joinContinuity: ChainJoinContinuity;
}

export interface GraphChainTabItem {
  index: number;
  label: string;
  driveOrder: DerivativeDriveOrder;
  joinContinuity?: ChainJoinContinuity;
  uStart: number;
  uEnd: number;
}

export interface ParametricGraphPin {
  id: string;
  kind: 'value' | 'slope';
  u: number;
  v: number;
  /** For kind === 'slope': current visual slope dv/du. */
  slope?: number;
  /** Constrained drag axis for kind === 'value' (default 'y'). */
  axis?: 'x' | 'y' | 'xy';
  glyph?: 'ring' | 'diamond';
  label: string;
  /** Live formatted value pill displayed during hover/drag (e.g. "α = +0.50"). */
  valueBadge?: string;
  /** Plain-Italian tooltip explaining what dragging this pin controls. */
  hint: string;
}

export interface GraphPinDragEvent {
  pinId: string;
  phase: 'start' | 'move' | 'end';
  u: number;
  v: number;
  du: number;
  dv: number;
  slope?: number;
  dSlope?: number;
  shiftKey: boolean;
  altKey: boolean;
}

export interface FitKnotsOptions {
  maxKnots?: number;
  relTolerance?: number;
  minDu?: number;
  yMin?: number;
  yMax?: number;
}

export interface DerivativeGraphEditorOptions {
  /** 'knots' for Paradigm #1 (default, backward-compatible); 'pins' for Paradigms #2–#8. */
  mode?: GraphEditorMode;
  knots: EnvelopeKnot[];
  /** Sampled curve for mode === 'pins' (and optional effective preview). */
  samples?: GraphSamplePoint[];
  /** Signed coloring (+blue / -crimson) + κ=0 inflection circles when plotting curvature. */
  signedCurvatureStyle?: boolean;
  inflectionUs?: number[];
  yMin: number;
  yMax: number;
  unit: string;
  title: string;
  subtitle?: string;
  hoverU?: number | null;
  /** Multi-derivative ghost curves (other 2 of θ/κ/κ′) + live multi-value hover readout. */
  ghosts?: GraphGhostSeries[];

  // --- Paradigm #1 (mode === 'knots') dock extensions ---
  driveOrder?: DerivativeDriveOrder;
  safeScale?: number;
  chainTabs?: GraphChainTabItem[];
  activeLinkIndex?: number;
  canAddLink?: boolean;
  anchorContext?: GraphAnchorContext | null;
  onSelectLink?: (index: number) => void;
  onAddLink?: () => void;
  onChangeDriveOrder?: (nextOrder: DerivativeDriveOrder) => void;
  onToggleAnchorToJoin?: (nextAnchored: boolean) => void;

  // --- Paradigms #2–#8 (mode === 'pins') dock extensions ---
  activeChannel?: GraphChannelId;
  /** Channels that currently have >=1 interactive pin (shows subtle affordance dot on tab). */
  pinChannels?: GraphChannelId[];
  pins?: ParametricGraphPin[];
  onChangeChannel?: (next: GraphChannelId) => void;
  onPinDrag?: (ev: GraphPinDragEvent) => void;
  onUnlockToFreeGraph?: () => void;
  /** Optional quick-return chip shown right after unlocking from a parametric paradigm. */
  unlockedFrom?: { label: string; onReturn: () => void } | null;

  // --- Shared callbacks ---
  onChange: (nextKnots: EnvelopeKnot[]) => void;
  onHoverU?: (u: number | null) => void;
}

export interface DerivativeGraphEditorHandle {
  update(patch: Partial<DerivativeGraphEditorOptions>): void;
  setCollapsed(collapsed: boolean): void;
  isCollapsed(): boolean;
  setEditTool(tool: GraphEditTool): void;
  destroy(): void;
}

// ---------------------------------------------------------------------------
// Constants & Static Metadata
// ---------------------------------------------------------------------------

const PLOT_LEFT = 74;
const PLOT_RIGHT = 18;
const PLOT_TOP = 14;
const PLOT_BOTTOM = 24;
const TANGENT_ARM_PX = 38;
const SLOPE_PIN_ARM_PX = 42;
const ZERO_SNAP_PX = 5;
const CURVE_INSERT_RADIUS_PX = 12;

const CONT_CYCLE: readonly KnotContinuity[] = ['C2', 'C1', 'C0', 'step'];

const CONT_OPTIONS: ReadonlyArray<{ id: KnotContinuity; label: string; title: string }> = [
  { id: 'step', label: '■ Step', title: 'Salto a gradino (discontinuo)' },
  { id: 'C0', label: '◆ C0', title: 'Spigolo continuo nel valore (C0)' },
  { id: 'C1', label: '● C1', title: 'Tangente continua con maniglie trascinabili (C1)' },
  { id: 'C2', label: '◎ C2', title: 'Spline naturale liscia in curvatura (C2)' },
];

const SPAN_OPTIONS: ReadonlyArray<{ id: SpanInterpMode; label: string; title: string }> = [
  { id: 'auto', label: 'Auto', title: 'Interpolazione automatica dal tipo dei nodi' },
  { id: 'linear', label: 'Lineare', title: 'Tratto rettilineo fino al nodo successivo' },
  { id: 'smooth', label: 'Liscio', title: 'Tratto cubico morbido fino al nodo successivo' },
  { id: 'step', label: 'Gradino', title: 'Valore costante con salto al nodo successivo' },
];

const DRIVE_ORDER_OPTIONS: ReadonlyArray<{
  id: DerivativeDriveOrder;
  symbol: string;
  title: string;
}> = [
  { id: 'angle', symbol: 'θ', title: 'Guida angolo tangente θ(u)' },
  { id: 'curvature', symbol: 'κ', title: 'Guida curvatura κ(u)' },
  { id: 'curvature-rate', symbol: 'κ′', title: 'Guida variazione curvatura κ′(u)' },
  { id: 'curvature-accel', symbol: 'κ″', title: 'Guida accelerazione curvatura κ″(u)' },
];

const CHANNEL_TABS: ReadonlyArray<{
  id: GraphChannelId;
  label: string;
  shortSymbol: string;
}> = [
  { id: 'kappa', label: 'Curvatura κ', shortSymbol: 'κ' },
  { id: 'theta', label: 'Angolo θ', shortSymbol: 'θ' },
  { id: 'dkappa', label: 'Variazione κ′', shortSymbol: 'κ′' },
];

const QUICK_SHAPES: ReadonlyArray<{
  id: GraphQuickShapeId;
  label: string;
  title: string;
}> = [
  { id: 'flat', label: 'Dritto (0)', title: 'Azzera il grafico su una linea dritta a 0' },
  { id: 'ramp', label: 'Rampa ↗', title: 'Salita lineare uniforme da 0 a +scala' },
  { id: 'arch', label: 'Arco ⌒', title: 'Arco morbido simmetrico con picco centrale' },
  { id: 's-wave', label: 'Onda S ∿', title: 'Onda a S con cambio di segno al centro' },
  { id: 'peak', label: 'Picco ⋀', title: 'Picco centrale a spigolo netto C0' },
  { id: 'mirror-y', label: 'Specchia ↕', title: 'Inverte verticalmente valori e pendenze' },
];

const GHOST_STYLE: Record<
  GraphChannelId,
  { symbol: string; name: string; color: string; dash?: string; opacity: number }
> = {
  theta: { symbol: 'θ', name: 'Angolo θ', color: '#64748B', dash: '5 4', opacity: 0.44 },
  kappa: { symbol: 'κ', name: 'Curvatura κ', color: '#1D4ED8', opacity: 0.38 },
  dkappa: { symbol: 'κ′', name: 'Variazione κ′', color: '#0E7490', dash: '2.2 3', opacity: 0.46 },
};

// ---------------------------------------------------------------------------
// Generic Math / Format / DOM Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function resolveCont(k: EnvelopeKnot): KnotContinuity {
  if (
    k.continuity === 'step' ||
    k.continuity === 'C0' ||
    k.continuity === 'C1' ||
    k.continuity === 'C2'
  ) {
    return k.continuity;
  }
  if (k.handleMode === 'corner') return 'C0';
  if (k.handleMode === 'manual') return 'C1';
  return 'C2';
}

function resolveSpan(k: EnvelopeKnot): SpanInterpMode {
  if (k.spanMode === 'linear' || k.spanMode === 'smooth' || k.spanMode === 'step') {
    return k.spanMode;
  }
  return 'auto';
}

function cloneKnots(knots: readonly EnvelopeKnot[]): EnvelopeKnot[] {
  const cleaned = knots
    .filter((k) => Number.isFinite(k.u) && Number.isFinite(k.v))
    .map((k) => ({
      ...k,
      u: clamp(k.u, 0, 1),
      continuity: resolveCont(k),
      spanMode: resolveSpan(k),
    }))
    .sort((a, b) => a.u - b.u);

  if (cleaned.length >= 2) {
    cleaned[0].u = 0;
    cleaned[cleaned.length - 1].u = 1;
    return cleaned;
  }
  if (cleaned.length === 1) {
    return [
      { ...cleaned[0], u: 0 },
      { ...cleaned[0], u: 1 },
    ];
  }
  return [
    { u: 0, v: 0, continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
    { u: 1, v: 0, continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
  ];
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  text?: string,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

function formatVal(v: number, span: number): string {
  const absSpan = Math.abs(span);
  const decimals = absSpan <= 4 ? 2 : absSpan <= 45 ? 1 : 0;
  const rounded = Math.abs(v) < 1e-6 ? 0 : v;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toFixed(decimals)}`;
}

function formatReadoutVal(v: number, unit: string): string {
  const rounded = Math.abs(v) < 1e-6 ? 0 : v;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  const abs = Math.abs(rounded);
  const decimals = abs >= 100 ? 0 : 1;
  const suffix = unit === '°' ? '°' : unit ? ` ${unit}` : '';
  return `${sign}${abs.toFixed(decimals)}${suffix}`;
}

function formatTick(v: number, span: number): string {
  const absSpan = Math.abs(span);
  const decimals = absSpan <= 4 ? 1 : 0;
  const rounded = Math.abs(v) < 1e-6 ? 0 : v;
  return rounded.toFixed(decimals);
}

function roundForSpan(v: number, span: number): number {
  const absSpan = Math.abs(span);
  const factor = absSpan <= 4 ? 100 : absSpan <= 40 ? 10 : 2;
  return Math.round(v * factor) / factor;
}

function niceGridStep(span: number): number {
  const raw = Math.max(1e-6, Math.abs(span) / 10);
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  if (norm <= 1.5) return 1 * pow;
  if (norm <= 3.5) return 2 * pow;
  if (norm <= 7.5) return 5 * pow;
  return 10 * pow;
}

function driveOrderSymbol(order: DerivativeDriveOrder): string {
  switch (order) {
    case 'angle':
      return 'θ';
    case 'curvature':
      return 'κ';
    case 'curvature-rate':
      return 'κ′';
    case 'curvature-accel':
      return 'κ″';
  }
}

function driveOrderToChannel(order?: DerivativeDriveOrder): GraphChannelId | null {
  if (order === 'angle') return 'theta';
  if (order === 'curvature') return 'kappa';
  if (order === 'curvature-rate') return 'dkappa';
  return null;
}

function evalSampleSeries(samples: readonly GraphSamplePoint[], uRaw: number): number {
  const n = samples.length;
  if (n === 0) return 0;
  if (n === 1) return samples[0].v;
  const u = clamp(uRaw, 0, 1);
  if (u <= samples[0].u) return samples[0].v;
  if (u >= samples[n - 1].u) return samples[n - 1].v;

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const du = Math.max(1e-9, b.u - a.u);
  const t = clamp((u - a.u) / du, 0, 1);
  return a.v + (b.v - a.v) * t;
}

// ---------------------------------------------------------------------------
// Exported Pure Helpers (Freehand Sketch, Order-Switch Resampling, Sblocca)
// ---------------------------------------------------------------------------

/**
 * Fits a raw polyline / telemetry stream `(u, v)` into clean, wobble-free Rule-3
 * `EnvelopeKnot[]`:
 * 1. Monotonizes in `u` across `[uMin, uMax]` onto 64 uniform bins.
 * 2. Smooths with a 5-tap Gaussian kernel (`[1, 4, 6, 4, 1] / 16`, endpoints preserved).
 * 3. Detects sharp V-corners (`'C0'`) vs smooth curve regions (`'C2'`).
 * 4. Runs iterative max-residual knot insertion up to `maxKnots` (default 7,
 *    `relTolerance = 0.035`, `minDu = 0.04`).
 */
export function fitPolylineToRule3Knots(
  samples: ReadonlyArray<GraphSamplePoint>,
  opts?: FitKnotsOptions,
): EnvelopeKnot[] {
  const maxKnots = clamp(Math.round(opts?.maxKnots ?? 7), 2, 24);
  const relTolerance = Math.max(1e-4, opts?.relTolerance ?? 0.035);
  const minDu = clamp(opts?.minDu ?? 0.04, 0.01, 0.25);
  const hasClampY =
    opts?.yMin !== undefined &&
    opts?.yMax !== undefined &&
    Number.isFinite(opts.yMin) &&
    Number.isFinite(opts.yMax) &&
    opts.yMax > opts.yMin;
  const clampV = (v: number): number =>
    hasClampY ? clamp(v, opts!.yMin!, opts!.yMax!) : v;

  const valid = samples
    .filter((p) => Number.isFinite(p.u) && Number.isFinite(p.v))
    .map((p) => ({ u: clamp(p.u, 0, 1), v: clampV(p.v) }));

  if (valid.length === 0) {
    return [
      { u: 0, v: clampV(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      { u: 1, v: clampV(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
    ];
  }
  if (valid.length === 1) {
    const v0 = valid[0].v;
    return [
      { u: 0, v: v0, continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      { u: 1, v: v0, continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
    ];
  }

  // Sort by u and merge near-duplicate u values (monotonizes freehand strokes cleanly)
  const sorted = [...valid].sort((a, b) => a.u - b.u);
  const mono: GraphSamplePoint[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let sumV = sorted[i].v;
    let sumU = sorted[i].u;
    let count = 1;
    while (i + 1 < sorted.length && sorted[i + 1].u - sorted[i].u < 1e-4) {
      i++;
      sumU += sorted[i].u;
      sumV += sorted[i].v;
      count++;
    }
    mono.push({ u: sumU / count, v: sumV / count });
  }

  let uMin = mono[0].u;
  let uMax = mono[mono.length - 1].u;
  if (uMin <= 0.002) uMin = 0;
  if (uMax >= 0.998) uMax = 1;

  if (uMax - uMin < 1e-3) {
    const vAvg = mono.reduce((acc, p) => acc + p.v, 0) / mono.length;
    const u0 = clamp(uMin, 0, 0.96);
    const u1 = clamp(u0 + Math.max(minDu, 0.04), u0 + 0.01, 1);
    return [
      { u: u0, v: clampV(vAvg), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      { u: u1, v: clampV(vAvg), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
    ];
  }

  // Resample monotonically onto 64 uniform intervals (65 bins) across [uMin, uMax]
  const BINS = 65;
  const uBins: number[] = new Array(BINS);
  const rawBins: number[] = new Array(BINS);
  const spanU = uMax - uMin;
  for (let j = 0; j < BINS; j++) {
    const u = j === 0 ? uMin : j === BINS - 1 ? uMax : uMin + (j / (BINS - 1)) * spanU;
    uBins[j] = u;
    rawBins[j] = evalSampleSeries(mono, u);
  }

  // 2-pass 5-tap Gaussian kernel [1, 4, 6, 4, 1] / 16 (preserving exact endpoints, zero wobble)
  const gaussianPass = (src: readonly number[]): number[] => {
    const out: number[] = new Array(BINS);
    out[0] = src[0];
    out[BINS - 1] = src[BINS - 1];
    if (BINS >= 4) {
      out[1] = (src[0] + 2 * src[1] + src[2]) * 0.25;
      out[BINS - 2] = (src[BINS - 3] + 2 * src[BINS - 2] + src[BINS - 1]) * 0.25;
    }
    for (let j = 2; j <= BINS - 3; j++) {
      out[j] =
        (src[j - 2] + 4 * src[j - 1] + 6 * src[j] + 4 * src[j + 1] + src[j + 2]) / 16;
    }
    return out;
  };
  const smoothBins = gaussianPass(gaussianPass(rawBins));

  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (let j = 0; j < BINS; j++) {
    if (smoothBins[j] < dataMin) dataMin = smoothBins[j];
    if (smoothBins[j] > dataMax) dataMax = smoothBins[j];
  }
  const dataSpan = Math.max(dataMax - dataMin, 0);
  const ySpan = hasClampY
    ? Math.max(opts!.yMax! - opts!.yMin!, dataSpan, 1e-4)
    : Math.max(dataSpan, 1e-4);
  const absTol = Math.max(1e-5, relTolerance * ySpan);

  // Detect sharp V-corners using localized second-derivative spike + prominence + slope turn
  const cornerScore: number[] = new Array(BINS).fill(0);
  const cornerBins = new Set<number>();
  if (dataSpan > 1e-3 * ySpan) {
    const dx = 1 / (BINS - 1);
    const d2: number[] = new Array(BINS).fill(0);
    for (let j = 1; j < BINS - 1; j++) {
      d2[j] =
        Math.abs(smoothBins[j + 1] - 2 * smoothBins[j] + smoothBins[j - 1]) /
        (dx * dx * dataSpan);
    }

    const candidates: Array<{ j: number; score: number }> = [];
    for (let j = 4; j <= BINS - 5; j++) {
      const cur = d2[j];
      if (cur < 26) continue;
      // Local maximum within ±4 bins
      let isPeak = true;
      for (let k = j - 4; k <= j + 4; k++) {
        if (k !== j && d2[k] > cur) {
          isPeak = false;
          break;
        }
      }
      if (!isPeak) continue;

      // Localized spike vs broad smooth bend (immune to smooth bells / S-waves)
      const flank = 0.5 * (d2[j - 4] + d2[j + 4]);
      if (cur < 2.6 * Math.max(flank, 2.5)) continue;

      // Require clear geometric vertex prominence over ±4-bin chord
      const chordMid = 0.5 * (smoothBins[j - 4] + smoothBins[j + 4]);
      const prominence = Math.abs(smoothBins[j] - chordMid) / dataSpan;
      if (prominence < 0.045) continue;

      const sLeft = (smoothBins[j] - smoothBins[j - 4]) / (4 * dx * dataSpan);
      const sRight = (smoothBins[j + 4] - smoothBins[j]) / (4 * dx * dataSpan);
      const turnDeg = Math.abs(Math.atan(sRight) - Math.atan(sLeft)) * (180 / Math.PI);
      if (turnDeg < 48) continue;

      cornerScore[j] = cur * (turnDeg / 45);
      candidates.push({ j, score: cornerScore[j] });
    }

    candidates.sort((a, b) => b.score - a.score);
    for (const cand of candidates) {
      if (cornerBins.size >= Math.max(0, maxKnots - 2)) break;
      const uCand = uBins[cand.j];
      if (uCand - uMin < minDu || uMax - uCand < minDu) continue;
      let tooClose = false;
      for (const existing of cornerBins) {
        if (Math.abs(uBins[existing] - uCand) < minDu) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        cornerBins.add(cand.j);
      }
    }
  }

  // Target values: use smoothed values for smooth curve, preserve sharp tip on detected corners
  const targetBins = smoothBins.map((v, j) => (cornerBins.has(j) ? rawBins[j] : v));

  interface FitSlot {
    bin: number;
    isCorner: boolean;
  }

  const selected: FitSlot[] = [
    { bin: 0, isCorner: false },
    { bin: BINS - 1, isCorner: false },
  ];

  // Seed strong detected V-corners first so sharp transitions are faithfully represented
  for (const cBin of cornerBins) {
    if (selected.length >= maxKnots) break;
    selected.push({ bin: cBin, isCorner: true });
  }
  selected.sort((a, b) => a.bin - b.bin);

  const buildCandidateKnots = (slots: FitSlot[]): EnvelopeKnot[] =>
    slots.map((slot, idx) => {
      const uRaw = uBins[slot.bin];
      const u =
        idx === 0 && uMin === 0
          ? 0
          : idx === slots.length - 1 && uMax === 1
            ? 1
            : Math.round(uRaw * 1000) / 1000;
      const v = clampV(targetBins[slot.bin]);
      if (slot.isCorner) {
        return {
          u,
          v,
          continuity: 'C0' as KnotContinuity,
          spanMode: 'auto' as SpanInterpMode,
          handleMode: 'corner' as const,
        };
      }
      return {
        u,
        v,
        continuity: 'C2' as KnotContinuity,
        spanMode: 'auto' as SpanInterpMode,
        handleMode: 'auto' as const,
      };
    });

  // Iterative max-residual knot insertion
  while (selected.length < maxKnots) {
    const candidateKnots = buildCandidateKnots(selected);
    const comp = compileSpineGraph(candidateKnots);

    let bestBin = -1;
    let bestErr = -1;

    for (let j = 1; j < BINS - 1; j++) {
      const u = uBins[j];
      let close = false;
      for (const s of selected) {
        if (Math.abs(uBins[s.bin] - u) < minDu) {
          close = true;
          break;
        }
      }
      if (close) continue;

      const evalV = evalCompiledSpineGraph(comp, u, targetBins[j]).value;
      const err = Math.abs(evalV - targetBins[j]);
      if (err > bestErr) {
        bestErr = err;
        bestBin = j;
      }
    }

    if (bestBin < 0 || bestErr <= absTol) {
      break;
    }

    selected.push({ bin: bestBin, isCorner: cornerBins.has(bestBin) });
    selected.sort((a, b) => a.bin - b.bin);
  }

  return buildCandidateKnots(selected).map((k) => ({
    ...k,
    v: clampV(roundForSpan(k.v, ySpan)),
  }));
}

/**
 * Generates clean Rule-3 canonical knot shapes (`flat | ramp | arch | s-wave | peak | mirror-y`).
 */
export function buildQuickShapeKnots(
  shape: GraphQuickShapeId,
  currentKnots: readonly EnvelopeKnot[],
  safeScale: number,
  yMin: number,
  yMax: number,
): EnvelopeKnot[] {
  const lo = Math.min(yMin, yMax);
  const hi = Math.max(yMin, yMax) > lo ? Math.max(yMin, yMax) : lo + 1;
  const span = hi - lo;
  const amp =
    Number.isFinite(safeScale) && Math.abs(safeScale) > 1e-4
      ? Math.abs(safeScale)
      : Math.max(1, span * 0.28);
  const c = (v: number) => clamp(roundForSpan(v, span), lo, hi);

  switch (shape) {
    case 'flat':
      return [
        { u: 0, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 1, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      ];
    case 'ramp':
      return [
        { u: 0, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 1, v: c(amp), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      ];
    case 'arch':
      return [
        { u: 0, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 0.5, v: c(amp), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 1, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      ];
    case 's-wave':
      return [
        { u: 0, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 0.25, v: c(amp), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 0.75, v: c(-amp), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
        { u: 1, v: c(0), continuity: 'C2', spanMode: 'auto', handleMode: 'auto' },
      ];
    case 'peak':
      return [
        { u: 0, v: c(0), continuity: 'C0', spanMode: 'linear', handleMode: 'corner' },
        { u: 0.5, v: c(amp), continuity: 'C0', spanMode: 'linear', handleMode: 'corner' },
        { u: 1, v: c(0), continuity: 'C0', spanMode: 'auto', handleMode: 'corner' },
      ];
    case 'mirror-y':
      return cloneKnots(currentKnots).map((k) => {
        const next: EnvelopeKnot = {
          ...k,
          v: clamp(-k.v, lo, hi),
        };
        if (typeof k.slope === 'number' && Number.isFinite(k.slope)) {
          next.slope = -k.slope;
        }
        if (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) {
          next.outSlope = -k.outSlope;
        }
        return next;
      });
  }
}

// ---------------------------------------------------------------------------
// Internal Drag State
// ---------------------------------------------------------------------------

type DragState =
  | {
      kind: 'knot';
      index: number;
      pointerId: number;
      initialU: number;
      dispYMin: number;
      dispYMax: number;
    }
  | {
      kind: 'tangent';
      index: number;
      side: 'in' | 'out';
      pointerId: number;
      dispYMin: number;
      dispYMax: number;
    }
  | {
      kind: 'sketch';
      pointerId: number;
      points: Array<{ u: number; vEff: number; x: number; y: number }>;
      dispYMin: number;
      dispYMax: number;
    }
  | {
      kind: 'pin';
      pinId: string;
      pinKind: 'value' | 'slope';
      axis: 'x' | 'y' | 'xy';
      pointerId: number;
      startU: number;
      startV: number;
      startSlope: number;
      leverDir: 1 | -1;
      dispYMin: number;
      dispYMax: number;
      lastU: number;
      lastV: number;
      lastSlope?: number;
      lastShift: boolean;
      lastAlt: boolean;
    };

// ---------------------------------------------------------------------------
// Main Component Mount
// ---------------------------------------------------------------------------

export function mountDerivativeGraphEditor(
  container: HTMLElement,
  initialOpts: DerivativeGraphEditorOptions,
): DerivativeGraphEditorHandle {
  const state: {
    mode: GraphEditorMode;
    knots: EnvelopeKnot[];
    samples: GraphSamplePoint[];
    signedCurvatureStyle: boolean;
    inflectionUs: number[];
    yMin: number;
    yMax: number;
    unit: string;
    title: string;
    subtitle: string;
    hoverU: number | null;
    localHoverU: number | null;
    ghosts: GraphGhostSeries[];
    ghostVisible: Record<GraphChannelId, boolean>;
    driveOrder?: DerivativeDriveOrder;
    safeScale?: number;
    chainTabs: GraphChainTabItem[];
    activeLinkIndex: number;
    canAddLink: boolean;
    anchorContext: GraphAnchorContext | null;
    activeChannel: GraphChannelId;
    pinChannels: GraphChannelId[];
    pins: ParametricGraphPin[];
    unlockedFrom: { label: string; onReturn: () => void } | null;
    selectedIndex: number;
    editTool: GraphEditTool;
    collapsed: boolean;
    autoY: boolean;
    yZoom: number;
    hoveredPinId: string | null;
    hoveredLockedKnot: boolean;
    lockedToastUntil: number;
    curveInsertPreview: { u: number; vEff: number } | null;
    svgW: number;
    svgH: number;
    onSelectLink?: (index: number) => void;
    onAddLink?: () => void;
    onChangeDriveOrder?: (nextOrder: DerivativeDriveOrder) => void;
    onToggleAnchorToJoin?: (nextAnchored: boolean) => void;
    onChangeChannel?: (next: GraphChannelId) => void;
    onPinDrag?: (ev: GraphPinDragEvent) => void;
    onUnlockToFreeGraph?: () => void;
    onChange: (nextKnots: EnvelopeKnot[]) => void;
    onHoverU?: (u: number | null) => void;
  } = {
    mode: initialOpts.mode ?? 'knots',
    knots: cloneKnots(initialOpts.knots),
    samples: initialOpts.samples ? initialOpts.samples.map((p) => ({ ...p })) : [],
    signedCurvatureStyle: Boolean(initialOpts.signedCurvatureStyle),
    inflectionUs: initialOpts.inflectionUs ? [...initialOpts.inflectionUs] : [],
    yMin: initialOpts.yMin,
    yMax: initialOpts.yMax > initialOpts.yMin ? initialOpts.yMax : initialOpts.yMin + 1,
    unit: initialOpts.unit,
    title: initialOpts.title,
    subtitle: initialOpts.subtitle ?? '',
    hoverU: initialOpts.hoverU ?? null,
    localHoverU: null,
    ghosts: initialOpts.ghosts ? initialOpts.ghosts.map((g) => ({ ...g })) : [],
    ghostVisible: {
      theta: false,
      kappa: false,
      dkappa: false,
    },
    driveOrder: initialOpts.driveOrder,
    safeScale: initialOpts.safeScale,
    chainTabs: initialOpts.chainTabs ? initialOpts.chainTabs.map((t) => ({ ...t })) : [],
    activeLinkIndex: initialOpts.activeLinkIndex ?? 0,
    canAddLink: initialOpts.canAddLink ?? true,
    anchorContext: initialOpts.anchorContext ? { ...initialOpts.anchorContext } : null,
    activeChannel: initialOpts.activeChannel ?? 'kappa',
    pinChannels: initialOpts.pinChannels ? [...initialOpts.pinChannels] : [],
    pins: initialOpts.pins ? initialOpts.pins.map((p) => ({ ...p })) : [],
    unlockedFrom: initialOpts.unlockedFrom ?? null,
    selectedIndex: 0,
    editTool: 'knots',
    collapsed: false,
    autoY: false,
    yZoom: 1,
    hoveredPinId: null,
    hoveredLockedKnot: false,
    lockedToastUntil: 0,
    curveInsertPreview: null,
    svgW: 640,
    svgH: 156,
    onSelectLink: initialOpts.onSelectLink,
    onAddLink: initialOpts.onAddLink,
    onChangeDriveOrder: initialOpts.onChangeDriveOrder,
    onToggleAnchorToJoin: initialOpts.onToggleAnchorToJoin,
    onChangeChannel: initialOpts.onChangeChannel,
    onPinDrag: initialOpts.onPinDrag,
    onUnlockToFreeGraph: initialOpts.onUnlockToFreeGraph,
    onChange: initialOpts.onChange,
    onHoverU: initialOpts.onHoverU,
  };

  let drag: DragState | null = null;
  let compiled: CompiledSpineGraph = compileSpineGraph(state.knots);
  let lockedToastTimer: ReturnType<typeof setTimeout> | null = null;
  let openPopover: 'none' | 'more' | 'shapes' = 'none';

  // -------------------------------------------------------------------------
  // Persistent DOM Shell (SVG never replaced -> pointer capture rock-solid)
  // -------------------------------------------------------------------------

  const root = document.createElement('div');
  root.className = 'spine-graph-editor';
  root.setAttribute('data-prov', 'U1');

  // --- Calm 1-Row Top Header Bar ---
  const topBar = document.createElement('div');
  topBar.className = 'spine-dock-top';

  const topLeft = document.createElement('div');
  topLeft.className = 'spine-dock-top-left';

  // Drive order switch [θ | κ | κ′ | κ″] (knots mode)
  const orderGroup = document.createElement('div');
  orderGroup.className = 'spine-seg-group spine-dock-seg spine-dock-order-seg';
  orderGroup.setAttribute('role', 'group');
  orderGroup.setAttribute('aria-label', 'Grandezza guidata dal grafico');
  const orderBtns = new Map<DerivativeDriveOrder, HTMLButtonElement>();
  for (const item of DRIVE_ORDER_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine-seg-btn';
    btn.textContent = item.symbol;
    btn.title = item.title;
    btn.dataset.driveOrder = item.id;
    btn.addEventListener('click', () => {
      state.onChangeDriveOrder?.(item.id);
    });
    orderBtns.set(item.id, btn);
    orderGroup.append(btn);
  }

  // Inline link pills ([1] [2 · G2] [+] when >1 links) OR channel tabs in 'pins' mode
  const tabsStrip = document.createElement('div');
  tabsStrip.className = 'spine-dock-tabs';

  // Quiet single-curve "+ Aggiungi tratto" button (knots mode when chainTabs.length <= 1)
  const addSingleLinkBtn = document.createElement('button');
  addSingleLinkBtn.type = 'button';
  addSingleLinkBtn.className = 'spine-dock-quiet-btn spine-dock-add-link-btn';
  addSingleLinkBtn.textContent = '+ Aggiungi tratto';
  addSingleLinkBtn.title = 'Concatena un nuovo tratto alla curva';
  addSingleLinkBtn.hidden = true;
  addSingleLinkBtn.addEventListener('click', () => {
    state.onAddLink?.();
  });

  // Inline Gio-Freedom seam toggle (knots mode, only for activeLinkIndex > 0)
  const anchorToggleBtn = document.createElement('button');
  anchorToggleBtn.type = 'button';
  anchorToggleBtn.className = 'spine-dock-pill spine-dock-anchor-btn';
  anchorToggleBtn.hidden = true;
  anchorToggleBtn.addEventListener('click', () => {
    if (!state.anchorContext) return;
    state.onToggleAnchorToJoin?.(!state.anchorContext.anchored);
  });

  // Fallback title (only if mounted standalone without driveOrder/chainTabs)
  const fallbackTitlesWrap = document.createElement('div');
  fallbackTitlesWrap.className = 'spine-graph-titles';
  const titleEl = document.createElement('div');
  titleEl.className = 'spine-graph-title';
  const subtitleEl = document.createElement('div');
  subtitleEl.className = 'spine-graph-subtitle';
  fallbackTitlesWrap.append(titleEl, subtitleEl);

  // Green return chip when unlocked from a parametric paradigm
  const returnChipBtn = document.createElement('button');
  returnChipBtn.type = 'button';
  returnChipBtn.className = 'spine-dock-pill spine-dock-return-pill';
  returnChipBtn.hidden = true;
  returnChipBtn.addEventListener('click', () => {
    state.unlockedFrom?.onReturn();
  });

  topLeft.append(
    orderGroup,
    tabsStrip,
    addSingleLinkBtn,
    anchorToggleBtn,
    fallbackTitlesWrap,
    returnChipBtn,
  );

  // Right cluster: [● Nodi | ✏ Disegna] + [⋯] (knots) OR [⋯] + [Sblocca →] (pins)
  const topRight = document.createElement('div');
  topRight.className = 'spine-dock-top-right';

  // Quick 1-click expand button visible only when collapsed
  const expandBtn = document.createElement('button');
  expandBtn.type = 'button';
  expandBtn.className = 'spine-dock-pill spine-dock-expand-btn';
  expandBtn.textContent = '▸ Apri grafico';
  expandBtn.title = 'Espandi il Graph Studio';
  expandBtn.hidden = true;
  expandBtn.addEventListener('click', () => {
    setCollapsed(false);
  });

  // Edit tool toggle [● Nodi | ✏ Disegna] (knots mode)
  const toolGroup = document.createElement('div');
  toolGroup.className = 'spine-seg-group spine-dock-seg spine-dock-tool-seg';
  toolGroup.setAttribute('role', 'group');
  toolGroup.setAttribute('aria-label', 'Strumento grafico');

  const toolKnotsBtn = document.createElement('button');
  toolKnotsBtn.type = 'button';
  toolKnotsBtn.className = 'spine-seg-btn';
  toolKnotsBtn.textContent = '● Nodi';
  toolKnotsBtn.title = 'Modifica diretta dei nodi e maniglie C1';
  toolKnotsBtn.addEventListener('click', () => setEditTool('knots'));

  const toolSketchBtn = document.createElement('button');
  toolSketchBtn.type = 'button';
  toolSketchBtn.className = 'spine-seg-btn';
  toolSketchBtn.textContent = '✏ Disegna';
  toolSketchBtn.title = 'Disegna a mano libera per scolpire la curva';
  toolSketchBtn.setAttribute('data-prov', 'A1');
  toolSketchBtn.setAttribute('data-prov-inline', 'true');
  toolSketchBtn.addEventListener('click', () => setEditTool('sketch'));

  toolGroup.append(toolKnotsBtn, toolSketchBtn);

  // Quiet overflow menu button [⋯] + floating popover .spine-dock-more-menu
  const moreWrap = document.createElement('div');
  moreWrap.className = 'spine-popover-wrap spine-dock-more-wrap';

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'spine-dock-more-btn';
  moreBtn.textContent = '⋯';
  moreBtn.title = 'Opzioni grafico (sovrapposizioni, scala Y, riduci)';
  moreBtn.setAttribute('aria-label', 'Opzioni grafico');
  moreBtn.setAttribute('aria-haspopup', 'true');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenPopover(openPopover === 'more' ? 'none' : 'more');
  });

  const moreMenu = document.createElement('div');
  moreMenu.className = 'spine-dock-more-menu';
  moreMenu.setAttribute('role', 'menu');
  moreMenu.hidden = true;

  const moreGhostsSection = document.createElement('div');
  moreGhostsSection.className = 'spine-dock-more-section';
  const moreGhostsTitle = document.createElement('div');
  moreGhostsTitle.className = 'spine-menu-heading';
  moreGhostsTitle.textContent = 'Sovrapposizioni';
  const moreGhostsList = document.createElement('div');
  moreGhostsList.className = 'spine-dock-more-ghosts';
  moreGhostsSection.append(moreGhostsTitle, moreGhostsList);

  const moreSep1 = document.createElement('div');
  moreSep1.className = 'spine-menu-sep';

  const moreYSection = document.createElement('div');
  moreYSection.className = 'spine-dock-more-section';
  const moreYTitle = document.createElement('div');
  moreYTitle.className = 'spine-menu-heading';
  moreYTitle.textContent = 'Scala verticale Y';

  const moreYRow = document.createElement('div');
  moreYRow.className = 'spine-dock-more-yrow';

  const autoYBtn = document.createElement('button');
  autoYBtn.type = 'button';
  autoYBtn.className = 'spine-dock-pill';
  autoYBtn.textContent = 'Auto Y';
  autoYBtn.title = 'Adatta la scala verticale Y ai valori correnti';
  autoYBtn.addEventListener('click', () => {
    if (state.yZoom !== 1) {
      state.yZoom = 1;
      state.autoY = true;
    } else {
      state.autoY = !state.autoY;
    }
    renderAll();
  });

  const yZoomGroup = document.createElement('div');
  yZoomGroup.className = 'spine-dock-ytools';

  const yZoomOutBtn = document.createElement('button');
  yZoomOutBtn.type = 'button';
  yZoomOutBtn.className = 'spine-dock-pill spine-dock-zoom-btn';
  yZoomOutBtn.textContent = '−';
  yZoomOutBtn.title = 'Allarga la scala verticale Y';
  yZoomOutBtn.addEventListener('click', () => {
    state.yZoom = clamp(state.yZoom * 1.35, 0.25, 6);
    renderAll();
  });

  const yZoomLabel = document.createElement('span');
  yZoomLabel.className = 'spine-dock-zoom-label';
  yZoomLabel.textContent = 'Zoom Y';

  const yZoomInBtn = document.createElement('button');
  yZoomInBtn.type = 'button';
  yZoomInBtn.className = 'spine-dock-pill spine-dock-zoom-btn';
  yZoomInBtn.textContent = '+';
  yZoomInBtn.title = 'Ingrandisci la scala verticale Y';
  yZoomInBtn.addEventListener('click', () => {
    state.yZoom = clamp(state.yZoom / 1.35, 0.25, 6);
    renderAll();
  });

  yZoomGroup.append(yZoomLabel, yZoomOutBtn, yZoomInBtn);
  moreYRow.append(autoYBtn, yZoomGroup);
  moreYSection.append(moreYTitle, moreYRow);

  const moreSep2 = document.createElement('div');
  moreSep2.className = 'spine-menu-sep';

  const collapseMenuBtn = document.createElement('button');
  collapseMenuBtn.type = 'button';
  collapseMenuBtn.className = 'spine-menu-item';
  collapseMenuBtn.textContent = '▾ Riduci grafico';
  collapseMenuBtn.addEventListener('click', () => {
    setOpenPopover('none');
    setCollapsed(!state.collapsed);
  });

  moreMenu.append(moreGhostsSection, moreSep1, moreYSection, moreSep2, collapseMenuBtn);
  moreWrap.append(moreBtn, moreMenu);

  // Unlock CTA button (pins mode)
  const unlockBtn = document.createElement('button');
  unlockBtn.type = 'button';
  unlockBtn.className = 'spine-unlock-btn';
  unlockBtn.textContent = 'Sblocca nel Grafico Libero →';
  unlockBtn.title = 'Converti questa curva in nodi liberi modificabili nel Paradigma #1';
  unlockBtn.setAttribute('data-prov', 'A1');
  unlockBtn.setAttribute('data-prov-inline', 'true');
  unlockBtn.hidden = true;
  unlockBtn.addEventListener('click', () => {
    state.onUnlockToFreeGraph?.();
  });

  topRight.append(expandBtn, toolGroup, moreWrap, unlockBtn);
  topBar.append(topLeft, topRight);

  // --- 4px Chain Context Bar (shown only when chainTabs.length > 1) ---
  const chainCtxBar = document.createElement('div');
  chainCtxBar.className = 'spine-dock-chain-ctx';
  chainCtxBar.hidden = true;

  // --- Wide Pixel-Exact SVG Plot ---
  const plotWrap = document.createElement('div');
  plotWrap.className = 'spine-dock-plot';

  const svg = svgEl('svg', {
    class: 'spine-graph-svg',
    viewBox: `0 0 ${state.svgW} ${state.svgH}`,
    role: 'img',
    tabindex: '0',
    'aria-label': initialOpts.title,
  });

  const clipId = `spine-ge-clip-${Math.random().toString(36).slice(2, 9)}`;
  const defs = svgEl('defs');
  const clipPath = svgEl('clipPath', { id: clipId });
  const clipRect = svgEl('rect', {
    x: PLOT_LEFT - 2,
    y: PLOT_TOP - 8,
    width: Math.max(40, state.svgW - PLOT_LEFT - PLOT_RIGHT + 4),
    height: Math.max(40, state.svgH - PLOT_TOP - PLOT_BOTTOM + 16),
  });
  clipPath.append(clipRect);
  defs.append(clipPath);

  const gridLayer = svgEl('g', { class: 'spine-ge-grid' });
  const ghostLayer = svgEl('g', {
    class: 'spine-ge-ghosts',
    'clip-path': `url(#${clipId})`,
    'pointer-events': 'none',
  });
  const curveLayer = svgEl('g', { class: 'spine-ge-curve', 'clip-path': `url(#${clipId})` });
  const sketchLayer = svgEl('g', {
    class: 'spine-ge-sketch',
    'clip-path': `url(#${clipId})`,
    'pointer-events': 'none',
  });
  const hoverLayer = svgEl('g', { class: 'spine-ge-hover', 'pointer-events': 'none' });
  const tangentLayer = svgEl('g', { class: 'spine-ge-tangents' });
  const knotLayer = svgEl('g', { class: 'spine-ge-knots' });
  const pinLabelLayer = svgEl('g', { class: 'spine-ge-pin-labels', 'pointer-events': 'none' });
  const pillLayer = svgEl('g', { class: 'spine-ge-pills', 'pointer-events': 'none' });

  svg.append(
    defs,
    gridLayer,
    ghostLayer,
    curveLayer,
    sketchLayer,
    hoverLayer,
    tangentLayer,
    knotLayer,
    pinLabelLayer,
    pillLayer,
  );
  plotWrap.append(svg);

  // --- Calm 1-Row Contextual Footer Bar ---
  const footer = document.createElement('div');
  footer.className = 'spine-dock-footer';

  // Knots-mode footer left: [Forme rapide ▾] popover + calm sketch hint
  const footerLeft = document.createElement('div');
  footerLeft.className = 'spine-dock-footer-left';

  const shapesWrap = document.createElement('div');
  shapesWrap.className = 'spine-popover-wrap spine-dock-shapes-wrap';

  const shapesTriggerBtn = document.createElement('button');
  shapesTriggerBtn.type = 'button';
  shapesTriggerBtn.className = 'spine-dock-pill spine-dock-shapes-trigger';
  shapesTriggerBtn.textContent = 'Forme rapide ▾';
  shapesTriggerBtn.title = 'Applica una forma canonica al grafico';
  shapesTriggerBtn.setAttribute('aria-haspopup', 'true');
  shapesTriggerBtn.setAttribute('aria-expanded', 'false');
  shapesTriggerBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenPopover(openPopover === 'shapes' ? 'none' : 'shapes');
  });

  const shapesMenu = document.createElement('div');
  shapesMenu.className = 'spine-dock-shapes-menu';
  shapesMenu.setAttribute('role', 'menu');
  shapesMenu.hidden = true;

  for (const sh of QUICK_SHAPES) {
    if (sh.id === 'mirror-y') {
      const sep = document.createElement('div');
      sep.className = 'spine-menu-sep';
      shapesMenu.append(sep);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine-menu-item spine-dock-shape-btn';
    btn.textContent = sh.label;
    btn.title = sh.title;
    btn.dataset.quickShape = sh.id;
    btn.addEventListener('click', () => {
      setOpenPopover('none');
      applyQuickShape(sh.id);
    });
    shapesMenu.append(btn);
  }

  shapesWrap.append(shapesTriggerBtn, shapesMenu);

  const sketchHintEl = document.createElement('span');
  sketchHintEl.className = 'spine-dock-sketch-hint';
  sketchHintEl.textContent = 'Trascina sul grafico per disegnare la curva a mano libera';
  sketchHintEl.hidden = true;

  footerLeft.append(shapesWrap, sketchHintEl);

  // Knots-mode footer right: Nodo [■ Step | ◆ C0 | ● C1 | ◎ C2] · Tratto <select> · [Elimina]
  const rule3Wrap = document.createElement('div');
  rule3Wrap.className = 'spine-dock-rule3';

  const contWrap = document.createElement('div');
  contWrap.className = 'spine-dock-ctrl-pair';
  const contLabel = document.createElement('span');
  contLabel.className = 'spine-graph-label';
  contLabel.textContent = 'Nodo';
  const contGroup = document.createElement('div');
  contGroup.className = 'spine-seg-group spine-dock-seg';
  const contBtns = new Map<KnotContinuity, HTMLButtonElement>();
  for (const item of CONT_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine-seg-btn';
    btn.textContent = item.label;
    btn.title = item.title;
    btn.dataset.knotCont = item.id;
    btn.addEventListener('click', () => applyContinuity(item.id));
    contBtns.set(item.id, btn);
    contGroup.append(btn);
  }
  contWrap.append(contLabel, contGroup);

  const spanWrap = document.createElement('div');
  spanWrap.className = 'spine-dock-ctrl-pair';
  const spanLabel = document.createElement('label');
  spanLabel.className = 'spine-graph-label';
  const spanSelectId = `spine-span-sel-${Math.random().toString(36).slice(2, 8)}`;
  spanLabel.htmlFor = spanSelectId;
  spanLabel.textContent = 'Tratto';

  const spanSelect = document.createElement('select');
  spanSelect.id = spanSelectId;
  spanSelect.className = 'spine-dock-span-select';
  spanSelect.title = 'Tipo di interpolazione fino al nodo successivo';
  for (const item of SPAN_OPTIONS) {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item.label;
    opt.title = item.title;
    spanSelect.append(opt);
  }
  spanSelect.addEventListener('change', () => {
    applySpanMode(spanSelect.value as SpanInterpMode);
  });
  spanWrap.append(spanLabel, spanSelect);

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'spine-btn spine-btn-sm spine-btn-danger';
  delBtn.textContent = 'Elimina';
  delBtn.title = 'Elimina il nodo selezionato (Delete / clic destro sui nodi interni)';
  delBtn.addEventListener('click', handleDeleteKnotButton);

  rule3Wrap.append(contWrap, spanWrap, delBtn);

  // Pins-mode footer: clean 1-line calm instruction
  const pinHintEl = document.createElement('div');
  pinHintEl.className = 'spine-pin-hint';
  pinHintEl.hidden = true;

  footer.append(footerLeft, rule3Wrap, pinHintEl);

  root.append(topBar, chainCtxBar, plotWrap, footer);
  container.replaceChildren(root);

  function setOpenPopover(next: 'none' | 'more' | 'shapes'): void {
    openPopover = next;
    const moreOpen = openPopover === 'more';
    const shapesOpen = openPopover === 'shapes';
    moreMenu.hidden = !moreOpen;
    moreBtn.classList.toggle('is-open', moreOpen);
    moreBtn.setAttribute('aria-expanded', String(moreOpen));
    shapesMenu.hidden = !shapesOpen;
    shapesTriggerBtn.classList.toggle('is-open', shapesOpen);
    shapesTriggerBtn.setAttribute('aria-expanded', String(shapesOpen));
  }

  // -------------------------------------------------------------------------
  // Coordinate & Effective Anchor Mapping Helpers
  // -------------------------------------------------------------------------

  function plotW(): number {
    return Math.max(80, state.svgW - PLOT_LEFT - PLOT_RIGHT);
  }

  function plotH(): number {
    return Math.max(48, state.svgH - PLOT_TOP - PLOT_BOTTOM);
  }

  function effScale(): number {
    return state.anchorContext ? state.anchorContext.scale : 1;
  }

  function effShift(): number {
    return state.anchorContext ? state.anchorContext.effectiveShift : 0;
  }

  function rawToEff(vRaw: number): number {
    return effScale() * vRaw + effShift();
  }

  function effToRaw(vEff: number, fallbackRaw: number): number {
    const sc = effScale();
    if (Math.abs(sc) < 1e-3) return fallbackRaw;
    return (vEff - effShift()) / sc;
  }

  function rawSlopeToEff(mRaw: number): number {
    return effScale() * mRaw;
  }

  function effSlopeToRaw(mEff: number, fallbackRaw: number): number {
    const sc = effScale();
    if (Math.abs(sc) < 1e-3) return fallbackRaw;
    return mEff / sc;
  }

  function isStartKnotLocked(): boolean {
    return state.mode === 'knots' && Boolean(state.anchorContext?.pinsStartKnot);
  }

  function evalEffectiveKnots(u: number): number {
    return rawToEff(evalCompiledSpineGraph(compiled, u).value);
  }

  function evalActiveCurve(u: number): number {
    if (state.mode === 'pins' && state.samples.length > 0) {
      return evalSampleSeries(state.samples, u);
    }
    return evalEffectiveKnots(u);
  }

  function computeDisplayedYBounds(): { yMin: number; yMax: number } {
    if (drag) {
      return { yMin: drag.dispYMin, yMax: drag.dispYMax };
    }

    let baseMin = state.yMin;
    let baseMax = state.yMax > state.yMin ? state.yMax : state.yMin + 1;

    if (state.autoY) {
      let dMin = Infinity;
      let dMax = -Infinity;
      const pushV = (v: number) => {
        if (!Number.isFinite(v)) return;
        if (v < dMin) dMin = v;
        if (v > dMax) dMax = v;
      };

      if (state.mode === 'pins' && state.samples.length > 0) {
        for (const p of state.samples) pushV(p.v);
        for (const pin of state.pins) pushV(pin.v);
      } else {
        for (const k of state.knots) pushV(rawToEff(k.v));
        for (let s = 0; s <= 40; s++) pushV(evalEffectiveKnots(s / 40));
        if (state.anchorContext) pushV(state.anchorContext.incomingValue);
      }

      if (Number.isFinite(dMin) && Number.isFinite(dMax)) {
        const rawSpan = dMax - dMin;
        const minPad = Math.max(2, (baseMax - baseMin) * 0.08);
        const pad = Math.max(rawSpan * 0.22, minPad);
        baseMin = dMin - pad;
        baseMax = dMax + pad;
        // Include 0 if already close to zero for clean signed reference
        if (baseMin > 0 && baseMin < pad * 1.4) baseMin = 0;
        if (baseMax < 0 && baseMax > -pad * 1.4) baseMax = 0;
      }
    } else if (state.mode === 'knots' && state.anchorContext) {
      // Ensure effective shifted knots & seam incoming value stay comfortably visible
      let extMin = baseMin;
      let extMax = baseMax;
      const inc = state.anchorContext.incomingValue;
      if (Number.isFinite(inc)) {
        if (inc < extMin) extMin = inc;
        if (inc > extMax) extMax = inc;
      }
      for (const k of state.knots) {
        const ve = rawToEff(k.v);
        if (ve < extMin) extMin = ve;
        if (ve > extMax) extMax = ve;
      }
      if (extMin < baseMin || extMax > baseMax) {
        const pad = Math.max(4, (extMax - extMin) * 0.12);
        baseMin = extMin < baseMin ? extMin - pad : baseMin;
        baseMax = extMax > baseMax ? extMax + pad : baseMax;
      }
    }

    const mid = 0.5 * (baseMin + baseMax);
    const half = Math.max(0.5, 0.5 * (baseMax - baseMin) * state.yZoom);
    return { yMin: mid - half, yMax: mid + half };
  }

  function uToX(u: number): number {
    return PLOT_LEFT + clamp(u, 0, 1) * plotW();
  }

  function vToYWithBounds(v: number, yMin: number, yMax: number): number {
    const span = Math.max(1e-6, yMax - yMin);
    return PLOT_TOP + plotH() - ((v - yMin) / span) * plotH();
  }

  function xToU(x: number): number {
    return clamp((x - PLOT_LEFT) / plotW(), 0, 1);
  }

  function yToVWithBounds(y: number, yMin: number, yMax: number): number {
    const span = Math.max(1e-6, yMax - yMin);
    return clamp(yMin + ((PLOT_TOP + plotH() - y) / plotH()) * span, yMin, yMax);
  }

  function clientToSvg(ev: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = svg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: ((ev.clientX - rect.left) / rect.width) * state.svgW,
        y: ((ev.clientY - rect.top) / rect.height) * state.svgH,
      };
    }
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
      return { x: pt.x, y: pt.y };
    }
    return { x: PLOT_LEFT, y: PLOT_TOP };
  }

  function effectiveHoverU(): number | null {
    return state.localHoverU !== null ? state.localHoverU : state.hoverU;
  }

  // -------------------------------------------------------------------------
  // Knot Slopes & Mutation Helpers
  // -------------------------------------------------------------------------

  function getKnotInSlopeRaw(index: number): number {
    const k = state.knots[index];
    if (!k) return 0;
    if (typeof k.slope === 'number' && Number.isFinite(k.slope)) return k.slope;
    const spIn = compiled.spanSlopes[index - 1];
    if (spIn && !spIn.isStep) return spIn.m1;
    const spOut = compiled.spanSlopes[index];
    if (spOut && !spOut.isStep) return spOut.m0;
    return 0;
  }

  function getKnotOutSlopeRaw(index: number): number {
    const k = state.knots[index];
    if (!k) return 0;
    if (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) return k.outSlope;
    if (typeof k.slope === 'number' && Number.isFinite(k.slope)) return k.slope;
    const spOut = compiled.spanSlopes[index];
    if (spOut && !spOut.isStep) return spOut.m0;
    const spIn = compiled.spanSlopes[index - 1];
    if (spIn && !spIn.isStep) return spIn.m1;
    return 0;
  }

  function getKnotUnifiedSlopeRaw(index: number): number {
    const k = state.knots[index];
    if (!k) return 0;
    if (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) return k.outSlope;
    if (typeof k.slope === 'number' && Number.isFinite(k.slope)) return k.slope;
    const spOut = compiled.spanSlopes[index];
    const spIn = compiled.spanSlopes[index - 1];
    if (spOut && !spOut.isStep && spIn && !spIn.isStep) {
      return 0.5 * (spOut.m0 + spIn.m1);
    }
    if (spOut && !spOut.isStep) return spOut.m0;
    if (spIn && !spIn.isStep) return spIn.m1;
    return 0;
  }

  function hasBrokenTangents(k: EnvelopeKnot): boolean {
    if (resolveCont(k) !== 'C0') return false;
    return (
      (typeof k.slope === 'number' && Number.isFinite(k.slope)) ||
      (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope))
    );
  }

  function emitChange(nextKnots: EnvelopeKnot[]): void {
    state.knots = cloneKnots(nextKnots);
    state.selectedIndex = clamp(state.selectedIndex, 0, state.knots.length - 1);
    compiled = compileSpineGraph(state.knots);
    renderAll();
    state.onChange(state.knots.map((k) => ({ ...k })));
  }

  function applyContinuity(nextCont: KnotContinuity, targetIdx?: number): void {
    const idx = clamp(targetIdx ?? state.selectedIndex, 0, state.knots.length - 1);
    const next = state.knots.map((k, i) => {
      if (i !== idx) return { ...k };
      if (nextCont === 'C0') {
        return {
          ...k,
          continuity: 'C0' as KnotContinuity,
          handleMode: 'corner' as const,
          slope: undefined,
          outSlope: undefined,
        };
      }
      if (nextCont === 'step' || nextCont === 'C2') {
        return {
          ...k,
          continuity: nextCont,
          handleMode: 'auto' as const,
          slope: undefined,
          outSlope: undefined,
        };
      }
      const curSlope = getKnotUnifiedSlopeRaw(idx);
      const isMan = k.handleMode === 'manual' || typeof k.slope === 'number';
      return {
        ...k,
        continuity: 'C1' as KnotContinuity,
        handleMode: isMan ? ('manual' as const) : ('auto' as const),
        slope: isMan ? curSlope : undefined,
        outSlope: isMan ? curSlope : undefined,
      };
    });
    emitChange(next);
  }

  function applySpanMode(nextSpan: SpanInterpMode): void {
    const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
    if (idx >= state.knots.length - 1) return;
    const next = state.knots.map((k, i) => (i === idx ? { ...k, spanMode: nextSpan } : { ...k }));
    emitChange(next);
  }

  function applyQuickShape(shape: GraphQuickShapeId): void {
    if (state.mode !== 'knots') return;
    const scaleHint =
      state.safeScale ?? Math.max(1, (state.yMax - state.yMin) * 0.25);
    const next = buildQuickShapeKnots(shape, state.knots, scaleHint, state.yMin, state.yMax);
    state.selectedIndex = Math.min(state.selectedIndex, next.length - 1);
    emitChange(next);
  }

  function deleteKnotAt(idx: number): void {
    if (idx <= 0 || idx >= state.knots.length - 1 || state.knots.length <= 2) return;
    const next = state.knots.filter((_, i) => i !== idx);
    state.selectedIndex = clamp(idx - 1, 0, next.length - 1);
    emitChange(next);
  }

  function handleDeleteKnotButton(): void {
    deleteKnotAt(state.selectedIndex);
  }

  function triggerLockedToast(): void {
    state.lockedToastUntil = Date.now() + 2600;
    if (lockedToastTimer !== null) clearTimeout(lockedToastTimer);
    lockedToastTimer = setTimeout(() => {
      lockedToastTimer = null;
      renderPills();
    }, 2650);
    renderPills();
  }

  // -------------------------------------------------------------------------
  // Public Mode / Collapse Mutators
  // -------------------------------------------------------------------------

  function setCollapsed(nextCollapsed: boolean): void {
    state.collapsed = Boolean(nextCollapsed);
    setOpenPopover('none');
    root.classList.toggle('is-collapsed', state.collapsed);
    const dockEl = container.closest('.spine-graph-dock');
    if (dockEl) {
      dockEl.classList.toggle('is-collapsed', state.collapsed);
    }
    renderHeader();
    if (!state.collapsed) {
      syncSvgSizeFromDom();
      renderAll();
    }
  }

  function setEditTool(tool: GraphEditTool): void {
    state.editTool = tool;
    state.curveInsertPreview = null;
    updateToolVisualState();
    renderHover();
    renderFooter();
  }

  function updateToolVisualState(): void {
    const isSketch = state.mode === 'knots' && state.editTool === 'sketch';
    toolKnotsBtn.classList.toggle('is-active', !isSketch);
    toolKnotsBtn.setAttribute('aria-pressed', String(!isSketch));
    toolSketchBtn.classList.toggle('is-active', isSketch);
    toolSketchBtn.setAttribute('aria-pressed', String(isSketch));
    svg.classList.toggle('is-sketch-tool', isSketch);
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function renderHeader(): void {
    const isKnots = state.mode === 'knots';
    svg.setAttribute('aria-label', state.title);

    // Order selector [θ | κ | κ′ | κ″] (knots mode)
    const showOrder = isKnots && Boolean(state.driveOrder) && Boolean(state.onChangeDriveOrder);
    orderGroup.hidden = !showOrder;
    if (showOrder) {
      for (const [id, btn] of orderBtns) {
        const active = id === state.driveOrder;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }

    const multiLinkChain = isKnots && state.chainTabs.length > 1;
    const singleLinkKnots = isKnots && state.chainTabs.length <= 1;

    // Fallback title ONLY if mounted standalone with neither driveOrder nor chainTabs
    const showFallbackTitle = isKnots && !showOrder && state.chainTabs.length === 0;
    fallbackTitlesWrap.hidden = !showFallbackTitle;
    if (showFallbackTitle) {
      titleEl.textContent = state.title;
      subtitleEl.textContent = state.subtitle;
      subtitleEl.hidden = state.subtitle.length === 0;
    }

    // Inline link pills (>1 links) OR channel tabs ('pins' mode)
    if (isKnots) {
      tabsStrip.hidden = !multiLinkChain;
      if (multiLinkChain) {
        const frag = document.createDocumentFragment();
        for (const tab of state.chainTabs) {
          const btn = document.createElement('button');
          btn.type = 'button';
          const isActive = tab.index === state.activeLinkIndex;
          btn.className = `spine-dock-tab spine-dock-link-pill${isActive ? ' is-active' : ''}`;
          btn.dataset.linkTab = String(tab.index);
          btn.title = `${tab.index + 1}. ${tab.label} (${driveOrderSymbol(tab.driveOrder)})`;

          const numSpan = document.createElement('span');
          numSpan.textContent = String(tab.index + 1);
          btn.append(numSpan);

          if (tab.index > 0 && tab.joinContinuity) {
            const sepSpan = document.createElement('span');
            sepSpan.className = 'spine-dock-link-dot';
            sepSpan.textContent = '·';
            const joinSpan = document.createElement('span');
            joinSpan.className = `spine-dock-join-tag spine-dock-join-${tab.joinContinuity.toLowerCase()}`;
            joinSpan.textContent = tab.joinContinuity;
            btn.append(sepSpan, joinSpan);
          }

          btn.addEventListener('click', () => state.onSelectLink?.(tab.index));
          frag.append(btn);
        }

        if (state.canAddLink && state.onAddLink) {
          const addTabBtn = document.createElement('button');
          addTabBtn.type = 'button';
          addTabBtn.className = 'spine-dock-tab spine-dock-tab-add';
          addTabBtn.textContent = '+';
          addTabBtn.title = 'Aggiungi un nuovo tratto alla catena';
          addTabBtn.addEventListener('click', () => state.onAddLink?.());
          frag.append(addTabBtn);
        }
        tabsStrip.replaceChildren(frag);
      }

      // Single-curve calm default: hide redundant [1] tab, show quiet [+ Aggiungi tratto]
      addSingleLinkBtn.hidden = !(singleLinkKnots && state.canAddLink && Boolean(state.onAddLink));
    } else {
      // Mode 'pins': clean channel pills [Curvatura κ] [Angolo θ] [Variazione κ′]
      tabsStrip.hidden = false;
      addSingleLinkBtn.hidden = true;
      const frag = document.createDocumentFragment();
      const pinSet = new Set(state.pinChannels);
      for (const ch of CHANNEL_TABS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = state.activeChannel === ch.id;
        btn.className = `spine-dock-tab${isActive ? ' is-active' : ''}`;
        btn.dataset.channelTab = ch.id;
        btn.setAttribute('aria-pressed', String(isActive));

        if (pinSet.has(ch.id)) {
          const dot = document.createElement('span');
          dot.className = 'spine-dock-pin-dot';
          dot.title = 'Canale con punti interattivi';
          btn.append(dot);
        }
        const txt = document.createElement('span');
        txt.textContent = ch.label;
        btn.append(txt);

        btn.addEventListener('click', () => state.onChangeChannel?.(ch.id));
        frag.append(btn);
      }
      tabsStrip.replaceChildren(frag);
    }

    // Inline Gio-Freedom seam toggle (ONLY for knots mode & activeLinkIndex > 0)
    const showAnchor =
      isKnots &&
      multiLinkChain &&
      state.activeLinkIndex > 0 &&
      Boolean(state.anchorContext) &&
      Boolean(state.onToggleAnchorToJoin);
    anchorToggleBtn.hidden = !showAnchor;
    if (showAnchor && state.anchorContext) {
      const ac = state.anchorContext;
      const b = computeDisplayedYBounds();
      anchorToggleBtn.classList.toggle('is-anchored', ac.anchored);
      anchorToggleBtn.classList.toggle('is-free', !ac.anchored);
      anchorToggleBtn.setAttribute('aria-pressed', String(ac.anchored));
      if (ac.anchored) {
        anchorToggleBtn.textContent = '⛓ Agganciato';
        anchorToggleBtn.title = `Agganciato a ${ac.prevLinkLabel} (${ac.joinContinuity}: ${formatVal(ac.incomingValue, b.yMax - b.yMin)}). Clicca per valori indipendenti.`;
      } else {
        anchorToggleBtn.textContent = '🔓 Indipendente';
        anchorToggleBtn.title = `Valori indipendenti dal tratto precedente (${ac.prevLinkLabel}). Clicca per riagganciare.`;
      }
    }

    // Optional green return chip after unlocking from a parametric paradigm
    if (isKnots && state.unlockedFrom) {
      returnChipBtn.hidden = false;
      returnChipBtn.textContent = `↩ Torna a ${state.unlockedFrom.label}`;
      returnChipBtn.title = `Torna al paradigma parametrico ${state.unlockedFrom.label}`;
    } else {
      returnChipBtn.hidden = true;
    }

    // Right group visibility
    expandBtn.hidden = !state.collapsed;
    toolGroup.hidden = !isKnots || state.collapsed;
    updateToolVisualState();
    unlockBtn.hidden = isKnots || state.collapsed || !state.onUnlockToFreeGraph;

    // [⋯] Overflow Popover contents: Ghosts (all OFF by default), Auto Y, Zoom Y, Collapse
    const hasGhosts = state.ghosts.length > 0;
    moreGhostsSection.hidden = !hasGhosts;
    moreSep1.hidden = !hasGhosts;

    let anyGhostActive = false;
    if (hasGhosts) {
      const frag = document.createDocumentFragment();
      for (const ghost of state.ghosts) {
        const meta = GHOST_STYLE[ghost.channel];
        const vis = Boolean(state.ghostVisible[ghost.channel]);
        if (vis) anyGhostActive = true;

        const row = document.createElement('label');
        row.className = 'spine-menu-check';
        row.title = `Mostra curva sovrapposta ${meta.name}`;

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = vis;
        cb.dataset.ghostChannel = ghost.channel;
        cb.addEventListener('change', () => {
          state.ghostVisible[ghost.channel] = cb.checked;
          renderHeader();
          renderGhosts();
          renderHover();
        });

        const swatch = document.createElement('span');
        swatch.className = 'spine-chip-dot';
        swatch.style.backgroundColor = meta.color;

        const txt = document.createElement('span');
        txt.textContent = meta.name;

        row.append(cb, swatch, txt);
        frag.append(row);
      }
      moreGhostsList.replaceChildren(frag);
    }

    autoYBtn.classList.toggle('is-active', state.autoY && state.yZoom === 1);
    autoYBtn.setAttribute('aria-pressed', String(state.autoY && state.yZoom === 1));
    const zoomPct = Math.round((1 / state.yZoom) * 100);
    yZoomLabel.textContent = state.yZoom === 1 ? 'Zoom Y' : `Y ${zoomPct}%`;
    collapseMenuBtn.textContent = state.collapsed ? '▸ Espandi grafico' : '▾ Riduci grafico';

    const hasActiveMoreOpt = anyGhostActive || state.autoY || Math.abs(state.yZoom - 1) > 0.01;
    moreBtn.classList.toggle('has-active-opts', hasActiveMoreOpt);

    // 4px Chain Context Bar (only when chain has > 1 link)
    if (multiLinkChain) {
      chainCtxBar.hidden = false;
      const frag = document.createDocumentFragment();
      for (const tab of state.chainTabs) {
        const seg = document.createElement('div');
        const widthPct = Math.max(2, (tab.uEnd - tab.uStart) * 100);
        const leftPct = clamp(tab.uStart * 100, 0, 100);
        seg.className = `spine-dock-chain-seg${tab.index === state.activeLinkIndex ? ' is-active' : ''}`;
        seg.style.left = `${leftPct.toFixed(2)}%`;
        seg.style.width = `${widthPct.toFixed(2)}%`;
        seg.title = `Tratto ${tab.index + 1} (${tab.label}): ${Math.round(tab.uStart * 100)}%–${Math.round(tab.uEnd * 100)}% della spina`;
        seg.addEventListener('click', () => state.onSelectLink?.(tab.index));
        frag.append(seg);
      }
      chainCtxBar.replaceChildren(frag);
    } else {
      chainCtxBar.hidden = true;
    }
  }

  function formatHoverReadout(hu: number): string {
    const b = computeDisplayedYBounds();
    const span = b.yMax - b.yMin;
    const activeCh =
      state.mode === 'pins' ? state.activeChannel : driveOrderToChannel(state.driveOrder);
    const activeSym =
      state.mode === 'pins'
        ? CHANNEL_TABS.find((c) => c.id === state.activeChannel)?.shortSymbol ?? 'κ'
        : state.driveOrder
          ? driveOrderSymbol(state.driveOrder)
          : '';

    const visibleGhosts = state.ghosts.filter(
      (g) => Boolean(state.ghostVisible[g.channel]) && g.samples.length > 0,
    );

    if (visibleGhosts.length > 0) {
      const ghostMap = new Map<GraphChannelId, GraphGhostSeries>();
      for (const g of visibleGhosts) ghostMap.set(g.channel, g);

      const parts: string[] = [`u ${Math.round(hu * 100)}%`];
      const order: ReadonlyArray<{ ch: GraphChannelId; sym: string }> = [
        { ch: 'theta', sym: 'θ' },
        { ch: 'kappa', sym: 'κ' },
        { ch: 'dkappa', sym: 'κ′' },
      ];
      for (const item of order) {
        if (item.ch === activeCh) {
          parts.push(`${item.sym} ${formatReadoutVal(evalActiveCurve(hu), state.unit)}`);
        } else {
          const g = ghostMap.get(item.ch);
          if (g) {
            parts.push(`${item.sym} ${formatReadoutVal(evalSampleSeries(g.samples, hu), g.unit)}`);
          }
        }
      }
      if (state.mode === 'knots' && state.driveOrder === 'curvature-accel') {
        parts.push(`κ″ ${formatReadoutVal(evalActiveCurve(hu), state.unit)}`);
      }
      return parts.join(' · ');
    }

    const val = evalActiveCurve(hu);
    if (activeSym) {
      return `u ${Math.round(hu * 100)}% · ${activeSym} ${formatReadoutVal(val, state.unit)}`;
    }
    const unitSuffix = state.unit ? ` ${state.unit}` : '';
    return `u ${Math.round(hu * 100)}% · ${formatVal(val, span)}${unitSuffix}`;
  }

  function getYAxisDirectionalHints(): {
    top: string;
    mid: string;
    bot: string;
    topColor: string;
    botColor: string;
  } {
    const isCurvature =
      state.signedCurvatureStyle ||
      (state.mode === 'knots' && state.driveOrder === 'curvature') ||
      (state.mode === 'pins' && state.activeChannel === 'kappa');
    if (isCurvature) {
      return {
        top: '↺ Sx',
        mid: '0 Dritto',
        bot: '↻ Dx',
        topColor: '#1D4ED8',
        botColor: '#BE123C',
      };
    }

    const isAngle =
      (state.mode === 'knots' && state.driveOrder === 'angle') ||
      (state.mode === 'pins' && state.activeChannel === 'theta');
    if (isAngle) {
      return {
        top: '↑ Su',
        mid: '0°',
        bot: '↓ Giù',
        topColor: '#52555E',
        botColor: '#52555E',
      };
    }

    if (state.mode === 'knots' && !state.driveOrder) {
      const b = computeDisplayedYBounds();
      const mid = 0.5 * (b.yMin + b.yMax);
      const u = state.unit ? (state.unit.startsWith('°') || state.unit === '×' ? state.unit : ` ${state.unit}`) : '';
      const fmt = (v: number) => (Math.abs(v) >= 10 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2));
      return {
        top: `${fmt(b.yMax)}${u}`,
        mid: `${fmt(mid)}${u}`,
        bot: `${fmt(b.yMin)}${u}`,
        topColor: '#52555E',
        botColor: '#52555E',
      };
    }

    return {
      top: '+ Stringe',
      mid: '0',
      bot: '− Apre',
      topColor: '#52555E',
      botColor: '#52555E',
    };
  }

  function renderGrid(): void {
    const nodes: SVGElement[] = [];
    const pw = plotW();
    const ph = plotH();
    const b = computeDisplayedYBounds();
    const span = Math.max(1e-6, b.yMax - b.yMin);

    // Pure white plot frame
    nodes.push(
      svgEl('rect', {
        x: PLOT_LEFT,
        y: PLOT_TOP,
        width: pw,
        height: ph,
        fill: '#FFFFFF',
        stroke: '#ECECE8',
        'stroke-width': 1,
      }),
    );

    // Horizontal grid lines
    const hasZero = b.yMin < 0 && b.yMax > 0;
    const yTicks = hasZero
      ? [b.yMin, b.yMin * 0.5, 0, b.yMax * 0.5, b.yMax]
      : [b.yMin, b.yMin + span * 0.5, b.yMax];

    for (const val of yTicks) {
      const y = vToYWithBounds(val, b.yMin, b.yMax);
      const isZero = Math.abs(val) < 1e-6;
      nodes.push(
        svgEl('line', {
          x1: PLOT_LEFT,
          y1: y.toFixed(2),
          x2: PLOT_LEFT + pw,
          y2: y.toFixed(2),
          stroke: isZero ? '#9B9EA6' : '#F2F2EE',
          'stroke-width': isZero ? 1.2 : 1,
          ...(isZero ? { 'stroke-dasharray': '4 3' } : {}),
        }),
      );
    }

    // Plain-Italian self-explanatory Y-axis directional hints (left margin)
    const hints = getYAxisDirectionalHints();
    const sansFont = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, system-ui, sans-serif";
    const yTopLabel = PLOT_TOP + 11;
    const yBotLabel = PLOT_TOP + ph - 2;
    const yZeroPx = hasZero ? vToYWithBounds(0, b.yMin, b.yMax) : PLOT_TOP + ph * 0.5;
    const yMidLabel = clamp(yZeroPx + 4, yTopLabel, yBotLabel);

    const showTopHint = !hasZero || yMidLabel - yTopLabel >= 16;
    const showBotHint = !hasZero || yBotLabel - yMidLabel >= 16;

    if (showTopHint) {
      nodes.push(
        svgEl(
          'text',
          {
            x: PLOT_LEFT - 8,
            y: yTopLabel.toFixed(1),
            'text-anchor': 'end',
            'font-size': 12,
            'font-weight': 500,
            'font-family': sansFont,
            fill: hints.topColor,
          },
          hints.top,
        ),
      );
    }

    if (hasZero) {
      nodes.push(
        svgEl(
          'text',
          {
            x: PLOT_LEFT - 8,
            y: yMidLabel.toFixed(1),
            'text-anchor': 'end',
            'font-size': 12,
            'font-weight': 600,
            'font-family': sansFont,
            fill: '#111214',
          },
          hints.mid,
        ),
      );
    } else if (yBotLabel - yTopLabel >= 36) {
      nodes.push(
        svgEl(
          'text',
          {
            x: PLOT_LEFT - 8,
            y: (PLOT_TOP + ph * 0.5 + 4).toFixed(1),
            'text-anchor': 'end',
            'font-size': 12,
            'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fill: '#52555E',
          },
          formatTick(b.yMin + span * 0.5, span),
        ),
      );
    }

    if (showBotHint) {
      nodes.push(
        svgEl(
          'text',
          {
            x: PLOT_LEFT - 8,
            y: yBotLabel.toFixed(1),
            'text-anchor': 'end',
            'font-size': 12,
            'font-weight': 500,
            'font-family': sansFont,
            fill: hints.botColor,
          },
          hints.bot,
        ),
      );
    }

    // Vertical grid lines (0%, 25%, 50%, 75%, 100%)
    const uTicks = pw >= 420 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];
    for (const uTick of [0, 0.25, 0.5, 0.75, 1]) {
      const x = uToX(uTick);
      nodes.push(
        svgEl('line', {
          x1: x.toFixed(2),
          y1: PLOT_TOP,
          x2: x.toFixed(2),
          y2: PLOT_TOP + ph,
          stroke: '#F2F2EE',
          'stroke-width': 1,
        }),
      );
      if (uTicks.includes(uTick)) {
        const anchor = uTick === 0 ? 'start' : uTick === 1 ? 'end' : 'middle';
        nodes.push(
          svgEl(
            'text',
            {
              x: x.toFixed(2),
              y: state.svgH - 6,
              'text-anchor': anchor,
              'font-size': 12,
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: '#52555E',
            },
            `${Math.round(uTick * 100)}%`,
          ),
        );
      }
    }

    // Left-edge seam marker `← T{i}` when anchorContext is present
    if (state.mode === 'knots' && state.anchorContext) {
      const ac = state.anchorContext;
      const seamY = clamp(vToYWithBounds(ac.incomingValue, b.yMin, b.yMax), PLOT_TOP, PLOT_TOP + ph);
      const seamColor = ac.pinsStartKnot ? '#1D4ED8' : '#8A8D96';
      const prevIdxLabel = state.activeLinkIndex > 0 ? `T${state.activeLinkIndex}` : ac.prevLinkLabel;

      nodes.push(
        svgEl('line', {
          x1: PLOT_LEFT,
          y1: seamY.toFixed(2),
          x2: PLOT_LEFT + pw,
          y2: seamY.toFixed(2),
          stroke: seamColor,
          'stroke-width': 1,
          'stroke-dasharray': '2 4',
          opacity: ac.pinsStartKnot ? 0.5 : 0.35,
        }),
        svgEl('line', {
          x1: PLOT_LEFT - 5,
          y1: seamY.toFixed(2),
          x2: PLOT_LEFT + 5,
          y2: seamY.toFixed(2),
          stroke: seamColor,
          'stroke-width': 2,
        }),
      );

      // Compact seam pill tucked neatly clear of knot[0] and the Y axis
      const seamText = `← ${prevIdxLabel}`;
      const pillW = Math.max(36, seamText.length * 7.2 + 10);
      const pillX = PLOT_LEFT + 18;
      const pillY = seamY - 22 >= PLOT_TOP + 2 ? seamY - 21 : seamY + 6;
      nodes.push(
        svgEl('rect', {
          x: pillX.toFixed(1),
          y: pillY.toFixed(1),
          width: pillW.toFixed(1),
          height: 17,
          rx: 4,
          fill: 'rgba(255, 255, 255, 0.94)',
          stroke: seamColor,
          'stroke-opacity': 0.35,
          'stroke-width': 1,
        }),
        svgEl(
          'text',
          {
            x: (pillX + 5).toFixed(1),
            y: (pillY + 12.5).toFixed(1),
            'text-anchor': 'start',
            'font-size': 12,
            'font-weight': 600,
            'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fill: seamColor,
          },
          seamText,
        ),
      );
    }

    gridLayer.replaceChildren(...nodes);
  }

  function renderGhosts(): void {
    if (state.ghosts.length === 0) {
      ghostLayer.replaceChildren();
      return;
    }

    const b = computeDisplayedYBounds();
    const ph = plotH();
    const zeroInside = b.yMin < 0 && b.yMax > 0;
    const yZeroPx = zeroInside ? vToYWithBounds(0, b.yMin, b.yMax) : PLOT_TOP + ph * 0.5;
    const availAbove = Math.max(12, yZeroPx - (PLOT_TOP + 6));
    const availBelow = Math.max(12, PLOT_TOP + ph - 6 - yZeroPx);

    const nodes: SVGElement[] = [];

    for (const ghost of state.ghosts) {
      if (state.ghostVisible[ghost.channel] === false) continue;
      if (ghost.samples.length < 2) continue;

      const style = GHOST_STYLE[ghost.channel];

      // Zero-aligned independent scaling so ghost stays legible without distorting active axis
      let maxPos = 0;
      let maxNeg = 0;
      let gMin = Infinity;
      let gMax = -Infinity;
      for (const pt of ghost.samples) {
        if (!Number.isFinite(pt.v)) continue;
        if (pt.v > maxPos) maxPos = pt.v;
        if (pt.v < maxNeg) maxNeg = pt.v;
        if (pt.v < gMin) gMin = pt.v;
        if (pt.v > gMax) gMax = pt.v;
      }

      const mapGhostY = (v: number): number => {
        if (zeroInside) {
          const maxAbs = Math.max(Math.abs(maxPos), Math.abs(maxNeg), 1e-4);
          const halfPx = Math.min(availAbove, availBelow) * 0.88;
          return clamp(yZeroPx - (v / maxAbs) * halfPx, PLOT_TOP + 2, PLOT_TOP + ph - 2);
        }
        const gSpan = Math.max(1e-4, gMax - gMin);
        return clamp(
          PLOT_TOP + ph - 6 - ((v - gMin) / gSpan) * (ph - 12),
          PLOT_TOP + 2,
          PLOT_TOP + ph - 2,
        );
      };

      if (ghost.channel === 'kappa') {
        // Signed blue/crimson ghost for curvature
        appendSignedPolylinePaths(
          nodes,
          ghost.samples.map((p) => ({ x: uToX(p.u), y: mapGhostY(p.v), v: p.v })),
          1.4,
          style.opacity,
          undefined,
        );
      } else {
        let d = '';
        for (let i = 0; i < ghost.samples.length; i++) {
          const px = uToX(ghost.samples[i].u);
          const py = mapGhostY(ghost.samples[i].v);
          d += `${i === 0 ? 'M' : 'L'}${px.toFixed(2)} ${py.toFixed(2)}`;
        }
        nodes.push(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: style.color,
            'stroke-width': 1.4,
            opacity: style.opacity,
            ...(style.dash ? { 'stroke-dasharray': style.dash } : {}),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        );
      }
    }

    ghostLayer.replaceChildren(...nodes);
  }

  /**
   * Splits a polyline `(x, y, v)` at `v = 0` crossings and appends positive (`#1D4ED8`)
   * and negative (`#BE123C`) stroke paths, returning zero-crossing points for inflection rings.
   */
  function appendSignedPolylinePaths(
    outNodes: SVGElement[],
    pts: ReadonlyArray<{ x: number; y: number; v: number }>,
    strokeWidth: number,
    opacity: number,
    dash?: string,
  ): Array<{ x: number; y: number }> {
    const posSegs: string[] = [];
    const negSegs: string[] = [];
    const crossings: Array<{ x: number; y: number }> = [];

    let curSign: 1 | -1 | 0 = 0;
    let curPath = '';

    const flush = () => {
      if (!curPath) return;
      if (curSign >= 0) posSegs.push(curPath);
      else negSegs.push(curPath);
      curPath = '';
    };

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const s: 1 | -1 = p.v >= 0 ? 1 : -1;
      if (i === 0) {
        curSign = s;
        curPath = `M${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
        continue;
      }

      const prev = pts[i - 1];
      const prevS: 1 | -1 = prev.v >= 0 ? 1 : -1;
      if (s !== prevS && Math.abs(p.v - prev.v) > 1e-9) {
        const t = clamp(-prev.v / (p.v - prev.v), 0, 1);
        const zx = prev.x + (p.x - prev.x) * t;
        const zy = prev.y + (p.y - prev.y) * t;
        curPath += `L${zx.toFixed(2)} ${zy.toFixed(2)}`;
        flush();
        crossings.push({ x: zx, y: zy });
        curSign = s;
        curPath = `M${zx.toFixed(2)} ${zy.toFixed(2)}L${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
      } else {
        curPath += `L${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
      }
    }
    flush();

    const baseAttrs: Record<string, string | number> = {
      fill: 'none',
      'stroke-width': strokeWidth,
      opacity,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      ...(dash ? { 'stroke-dasharray': dash } : {}),
    };

    if (posSegs.length > 0) {
      outNodes.push(svgEl('path', { ...baseAttrs, d: posSegs.join(' '), stroke: '#1D4ED8' }));
    }
    if (negSegs.length > 0) {
      outNodes.push(svgEl('path', { ...baseAttrs, d: negSegs.join(' '), stroke: '#BE123C' }));
    }
    return crossings;
  }

  function renderCurve(): void {
    const b = computeDisplayedYBounds();
    const ph = plotH();
    const zeroVal = clamp(0, b.yMin, b.yMax);
    const yBase = vToYWithBounds(zeroVal, b.yMin, b.yMax);
    const nodes: SVGElement[] = [];

    if (state.mode === 'pins' && state.samples.length >= 2) {
      const pts = state.samples.map((p) => ({
        x: uToX(p.u),
        y: clamp(vToYWithBounds(p.v, b.yMin, b.yMax), PLOT_TOP - 8, PLOT_TOP + ph + 8),
        v: p.v,
      }));

      // Subtle area fill
      let areaD = `M${pts[0].x.toFixed(2)} ${yBase.toFixed(2)}`;
      for (const pt of pts) areaD += `L${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`;
      areaD += `L${pts[pts.length - 1].x.toFixed(2)} ${yBase.toFixed(2)}Z`;
      nodes.push(svgEl('path', { d: areaD, fill: 'rgba(17, 18, 20, 0.045)', stroke: 'none' }));

      if (state.signedCurvatureStyle) {
        const computedCrossings = appendSignedPolylinePaths(nodes, pts, 2.2, 1);
        const zeroY = vToYWithBounds(0, b.yMin, b.yMax);
        const ringPts =
          state.inflectionUs.length > 0
            ? state.inflectionUs.map((uInf) => ({ x: uToX(uInf), y: zeroY }))
            : computedCrossings;
        for (const c of ringPts) {
          nodes.push(
            svgEl('circle', {
              cx: c.x.toFixed(2),
              cy: c.y.toFixed(2),
              r: 4,
              fill: '#FFFFFF',
              stroke: '#111214',
              'stroke-width': 1.6,
            }),
          );
        }
      } else {
        let d = '';
        for (let i = 0; i < pts.length; i++) {
          d += `${i === 0 ? 'M' : 'L'}${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)}`;
        }
        nodes.push(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: '#111214',
            'stroke-width': 2.2,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        );
      }

      curveLayer.replaceChildren(...nodes);
      return;
    }

    // Mode 'knots' (or fallback when samples absent)
    const ks = compiled.knots;
    if (ks.length < 2) {
      curveLayer.replaceChildren();
      return;
    }

    const spanSegments: Array<{
      spanIndex: number;
      pts: Array<{ x: number; y: number; v: number }>;
    }> = [];
    const jumpLines: Array<{ x: number; y1: number; y2: number }> = [];
    const areaPoints: Array<{ x: number; y: number }> = [];

    for (let i = 0; i < ks.length - 1; i++) {
      const k0 = ks[i];
      const k1 = ks[i + 1];
      const sp = compiled.spanSlopes[i];
      const v0 = rawToEff(k0.v);
      const v1 = rawToEff(k1.v);
      const x0 = uToX(k0.u);
      const y0 = clamp(vToYWithBounds(v0, b.yMin, b.yMax), PLOT_TOP - 8, PLOT_TOP + ph + 8);
      const x1 = uToX(k1.u);
      const y1 = clamp(vToYWithBounds(v1, b.yMin, b.yMax), PLOT_TOP - 8, PLOT_TOP + ph + 8);

      if (sp.isStep) {
        spanSegments.push({
          spanIndex: i,
          pts: [
            { x: x0, y: y0, v: v0 },
            { x: x1, y: y0, v: v0 },
          ],
        });
        if (Math.abs(y1 - y0) > 0.5) {
          jumpLines.push({ x: x1, y1: y0, y2: y1 });
        }
        areaPoints.push({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 });
        continue;
      }

      if (sp.isLinear) {
        const pts = [
          { x: x0, y: y0, v: v0 },
          { x: x1, y: y1, v: v1 },
        ];
        spanSegments.push({ spanIndex: i, pts });
        areaPoints.push({ x: x0, y: y0 }, { x: x1, y: y1 });
        continue;
      }

      const steps = Math.max(16, Math.min(56, Math.ceil((k1.u - k0.u) * 96)));
      const pts: Array<{ x: number; y: number; v: number }> = [];
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const u = s === 0 ? k0.u : s === steps ? k1.u : k0.u + (k1.u - k0.u) * frac;
        const v = s === 0 ? v0 : s === steps ? v1 : evalEffectiveKnots(u);
        const px = uToX(u);
        const py = clamp(vToYWithBounds(v, b.yMin, b.yMax), PLOT_TOP - 8, PLOT_TOP + ph + 8);
        pts.push({ x: px, y: py, v });
        areaPoints.push({ x: px, y: py });
      }
      spanSegments.push({ spanIndex: i, pts });
    }

    // Subtle area fill
    if (areaPoints.length >= 2) {
      const firstPt = areaPoints[0];
      const lastPt = areaPoints[areaPoints.length - 1];
      let areaD = `M${firstPt.x.toFixed(2)} ${yBase.toFixed(2)}`;
      for (const pt of areaPoints) {
        areaD += `L${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`;
      }
      areaD += `L${lastPt.x.toFixed(2)} ${yBase.toFixed(2)}Z`;
      nodes.push(
        svgEl('path', {
          d: areaD,
          fill: 'rgba(17, 18, 20, 0.05)',
          stroke: 'none',
        }),
      );
    }

    // Active outgoing span highlight halo [u_sel, u_{sel+1}]
    const activeSeg = spanSegments.find((seg) => seg.spanIndex === state.selectedIndex);
    if (activeSeg && activeSeg.pts.length >= 2) {
      let haloD = '';
      for (let j = 0; j < activeSeg.pts.length; j++) {
        haloD += `${j === 0 ? 'M' : 'L'}${activeSeg.pts[j].x.toFixed(2)} ${activeSeg.pts[j].y.toFixed(2)}`;
      }
      nodes.push(
        svgEl('path', {
          d: haloD,
          fill: 'none',
          stroke: '#1D4ED8',
          'stroke-width': 6,
          opacity: 0.16,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
    }

    // Dashed vertical risers at step jumps
    for (const j of jumpLines) {
      nodes.push(
        svgEl('line', {
          x1: j.x.toFixed(2),
          y1: j.y1.toFixed(2),
          x2: j.x.toFixed(2),
          y2: j.y2.toFixed(2),
          stroke: '#52555E',
          'stroke-width': 1.4,
          'stroke-dasharray': '3 2.5',
        }),
      );
    }

    // Main curve (signed-κ or monochrome ink)
    if (state.signedCurvatureStyle) {
      const allCrossings: Array<{ x: number; y: number }> = [];
      for (const seg of spanSegments) {
        const crossings = appendSignedPolylinePaths(nodes, seg.pts, 2.2, 1);
        allCrossings.push(...crossings);
      }
      for (const c of allCrossings) {
        nodes.push(
          svgEl('circle', {
            cx: c.x.toFixed(2),
            cy: c.y.toFixed(2),
            r: 4,
            fill: '#FFFFFF',
            stroke: '#111214',
            'stroke-width': 1.6,
          }),
        );
      }
    } else {
      const pathParts: string[] = [];
      for (const seg of spanSegments) {
        let d = '';
        for (let j = 0; j < seg.pts.length; j++) {
          d += `${j === 0 ? 'M' : 'L'}${seg.pts[j].x.toFixed(2)} ${seg.pts[j].y.toFixed(2)}`;
        }
        if (d) pathParts.push(d);
      }
      nodes.push(
        svgEl('path', {
          d: pathParts.join(' '),
          fill: 'none',
          stroke: '#111214',
          'stroke-width': 2.2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
    }

    curveLayer.replaceChildren(...nodes);
  }

  function renderSketch(): void {
    if (!drag || drag.kind !== 'sketch' || drag.points.length < 2) {
      sketchLayer.replaceChildren();
      return;
    }
    let d = '';
    for (let i = 0; i < drag.points.length; i++) {
      d += `${i === 0 ? 'M' : 'L'}${drag.points[i].x.toFixed(2)} ${drag.points[i].y.toFixed(2)}`;
    }
    sketchLayer.replaceChildren(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: '#1D4ED8',
        'stroke-width': 2.3,
        'stroke-dasharray': '5 3',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }

  function renderHover(): void {
    const hu = effectiveHoverU();
    const nodes: SVGElement[] = [];
    const pw = plotW();
    const ph = plotH();
    const b = computeDisplayedYBounds();

    if (hu !== null) {
      const v = evalActiveCurve(hu);
      const x = uToX(hu);
      const y = clamp(vToYWithBounds(v, b.yMin, b.yMax), PLOT_TOP, PLOT_TOP + ph);
      nodes.push(
        svgEl('line', {
          x1: x.toFixed(2),
          y1: PLOT_TOP,
          x2: x.toFixed(2),
          y2: PLOT_TOP + ph,
          stroke: '#1D4ED8',
          'stroke-width': 1.2,
          'stroke-dasharray': '3 2.5',
          opacity: 0.7,
        }),
        svgEl('circle', {
          cx: x.toFixed(2),
          cy: y.toFixed(2),
          r: 3.8,
          fill: '#1D4ED8',
          stroke: '#FFFFFF',
          'stroke-width': 1.5,
        }),
      );

      // Quiet in-plot hover readout (keeps the top bar 1-row & jitter-free)
      if (!drag && !state.hoveredPinId) {
        const readoutText = formatHoverReadout(hu);
        const estW = Math.min(pw - 12, Math.max(72, readoutText.length * 7.1 + 14));
        const pillH = 21;
        const flipLeft = x > PLOT_LEFT + pw - estW - 24 && y < PLOT_TOP + pillH + 22;
        const rx = flipLeft ? PLOT_LEFT + 6 : PLOT_LEFT + pw - estW - 6;
        const ry = PLOT_TOP + 5;
        const rg = svgEl('g', { transform: `translate(${rx.toFixed(1)} ${ry.toFixed(1)})` });
        rg.append(
          svgEl('rect', {
            x: 0,
            y: 0,
            width: estW.toFixed(1),
            height: pillH,
            rx: 5,
            fill: 'rgba(255, 255, 255, 0.93)',
            stroke: '#E4E4E0',
            'stroke-width': 1,
          }),
          svgEl(
            'text',
            {
              x: 7,
              y: 14.5,
              'font-size': 12,
              'font-weight': 600,
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: '#111214',
            },
            readoutText,
          ),
        );
        nodes.push(rg);
      }
    }

    // Magnetic ghost '+' insert dot when hovering near curve in Nodi mode
    if (
      state.mode === 'knots' &&
      state.editTool === 'knots' &&
      !drag &&
      state.curveInsertPreview !== null
    ) {
      const px = uToX(state.curveInsertPreview.u);
      const py = clamp(
        vToYWithBounds(state.curveInsertPreview.vEff, b.yMin, b.yMax),
        PLOT_TOP + 2,
        PLOT_TOP + ph - 2,
      );
      const g = svgEl('g', {
        transform: `translate(${px.toFixed(2)} ${py.toFixed(2)})`,
      });
      g.append(
        svgEl('circle', {
          r: 8.5,
          fill: 'rgba(29, 78, 216, 0.12)',
          stroke: '#1D4ED8',
          'stroke-width': 1.2,
          'stroke-dasharray': '2.5 2',
        }),
        svgEl('circle', {
          r: 5.5,
          fill: '#FFFFFF',
          stroke: '#1D4ED8',
          'stroke-width': 1.6,
        }),
        svgEl('line', { x1: -2.8, y1: 0, x2: 2.8, y2: 0, stroke: '#1D4ED8', 'stroke-width': 1.5 }),
        svgEl('line', { x1: 0, y1: -2.8, x2: 0, y2: 2.8, stroke: '#1D4ED8', 'stroke-width': 1.5 }),
      );
      nodes.push(g);
    }

    hoverLayer.replaceChildren(...nodes);
  }

  function computeSlopePinTip(
    pin: ParametricGraphPin,
    b: { yMin: number; yMax: number },
  ): { ax: number; ay: number; tx: number; ty: number } {
    const pw = plotW();
    const ph = plotH();
    const span = Math.max(1e-6, b.yMax - b.yMin);
    const ax = uToX(pin.u);
    const ay = clamp(vToYWithBounds(pin.v, b.yMin, b.yMax), PLOT_TOP + 4, PLOT_TOP + ph - 4);
    const slopeVal = pin.slope ?? 0;
    const dir: 1 | -1 = pin.u < 0.85 ? 1 : -1;
    const dxUnit = pw;
    const dyUnit = -(slopeVal * (ph / span));
    const len = Math.hypot(dxUnit, dyUnit) || 1;
    const tx = clamp(
      ax + (dxUnit / len) * SLOPE_PIN_ARM_PX * dir,
      PLOT_LEFT + 6,
      PLOT_LEFT + pw - 6,
    );
    const ty = clamp(
      ay + (dyUnit / len) * SLOPE_PIN_ARM_PX * dir,
      PLOT_TOP + 6,
      PLOT_TOP + ph - 6,
    );
    return { ax, ay, tx, ty };
  }

  function renderTangents(): void {
    const pw = plotW();
    const ph = plotH();
    const b = computeDisplayedYBounds();
    const span = Math.max(1e-6, b.yMax - b.yMin);

    if (state.mode === 'pins') {
      // Render slope pins (`●━○` tangent levers)
      const nodes: SVGElement[] = [];
      for (const pin of state.pins) {
        if (pin.kind !== 'slope') continue;
        const { ax, ay, tx, ty } = computeSlopePinTip(pin, b);
        const isActive =
          (drag?.kind === 'pin' && drag.pinId === pin.id) || state.hoveredPinId === pin.id;

        const g = svgEl('g', {
          class: `spine-graph-pin spine-pin spine-pin-slope${isActive ? ' is-active' : ''}`,
          'data-pin-id': pin.id,
        });
        g.append(
          svgEl('line', {
            x1: ax.toFixed(2),
            y1: ay.toFixed(2),
            x2: tx.toFixed(2),
            y2: ty.toFixed(2),
            stroke: '#1D4ED8',
            'stroke-width': isActive ? 2.2 : 1.8,
          }),
          svgEl('circle', {
            cx: ax.toFixed(2),
            cy: ay.toFixed(2),
            r: 3.4,
            fill: '#1D4ED8',
          }),
          svgEl('circle', {
            cx: tx.toFixed(2),
            cy: ty.toFixed(2),
            r: 15,
            fill: 'transparent',
          }),
          ...(isActive
            ? [
                svgEl('circle', {
                  cx: tx.toFixed(2),
                  cy: ty.toFixed(2),
                  r: 10,
                  fill: 'rgba(29, 78, 216, 0.14)',
                }),
              ]
            : []),
          svgEl('circle', {
            cx: tx.toFixed(2),
            cy: ty.toFixed(2),
            r: isActive ? 5.8 : 5,
            fill: isActive ? '#1D4ED8' : '#FFFFFF',
            stroke: '#1D4ED8',
            'stroke-width': 2,
          }),
          svgEl('title', {}, `${pin.label}: ${pin.hint}`),
        );
        nodes.push(g);
      }
      tangentLayer.replaceChildren(...nodes);
      return;
    }

    // Mode 'knots': show tangent arms for C1 (and for C0 knots with broken manual tangents)
    const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
    const k = state.knots[idx];
    if (!k) {
      tangentLayer.replaceChildren();
      return;
    }
    const cont = resolveCont(k);
    const broken = hasBrokenTangents(k);
    if (cont !== 'C1' && !broken) {
      tangentLayer.replaceChildren();
      return;
    }

    const kx = uToX(k.u);
    const ky = clamp(
      vToYWithBounds(rawToEff(k.v), b.yMin, b.yMax),
      PLOT_TOP + 2,
      PLOT_TOP + ph - 2,
    );
    const inSlopeEff = rawSlopeToEff(getKnotInSlopeRaw(idx));
    const outSlopeEff = rawSlopeToEff(getKnotOutSlopeRaw(idx));

    const isManualIn = typeof k.slope === 'number' && Number.isFinite(k.slope);
    const isManualOut =
      (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) ||
      (cont === 'C1' && isManualIn);

    const nodes: SVGElement[] = [];

    const drawArm = (side: 'in' | 'out', dir: number, slopeEff: number, isManual: boolean) => {
      const dxUnit = pw;
      const dyUnit = -(slopeEff * (ph / span));
      const len = Math.hypot(dxUnit, dyUnit) || 1;
      const ux = (dxUnit / len) * TANGENT_ARM_PX;
      const uy = (dyUnit / len) * TANGENT_ARM_PX;
      const tx = clamp(kx + ux * dir, PLOT_LEFT + 4, PLOT_LEFT + pw - 4);
      const ty = clamp(ky + uy * dir, PLOT_TOP + 4, PLOT_TOP + ph - 4);
      const isDraggingThis =
        drag !== null && drag.kind === 'tangent' && drag.index === idx && drag.side === side;
      const armColor = broken ? '#7C3AED' : '#1D4ED8';

      const g = svgEl('g', {
        class: 'spine-graph-tangent',
        'data-tangent-side': side,
        'data-knot-index': idx,
      });
      g.append(
        svgEl('line', {
          x1: kx.toFixed(2),
          y1: ky.toFixed(2),
          x2: tx.toFixed(2),
          y2: ty.toFixed(2),
          stroke: armColor,
          'stroke-width': isManual || isDraggingThis ? 1.8 : 1.4,
          ...(isManual || isDraggingThis ? {} : { 'stroke-dasharray': '3.5 2.5' }),
        }),
        svgEl('circle', {
          cx: tx.toFixed(2),
          cy: ty.toFixed(2),
          r: 13,
          fill: 'transparent',
        }),
        svgEl('circle', {
          cx: tx.toFixed(2),
          cy: ty.toFixed(2),
          r: isDraggingThis ? 5.4 : 4.4,
          fill: isManual || isDraggingThis ? armColor : '#FFFFFF',
          stroke: armColor,
          'stroke-width': 1.8,
        }),
        svgEl(
          'title',
          {},
          broken
            ? 'Tangente spezzata C0 (trascina indipendentemente; clicca ● C1 per riunire)'
            : 'Maniglia tangente C1 (trascina; Alt+trascina per spezzare in tangenti C0)',
        ),
      );
      nodes.push(g);
    };

    const prevKnot = state.knots[idx - 1];
    const hasInSpan = idx > 0 && (!prevKnot || resolveSpan(prevKnot) !== 'step');
    const hasOutSpan = idx < state.knots.length - 1 && resolveSpan(k) !== 'step';

    if (hasInSpan) drawArm('in', -1, inSlopeEff, isManualIn);
    if (hasOutSpan) drawArm('out', 1, outSlopeEff, isManualOut);

    tangentLayer.replaceChildren(...nodes);
  }

  function renderKnotsOrPins(): void {
    const b = computeDisplayedYBounds();
    const span = Math.max(1e-6, b.yMax - b.yMin);
    const ph = plotH();
    const nodes: SVGElement[] = [];

    if (state.mode === 'pins') {
      for (const pin of state.pins) {
        if (pin.kind === 'slope') continue;
        const cx = uToX(pin.u);
        const cy = clamp(vToYWithBounds(pin.v, b.yMin, b.yMax), PLOT_TOP + 3, PLOT_TOP + ph - 3);
        const isActive =
          (drag?.kind === 'pin' && drag.pinId === pin.id) || state.hoveredPinId === pin.id;
        const axis = pin.axis ?? 'y';
        const glyph = pin.glyph ?? (axis === 'x' ? 'diamond' : 'ring');

        const g = svgEl('g', {
          class: `spine-graph-pin spine-pin${isActive ? ' is-active' : ''}`,
          transform: `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`,
          'data-pin-id': pin.id,
        });

        // Axis affordance rails on hover/drag
        if (isActive) {
          if (axis === 'y' || axis === 'xy') {
            g.append(
              svgEl('line', {
                x1: 0,
                y1: -18,
                x2: 0,
                y2: 18,
                stroke: '#1D4ED8',
                'stroke-width': 1.2,
                'stroke-dasharray': '2.5 2',
                opacity: 0.55,
              }),
            );
          }
          if (axis === 'x' || axis === 'xy') {
            g.append(
              svgEl('line', {
                x1: -20,
                y1: 0,
                x2: 20,
                y2: 0,
                stroke: '#1D4ED8',
                'stroke-width': 1.2,
                'stroke-dasharray': '2.5 2',
                opacity: 0.55,
              }),
            );
          }
        }

        // Generous touch/Pencil hit area
        g.append(svgEl('circle', { r: 16, fill: 'transparent' }));

        // Soft outer blue halo
        g.append(
          svgEl('circle', {
            r: isActive ? 13 : 10.5,
            fill: isActive ? 'rgba(29, 78, 216, 0.16)' : 'rgba(29, 78, 216, 0.08)',
            stroke: 'none',
          }),
        );

        if (glyph === 'diamond') {
          // ◆ Blue diamond on κ=0 / horizontal u-pin
          g.append(
            svgEl('polygon', {
              points: '0,-7.5 7.5,0 0,7.5 -7.5,0',
              fill: '#FFFFFF',
              stroke: '#1D4ED8',
              'stroke-width': isActive ? 2.4 : 2,
            }),
            svgEl('circle', {
              r: 2.3,
              fill: '#1D4ED8',
            }),
          );
        } else {
          // ◎ Double-ring blue pill
          g.append(
            svgEl('circle', {
              r: 7.4,
              fill: '#FFFFFF',
              stroke: '#1D4ED8',
              'stroke-width': isActive ? 2.5 : 2.1,
            }),
            svgEl('circle', {
              r: 3.1,
              fill: '#1D4ED8',
            }),
          );
        }

        g.append(svgEl('title', {}, `${pin.label}: ${pin.hint}`));
        nodes.push(g);
      }
      knotLayer.replaceChildren(...nodes);
      return;
    }

    // Mode 'knots'
    const unitSuffix = state.unit ? ` ${state.unit}` : '';
    const startLocked = isStartKnotLocked();

    state.knots.forEach((k, i) => {
      const cont = resolveCont(k);
      const vEff = rawToEff(k.v);
      const cx = uToX(k.u);
      const cy = clamp(vToYWithBounds(vEff, b.yMin, b.yMax), PLOT_TOP + 2, PLOT_TOP + ph - 2);
      const isSel = i === state.selectedIndex;
      const isLockedStart = i === 0 && startLocked;
      const strokeColor = isSel ? '#1D4ED8' : '#111214';

      const g = svgEl('g', {
        class: `spine-graph-knot${isSel ? ' is-selected' : ''}${isLockedStart ? ' is-locked' : ''}`,
        transform: `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`,
        'data-knot-index': i,
      });

      g.append(svgEl('circle', { r: 14, fill: 'transparent' }));

      if (isSel) {
        g.append(
          svgEl('circle', {
            r: 10.5,
            fill: 'rgba(29, 78, 216, 0.13)',
            stroke: 'none',
          }),
        );
      }

      if (isLockedStart) {
        // ⛓ Outer dashed lock ring indicating seam-anchored knot[0]
        g.append(
          svgEl('circle', {
            r: 10,
            fill: 'rgba(29, 78, 216, 0.06)',
            stroke: '#1D4ED8',
            'stroke-width': 1.4,
            'stroke-dasharray': '2.5 2',
          }),
        );
      }

      if (cont === 'step') {
        g.append(
          svgEl('rect', {
            x: -5,
            y: -5,
            width: 10,
            height: 10,
            rx: 1,
            fill: strokeColor,
            stroke: '#FFFFFF',
            'stroke-width': 1.6,
          }),
        );
      } else if (cont === 'C0') {
        g.append(
          svgEl('polygon', {
            points: '0,-6.8 6.8,0 0,6.8 -6.8,0',
            fill: strokeColor,
            stroke: '#FFFFFF',
            'stroke-width': 1.6,
          }),
        );
      } else if (cont === 'C1') {
        g.append(
          svgEl('circle', {
            r: 5.4,
            fill: strokeColor,
            stroke: '#FFFFFF',
            'stroke-width': 1.6,
          }),
        );
      } else {
        g.append(
          svgEl('circle', {
            r: 6.8,
            fill: '#FFFFFF',
            stroke: strokeColor,
            'stroke-width': 1.8,
          }),
          svgEl('circle', {
            r: 3,
            fill: strokeColor,
          }),
        );
      }

      if (isLockedStart && state.anchorContext) {
        g.append(
          svgEl(
            'text',
            {
              x: 11,
              y: -9,
              'font-size': 12,
              fill: '#1D4ED8',
            },
            '⛓',
          ),
          svgEl(
            'title',
            {},
            `Agganciato a ${state.anchorContext.prevLinkLabel} (${state.anchorContext.joinContinuity}) — clicca 🔓 Indipendente per liberare`,
          ),
        );
      } else {
        g.append(
          svgEl(
            'title',
            {},
            `Nodo ${i + 1} (${cont}) · u=${Math.round(k.u * 100)}% · ${formatVal(vEff, span)}${unitSuffix} · Doppio clic cambia tipo${i > 0 && i < state.knots.length - 1 ? ' · Clic destro elimina' : ''}`,
          ),
        );
      }

      nodes.push(g);
    });

    knotLayer.replaceChildren(...nodes);
  }

  function renderPinLabels(): void {
    if (state.mode !== 'pins' || state.pins.length === 0) {
      pinLabelLayer.replaceChildren();
      return;
    }

    const b = computeDisplayedYBounds();
    const pw = plotW();
    const ph = plotH();
    const activePinId = drag?.kind === 'pin' ? drag.pinId : state.hoveredPinId;
    const sansFont = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, system-ui, sans-serif";

    interface Box {
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }

    const overlapArea = (a: Box, c: Box): number => {
      const ox = Math.max(0, Math.min(a.x2, c.x2) - Math.max(a.x1, c.x1));
      const oy = Math.max(0, Math.min(a.y2, c.y2) - Math.max(a.y1, c.y1));
      return ox * oy;
    };

    const pinAnchors = state.pins.map((pin) => {
      if (pin.kind === 'slope') {
        const tip = computeSlopePinTip(pin, b);
        return { pin, x: tip.tx, y: tip.ty };
      }
      const x = uToX(pin.u);
      const y = clamp(vToYWithBounds(pin.v, b.yMin, b.yMax), PLOT_TOP + 3, PLOT_TOP + ph - 3);
      return { pin, x, y };
    });

    // Reserve small keep-out circles around every draggable pin glyph so labels never cover dots
    const occupied: Box[] = pinAnchors.map((a) => ({
      x1: a.x - 10,
      y1: a.y - 10,
      x2: a.x + 10,
      y2: a.y + 10,
    }));

    const minX = PLOT_LEFT + 4;
    const maxX = PLOT_LEFT + pw - 4;
    const minY = PLOT_TOP + 3;
    const maxY = PLOT_TOP + ph - 3;
    const pillH = 20;

    const nodes: SVGElement[] = [];

    for (const item of pinAnchors) {
      const { pin, x, y } = item;
      // Active hovered/dragged pin shows the rich live valueBadge pill in renderPills()
      if (pin.id === activePinId) continue;

      const label = pin.label.trim();
      if (!label) continue;

      const pillW = Math.min(Math.max(36, Math.round(label.length * 6.8 + 14)), Math.max(48, pw - 12));

      const rawCands: Array<{ cx: number; cy: number }> =
        pin.kind === 'slope'
          ? [
              { cx: x + 11, cy: y - pillH * 0.5 },
              { cx: x - pillW * 0.5, cy: y - pillH - 10 },
              { cx: x - pillW * 0.5, cy: y + 10 },
              { cx: x - pillW - 11, cy: y - pillH * 0.5 },
            ]
          : pin.u <= 0.14
            ? [
                { cx: x + 13, cy: y - pillH * 0.5 },
                { cx: x + 10, cy: y - pillH - 11 },
                { cx: x + 10, cy: y + 11 },
              ]
            : pin.u >= 0.86
              ? [
                  { cx: x - pillW - 13, cy: y - pillH * 0.5 },
                  { cx: x - pillW - 10, cy: y - pillH - 11 },
                  { cx: x - pillW - 10, cy: y + 11 },
                ]
              : [
                  { cx: x - pillW * 0.5, cy: y - pillH - 12 },
                  { cx: x - pillW * 0.5, cy: y + 12 },
                  { cx: x + 13, cy: y - pillH * 0.5 },
                  { cx: x - pillW - 13, cy: y - pillH * 0.5 },
                ];

      let bestBox: Box = {
        x1: clamp(rawCands[0].cx, minX, Math.max(minX, maxX - pillW)),
        y1: clamp(rawCands[0].cy, minY, Math.max(minY, maxY - pillH)),
        x2: 0,
        y2: 0,
      };
      bestBox.x2 = bestBox.x1 + pillW;
      bestBox.y2 = bestBox.y1 + pillH;
      let bestCost = Infinity;

      for (const cand of rawCands) {
        const bx1 = clamp(cand.cx, minX, Math.max(minX, maxX - pillW));
        const by1 = clamp(cand.cy, minY, Math.max(minY, maxY - pillH));
        const box: Box = { x1: bx1, y1: by1, x2: bx1 + pillW, y2: by1 + pillH };
        let cost = 0;
        for (const occ of occupied) {
          cost += overlapArea(box, occ);
        }
        if (cost < bestCost) {
          bestCost = cost;
          bestBox = box;
          if (cost === 0) break;
        }
      }

      occupied.push({
        x1: bestBox.x1 - 2,
        y1: bestBox.y1 - 2,
        x2: bestBox.x2 + 2,
        y2: bestBox.y2 + 2,
      });

      const g = svgEl('g', {
        class: 'spine-pin-label',
        transform: `translate(${bestBox.x1.toFixed(1)} ${bestBox.y1.toFixed(1)})`,
        opacity: activePinId ? 0.42 : 0.96,
      });
      g.append(
        svgEl('rect', {
          x: 0,
          y: 0,
          width: pillW.toFixed(1),
          height: pillH,
          rx: 5,
          fill: 'rgba(255, 255, 255, 0.92)',
          stroke: '#DCDCD6',
          'stroke-width': 1,
        }),
        svgEl(
          'text',
          {
            x: (pillW * 0.5).toFixed(1),
            y: 14,
            'text-anchor': 'middle',
            'font-size': 12,
            'font-weight': 500,
            'font-family': sansFont,
            fill: '#2E3138',
          },
          label,
        ),
      );
      nodes.push(g);
    }

    pinLabelLayer.replaceChildren(...nodes);
  }

  function renderPills(): void {
    const b = computeDisplayedYBounds();
    const span = Math.max(1e-6, b.yMax - b.yMin);
    const ph = plotH();

    let text: string | null = null;
    let anchorX = PLOT_LEFT + 20;
    let anchorY = PLOT_TOP + 20;
    let accent = '#111214';

    if (drag?.kind === 'knot') {
      const k = state.knots[drag.index];
      if (k) {
        const vEff = rawToEff(k.v);
        const unitSuffix = state.unit ? ` ${state.unit}` : '';
        text = `${formatVal(vEff, span)}${unitSuffix} · ${Math.round(k.u * 100)}%`;
        anchorX = uToX(k.u);
        anchorY = clamp(vToYWithBounds(vEff, b.yMin, b.yMax), PLOT_TOP + 4, PLOT_TOP + ph - 4);
        accent = '#1D4ED8';
      }
    } else if (drag?.kind === 'tangent') {
      const k = state.knots[drag.index];
      if (k) {
        const vEff = rawToEff(k.v);
        const slopeRaw =
          drag.side === 'in' ? getKnotInSlopeRaw(drag.index) : getKnotOutSlopeRaw(drag.index);
        const slopeEff = rawSlopeToEff(slopeRaw);
        text = `${hasBrokenTangents(k) ? 'C0 spezzata' : 'Pendenza C1'} · ${formatVal(slopeEff, span)}`;
        anchorX = uToX(k.u);
        anchorY = clamp(vToYWithBounds(vEff, b.yMin, b.yMax), PLOT_TOP + 4, PLOT_TOP + ph - 4);
        accent = hasBrokenTangents(k) ? '#7C3AED' : '#1D4ED8';
      }
    } else if (drag?.kind === 'pin') {
      const dragPinId = drag.pinId;
      const pin = state.pins.find((p) => p.id === dragPinId);
      if (pin) {
        text = pin.valueBadge
          ? `${pin.label}: ${pin.valueBadge}`
          : `${pin.label} · ${formatReadoutVal(pin.v, state.unit)}`;
        if (pin.kind === 'slope') {
          const tip = computeSlopePinTip(pin, b);
          anchorX = tip.tx;
          anchorY = tip.ty;
        } else {
          anchorX = uToX(pin.u);
          anchorY = clamp(vToYWithBounds(pin.v, b.yMin, b.yMax), PLOT_TOP + 4, PLOT_TOP + ph - 4);
        }
        accent = '#1D4ED8';
      }
    } else if (state.mode === 'pins' && state.hoveredPinId) {
      const pin = state.pins.find((p) => p.id === state.hoveredPinId);
      if (pin) {
        text = pin.valueBadge
          ? `${pin.label}: ${pin.valueBadge}`
          : `${pin.label} · ${formatReadoutVal(pin.v, state.unit)}`;
        if (pin.kind === 'slope') {
          const tip = computeSlopePinTip(pin, b);
          anchorX = tip.tx;
          anchorY = tip.ty;
        } else {
          anchorX = uToX(pin.u);
          anchorY = clamp(vToYWithBounds(pin.v, b.yMin, b.yMax), PLOT_TOP + 4, PLOT_TOP + ph - 4);
        }
        accent = '#1D4ED8';
      }
    } else if (
      isStartKnotLocked() &&
      state.anchorContext &&
      (state.hoveredLockedKnot || Date.now() < state.lockedToastUntil)
    ) {
      const ac = state.anchorContext;
      text = `⛓ Agganciato a ${ac.prevLinkLabel} (${ac.joinContinuity}) — clicca 🔓 Indipendente`;
      anchorX = PLOT_LEFT + 6;
      anchorY = clamp(
        vToYWithBounds(ac.incomingValue, b.yMin, b.yMax),
        PLOT_TOP + 6,
        PLOT_TOP + ph - 6,
      );
      accent = '#1D4ED8';
    }

    if (!text) {
      pillLayer.replaceChildren();
      return;
    }

    const estW = Math.min(state.svgW - 16, Math.max(76, text.length * 7.2 + 18));
    const pillH = 24;
    let px = anchorX + 12;
    if (px + estW > state.svgW - 8) {
      px = anchorX - estW - 12;
    }
    px = clamp(px, 8, Math.max(8, state.svgW - estW - 8));

    let py = anchorY - pillH - 10;
    if (py < 4) {
      py = anchorY + 12;
    }
    py = clamp(py, 4, Math.max(4, state.svgH - pillH - 4));

    const g = svgEl('g', { transform: `translate(${px.toFixed(1)} ${py.toFixed(1)})` });
    g.append(
      svgEl('rect', {
        x: 0,
        y: 0,
        width: estW.toFixed(1),
        height: pillH,
        rx: 6,
        fill: '#FFFFFF',
        stroke: accent,
        'stroke-width': 1.2,
        opacity: 0.96,
      }),
      svgEl(
        'text',
        {
          x: 9,
          y: 16,
          'font-size': 12,
          'font-weight': 600,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fill: '#111214',
        },
        text,
      ),
    );
    pillLayer.replaceChildren(g);
  }

  function renderFooter(): void {
    const isKnots = state.mode === 'knots';
    footerLeft.hidden = !isKnots;
    rule3Wrap.hidden = !isKnots;
    pinHintEl.hidden = isKnots;

    if (isKnots) {
      sketchHintEl.hidden = state.editTool !== 'sketch';

      const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
      const k = state.knots[idx];
      if (!k) return;

      const cont = resolveCont(k);
      const spanMode = resolveSpan(k);
      const isEndpoint = idx === 0 || idx === state.knots.length - 1;
      const isLast = idx === state.knots.length - 1;

      for (const [id, btn] of contBtns) {
        const active = id === cont;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }

      spanSelect.disabled = isLast;
      spanSelect.value = isLast ? 'auto' : spanMode;

      delBtn.disabled = isEndpoint || state.knots.length <= 2;
      return;
    }

    // Mode 'pins': calm 1-line instruction (or active pin contextual hint while hovering/dragging)
    const activePinId = drag?.kind === 'pin' ? drag.pinId : state.hoveredPinId;
    const activePin = activePinId ? state.pins.find((p) => p.id === activePinId) : null;

    if (activePin) {
      const frag = document.createDocumentFragment();
      const strong = document.createElement('strong');
      strong.textContent = activePin.label;
      frag.append(strong, document.createTextNode(` — ${activePin.hint}`));
      if (activePin.valueBadge) {
        const valSpan = document.createElement('span');
        valSpan.className = 'spine-pin-hint-val';
        valSpan.textContent = activePin.valueBadge;
        frag.append(valSpan);
      }
      pinHintEl.replaceChildren(frag);
    } else if (state.pins.length > 0) {
      pinHintEl.textContent =
        'Trascina i punti blu sul grafico per scolpire la legge — oppure clicca Sblocca per modificare liberamente.';
    } else {
      const pinTabLabels = CHANNEL_TABS.filter((c) => state.pinChannels.includes(c.id))
        .map((c) => c.shortSymbol)
        .join(' / ');
      pinHintEl.textContent = pinTabLabels
        ? `Solo lettura su questo canale (punti blu su ${pinTabLabels}) — oppure clicca Sblocca per modificare liberamente.`
        : 'Trascina i punti blu sul grafico per scolpire la legge — oppure clicca Sblocca per modificare liberamente.';
    }
  }

  function renderAll(): void {
    renderHeader();
    renderGrid();
    renderGhosts();
    renderCurve();
    renderSketch();
    renderHover();
    renderTangents();
    renderKnotsOrPins();
    renderPinLabels();
    renderPills();
    renderFooter();
  }

  // -------------------------------------------------------------------------
  // Hit Helpers & Pointer Events
  // -------------------------------------------------------------------------

  function computeCurveInsertCandidate(pt: { x: number; y: number }): { u: number; vEff: number } | null {
    if (state.mode !== 'knots' || state.knots.length >= 24) return null;
    const pw = plotW();
    const ph = plotH();
    if (
      pt.x < PLOT_LEFT ||
      pt.x > PLOT_LEFT + pw ||
      pt.y < PLOT_TOP ||
      pt.y > PLOT_TOP + ph
    ) {
      return null;
    }

    const u = Math.round(clamp(xToU(pt.x), 0.03, 0.97) * 1000) / 1000;
    if (state.knots.some((k) => Math.abs(k.u - u) < 0.025)) return null;

    const vEff = evalEffectiveKnots(u);
    const b = computeDisplayedYBounds();
    const curveY = vToYWithBounds(vEff, b.yMin, b.yMax);
    if (Math.abs(pt.y - curveY) > CURVE_INSERT_RADIUS_PX) return null;

    // Also make sure cursor isn't within 14px of an existing knot
    for (const k of state.knots) {
      const kx = uToX(k.u);
      const ky = vToYWithBounds(rawToEff(k.v), b.yMin, b.yMax);
      if (Math.hypot(pt.x - kx, pt.y - ky) < 15) return null;
    }

    return { u, vEff };
  }

  const onPointerDown = (ev: PointerEvent) => {
    if (openPopover !== 'none') {
      setOpenPopover('none');
    }
    if (ev.button !== 0) return;
    const target = ev.target as Element | null;
    if (!target) return;

    svg.focus({ preventScroll: true });
    const pt = clientToSvg(ev);
    const b = computeDisplayedYBounds();

    // --- Mode 'pins' ---
    if (state.mode === 'pins') {
      const pinEl = target.closest('[data-pin-id]');
      if (pinEl && svg.contains(pinEl)) {
        const pinId = pinEl.getAttribute('data-pin-id');
        const pin = state.pins.find((p) => p.id === pinId);
        if (pin) {
          ev.preventDefault();
          ev.stopPropagation();
          const startSlope = pin.slope ?? 0;
          const leverDir: 1 | -1 = pin.u < 0.85 ? 1 : -1;
          drag = {
            kind: 'pin',
            pinId: pin.id,
            pinKind: pin.kind,
            axis: pin.axis ?? 'y',
            pointerId: ev.pointerId,
            startU: pin.u,
            startV: pin.v,
            startSlope,
            leverDir,
            dispYMin: b.yMin,
            dispYMax: b.yMax,
            lastU: pin.u,
            lastV: pin.v,
            lastSlope: pin.kind === 'slope' ? startSlope : undefined,
            lastShift: ev.shiftKey,
            lastAlt: ev.altKey,
          };
          state.hoveredPinId = pin.id;
          svg.setPointerCapture(ev.pointerId);
          state.onPinDrag?.({
            pinId: pin.id,
            phase: 'start',
            u: pin.u,
            v: pin.v,
            du: 0,
            dv: 0,
            slope: pin.kind === 'slope' ? startSlope : undefined,
            dSlope: pin.kind === 'slope' ? 0 : undefined,
            shiftKey: ev.shiftKey,
            altKey: ev.altKey,
          });
          renderHover();
          renderTangents();
          renderKnotsOrPins();
          renderPinLabels();
          renderPills();
          renderFooter();
          return;
        }
      }
      return;
    }

    // --- Mode 'knots' ---
    // 1. Tangent handle hit (works in both Nodi and Disegna modes)
    const tangentEl = target.closest('[data-tangent-side]');
    if (tangentEl && svg.contains(tangentEl)) {
      const idx = Number(tangentEl.getAttribute('data-knot-index'));
      const side = tangentEl.getAttribute('data-tangent-side') === 'in' ? 'in' : 'out';
      if (Number.isInteger(idx) && state.knots[idx]) {
        ev.preventDefault();
        ev.stopPropagation();
        state.selectedIndex = idx;
        drag = {
          kind: 'tangent',
          index: idx,
          side,
          pointerId: ev.pointerId,
          dispYMin: b.yMin,
          dispYMax: b.yMax,
        };
        svg.setPointerCapture(ev.pointerId);
        renderCurve();
        renderTangents();
        renderKnotsOrPins();
        renderPills();
        renderFooter();
        return;
      }
    }

    // 2. Existing knot hit (works in both Nodi and Disegna modes)
    const knotEl = target.closest('[data-knot-index]');
    if (knotEl && svg.contains(knotEl)) {
      const idx = Number(knotEl.getAttribute('data-knot-index'));
      if (Number.isInteger(idx) && state.knots[idx]) {
        ev.preventDefault();
        ev.stopPropagation();
        state.selectedIndex = idx;
        if (idx === 0 && isStartKnotLocked()) {
          // Select knot[0] (so C1 tangent / continuity / Tratto remain editable) but block Y shift
          renderCurve();
          renderTangents();
          renderKnotsOrPins();
          renderFooter();
          triggerLockedToast();
          return;
        }
        drag = {
          kind: 'knot',
          index: idx,
          pointerId: ev.pointerId,
          initialU: state.knots[idx].u,
          dispYMin: b.yMin,
          dispYMax: b.yMax,
        };
        svg.setPointerCapture(ev.pointerId);
        renderCurve();
        renderTangents();
        renderKnotsOrPins();
        renderPills();
        renderFooter();
        return;
      }
    }

    // 3. Freehand Sketch-to-Knots (`✏ Disegna`)
    if (state.editTool === 'sketch') {
      const pw = plotW();
      const ph = plotH();
      if (
        pt.x >= PLOT_LEFT - 4 &&
        pt.x <= PLOT_LEFT + pw + 4 &&
        pt.y >= PLOT_TOP - 4 &&
        pt.y <= PLOT_TOP + ph + 4
      ) {
        ev.preventDefault();
        const u = xToU(pt.x);
        const vEff = yToVWithBounds(pt.y, b.yMin, b.yMax);
        drag = {
          kind: 'sketch',
          pointerId: ev.pointerId,
          points: [{ u, vEff, x: uToX(u), y: vToYWithBounds(vEff, b.yMin, b.yMax) }],
          dispYMin: b.yMin,
          dispYMax: b.yMax,
        };
        svg.setPointerCapture(ev.pointerId);
        renderSketch();
        return;
      }
    }

    // 4. Click-on-curve magnetic Insert + Immediate Drag (1 gesture!)
    if (state.editTool === 'knots') {
      const cand = computeCurveInsertCandidate(pt);
      if (cand) {
        ev.preventDefault();
        ev.stopPropagation();
        const rawSpan = Math.max(1e-4, state.yMax - state.yMin);
        const rawV = roundForSpan(effToRaw(cand.vEff, 0), rawSpan);
        const nextKnot: EnvelopeKnot = {
          u: cand.u,
          v: rawV,
          continuity: 'C1',
          spanMode: 'auto',
          handleMode: 'auto',
        };
        const next = [...state.knots, nextKnot].sort((p, q) => p.u - q.u);
        const newIdx = next.findIndex((k) => Math.abs(k.u - cand.u) < 1e-6);
        state.selectedIndex = newIdx >= 0 ? newIdx : 0;
        state.curveInsertPreview = null;
        drag = {
          kind: 'knot',
          index: state.selectedIndex,
          pointerId: ev.pointerId,
          initialU: cand.u,
          dispYMin: b.yMin,
          dispYMax: b.yMax,
        };
        svg.setPointerCapture(ev.pointerId);
        emitChange(next);
      }
    }
  };

  const onPointerMove = (ev: PointerEvent) => {
    const pt = clientToSvg(ev);
    const pw = plotW();
    const ph = plotH();

    if (drag && ev.pointerId === drag.pointerId) {
      ev.preventDefault();

      // --- Dragging a parametric pin ---
      if (drag.kind === 'pin') {
        const span = Math.max(1e-6, drag.dispYMax - drag.dispYMin);
        drag.lastShift = ev.shiftKey;
        drag.lastAlt = ev.altKey;

        if (drag.pinKind === 'value') {
          let nextU = drag.startU;
          let nextV = drag.startV;

          if (drag.axis === 'x' || drag.axis === 'xy') {
            const rawU = xToU(pt.x);
            nextU = ev.shiftKey
              ? clamp(drag.startU + (rawU - drag.startU) * 0.3, 0, 1)
              : rawU;
          }

          if (drag.axis === 'y' || drag.axis === 'xy') {
            let rawV = yToVWithBounds(pt.y, drag.dispYMin, drag.dispYMax);
            if (drag.dispYMin < 0 && drag.dispYMax > 0) {
              const zeroY = vToYWithBounds(0, drag.dispYMin, drag.dispYMax);
              if (Math.abs(pt.y - zeroY) <= ZERO_SNAP_PX) {
                rawV = 0;
              }
            }
            nextV = ev.shiftKey
              ? clamp(drag.startV + (rawV - drag.startV) * 0.3, drag.dispYMin, drag.dispYMax)
              : rawV;
          }

          drag.lastU = nextU;
          drag.lastV = nextV;
          state.localHoverU = nextU;
          state.onPinDrag?.({
            pinId: drag.pinId,
            phase: 'move',
            u: nextU,
            v: nextV,
            du: nextU - drag.startU,
            dv: nextV - drag.startV,
            shiftKey: ev.shiftKey,
            altKey: ev.altKey,
          });
          state.onHoverU?.(nextU);
          renderPills();
          renderFooter();
          return;
        }

        // Slope pin drag
        const ax = uToX(drag.startU);
        const ay = vToYWithBounds(drag.startV, drag.dispYMin, drag.dispYMax);
        const rawDu = (pt.x - ax) / pw;
        const du = drag.leverDir > 0 ? Math.max(0.03, rawDu) : Math.min(-0.03, rawDu);
        const dv = -((pt.y - ay) / ph) * span;
        const maxSlope = span * 14;
        let nextSlope = clamp(dv / du, -maxSlope, maxSlope);
        if (ev.shiftKey) {
          nextSlope = drag.startSlope + (nextSlope - drag.startSlope) * 0.35;
        }
        nextSlope = Math.round(nextSlope * 100) / 100;
        drag.lastSlope = nextSlope;
        state.onPinDrag?.({
          pinId: drag.pinId,
          phase: 'move',
          u: drag.startU,
          v: drag.startV,
          du: 0,
          dv: 0,
          slope: nextSlope,
          dSlope: nextSlope - drag.startSlope,
          shiftKey: ev.shiftKey,
          altKey: ev.altKey,
        });
        renderPills();
        renderFooter();
        return;
      }

      // --- Freehand Sketch capture ---
      if (drag.kind === 'sketch') {
        const u = xToU(pt.x);
        const vEff = yToVWithBounds(pt.y, drag.dispYMin, drag.dispYMax);
        const sx = uToX(u);
        const sy = vToYWithBounds(vEff, drag.dispYMin, drag.dispYMax);
        const prev = drag.points[drag.points.length - 1];
        if (!prev || Math.hypot(sx - prev.x, sy - prev.y) >= 2.2) {
          drag.points.push({ u, vEff, x: sx, y: sy });
          state.localHoverU = u;
          renderSketch();
          renderHover();
          state.onHoverU?.(u);
        }
        return;
      }

      // --- Dragging a knot ---
      if (drag.kind === 'knot') {
        const idx = drag.index;
        const ks = state.knots;
        if (!ks[idx]) return;
        const span = Math.max(1e-6, drag.dispYMax - drag.dispYMin);

        const isFirst = idx === 0;
        const isLast = idx === ks.length - 1;
        let nextU = ks[idx].u;
        if (isFirst) {
          nextU = 0;
        } else if (isLast) {
          nextU = 1;
        } else if (ev.altKey) {
          nextU = drag.initialU;
        } else {
          const minU = (ks[idx - 1]?.u ?? 0) + 0.02;
          const maxU = (ks[idx + 1]?.u ?? 1) - 0.02;
          nextU = Math.round(clamp(xToU(pt.x), minU, maxU) * 1000) / 1000;
        }

        let nextVEff = yToVWithBounds(pt.y, drag.dispYMin, drag.dispYMax);

        // Shift snaps to nice Y-grid; otherwise magnetic snap to v=0 within 5px
        if (ev.shiftKey) {
          const step = niceGridStep(span);
          nextVEff = clamp(Math.round(nextVEff / step) * step, drag.dispYMin, drag.dispYMax);
        } else if (drag.dispYMin < 0 && drag.dispYMax > 0) {
          const zeroY = vToYWithBounds(0, drag.dispYMin, drag.dispYMax);
          if (Math.abs(pt.y - zeroY) <= ZERO_SNAP_PX) {
            nextVEff = 0;
          }
        }
        nextVEff = roundForSpan(nextVEff, span);

        const nextVRaw = effToRaw(nextVEff, ks[idx].v);
        const next = ks.map((k, i) => (i === idx ? { ...k, u: nextU, v: nextVRaw } : { ...k }));
        state.localHoverU = nextU;
        emitChange(next);
        state.onHoverU?.(nextU);
        return;
      }

      // --- Dragging a tangent handle (with Alt+drag split to broken C0 tangents) ---
      if (drag.kind === 'tangent') {
        const idx = drag.index;
        const k = state.knots[idx];
        if (!k) return;
        const span = Math.max(1e-6, drag.dispYMax - drag.dispYMin);
        const kx = uToX(k.u);
        const ky = vToYWithBounds(rawToEff(k.v), drag.dispYMin, drag.dispYMax);
        const rawDu = (pt.x - kx) / pw;
        const du = drag.side === 'out' ? Math.max(0.025, rawDu) : Math.min(-0.025, rawDu);
        const dvEff = -((pt.y - ky) / ph) * span;
        const maxSlope = span * 14;
        const nextSlopeEff = clamp(dvEff / du, -maxSlope, maxSlope);
        const nextSlopeRaw =
          Math.round(effSlopeToRaw(nextSlopeEff, getKnotUnifiedSlopeRaw(idx)) * 100) / 100;

        const splitToC0 = ev.altKey || hasBrokenTangents(k);
        const prevInSlope = getKnotInSlopeRaw(idx);
        const prevOutSlope = getKnotOutSlopeRaw(idx);
        const dragSide = drag.side;

        const next = state.knots.map((item, i) => {
          if (i === idx) {
            const nextSpan =
              dragSide === 'out' &&
              (resolveSpan(item) === 'linear' || resolveSpan(item) === 'step')
                ? ('auto' as SpanInterpMode)
                : resolveSpan(item);

            if (splitToC0) {
              return {
                ...item,
                continuity: 'C0' as KnotContinuity,
                handleMode: 'manual' as const,
                slope: dragSide === 'in' ? nextSlopeRaw : prevInSlope,
                outSlope: dragSide === 'out' ? nextSlopeRaw : prevOutSlope,
                spanMode: nextSpan,
              };
            }
            return {
              ...item,
              continuity: 'C1' as KnotContinuity,
              handleMode: 'manual' as const,
              slope: nextSlopeRaw,
              outSlope: nextSlopeRaw,
              spanMode: nextSpan,
            };
          }
          if (
            dragSide === 'in' &&
            i === idx - 1 &&
            (resolveSpan(item) === 'linear' || resolveSpan(item) === 'step')
          ) {
            return { ...item, spanMode: 'auto' as SpanInterpMode };
          }
          return { ...item };
        });
        emitChange(next);
        return;
      }
    }

    // --- Idle Hover Tracking ---
    const target = ev.target as Element | null;

    if (state.mode === 'pins') {
      const pinEl = target?.closest('[data-pin-id]');
      const nextPinId = pinEl && svg.contains(pinEl) ? pinEl.getAttribute('data-pin-id') : null;
      if (nextPinId !== state.hoveredPinId) {
        state.hoveredPinId = nextPinId;
        renderHover();
        renderTangents();
        renderKnotsOrPins();
        renderPinLabels();
        renderPills();
        renderFooter();
      }
    } else {
      // Check hover over locked knot[0]
      const knotEl = target?.closest('[data-knot-index]');
      const overLocked =
        isStartKnotLocked() &&
        knotEl !== null &&
        knotEl !== undefined &&
        svg.contains(knotEl) &&
        Number(knotEl.getAttribute('data-knot-index')) === 0;
      if (overLocked !== state.hoveredLockedKnot) {
        state.hoveredLockedKnot = overLocked;
        renderPills();
      }

      // Magnetic ghost '+' curve-insert preview in Nodi mode
      const overHandle = Boolean(
        target?.closest('[data-knot-index]') || target?.closest('[data-tangent-side]'),
      );
      const nextPreview =
        state.editTool === 'knots' && !overHandle ? computeCurveInsertCandidate(pt) : null;
      const previewChanged =
        (nextPreview === null) !== (state.curveInsertPreview === null) ||
        (nextPreview !== null &&
          state.curveInsertPreview !== null &&
          Math.abs(nextPreview.u - state.curveInsertPreview.u) > 0.002);
      if (previewChanged) {
        state.curveInsertPreview = nextPreview;
        svg.classList.toggle('is-curve-insert', nextPreview !== null);
        renderHover();
      }
    }

    // Scrub hoverU inside plot rectangle
    const insidePlot =
      pt.x >= PLOT_LEFT - 4 &&
      pt.x <= PLOT_LEFT + pw + 4 &&
      pt.y >= PLOT_TOP - 4 &&
      pt.y <= PLOT_TOP + ph + 4;
    const nextHover = insidePlot ? xToU(pt.x) : null;
    if (nextHover !== state.localHoverU) {
      state.localHoverU = nextHover;
      renderHover();
      state.onHoverU?.(nextHover);
    }
  };

  function finalizeSketchStroke(
    points: Array<{ u: number; vEff: number }>,
    dispYMin: number,
    dispYMax: number,
  ): void {
    if (points.length < 2) return;
    let uMin = Infinity;
    let uMax = -Infinity;
    for (const p of points) {
      if (p.u < uMin) uMin = p.u;
      if (p.u > uMax) uMax = p.u;
    }
    if (uMax - uMin < 0.03) return;

    const fittedEff = fitPolylineToRule3Knots(
      points.map((p) => ({ u: p.u, v: p.vEff })),
      {
        maxKnots: 7,
        relTolerance: 0.035,
        minDu: 0.04,
        yMin: dispYMin,
        yMax: dispYMax,
      },
    );
    if (fittedEff.length < 2) return;

    const span = Math.max(1e-4, dispYMax - dispYMin);
    const startLocked = isStartKnotLocked();
    const toRawKnot = (k: EnvelopeKnot, forceU?: number): EnvelopeKnot => {
      const u = forceU !== undefined ? forceU : k.u;
      const vEffTarget =
        startLocked && u === 0 && state.anchorContext ? state.anchorContext.incomingValue : k.v;
      const vRaw = roundForSpan(effToRaw(vEffTarget, state.knots[0]?.v ?? 0), span);
      return {
        ...k,
        u,
        v: vRaw,
      };
    };

    let nextKnots: EnvelopeKnot[];
    if (uMax - uMin >= 0.65) {
      // Full replacement across [0, 1]
      nextKnots = fittedEff.map((k, idx) =>
        toRawKnot(k, idx === 0 ? 0 : idx === fittedEff.length - 1 ? 1 : k.u),
      );
    } else {
      // Partial overpaint: splice cleanly into [uMin, uMax], preserving exterior knots
      const pad = 0.025;
      const leftKept = state.knots.filter((k) => k.u < uMin - pad);
      const rightKept = state.knots.filter((k) => k.u > uMax + pad);
      const snapStart = leftKept.length === 0 || uMin <= pad;
      const snapEnd = rightKept.length === 0 || uMax >= 1 - pad;

      const middle = fittedEff.map((k, idx) => {
        if (idx === 0 && snapStart) return toRawKnot(k, 0);
        if (idx === fittedEff.length - 1 && snapEnd) return toRawKnot(k, 1);
        return toRawKnot(k);
      });

      const merged = [...leftKept, ...middle, ...rightKept].sort((a, b) => a.u - b.u);
      // Enforce 24-knot cap safely
      nextKnots = merged.length > 24 ? merged.slice(0, 24) : merged;
    }

    state.selectedIndex = clamp(Math.floor(nextKnots.length / 2), 0, nextKnots.length - 1);
    emitChange(nextKnots);
  }

  const endDrag = (ev: PointerEvent) => {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    if (svg.hasPointerCapture(ev.pointerId)) {
      svg.releasePointerCapture(ev.pointerId);
    }
    const finished = drag;
    drag = null;

    if (finished.kind === 'sketch') {
      renderSketch();
      finalizeSketchStroke(finished.points, finished.dispYMin, finished.dispYMax);
      return;
    }

    if (finished.kind === 'pin') {
      state.onPinDrag?.({
        pinId: finished.pinId,
        phase: 'end',
        u: finished.lastU,
        v: finished.lastV,
        du: finished.lastU - finished.startU,
        dv: finished.lastV - finished.startV,
        slope: finished.lastSlope,
        dSlope:
          finished.lastSlope !== undefined ? finished.lastSlope - finished.startSlope : undefined,
        shiftKey: finished.lastShift,
        altKey: finished.lastAlt,
      });
    }

    renderAll();
  };

  const onPointerLeave = () => {
    if (drag) return;
    let changed = false;
    if (state.localHoverU !== null) {
      state.localHoverU = null;
      state.onHoverU?.(null);
      changed = true;
    }
    if (state.curveInsertPreview !== null) {
      state.curveInsertPreview = null;
      svg.classList.remove('is-curve-insert');
      changed = true;
    }
    if (state.hoveredPinId !== null) {
      state.hoveredPinId = null;
      renderTangents();
      renderKnotsOrPins();
      renderPinLabels();
      renderPills();
      renderFooter();
      changed = true;
    }
    if (state.hoveredLockedKnot) {
      state.hoveredLockedKnot = false;
      renderPills();
    }
    if (changed) {
      renderHover();
    }
  };

  const onDblClick = (ev: MouseEvent) => {
    if (state.mode !== 'knots') return;
    const target = ev.target as Element | null;
    if (!target) return;

    // Double-click existing knot cycles C2 -> C1 -> C0 -> step
    const knotEl = target.closest('[data-knot-index]');
    if (knotEl && svg.contains(knotEl)) {
      const idx = Number(knotEl.getAttribute('data-knot-index'));
      if (Number.isInteger(idx) && state.knots[idx]) {
        ev.preventDefault();
        state.selectedIndex = idx;
        const cur = resolveCont(state.knots[idx]);
        const nextCont = CONT_CYCLE[(CONT_CYCLE.indexOf(cur) + 1) % CONT_CYCLE.length];
        applyContinuity(nextCont, idx);
      }
      return;
    }

    if (target.closest('[data-tangent-side]')) return;
    if (state.knots.length >= 24) return;

    const pt = clientToSvg(ev);
    const pw = plotW();
    const ph = plotH();
    if (
      pt.x < PLOT_LEFT ||
      pt.x > PLOT_LEFT + pw ||
      pt.y < PLOT_TOP ||
      pt.y > PLOT_TOP + ph
    ) {
      return;
    }

    const u = Math.round(clamp(xToU(pt.x), 0.03, 0.97) * 1000) / 1000;
    if (state.knots.some((k) => Math.abs(k.u - u) < 0.018)) return;

    const b = computeDisplayedYBounds();
    const vEff = roundForSpan(yToVWithBounds(pt.y, b.yMin, b.yMax), b.yMax - b.yMin);
    const vRaw = effToRaw(vEff, 0);

    const next = [
      ...state.knots,
      {
        u,
        v: vRaw,
        continuity: 'C1' as KnotContinuity,
        spanMode: 'auto' as SpanInterpMode,
        handleMode: 'auto' as const,
      },
    ].sort((a, bKnot) => a.u - bKnot.u);
    state.selectedIndex = next.findIndex((k) => Math.abs(k.u - u) < 1e-6);
    emitChange(next);
  };

  const onContextMenu = (ev: MouseEvent) => {
    if (state.mode !== 'knots') return;
    const target = ev.target as Element | null;
    const knotEl = target?.closest('[data-knot-index]');
    if (!knotEl || !svg.contains(knotEl)) return;
    const idx = Number(knotEl.getAttribute('data-knot-index'));
    if (Number.isInteger(idx) && idx > 0 && idx < state.knots.length - 1) {
      ev.preventDefault();
      deleteKnotAt(idx);
    }
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && openPopover !== 'none') {
      ev.preventDefault();
      setOpenPopover('none');
      return;
    }
    if (state.mode !== 'knots') return;
    if (ev.key === 'Escape' && state.editTool === 'sketch') {
      ev.preventDefault();
      setEditTool('knots');
      return;
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (state.selectedIndex > 0 && state.selectedIndex < state.knots.length - 1) {
        ev.preventDefault();
        deleteKnotAt(state.selectedIndex);
      }
    }
  };

  const onDocPointerDown = (ev: PointerEvent) => {
    if (openPopover === 'none') return;
    const target = ev.target as Node | null;
    if (!target) return;
    if (openPopover === 'more' && moreWrap.contains(target)) return;
    if (openPopover === 'shapes' && shapesWrap.contains(target)) return;
    setOpenPopover('none');
  };

  const onDocKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && openPopover !== 'none') {
      setOpenPopover('none');
    }
  };

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('pointerleave', onPointerLeave);
  svg.addEventListener('dblclick', onDblClick);
  svg.addEventListener('contextmenu', onContextMenu);
  svg.addEventListener('keydown', onKeyDown);
  document.addEventListener('pointerdown', onDocPointerDown);
  document.addEventListener('keydown', onDocKeyDown);

  // --- Pixel-Exact ResizeObserver ---
  function syncSvgSizeFromDom(): boolean {
    const rect = plotWrap.getBoundingClientRect();
    const nextW = rect.width >= 120 ? Math.round(rect.width) : state.svgW;
    const nextH = rect.height >= 64 ? Math.round(rect.height) : state.svgH;
    if (nextW === state.svgW && nextH === state.svgH) return false;
    state.svgW = Math.max(240, nextW);
    state.svgH = Math.max(96, nextH);
    svg.setAttribute('viewBox', `0 0 ${state.svgW} ${state.svgH}`);
    clipRect.setAttribute('x', String(PLOT_LEFT - 2));
    clipRect.setAttribute('y', String(PLOT_TOP - 8));
    clipRect.setAttribute('width', String(plotW() + 4));
    clipRect.setAttribute('height', String(plotH() + 16));
    return true;
  }

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (state.collapsed) return;
      if (syncSvgSizeFromDom()) {
        renderGrid();
        renderGhosts();
        renderCurve();
        renderSketch();
        renderHover();
        renderTangents();
        renderKnotsOrPins();
        renderPinLabels();
        renderPills();
      }
    });
    resizeObserver.observe(plotWrap);
  }

  syncSvgSizeFromDom();
  renderAll();

  return {
    update(patch: Partial<DerivativeGraphEditorOptions>): void {
      const onlyHoverChanged =
        patch.hoverU !== undefined &&
        Object.keys(patch).every((key) => key === 'hoverU' || key === 'onHoverU');

      if (patch.onChange !== undefined) state.onChange = patch.onChange;
      if (patch.onHoverU !== undefined) state.onHoverU = patch.onHoverU;
      if (patch.hoverU !== undefined) state.hoverU = patch.hoverU;

      if (onlyHoverChanged) {
        renderHover();
        return;
      }

      const contextSwitched =
        (patch.mode !== undefined && patch.mode !== state.mode) ||
        (patch.driveOrder !== undefined && patch.driveOrder !== state.driveOrder) ||
        (patch.activeLinkIndex !== undefined && patch.activeLinkIndex !== state.activeLinkIndex) ||
        (patch.activeChannel !== undefined && patch.activeChannel !== state.activeChannel);

      if (contextSwitched) {
        drag = null;
        state.yZoom = 1;
        state.autoY = false;
        state.curveInsertPreview = null;
        state.hoveredPinId = null;
        state.hoveredLockedKnot = false;
        if (openPopover !== 'none') {
          setOpenPopover('none');
        }
      }

      if (patch.mode !== undefined) state.mode = patch.mode;
      if (patch.samples !== undefined) state.samples = patch.samples.map((p) => ({ ...p }));
      if (patch.signedCurvatureStyle !== undefined) {
        state.signedCurvatureStyle = patch.signedCurvatureStyle;
      }
      if (patch.inflectionUs !== undefined) state.inflectionUs = [...patch.inflectionUs];
      if (patch.yMin !== undefined) state.yMin = patch.yMin;
      if (patch.yMax !== undefined) {
        state.yMax = patch.yMax > state.yMin ? patch.yMax : state.yMin + 1;
      }
      if (patch.unit !== undefined) state.unit = patch.unit;
      if (patch.title !== undefined) state.title = patch.title;
      if (patch.subtitle !== undefined) state.subtitle = patch.subtitle;

      if (patch.ghosts !== undefined) {
        state.ghosts = patch.ghosts.map((g) => ({ ...g }));
      }
      if (patch.driveOrder !== undefined) state.driveOrder = patch.driveOrder;
      if (patch.safeScale !== undefined) state.safeScale = patch.safeScale;
      if (patch.chainTabs !== undefined) state.chainTabs = patch.chainTabs.map((t) => ({ ...t }));
      if (patch.activeLinkIndex !== undefined) state.activeLinkIndex = patch.activeLinkIndex;
      if (patch.canAddLink !== undefined) state.canAddLink = patch.canAddLink;
      if (patch.anchorContext !== undefined) {
        state.anchorContext = patch.anchorContext ? { ...patch.anchorContext } : null;
      }
      if (patch.onSelectLink !== undefined) state.onSelectLink = patch.onSelectLink;
      if (patch.onAddLink !== undefined) state.onAddLink = patch.onAddLink;
      if (patch.onChangeDriveOrder !== undefined) {
        state.onChangeDriveOrder = patch.onChangeDriveOrder;
      }
      if (patch.onToggleAnchorToJoin !== undefined) {
        state.onToggleAnchorToJoin = patch.onToggleAnchorToJoin;
      }

      if (patch.activeChannel !== undefined) state.activeChannel = patch.activeChannel;
      if (patch.pinChannels !== undefined) state.pinChannels = [...patch.pinChannels];
      if (patch.pins !== undefined) state.pins = patch.pins.map((p) => ({ ...p }));
      if (patch.onChangeChannel !== undefined) state.onChangeChannel = patch.onChangeChannel;
      if (patch.onPinDrag !== undefined) state.onPinDrag = patch.onPinDrag;
      if (patch.onUnlockToFreeGraph !== undefined) {
        state.onUnlockToFreeGraph = patch.onUnlockToFreeGraph;
      }
      if (patch.unlockedFrom !== undefined) state.unlockedFrom = patch.unlockedFrom;

      if (patch.knots !== undefined) {
        state.knots = cloneKnots(patch.knots);
        state.selectedIndex = clamp(state.selectedIndex, 0, state.knots.length - 1);
        if (
          drag &&
          (drag.kind === 'knot' || drag.kind === 'tangent') &&
          drag.index >= state.knots.length
        ) {
          drag = null;
        }
        compiled = compileSpineGraph(state.knots);
      }

      renderAll();
    },

    setCollapsed,

    isCollapsed(): boolean {
      return state.collapsed;
    },

    setEditTool,

    destroy(): void {
      if (lockedToastTimer !== null) {
        clearTimeout(lockedToastTimer);
        lockedToastTimer = null;
      }
      resizeObserver?.disconnect();
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('pointermove', onPointerMove);
      svg.removeEventListener('pointerup', endDrag);
      svg.removeEventListener('pointercancel', endDrag);
      svg.removeEventListener('pointerleave', onPointerLeave);
      svg.removeEventListener('dblclick', onDblClick);
      svg.removeEventListener('contextmenu', onContextMenu);
      svg.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
      container.replaceChildren();
    },
  };
}
