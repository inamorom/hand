/**
 * Hand Studio — Parametric Illustrator Studio (`src/compositore/vDirect.ts`)
 *
 * Desktop (1440×900):
 * - Left vertical Tool Rail (54px): V Seleziona, O Oggetto, A Area, R Spina Nastro,
 *   F Campi & Box (lens popover), H Mano, plus Right Inspector collapse toggle (« / »).
 * - Center seamless pure-white canvas viewport (`mountComposerCanvas`), with contextual
 *   tool chips pill (6 zone shapes / ribbon Fold+Fine+Annulla) and dismissible
 *   Empty-Canvas Starter Bar when blank (`zones === 0 && elements === 0`).
 * - Right collapsible Studio Inspector (312px) with 3 tabs:
 *   1. Proprietà (context-aware: Foglio & Dimensioni | Oggetto/Istanza | Area | Spina Nastro)
 *   2. Oggetti (live SVG thumbnail library + inline parametric Object Creator)
 *   3. Livelli (quick overlay switches + Nastri / Aree / Oggetti hierarchy with eye/dup/del)
 *
 * Mobile (<= 780px — Pixel 10a 412×915 & 390×844):
 * - Hides left rail, turns Inspector into half-height collapsible bottom sheet
 *   (<= 44dvh, keeping >= 46% live canvas visible even when open), with sticky
 *   grabber + swipe-down close + sub-tabs Proprietà | Livelli.
 * - Persistent 62px 5-column bottom thumb tool dock:
 *   Seleziona | Oggetti | Area | Nastro | Proprietà (with crimson conflict dot).
 */

import {
  CANVAS_FORMATS,
  buildCustomArchetype,
  createDefaultCustomObjectDef,
  getElementArchetype,
  listElementArchetypes,
  orientSheetSpec,
  worldMmToZoneNorm,
  type ArchetypeId,
  type BoundsKind,
  type CanvasFormatId,
  type CustomObjectBodyKind,
  type CustomObjectDefinition,
  type ElasticConnectorStyle,
  type ElementArchetype,
  type ElementManualOverride,
  type OverlapRule,
  type RibbonFoldStyle,
  type RigidityLevel,
  type RigidityProfile,
  type ScenePopulationSpec,
  type SolvedElementInstance,
  type SolvedRibbonSpine,
  type SpawnDistributionLaw,
  type SpawnZone,
  type SpawnZoneShape,
} from '../core/scenePopulation';
import type { Continuity, CubicBezier, Vec2 } from '../core/types';
import { mountComposerCanvas, type ComposerCanvasCamera } from './canvasView';
import type {
  ComposerFocusHint,
  ComposerOverlayFlags,
  ComposerVersionHandle,
  ComposerViewCallbacks,
  ComposerViewContext,
  StudioInspectorTab,
} from './types';

// ---------------------------------------------------------------------------
// Shell Bridge (typed communication with main.ts without touching types.ts)
// ---------------------------------------------------------------------------

export interface DirectStudioBridge {
  commitPendingRibbon(): boolean;
  cancelPendingRibbon(): void;
  getPendingRibbonCount(): number;
  getCamera(): ComposerCanvasCamera | null;
  openInspectorTab(tab: StudioInspectorTab, openMobileSheet?: boolean): void;
  toggleOverlaysPopover(): void;
  resetStarterDismissed(): void;
  setMobileSheetOpen(open: boolean): void;
}

export interface DirectShellHooks {
  onPendingRibbonChange?: (count: number) => void;
  onOpenExamples?: () => void;
}

let activeBridge: DirectStudioBridge | null = null;
let shellHooks: DirectShellHooks = {};

export function setDirectShellHooks(hooks: DirectShellHooks): void {
  shellHooks = hooks;
}

export function getActiveDirectBridge(): DirectStudioBridge | null {
  return activeBridge;
}

// ---------------------------------------------------------------------------
// Domain Constants
// ---------------------------------------------------------------------------

const SVG_NS = 'http://www.w3.org/2000/svg';

const FORMAT_OPTIONS: readonly { id: CanvasFormatId; label: string; short: string }[] = [
  { id: 'a5', label: 'A5 (148 × 210 mm)', short: 'A5' },
  { id: 'a4', label: 'A4 (210 × 297 mm)', short: 'A4' },
  { id: 'a3', label: 'A3 (297 × 420 mm)', short: 'A3' },
  { id: 'quadrato', label: 'Quadrato (260 × 260 mm)', short: 'Quadrato' },
  { id: 'panoramico', label: 'Panoramico (340 × 220 mm)', short: 'Panoramico' },
  { id: 'custom', label: 'Personalizzato', short: 'Custom' },
];

const ZONE_SHAPE_OPTIONS: readonly { value: SpawnZoneShape; label: string }[] = [
  { value: 'line', label: 'Linea' },
  { value: 'band', label: 'Fascia' },
  { value: 'rect', label: 'Rettangolo' },
  { value: 'ellipse', label: 'Ellisse' },
  { value: 'arc-curve', label: 'Arco' },
  { value: 'cluster', label: 'Ceppo' },
];

const ZONE_DIST_OPTIONS: readonly { value: SpawnDistributionLaw; label: string }[] = [
  { value: 'poisson', label: 'Poisson' },
  { value: 'even', label: 'Uniforme' },
  { value: 'jittered', label: 'Jitter' },
  { value: 'cluster-burst', label: 'Grappolo' },
  { value: 'gradient-density', label: 'Gradiente' },
  { value: 'chain-walk', label: 'Catena' },
];

const RIGIDITY_OPTIONS: readonly { value: RigidityLevel; label: string; flexibility: number }[] = [
  { value: 'rigid', label: 'Rigida', flexibility: 0.08 },
  { value: 'semi', label: 'Semi', flexibility: 0.45 },
  { value: 'soft', label: 'Elastica', flexibility: 0.9 },
];

const BOUNDS_OPTIONS: readonly { value: BoundsKind; label: string }[] = [
  { value: 'circle', label: 'Cerchio' },
  { value: 'capsule', label: 'Capsula' },
  { value: 'obb', label: 'OBB' },
  { value: 'none', label: 'Nessuno' },
];

const OVERLAP_RULE_OPTIONS: readonly { value: OverlapRule; label: string; maxOverlaps: number }[] = [
  { value: 'forbid', label: 'Vieta', maxOverlaps: 0 },
  { value: 'limit', label: 'Limita (1)', maxOverlaps: 1 },
  { value: 'allow', label: 'Consenti', maxOverlaps: 99 },
];

const OVERLAP_INST_OPTIONS: readonly { value: '0' | '1' | '2' | 'inf'; label: string }[] = [
  { value: '0', label: 'Vieta (0)' },
  { value: '1', label: 'Limita (1)' },
  { value: '2', label: 'Limita (2)' },
  { value: 'inf', label: 'Consenti' },
];

const FOLD_STYLE_OPTIONS: readonly { value: RibbonFoldStyle; label: string; chipLabel: string }[] = [
  { value: 'scribble-soil', label: 'Terreno corsivo', chipLabel: 'Terreno' },
  { value: 'root-tangle', label: 'Radici', chipLabel: 'Radici' },
  { value: 'wave-line', label: 'Onda', chipLabel: 'Onda' },
  { value: 'open-loops', label: 'Anse aperte', chipLabel: 'Anse aperte' },
];

const CONTINUITY_OPTIONS: readonly { value: Continuity; label: string }[] = [
  { value: 'G0', label: 'G0' },
  { value: 'G1', label: 'G1' },
  { value: 'G2', label: 'G2' },
];

const BODY_KIND_OPTIONS: readonly { value: CustomObjectBodyKind; label: string }[] = [
  { value: 'rosetta', label: 'Rosetta' },
  { value: 'gomitolo', label: 'Gomitolo' },
  { value: 'lobi', label: 'Cuori / Lobi' },
  { value: 'nuvola', label: 'Nuvola' },
  { value: 'baffi', label: 'Nube & Baffi' },
  { value: 'anello', label: 'Anello' },
  { value: 'anemone', label: 'Anemone' },
  { value: 'nastro', label: 'Nastro' },
];

const CONNECTOR_OPTIONS: readonly { value: ElasticConnectorStyle | 'none'; label: string }[] = [
  { value: 'none', label: 'Nessuno' },
  { value: 'looping-stem', label: 'Ansa' },
  { value: 'helical-coil', label: 'Spirale' },
  { value: 'elastic-arch', label: 'Arco' },
  { value: 'ribbon-flow', label: 'Fluido' },
  { value: 's-arc', label: 'S curva' },
];

const OVERLAY_ITEMS: readonly {
  key: keyof ComposerOverlayFlags;
  label: string;
  prov: string;
}[] = [
  { key: 'ribbonSpines', label: 'Guide Spina', prov: 'U2' },
  { key: 'bounds', label: 'Bounding Box', prov: 'U1' },
  { key: 'rigidity', label: 'Steli Elastici / Rigidezza', prov: 'U1' },
  { key: 'zones', label: 'Aree', prov: 'U1' },
  { key: 'fields', label: 'Campi 1D', prov: 'A1' },
  { key: 'displacement', label: 'Vettori spostamento', prov: 'A2' },
  { key: 'anchors', label: 'Ancoraggi', prov: 'U1' },
  { key: 'margins', label: 'Margini', prov: 'U1' },
];

// Crisp 20x20 inline SVG icon paths (monochrome stroke)
const ICONS = {
  select: '<path d="M5 3l12 8.2-5.4.9L14.2 18l-2.1.9-2.6-5.8L5 16.5V3z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="none"/>',
  object: '<circle cx="10" cy="6.8" r="1.6" fill="currentColor"/><circle cx="10" cy="3.8" r="1.4" stroke="currentColor" stroke-width="1.3" fill="none"/><circle cx="12.9" cy="5.9" r="1.4" stroke="currentColor" stroke-width="1.3" fill="none"/><circle cx="11.8" cy="9.2" r="1.4" stroke="currentColor" stroke-width="1.3" fill="none"/><circle cx="8.2" cy="9.2" r="1.4" stroke="currentColor" stroke-width="1.3" fill="none"/><circle cx="7.1" cy="5.9" r="1.4" stroke="currentColor" stroke-width="1.3" fill="none"/><path d="M10 10.6c0 2.5-.9 4.2-.9 6.6M9.5 14.4c-1.8-.3-2.9-1.1-3.5-2.3M9.8 13.8c1.7-.3 2.7-1.1 3.2-2.2" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" fill="none"/>',
  area: '<rect x="3" y="4" width="14" height="12" rx="2" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2" fill="none"/><circle cx="7" cy="9" r="1.2" fill="currentColor"/><circle cx="12.5" cy="11.5" r="1.2" fill="currentColor"/><circle cx="10" cy="7.5" r="1.2" fill="currentColor"/>',
  ribbon: '<path d="M2.5 13.5c2.2-6 4.6-6 6.2 0 1.6 5.2 3.8-8.2 5.7-3.4 1 2.4 2.1 4.2 3.6 1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  overlays: '<rect x="3" y="3" width="14" height="14" rx="2" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="10" cy="10" r="4" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2" fill="none"/>',
  pan: '<path d="M7.5 10V4.5a1 1 0 0 1 2 0V9m0-4.5V3.5a1 1 0 0 1 2 0V9m0-3.5a1 1 0 0 1 2 0V11m0-3a1 1 0 0 1 2 0v4.2c0 3.3-2 5.3-5.2 5.3-2.5 0-3.9-1.2-5.4-3.7l-1.4-2.3a1 1 0 0 1 1.7-1.1l1.1 1.6V10z" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  props: '<path d="M4 6h12M4 10h12M4 14h12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="6" r="1.8" fill="currentColor"/><circle cx="13" cy="10" r="1.8" fill="currentColor"/><circle cx="7" cy="14" r="1.8" fill="currentColor"/>',
  objectsGrid: '<rect x="3" y="3" width="6" height="6" rx="1.2" stroke="currentColor" stroke-width="1.5" fill="none"/><rect x="11" y="3" width="6" height="6" rx="1.2" stroke="currentColor" stroke-width="1.5" fill="none"/><rect x="3" y="11" width="6" height="6" rx="1.2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M14 11v6M11 14h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  panelRightOpen: '<rect x="2.5" y="3.5" width="15" height="13" rx="2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M12.5 4v12" stroke="currentColor" stroke-width="1.5"/><path d="M12.5 4h3a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-3z" fill="currentColor" opacity="0.22"/>',
  panelRightClosed: '<rect x="2.5" y="3.5" width="15" height="13" rx="2" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M12.5 4v12" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 1.8"/>',
};

// ---------------------------------------------------------------------------
// Utility & SVG Thumbnail Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function isLinearShape(shape: SpawnZoneShape): boolean {
  return shape === 'line' || shape === 'arc-curve';
}

function isPureRibbonZone(zone: SpawnZone): boolean {
  return zone.count === 0 && Boolean(zone.groundRibbon?.enabled);
}

function getPrimaryBodyPart(elem: SolvedElementInstance) {
  return (
    elem.parts.find((p) => p.role === 'body' || p.role === 'crown') ??
    elem.parts.find((p) => p.role !== 'connector') ??
    elem.parts[0]
  );
}

function overlapSelectValue(profile: RigidityProfile | undefined): '0' | '1' | '2' | 'inf' {
  if (!profile) return '0';
  if (profile.overlapRule === 'allow') return 'inf';
  if (profile.overlapRule === 'forbid' || profile.maxOverlaps <= 0) return '0';
  if (profile.maxOverlaps >= 2) return '2';
  return '1';
}

function rigidityShortLabel(level: RigidityLevel): string {
  return level === 'rigid' ? 'Rigida' : level === 'semi' ? 'Semi' : 'Elastica';
}

function makeIconSvg(markup: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = markup;
  return svg;
}

function createSelect<T extends string>(
  testId: string,
  ariaLabel: string,
  options: readonly { value: T; label: string }[],
): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.className = 'comp-select';
  sel.dataset.testid = testId;
  sel.setAttribute('aria-label', ariaLabel);
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    sel.appendChild(o);
  }
  return sel;
}

function makeLabeledField(labelText: string, control: HTMLElement): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'comp-field-row';
  const lbl = document.createElement('div');
  lbl.className = 'comp-field-label';
  lbl.textContent = labelText;
  row.append(lbl, control);
  return row;
}

function makeSliderField(
  labelText: string,
  min: number,
  max: number,
  step: number,
  unit: string,
  testId: string,
  onInput: (val: number) => void,
): {
  row: HTMLDivElement;
  input: HTMLInputElement;
  setValue: (v: number, display?: string) => void;
} {
  const row = document.createElement('div');
  row.className = 'comp-field-row';
  const head = document.createElement('div');
  head.className = 'comp-field-label';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = labelText;
  const valSpan = document.createElement('span');
  valSpan.className = 'comp-field-val';
  head.append(titleSpan, valSpan);

  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'comp-range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.dataset.testid = testId;
  input.addEventListener('input', () => {
    const v = Number(input.value);
    valSpan.textContent = unit ? `${formatNum(v, step)} ${unit}` : formatNum(v, step);
    onInput(v);
  });

  row.append(head, input);
  return {
    row,
    input,
    setValue(v: number, display?: string) {
      const s = String(v);
      if (input.value !== s && document.activeElement !== input) {
        input.value = s;
      }
      valSpan.textContent = display ?? (unit ? `${formatNum(v, step)} ${unit}` : formatNum(v, step));
    },
  };
}

function formatNum(v: number, step: number): string {
  if (!Number.isFinite(v)) return '0';
  if (step >= 1) return String(Math.round(v));
  if (step >= 0.1) return v.toFixed(1);
  return v.toFixed(2);
}

function cloneZoneWithNewId(source: SpawnZone, existingIds: Set<string>): SpawnZone {
  let n = existingIds.size + 1;
  let nextId = isPureRibbonZone(source) ? `ribbon-${n}` : `zone-${n}`;
  while (existingIds.has(nextId)) {
    n += 1;
    nextId = isPureRibbonZone(source) ? `ribbon-${n}` : `zone-${n}`;
  }
  const shiftX = 0.04;
  const shiftY = -0.05;
  return {
    ...source,
    id: nextId,
    label: isPureRibbonZone(source) ? `Nastro ${n}` : `Area ${n}`,
    origin: {
      x: clamp(source.origin.x + shiftX, 0.06, 0.94),
      y: clamp(source.origin.y + shiftY, 0.06, 0.94),
    },
    end: source.end
      ? {
          x: clamp(source.end.x + shiftX, 0.06, 0.94),
          y: clamp(source.end.y + shiftY, 0.06, 0.94),
        }
      : undefined,
    size: { ...source.size },
    groundRibbon: source.groundRibbon
      ? {
          ...source.groundRibbon,
          spineControlPoints: source.groundRibbon.spineControlPoints
            ? source.groundRibbon.spineControlPoints.map((pt) => ({
                x: clamp(pt.x + shiftX, 0.04, 0.96),
                y: clamp(pt.y + shiftY, 0.04, 0.96),
              }))
            : undefined,
        }
      : undefined,
    assignedArchetypes: source.assignedArchetypes
      ? source.assignedArchetypes.map((e) => ({ ...e }))
      : undefined,
  };
}

function patchZoneShape(zone: SpawnZone, nextShape: SpawnZoneShape): SpawnZone {
  const wasLinear = isLinearShape(zone.shape);
  const nowLinear = isLinearShape(nextShape);
  let origin = { ...zone.origin };
  let end = zone.end ? { ...zone.end } : undefined;
  let size = { ...zone.size };
  let arcBulge = zone.arcBulge;

  if (!wasLinear && nowLinear) {
    const halfW = Math.max(0.14, size.x * 0.5);
    origin = { x: clamp(origin.x - halfW, 0.08, 0.92), y: origin.y };
    end = { x: clamp(zone.origin.x + halfW, 0.08, 0.92), y: zone.origin.y };
    if (nextShape === 'arc-curve' && arcBulge === undefined) arcBulge = 0.14;
  } else if (wasLinear && !nowLinear) {
    const p1 = end ?? { x: clamp(origin.x + 0.5, 0.1, 0.92), y: origin.y };
    const cx = (origin.x + p1.x) * 0.5;
    const cy = (origin.y + p1.y) * 0.5;
    const span = Math.max(0.18, Math.hypot(p1.x - origin.x, p1.y - origin.y));
    origin = { x: clamp(cx, 0.1, 0.9), y: clamp(cy, 0.1, 0.9) };
    size = {
      x: clamp(span, 0.16, 0.9),
      y: nextShape === 'band' ? 0.1 : nextShape === 'cluster' ? 0.18 : 0.34,
    };
    end = undefined;
  } else if (nextShape === 'arc-curve' && arcBulge === undefined) {
    arcBulge = 0.14;
  }

  return { ...zone, shape: nextShape, origin, end, size, arcBulge };
}

function updateInstanceOverride(
  spec: ScenePopulationSpec,
  instanceId: string,
  updater: (prev: ElementManualOverride) => ElementManualOverride,
): ScenePopulationSpec {
  const prev = spec.manualOverrides[instanceId] ?? { instanceId };
  return {
    ...spec,
    manualOverrides: {
      ...spec.manualOverrides,
      [instanceId]: updater(prev),
    },
  };
}

function renderArchetypeMiniSvg(
  arch: ElementArchetype,
  opts?: { width?: number; height?: number; strokeColor?: string },
): SVGSVGElement {
  const w = opts?.width ?? 120;
  const h = opts?.height ?? 62;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

  const ink = opts?.strokeColor ?? '#111214';
  const connPart = arch.parts.find((p) => p.role === 'connector');
  const hasStem = Boolean(connPart && arch.defaultReachMm > 4);

  let chains: CubicBezier[][] = [];
  try {
    const locals = arch.buildLocalParts({
      instanceId: `thumb:${arch.id}`,
      seed: 42,
      scale: 1,
      reachMm: Math.min(arch.defaultReachMm || 28, 36),
      aspectRatio: arch.defaultAspectRatio || 1,
      loopCount: arch.defaultLoopCount || 2,
      flexibility: 0.35,
    });
    for (const part of locals) {
      for (const ch of part.spines) {
        if (ch.length > 0) chains.push(ch);
      }
    }
  } catch {
    chains = [];
  }

  if (chains.length === 0) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', arch.iconSvgPath || 'M12 6a6 6 0 1 0 0.01 0');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', ink);
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    const g = document.createElementNS(SVG_NS, 'g');
    const s = Math.min(w, h) * 0.7 / 24;
    g.setAttribute('transform', `translate(${(w - 24 * s) / 2} ${(h - 24 * s) / 2}) scale(${s})`);
    g.appendChild(path);
    svg.appendChild(g);
    return svg;
  }

  // Rotate local growth axis +x upward: (lx, ly) -> (ly, -lx)
  const mapPt = (p: Vec2): Vec2 => ({ x: p.y, y: -p.x });
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const include = (p: Vec2) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  };

  for (const ch of chains) {
    for (const seg of ch) {
      include(mapPt(seg.p0));
      include(mapPt(seg.p1));
      include(mapPt(seg.p2));
      include(mapPt(seg.p3));
    }
  }

  if (!Number.isFinite(minX)) {
    return svg;
  }

  const stemRoom = hasStem ? 14 : 0;
  if (hasStem) {
    include({ x: 0, y: stemRoom });
  }

  const spanX = Math.max(4, maxX - minX);
  const spanY = Math.max(4, maxY - minY);
  const pad = Math.min(w, h) * 0.14;
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const toScreen = (p: Vec2): Vec2 => ({
    x: w * 0.5 + (p.x - cx) * scale,
    y: h * 0.5 + (p.y - cy) * scale,
  });

  if (hasStem) {
    const pTop = toScreen({ x: 0, y: 0 });
    const pBot = toScreen({ x: 0, y: stemRoom });
    const stemEl = document.createElementNS(SVG_NS, 'path');
    const cStyle = connPart?.defaultRigidity.connectorStyle;
    const dStem =
      cStyle === 'helical-coil'
        ? `M${pBot.x.toFixed(1)},${pBot.y.toFixed(1)} C${(pBot.x - 9).toFixed(1)},${(pBot.y - 5).toFixed(1)} ${(pTop.x + 9).toFixed(1)},${(pTop.y + 6).toFixed(1)} ${pTop.x.toFixed(1)},${pTop.y.toFixed(1)}`
        : cStyle === 'looping-stem'
          ? `M${pBot.x.toFixed(1)},${pBot.y.toFixed(1)} C${(pBot.x + 7).toFixed(1)},${((pBot.y + pTop.y) * 0.5 + 3).toFixed(1)} ${(pTop.x - 7).toFixed(1)},${((pBot.y + pTop.y) * 0.5 - 3).toFixed(1)} ${pTop.x.toFixed(1)},${pTop.y.toFixed(1)}`
          : `M${pBot.x.toFixed(1)},${pBot.y.toFixed(1)} Q${(pBot.x + 4).toFixed(1)},${((pBot.y + pTop.y) * 0.5).toFixed(1)} ${pTop.x.toFixed(1)},${pTop.y.toFixed(1)}`;
    stemEl.setAttribute('d', dStem);
    stemEl.setAttribute('fill', 'none');
    stemEl.setAttribute('stroke', '#0F766E');
    stemEl.setAttribute('stroke-width', '1.3');
    stemEl.setAttribute('stroke-linecap', 'round');
    svg.appendChild(stemEl);
  }

  for (const ch of chains) {
    let d = '';
    for (let i = 0; i < ch.length; i++) {
      const seg = ch[i];
      const p0 = toScreen(mapPt(seg.p0));
      const p1 = toScreen(mapPt(seg.p1));
      const p2 = toScreen(mapPt(seg.p2));
      const p3 = toScreen(mapPt(seg.p3));
      if (i === 0) d += `M${p0.x.toFixed(1)},${p0.y.toFixed(1)}`;
      d += `C${p1.x.toFixed(1)},${p1.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)} ${p3.x.toFixed(1)},${p3.y.toFixed(1)}`;
    }
    if (d) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', ink);
      path.setAttribute('stroke-width', '1.45');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    }
  }

  return svg;
}

// ---------------------------------------------------------------------------
// Mount Studio Workspace
// ---------------------------------------------------------------------------

export function mountDirectVersion(
  container: HTMLElement,
  initialCtx: ComposerViewContext,
  callbacks: ComposerViewCallbacks,
): ComposerVersionHandle {
  let ctx = initialCtx;
  let activeTab: StudioInspectorTab = 'properties';
  let inspectorCollapsed = false;
  let mobileSheetOpen = false;
  let overlaysPopoverOpen = false;
  let starterDismissed = false;
  let creatorOpen = false;
  let creatorDraft: CustomObjectDefinition | null = null;
  let lastCustomSig = '';
  let lastObjLibSig = '';
  let lastLayersSig = '';
  let prevMobileSheetOpen = false;

  const root = document.createElement('div');
  root.className = 'comp-direct comp-studio';

  // -------------------------------------------------------------------------
  // 1. Left Vertical Tool Rail (54px — Desktop only)
  // -------------------------------------------------------------------------
  const rail = document.createElement('aside');
  rail.className = 'comp-tool-rail';
  rail.setAttribute('aria-label', 'Strumenti parametrici');

  const railTop = document.createElement('div');
  railTop.className = 'comp-rail-group';

  const makeRailBtn = (
    testId: string,
    iconMarkup: string,
    title: string,
    shortcut: string,
    onClick: () => void,
  ): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-tool-btn';
    btn.dataset.testid = testId;
    btn.dataset.tooltip = `${title} (${shortcut})`;
    btn.setAttribute('aria-label', `${title} (${shortcut})`);
    btn.setAttribute('aria-keyshortcuts', shortcut);
    btn.setAttribute('aria-pressed', 'false');
    btn.appendChild(makeIconSvg(iconMarkup));
    btn.addEventListener('click', onClick);
    return btn;
  };

  const toolSelectBtn = makeRailBtn('tool-select', ICONS.select, 'Seleziona', 'V', () => {
    callbacks.onSetTool?.('select');
  });
  const toolObjectBtn = makeRailBtn('tool-place-object', ICONS.object, 'Oggetto', 'O', () => {
    setInspectorTab('objects', false);
    callbacks.onSetTool?.('place-object');
  });
  toolObjectBtn.dataset.prov = 'U1';
  toolObjectBtn.dataset.provInline = 'true';
  toolObjectBtn.dataset.provWhy = 'Posiziona oggetti parametrici o custom direttamente sul foglio.';
  const toolAreaBtn = makeRailBtn('tool-draw-zone', ICONS.area, 'Area di partenza', 'A', () => {
    callbacks.onSetTool?.('draw-zone');
  });
  toolAreaBtn.dataset.prov = 'U1';
  toolAreaBtn.dataset.provInline = 'true';
  toolAreaBtn.dataset.provWhy = 'Disegna aree di distribuzione (linea, fascia, rettangolo, ellisse, arco, ceppo).';
  const toolRibbonBtn = makeRailBtn('tool-draw-ribbon', ICONS.ribbon, 'Spina Nastro', 'R', () => {
    callbacks.onSetTool?.('draw-ribbon');
  });
  toolRibbonBtn.dataset.prov = 'U2';
  toolRibbonBtn.dataset.provInline = 'true';
  toolRibbonBtn.dataset.provWhy = 'Disegna nastri continui su spina G0/G1/G2 ispirati alle tavole di Gio.';

  // Overlay Lens Popover (F — Campi & Box)
  const overlayWrap = document.createElement('div');
  overlayWrap.className = 'comp-popover-wrap';
  const toolOverlaysBtn = makeRailBtn('tool-overlays', ICONS.overlays, 'Campi & Box', 'F', () => {
    setOverlaysPopoverOpen(!overlaysPopoverOpen);
  });

  const overlayMenu = document.createElement('div');
  overlayMenu.className = 'comp-menu is-rail-popover';
  overlayMenu.setAttribute('role', 'menu');
  overlayMenu.setAttribute('aria-label', 'Livelli visivi sul foglio');
  overlayMenu.hidden = true;
  overlayMenu.appendChild(makeMenuHeading('Livelli & Guide'));

  const overlayChecksMain = new Map<keyof ComposerOverlayFlags, HTMLInputElement>();
  const overlayChecksLayers = new Map<keyof ComposerOverlayFlags, HTMLInputElement>();

  function makeMenuHeading(text: string): HTMLDivElement {
    const h = document.createElement('div');
    h.className = 'comp-menu-heading';
    h.textContent = text;
    return h;
  }

  for (const item of OVERLAY_ITEMS) {
    const label = document.createElement('label');
    label.className = 'comp-menu-check';
    label.dataset.prov = item.prov;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.testid = `overlay-toggle-${item.key}`;
    cb.addEventListener('change', () => {
      callbacks.onUpdateOverlays({ [item.key]: cb.checked });
    });
    const span = document.createElement('span');
    span.textContent = item.label;
    label.append(cb, span);
    overlayChecksMain.set(item.key, cb);
    overlayMenu.appendChild(label);
  }

  const fitOverlaySep = document.createElement('div');
  fitOverlaySep.className = 'comp-menu-sep';
  const fitOverlayBtn = document.createElement('button');
  fitOverlayBtn.type = 'button';
  fitOverlayBtn.className = 'comp-menu-item';
  fitOverlayBtn.dataset.testid = 'btn-view-fit';
  fitOverlayBtn.textContent = 'Adatta vista (Fit)';
  fitOverlayBtn.addEventListener('click', () => {
    canvas.fitToBounds();
    setOverlaysPopoverOpen(false);
  });
  overlayMenu.append(fitOverlaySep, fitOverlayBtn);
  overlayWrap.append(toolOverlaysBtn, overlayMenu);

  const toolPanBtn = makeRailBtn('tool-pan', ICONS.pan, 'Mano', 'H', () => {
    callbacks.onSetTool?.('pan');
  });

  const railSep = document.createElement('div');
  railSep.className = 'comp-rail-sep';

  railTop.append(
    toolSelectBtn,
    toolObjectBtn,
    toolAreaBtn,
    toolRibbonBtn,
    railSep,
    overlayWrap,
    toolPanBtn,
  );

  const railBottom = document.createElement('div');
  railBottom.className = 'comp-rail-group';

  const toggleInspectorBtn = document.createElement('button');
  toggleInspectorBtn.type = 'button';
  toggleInspectorBtn.className = 'comp-tool-btn';
  toggleInspectorBtn.dataset.testid = 'btn-toggle-inspector';
  toggleInspectorBtn.dataset.tooltip = 'Pannello destro';
  toggleInspectorBtn.setAttribute('aria-label', 'Comprimi o espandi pannello destro');
  toggleInspectorBtn.setAttribute('aria-expanded', 'true');
  toggleInspectorBtn.appendChild(makeIconSvg(ICONS.panelRightOpen));
  toggleInspectorBtn.addEventListener('click', () => {
    inspectorCollapsed = !inspectorCollapsed;
    syncInspectorVisibility();
  });
  railBottom.appendChild(toggleInspectorBtn);

  rail.append(railTop, railBottom);

  // -------------------------------------------------------------------------
  // 2. Center Pure White Canvas Stage
  // -------------------------------------------------------------------------
  const stage = document.createElement('div');
  stage.className = 'comp-studio-stage';

  const canvasHost = document.createElement('div');
  canvasHost.className = 'comp-canvas-host';
  stage.appendChild(canvasHost);

  const canvas = mountComposerCanvas(canvasHost, {
    initialContext: initialCtx,
    callbacks,
    showHintPill: false,
    showCamControls: true,
    showScaleBar: true,
    testId: 'composer-canvas-svg',
    activeTool: initialCtx.activeTool ?? 'select',
    onPendingRibbonChange(count) {
      shellHooks.onPendingRibbonChange?.(count);
      syncToolChipsBar();
    },
  });

  const svg = canvas.getSvgElement();
  const viewportFrame = svg.parentElement as HTMLElement;

  // Quiet bottom-right sheet readout (Desktop)
  const sheetReadoutEl = document.createElement('div');
  sheetReadoutEl.className = 'comp-sheet-readout';
  sheetReadoutEl.dataset.testid = 'sheet-dimensions-readout';
  viewportFrame.appendChild(sheetReadoutEl);

  // Contextual Tool Chips Pill (Draw Zone 6 shapes OR Ribbon Fold Styles)
  const toolChipsBar = document.createElement('div');
  toolChipsBar.className = 'comp-tool-chips-bar';
  toolChipsBar.dataset.testid = 'canvas-tool-chips';
  toolChipsBar.hidden = true;
  viewportFrame.appendChild(toolChipsBar);

  // Zone shape chips
  const zoneShapeChipsWrap = document.createElement('div');
  zoneShapeChipsWrap.className = 'comp-pill-group';
  const zoneShapeChipBtns = new Map<SpawnZoneShape, HTMLButtonElement>();
  for (const s of ZONE_SHAPE_OPTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-inline-chip-btn';
    b.textContent = s.label;
    b.dataset.testid = `draw-zone-shape-${s.value}`;
    b.addEventListener('click', () => {
      callbacks.onSetDrawZoneShape?.(s.value);
    });
    zoneShapeChipBtns.set(s.value, b);
    zoneShapeChipsWrap.appendChild(b);
  }

  // Ribbon fold-style chips (commit/cancel live canonically in active-status-pill)
  const ribbonChipsWrap = document.createElement('div');
  ribbonChipsWrap.className = 'comp-pill-group';
  const ribbonStyleBtns = new Map<RibbonFoldStyle, HTMLButtonElement>();
  for (const fs of FOLD_STYLE_OPTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-inline-chip-btn';
    b.textContent = fs.chipLabel;
    b.title = fs.label;
    b.addEventListener('click', () => {
      callbacks.onSetRibbonDrawOptions?.({ style: fs.value });
    });
    ribbonStyleBtns.set(fs.value, b);
    ribbonChipsWrap.appendChild(b);
  }
  toolChipsBar.append(zoneShapeChipsWrap, ribbonChipsWrap);

  // Calm Dismissible Empty-Canvas Starter Bar
  const emptyStarter = document.createElement('div');
  emptyStarter.className = 'comp-empty-starter';
  emptyStarter.dataset.testid = 'empty-canvas-starter';
  emptyStarter.hidden = true;

  const starterTitle = document.createElement('span');
  starterTitle.className = 'comp-empty-starter-title';
  starterTitle.textContent = 'Foglio vuoto · A4 (210 × 297 mm)';

  const starterObjBtn = document.createElement('button');
  starterObjBtn.type = 'button';
  starterObjBtn.className = 'comp-btn is-primary';
  starterObjBtn.dataset.testid = 'starter-place-object';
  starterObjBtn.textContent = '+ Oggetto';
  starterObjBtn.addEventListener('click', () => {
    setInspectorTab('objects', true);
    callbacks.onSetTool?.('place-object');
  });

  const starterZoneBtn = document.createElement('button');
  starterZoneBtn.type = 'button';
  starterZoneBtn.className = 'comp-btn';
  starterZoneBtn.dataset.testid = 'starter-draw-area';
  starterZoneBtn.textContent = '+ Area';
  starterZoneBtn.addEventListener('click', () => {
    mobileSheetOpen = false;
    syncInspectorVisibility();
    callbacks.onSetTool?.('draw-zone');
  });

  const starterRibbonBtn = document.createElement('button');
  starterRibbonBtn.type = 'button';
  starterRibbonBtn.className = 'comp-btn';
  starterRibbonBtn.dataset.testid = 'starter-draw-ribbon';
  starterRibbonBtn.textContent = '+ Spina Nastro';
  starterRibbonBtn.addEventListener('click', () => {
    mobileSheetOpen = false;
    syncInspectorVisibility();
    callbacks.onSetTool?.('draw-ribbon');
  });

  const starterExamplesBtn = document.createElement('button');
  starterExamplesBtn.type = 'button';
  starterExamplesBtn.className = 'comp-btn';
  starterExamplesBtn.dataset.testid = 'starter-open-examples';
  starterExamplesBtn.textContent = 'Esempi di Gio';
  starterExamplesBtn.addEventListener('click', () => {
    shellHooks.onOpenExamples?.();
  });

  const starterDismissBtn = document.createElement('button');
  starterDismissBtn.type = 'button';
  starterDismissBtn.className = 'comp-empty-starter-close';
  starterDismissBtn.textContent = '×';
  starterDismissBtn.title = 'Nascondi barra iniziale';
  starterDismissBtn.setAttribute('aria-label', 'Nascondi barra iniziale');
  starterDismissBtn.addEventListener('click', () => {
    starterDismissed = true;
    emptyStarter.hidden = true;
  });

  emptyStarter.append(
    starterTitle,
    starterObjBtn,
    starterZoneBtn,
    starterRibbonBtn,
    starterExamplesBtn,
    starterDismissBtn,
  );
  viewportFrame.appendChild(emptyStarter);

  // -------------------------------------------------------------------------
  // 3. Right Collapsible Studio Inspector (Desktop 312px / Mobile Bottom Sheet)
  // -------------------------------------------------------------------------
  const inspector = document.createElement('aside');
  inspector.className = 'comp-inspector';
  inspector.dataset.testid = 'mobile-bottom-sheet';
  inspector.setAttribute('aria-label', 'Ispettore Studio');

  // Mobile sticky 40px grabber header
  const sheetGrabHead = document.createElement('div');
  sheetGrabHead.className = 'comp-sheet-grab-head';

  const sheetGrabTitle = document.createElement('span');
  sheetGrabTitle.className = 'comp-sheet-grab-title';
  sheetGrabTitle.textContent = 'Proprietà';

  const sheetSubTabs = document.createElement('div');
  sheetSubTabs.className = 'comp-sheet-subtabs';

  const subTabProps = document.createElement('button');
  subTabProps.type = 'button';
  subTabProps.className = 'comp-sheet-subtab is-active';
  subTabProps.textContent = 'Proprietà';
  subTabProps.addEventListener('click', () => setInspectorTab('properties', true));

  const subTabLayers = document.createElement('button');
  subTabLayers.type = 'button';
  subTabLayers.className = 'comp-sheet-subtab';
  subTabLayers.textContent = 'Livelli';
  subTabLayers.addEventListener('click', () => setInspectorTab('layers', true));

  sheetSubTabs.append(subTabProps, subTabLayers);

  const sheetCloseBtn = document.createElement('button');
  sheetCloseBtn.type = 'button';
  sheetCloseBtn.className = 'comp-sheet-close-btn';
  sheetCloseBtn.dataset.testid = 'mobile-sheet-close';
  sheetCloseBtn.textContent = '×';
  sheetCloseBtn.setAttribute('aria-label', 'Chiudi pannello');
  sheetCloseBtn.addEventListener('click', () => {
    mobileSheetOpen = false;
    syncInspectorVisibility();
  });

  sheetGrabHead.append(sheetGrabTitle, sheetSubTabs, sheetCloseBtn);

  // Swipe-down gesture on mobile sheet grabber
  let grabStartY: number | null = null;
  sheetGrabHead.addEventListener('pointerdown', (ev) => {
    if ((ev.target as Element)?.closest('button')) return;
    grabStartY = ev.clientY;
  });
  sheetGrabHead.addEventListener('pointermove', (ev) => {
    if (grabStartY === null) return;
    if (ev.clientY - grabStartY > 42) {
      grabStartY = null;
      mobileSheetOpen = false;
      syncInspectorVisibility();
    }
  });
  sheetGrabHead.addEventListener('pointerup', () => {
    grabStartY = null;
  });
  sheetGrabHead.addEventListener('pointercancel', () => {
    grabStartY = null;
  });

  // Desktop 3-tab header
  const inspTabs = document.createElement('div');
  inspTabs.className = 'comp-inspector-tabs';
  inspTabs.setAttribute('role', 'tablist');

  const makeInspTabBtn = (id: StudioInspectorTab, label: string, testId: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-inspector-tab';
    b.setAttribute('role', 'tab');
    b.dataset.testid = testId;
    b.textContent = label;
    b.addEventListener('click', () => setInspectorTab(id, true));
    return b;
  };

  const tabPropsBtn = makeInspTabBtn('properties', 'Proprietà', 'inspector-tab-properties');
  const tabObjectsBtn = makeInspTabBtn('objects', 'Oggetti', 'inspector-tab-objects');
  const tabLayersBtn = makeInspTabBtn('layers', 'Livelli', 'inspector-tab-layers');
  inspTabs.append(tabPropsBtn, tabObjectsBtn, tabLayersBtn);

  const inspBody = document.createElement('div');
  inspBody.className = 'comp-inspector-body';

  // Panel 1: Proprietà
  const panelProps = document.createElement('div');
  panelProps.className = 'comp-insp-panel';

  // Panel 2: Oggetti (Library + Inline Creator)
  const panelObjects = document.createElement('div');
  panelObjects.className = 'comp-insp-panel';
  panelObjects.hidden = true;

  // Panel 3: Livelli (Overlays + Hierarchy)
  const panelLayers = document.createElement('div');
  panelLayers.className = 'comp-insp-panel';
  panelLayers.hidden = true;

  inspBody.append(panelProps, panelObjects, panelLayers);
  inspector.append(sheetGrabHead, inspTabs, inspBody);

  // -------------------------------------------------------------------------
  // 4. Mobile Persistent Bottom Thumb Tool Dock (62px, 5 equal cols)
  // -------------------------------------------------------------------------
  const mobileDock = document.createElement('nav');
  mobileDock.className = 'comp-mobile-dock';
  mobileDock.dataset.testid = 'mobile-tool-dock';
  mobileDock.setAttribute('aria-label', 'Strumenti rapidi');

  const makeDockBtn = (testId: string, iconMarkup: string, label: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-mobile-dock-btn';
    b.dataset.testid = testId;
    b.appendChild(makeIconSvg(iconMarkup));
    const span = document.createElement('span');
    span.textContent = label;
    b.appendChild(span);
    b.addEventListener('click', onClick);
    return b;
  };

  const mSelectBtn = makeDockBtn('mobile-tool-select', ICONS.select, 'Seleziona', () => {
    mobileSheetOpen = false;
    syncInspectorVisibility();
    callbacks.onSetTool?.('select');
  });
  const mObjectsBtn = makeDockBtn('mobile-tool-objects', ICONS.objectsGrid, 'Oggetti', () => {
    if (mobileSheetOpen && activeTab === 'objects') {
      mobileSheetOpen = false;
      syncInspectorVisibility();
    } else {
      setInspectorTab('objects', true);
    }
  });
  mObjectsBtn.dataset.prov = 'U1';
  mObjectsBtn.dataset.provInline = 'true';
  mObjectsBtn.dataset.provWhy = 'Apri la libreria oggetti o crea un nuovo oggetto custom.';
  const mAreaBtn = makeDockBtn('mobile-tool-area', ICONS.area, 'Area', () => {
    mobileSheetOpen = false;
    syncInspectorVisibility();
    callbacks.onSetTool?.('draw-zone');
  });
  mAreaBtn.dataset.prov = 'U1';
  mAreaBtn.dataset.provInline = 'true';
  mAreaBtn.dataset.provWhy = 'Disegna aree di distribuzione sul foglio.';
  const mRibbonBtn = makeDockBtn('mobile-tool-ribbon', ICONS.ribbon, 'Nastro', () => {
    mobileSheetOpen = false;
    syncInspectorVisibility();
    callbacks.onSetTool?.('draw-ribbon');
  });
  mRibbonBtn.dataset.prov = 'U2';
  mRibbonBtn.dataset.provInline = 'true';
  mRibbonBtn.dataset.provWhy = 'Disegna nastri continui su spina G0/G1/G2 ispirati alle tavole di Gio.';
  const mPropsBtn = makeDockBtn('mobile-tool-properties', ICONS.props, 'Proprietà', () => {
    if (mobileSheetOpen && (activeTab === 'properties' || activeTab === 'layers')) {
      mobileSheetOpen = false;
      syncInspectorVisibility();
    } else {
      setInspectorTab(activeTab === 'layers' ? 'layers' : 'properties', true);
    }
  });
  const mPropsAlertDot = document.createElement('span');
  mPropsAlertDot.className = 'comp-dock-alert-dot';
  mPropsAlertDot.hidden = true;
  mPropsBtn.appendChild(mPropsAlertDot);

  mobileDock.append(mSelectBtn, mObjectsBtn, mAreaBtn, mRibbonBtn, mPropsBtn);

  // Assemble studio workspace
  root.append(rail, stage, inspector, mobileDock);
  container.appendChild(root);

  // -------------------------------------------------------------------------
  // Build Proprietà Panel Sections (4 context-aware cards)
  // -------------------------------------------------------------------------

  // === 4A. Nothing Selected: Foglio & Dimensioni ===
  const sheetCard = document.createElement('div');
  sheetCard.className = 'comp-insp-card';
  const sheetHead = document.createElement('div');
  sheetHead.className = 'comp-insp-card-head';
  const sheetTitle = document.createElement('h3');
  sheetTitle.className = 'comp-insp-card-title';
  sheetTitle.textContent = 'Foglio & Dimensioni';
  const sheetDimBadge = document.createElement('span');
  sheetDimBadge.className = 'comp-insp-card-badge';
  sheetHead.append(sheetTitle, sheetDimBadge);

  const fmtGrid = document.createElement('div');
  fmtGrid.className = 'comp-format-grid';
  const fmtBtns = new Map<CanvasFormatId, HTMLButtonElement>();
  for (const f of FORMAT_OPTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-format-btn';
    b.textContent = f.short;
    b.title = f.label;
    b.dataset.testid = `insp-format-${f.id}`;
    b.addEventListener('click', () => {
      callbacks.onSpecChange(
        (prev) => {
          if (f.id === 'custom') {
            return { ...prev, sheet: { ...prev.sheet, format: 'custom' } };
          }
          const preset = CANVAS_FORMATS[f.id];
          if (f.id === 'a5' || f.id === 'a4' || f.id === 'a3') {
            const isLand = prev.sheet.widthMm > prev.sheet.heightMm;
            const nextW = isLand ? Math.max(preset.widthMm, preset.heightMm) : Math.min(preset.widthMm, preset.heightMm);
            const nextH = isLand ? Math.min(preset.widthMm, preset.heightMm) : Math.max(preset.widthMm, preset.heightMm);
            return { ...prev, sheet: { ...prev.sheet, format: f.id, widthMm: nextW, heightMm: nextH } };
          }
          return { ...prev, sheet: { ...prev.sheet, format: f.id, widthMm: preset.widthMm, heightMm: preset.heightMm } };
        },
        { historyLabel: `Formato ${f.short}` },
      );
      window.setTimeout(() => canvas.fitToBounds(), 20);
    });
    fmtBtns.set(f.id, b);
    fmtGrid.appendChild(b);
  }

  const dimsRow = document.createElement('div');
  dimsRow.className = 'comp-dims-row';
  const sheetWInput = document.createElement('input');
  sheetWInput.type = 'number';
  sheetWInput.className = 'comp-input';
  sheetWInput.min = '40';
  sheetWInput.max = '1200';
  sheetWInput.step = '1';
  sheetWInput.dataset.testid = 'insp-sheet-w';
  const sheetHInput = document.createElement('input');
  sheetHInput.type = 'number';
  sheetHInput.className = 'comp-input';
  sheetHInput.min = '40';
  sheetHInput.max = '1200';
  sheetHInput.step = '1';
  sheetHInput.dataset.testid = 'insp-sheet-h';

  const commitCustomDims = () => {
    const w = clamp(Number(sheetWInput.value) || ctx.spec.sheet.widthMm, 40, 1200);
    const h = clamp(Number(sheetHInput.value) || ctx.spec.sheet.heightMm, 40, 1200);
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        sheet: { ...prev.sheet, format: 'custom', widthMm: w, heightMm: h },
      }),
      { historyLabel: 'Dimensioni foglio', coalesceKey: 'sheet-dims' },
    );
    window.setTimeout(() => canvas.fitToBounds(), 20);
  };
  sheetWInput.addEventListener('change', commitCustomDims);
  sheetHInput.addEventListener('change', commitCustomDims);
  dimsRow.append(makeLabeledField('Larghezza (mm)', sheetWInput), makeLabeledField('Altezza (mm)', sheetHInput));

  const orientSeg = document.createElement('div');
  orientSeg.className = 'comp-seg-group';
  orientSeg.style.width = '100%';
  const orientPortBtn = document.createElement('button');
  orientPortBtn.type = 'button';
  orientPortBtn.className = 'comp-seg-btn';
  orientPortBtn.style.flex = '1';
  orientPortBtn.textContent = 'Verticale';
  orientPortBtn.dataset.testid = 'insp-orient-portrait';
  orientPortBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, sheet: orientSheetSpec(prev.sheet, 'portrait') }),
      { historyLabel: 'Orientamento verticale' },
    );
    window.setTimeout(() => canvas.fitToBounds(), 20);
  });
  const orientLandBtn = document.createElement('button');
  orientLandBtn.type = 'button';
  orientLandBtn.className = 'comp-seg-btn';
  orientLandBtn.style.flex = '1';
  orientLandBtn.textContent = 'Orizzontale';
  orientLandBtn.dataset.testid = 'insp-orient-landscape';
  orientLandBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, sheet: orientSheetSpec(prev.sheet, 'landscape') }),
      { historyLabel: 'Orientamento orizzontale' },
    );
    window.setTimeout(() => canvas.fitToBounds(), 20);
  });
  orientSeg.append(orientPortBtn, orientLandBtn);

  const marginSlider = makeSliderField('Margine', 0, 50, 1, 'mm', 'insp-sheet-margin', (v) => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, sheet: { ...prev.sheet, marginMm: v } }),
      { historyLabel: 'Margine foglio', coalesceKey: 'sheet-margin' },
    );
  });
  const budgetSlider = makeSliderField('Budget sovrapposizioni rigide', 0, 6, 1, '', 'insp-solver-budget', (v) => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, solver: { ...prev.solver, maxAllowedRigidOverlaps: v } }),
      { historyLabel: 'Budget sovrapposizioni', coalesceKey: 'solver-budget' },
    );
  });
  const elasticitySlider = makeSliderField('Elasticità steli', 0, 1, 0.05, '', 'insp-solver-elasticity', (v) => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, solver: { ...prev.solver, stemElasticity: v } }),
      { historyLabel: 'Elasticità steli', coalesceKey: 'solver-elasticity' },
    );
  });

  const seedRow = document.createElement('div');
  seedRow.className = 'comp-field-inline';
  const seedValInput = document.createElement('input');
  seedValInput.type = 'text';
  seedValInput.className = 'comp-input';
  seedValInput.dataset.testid = 'insp-seed-input';
  seedValInput.addEventListener('change', () => {
    const val = seedValInput.value.trim();
    if (!val) return;
    callbacks.onSpecChange((prev) => ({ ...prev, seed: val }), { historyLabel: 'Cambia seme' });
  });
  const rollSeedBtn = document.createElement('button');
  rollSeedBtn.type = 'button';
  rollSeedBtn.className = 'comp-btn';
  rollSeedBtn.dataset.testid = 'btn-roll-seed';
  rollSeedBtn.textContent = 'Nuovo seme';
  rollSeedBtn.addEventListener('click', () => callbacks.onRollSeed());
  seedRow.append(seedValInput, rollSeedBtn);

  const clearSheetBtn = document.createElement('button');
  clearSheetBtn.type = 'button';
  clearSheetBtn.className = 'comp-btn is-danger';
  clearSheetBtn.dataset.testid = 'btn-clear-sheet';
  clearSheetBtn.textContent = 'Svuota foglio';
  clearSheetBtn.addEventListener('click', () => {
    starterDismissed = false;
    callbacks.onNewBlankSheet?.({ ...ctx.spec.sheet });
  });

  sheetCard.append(
    sheetHead,
    fmtGrid,
    dimsRow,
    orientSeg,
    marginSlider.row,
    budgetSlider.row,
    elasticitySlider.row,
    makeLabeledField('Seme', seedRow),
    clearSheetBtn,
  );

  // === 4B. Single Object / Instance Selected ===
  const instCard = document.createElement('div');
  instCard.className = 'comp-insp-card';
  instCard.hidden = true;
  const instHead = document.createElement('div');
  instHead.className = 'comp-insp-card-head';
  const instTitle = document.createElement('h3');
  instTitle.className = 'comp-insp-card-title';
  instTitle.textContent = 'Oggetto';
  const instIdBadge = document.createElement('span');
  instIdBadge.className = 'comp-insp-card-badge';
  instHead.append(instTitle, instIdBadge);

  const instTypeSel = createSelect<ArchetypeId>('pill-instance-archetype', 'Tipologia oggetto', []);
  instTypeSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    const archetypeId = instTypeSel.value as ArchetypeId;
    callbacks.onSpecChange(
      (prev) => updateInstanceOverride(prev, targetId, (ov) => ({ ...ov, archetypeId })),
      { historyLabel: 'Cambia tipologia' },
    );
  });

  const rigGroup = document.createElement('div');
  rigGroup.className = 'comp-seg-group';
  rigGroup.style.width = '100%';
  rigGroup.dataset.testid = 'pill-instance-rigidity';
  const rigBtns = new Map<RigidityLevel, HTMLButtonElement>();
  for (const opt of RIGIDITY_OPTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-seg-btn';
    b.style.flex = '1';
    b.textContent = opt.label;
    b.dataset.testid = `pill-rigidity-${opt.value}`;
    b.addEventListener('click', () => {
      if (ctx.selection.kind !== 'instance') return;
      const targetId = ctx.selection.instanceId;
      callbacks.onSpecChange(
        (prev) =>
          updateInstanceOverride(prev, targetId, (ov) => ({
            ...ov,
            bodyRigidity: {
              ...ov.bodyRigidity,
              rigidity: opt.value,
              flexibility: opt.flexibility,
            },
          })),
        { historyLabel: 'Rigidità oggetto' },
      );
    });
    rigBtns.set(opt.value, b);
    rigGroup.appendChild(b);
  }

  const instBoundsSel = createSelect<BoundsKind>('pill-instance-bounds', 'Bounding Box', BOUNDS_OPTIONS);
  instBoundsSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    const boundsKind = instBoundsSel.value as BoundsKind;
    callbacks.onSpecChange(
      (prev) =>
        updateInstanceOverride(prev, targetId, (ov) => ({
          ...ov,
          bodyRigidity: { ...ov.bodyRigidity, boundsKind },
        })),
      { historyLabel: 'Bounding Box' },
    );
  });

  const instOverlapSel = createSelect<'0' | '1' | '2' | 'inf'>(
    'pill-instance-overlaps',
    'Regola sovrapposizione',
    OVERLAP_INST_OPTIONS,
  );
  instOverlapSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    const val = instOverlapSel.value as '0' | '1' | '2' | 'inf';
    callbacks.onSpecChange(
      (prev) => {
        const nextSpec = updateInstanceOverride(prev, targetId, (ov) => {
          if (val === '0') {
            return { ...ov, bodyRigidity: { ...ov.bodyRigidity, overlapRule: 'forbid', maxOverlaps: 0 } };
          }
          if (val === 'inf') {
            return { ...ov, bodyRigidity: { ...ov.bodyRigidity, overlapRule: 'allow', maxOverlaps: 99 } };
          }
          return {
            ...ov,
            bodyRigidity: { ...ov.bodyRigidity, overlapRule: 'limit', maxOverlaps: Number(val) },
          };
        });
        if ((val === '1' || val === '2') && nextSpec.solver.maxAllowedRigidOverlaps < Number(val)) {
          return { ...nextSpec, solver: { ...nextSpec.solver, maxAllowedRigidOverlaps: Number(val) } };
        }
        return nextSpec;
      },
      { historyLabel: 'Regola sovrapposizione' },
    );
  });

  const instScaleSlider = makeSliderField('Scala', 0.35, 2.5, 0.05, '×', 'insp-inst-scale', (v) => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    callbacks.onSpecChange(
      (prev) => updateInstanceOverride(prev, targetId, (ov) => ({ ...ov, scale: v })),
      { historyLabel: 'Scala oggetto', coalesceKey: `inst-scale-${targetId}` },
    );
  });

  const instRotSlider = makeSliderField('Rotazione', -180, 180, 1, '°', 'insp-inst-rot', (v) => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    callbacks.onSpecChange(
      (prev) => updateInstanceOverride(prev, targetId, (ov) => ({ ...ov, rotationDeg: v })),
      { historyLabel: 'Rotazione oggetto', coalesceKey: `inst-rot-${targetId}` },
    );
  });

  const instActionsRow = document.createElement('div');
  instActionsRow.className = 'comp-action-row';
  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.className = 'comp-btn';
  lockBtn.dataset.testid = 'pill-instance-lock';
  lockBtn.textContent = 'Blocca (Pin)';
  lockBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    callbacks.onToggleInstanceLock(ctx.selection.instanceId);
  });

  const resetInstBtn = document.createElement('button');
  resetInstBtn.type = 'button';
  resetInstBtn.className = 'comp-btn';
  resetInstBtn.dataset.testid = 'pill-instance-reset';
  resetInstBtn.textContent = 'Reset pos.';
  resetInstBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    callbacks.onResetInstanceOverride(ctx.selection.instanceId);
  });

  const deleteInstBtn = document.createElement('button');
  deleteInstBtn.type = 'button';
  deleteInstBtn.className = 'comp-btn is-danger';
  deleteInstBtn.dataset.testid = 'insp-inst-delete';
  deleteInstBtn.textContent = 'Elimina';
  deleteInstBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    const targetInstId = ctx.selection.instanceId;
    const elem = ctx.solved.elements.find((e) => e.instanceId === targetInstId);
    if (!elem) return;
    const zone = ctx.spec.zones.find((z) => z.id === elem.zoneId);
    if (zone && (zone.isSingleObject || zone.count <= 1)) {
      if (callbacks.onDeleteZone) {
        callbacks.onDeleteZone(zone.id);
      } else {
        callbacks.onSpecChange(
          (prev) => ({ ...prev, zones: prev.zones.filter((z) => z.id !== zone.id) }),
          { historyLabel: 'Elimina oggetto' },
        );
        callbacks.onSelect({ kind: 'none' });
      }
    } else if (zone) {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          zones: prev.zones.map((z) => (z.id === zone.id ? { ...z, count: Math.max(0, z.count - 1) } : z)),
        }),
        { historyLabel: 'Riduci elemento' },
      );
      callbacks.onSelect({ kind: 'none' });
    }
  });

  instActionsRow.append(lockBtn, resetInstBtn, deleteInstBtn);

  const editRulesLink = document.createElement('button');
  editRulesLink.type = 'button';
  editRulesLink.className = 'comp-pill-link';
  editRulesLink.dataset.testid = 'pill-instance-edit-rules';
  editRulesLink.textContent = 'Modifica regole →';
  editRulesLink.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    callbacks.onSwitchVersion('rules', { accordion: 4, instanceId: ctx.selection.instanceId });
  });

  instCard.append(
    instHead,
    makeLabeledField('Archetipo', instTypeSel),
    makeLabeledField('Rigidità', rigGroup),
    makeLabeledField('Bounding Box', instBoundsSel),
    makeLabeledField('Sovrapposizione', instOverlapSel),
    instScaleSlider.row,
    instRotSlider.row,
    instActionsRow,
    editRulesLink,
  );

  // === 4C. Zone Selected (non-pure-ribbon) ===
  const zoneCard = document.createElement('div');
  zoneCard.className = 'comp-insp-card';
  zoneCard.hidden = true;
  const zoneHead = document.createElement('div');
  zoneHead.className = 'comp-insp-card-head';
  const zoneHeading = document.createElement('h3');
  zoneHeading.className = 'comp-insp-card-title';
  zoneHeading.textContent = 'Area di Partenza';
  const zoneIdBadge = document.createElement('span');
  zoneIdBadge.className = 'comp-insp-card-badge';
  zoneHead.append(zoneHeading, zoneIdBadge);

  const zoneLabelInput = document.createElement('input');
  zoneLabelInput.type = 'text';
  zoneLabelInput.className = 'comp-input is-text';
  zoneLabelInput.dataset.testid = 'insp-zone-label';
  zoneLabelInput.addEventListener('change', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === targetId ? { ...z, label: zoneLabelInput.value } : z)),
      }),
      { historyLabel: 'Rinomina area' },
    );
  });

  const zoneShapeSel = createSelect<SpawnZoneShape>('pill-zone-shape', 'Forma area', ZONE_SHAPE_OPTIONS);
  zoneShapeSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    const nextShape = zoneShapeSel.value as SpawnZoneShape;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === targetId ? patchZoneShape(z, nextShape) : z)),
      }),
      { historyLabel: 'Cambia forma area' },
    );
  });

  const zoneDistSel = createSelect<SpawnDistributionLaw>(
    'pill-zone-distribution',
    'Distribuzione',
    ZONE_DIST_OPTIONS,
  );
  zoneDistSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    const nextDist = zoneDistSel.value as SpawnDistributionLaw;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === targetId ? { ...z, distribution: nextDist } : z)),
      }),
      { historyLabel: 'Cambia distribuzione' },
    );
  });

  const countRow = document.createElement('div');
  countRow.className = 'comp-field-inline';
  const countLbl = document.createElement('span');
  countLbl.className = 'comp-field-label';
  countLbl.textContent = 'Numero elementi';
  const countStepper = document.createElement('div');
  countStepper.className = 'comp-stepper';
  const countDecBtn = document.createElement('button');
  countDecBtn.type = 'button';
  countDecBtn.textContent = '−';
  countDecBtn.dataset.testid = 'pill-zone-count-dec';
  countDecBtn.setAttribute('aria-label', 'Riduci conteggio');
  const countValEl = document.createElement('span');
  countValEl.className = 'comp-stepper-val';
  countValEl.dataset.testid = 'pill-zone-count-val';
  countValEl.textContent = '0';
  const countIncBtn = document.createElement('button');
  countIncBtn.type = 'button';
  countIncBtn.textContent = '+';
  countIncBtn.dataset.testid = 'pill-zone-count-inc';
  countIncBtn.setAttribute('aria-label', 'Aumenta conteggio');
  countStepper.append(countDecBtn, countValEl, countIncBtn);
  countRow.append(countLbl, countStepper);

  const stepZoneCount = (delta: number) => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) =>
          z.id === targetId ? { ...z, count: clamp(z.count + delta, 0, 80) } : z,
        ),
      }),
      { historyLabel: 'Numero elementi', coalesceKey: `zone-count-${targetId}` },
    );
  };
  countDecBtn.addEventListener('click', () => stepZoneCount(-1));
  countIncBtn.addEventListener('click', () => stepZoneCount(1));

  const zoneReachSlider = makeSliderField('Lunghezza stelo', 0, 180, 2, 'mm', 'insp-zone-reach', (v) => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === targetId ? { ...z, reachMm: v } : z)),
      }),
      { historyLabel: 'Lunghezza stelo area', coalesceKey: `zone-reach-${targetId}` },
    );
  });

  const zoneSpacingSlider = makeSliderField('Spaziatura min.', 2, 60, 1, 'mm', 'insp-zone-spacing', (v) => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === targetId ? { ...z, minSpacingMm: v } : z)),
      }),
      { historyLabel: 'Spaziatura area', coalesceKey: `zone-spacing-${targetId}` },
    );
  });

  const zoneMixSel = createSelect<string>('insp-zone-typemix', 'Tipo elementi area', []);
  zoneMixSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    const val = zoneMixSel.value;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => {
          if (z.id !== targetId) return z;
          if (val === '__scene__') return { ...z, assignedArchetypes: undefined };
          return { ...z, assignedArchetypes: [{ archetypeId: val as ArchetypeId, weight: 1 }] };
        }),
      }),
      { historyLabel: 'Tipologia area' },
    );
  });

  const groundToggleLbl = document.createElement('label');
  groundToggleLbl.className = 'comp-check-row';
  const groundToggleCb = document.createElement('input');
  groundToggleCb.type = 'checkbox';
  groundToggleCb.dataset.testid = 'pill-zone-ground';
  groundToggleCb.addEventListener('change', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => {
          if (z.id !== targetId) return z;
          const cur = z.groundRibbon;
          return {
            ...z,
            groundRibbon: {
              style: cur?.style && cur.style !== 'none' ? cur.style : 'scribble-soil',
              amplitudeMm: cur?.amplitudeMm ?? 6,
              density: cur?.density ?? 1.1,
              ...cur,
              enabled: groundToggleCb.checked,
            },
          };
        }),
      }),
      { historyLabel: 'Terreno continuo' },
    );
  });
  const groundToggleSpan = document.createElement('span');
  groundToggleSpan.textContent = 'Terreno / Nastro continuo';
  groundToggleLbl.append(groundToggleCb, groundToggleSpan);

  const zoneBtnsRow = document.createElement('div');
  zoneBtnsRow.className = 'comp-action-row';
  const dupZoneBtn = document.createElement('button');
  dupZoneBtn.type = 'button';
  dupZoneBtn.className = 'comp-btn';
  dupZoneBtn.dataset.testid = 'pill-zone-duplicate';
  dupZoneBtn.textContent = 'Duplica';
  dupZoneBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetZoneId = ctx.selection.zoneId;
    const src = ctx.spec.zones.find((z) => z.id === targetZoneId);
    if (!src) return;
    const clone = cloneZoneWithNewId(src, new Set(ctx.spec.zones.map((z) => z.id)));
    callbacks.onSpecChange((prev) => ({ ...prev, zones: [...prev.zones, clone] }), {
      historyLabel: 'Duplica area',
    });
    callbacks.onSelect({ kind: 'zone', zoneId: clone.id });
  });

  const delZoneBtn = document.createElement('button');
  delZoneBtn.type = 'button';
  delZoneBtn.className = 'comp-btn is-danger';
  delZoneBtn.dataset.testid = 'pill-zone-delete';
  delZoneBtn.textContent = 'Elimina';
  delZoneBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    if (callbacks.onDeleteZone) {
      callbacks.onDeleteZone(targetId);
    } else {
      callbacks.onSpecChange(
        (prev) => ({ ...prev, zones: prev.zones.filter((z) => z.id !== targetId) }),
        { historyLabel: 'Elimina area' },
      );
      callbacks.onSelect({ kind: 'none' });
    }
  });
  zoneBtnsRow.append(dupZoneBtn, delZoneBtn);

  zoneCard.append(
    zoneHead,
    makeLabeledField('Etichetta', zoneLabelInput),
    makeLabeledField('Forma', zoneShapeSel),
    makeLabeledField('Distribuzione', zoneDistSel),
    countRow,
    zoneReachSlider.row,
    zoneSpacingSlider.row,
    makeLabeledField('Mix tipologie', zoneMixSel),
    groundToggleLbl,
    zoneBtnsRow,
  );

  // === 4D. Ribbon Spine Card (used for pure ribbons, zones with groundRibbon, or ribbon instances) ===
  const ribbonCard = document.createElement('div');
  ribbonCard.className = 'comp-insp-card';
  ribbonCard.hidden = true;
  const ribHead = document.createElement('div');
  ribHead.className = 'comp-insp-card-head';
  const ribTitle = document.createElement('h3');
  ribTitle.className = 'comp-insp-card-title';
  ribTitle.textContent = 'Spina del Nastro';
  const ribBadge = document.createElement('span');
  ribBadge.className = 'comp-insp-card-badge';
  ribHead.append(ribTitle, ribBadge);

  const getActiveRibbonOwner = (): {
    ownerKind: 'zone' | 'instance';
    ownerId: string;
    zone?: SpawnZone;
    elem?: SolvedElementInstance;
    ribbonSpine?: SolvedRibbonSpine;
  } | null => {
    if (ctx.selection.kind === 'zone') {
      const selZoneId = ctx.selection.zoneId;
      const z = ctx.spec.zones.find((item) => item.id === selZoneId);
      const sz = ctx.solved.zones.find((item) => item.zoneId === selZoneId);
      if (z && (isPureRibbonZone(z) || z.groundRibbon?.enabled || sz?.ribbonSpine)) {
        return { ownerKind: 'zone', ownerId: z.id, zone: z, ribbonSpine: sz?.ribbonSpine };
      }
    } else if (ctx.selection.kind === 'instance') {
      const selInstId = ctx.selection.instanceId;
      const elem = ctx.solved.elements.find((e) => e.instanceId === selInstId);
      if (elem?.ribbonSpine) {
        return { ownerKind: 'instance', ownerId: elem.instanceId, elem, ribbonSpine: elem.ribbonSpine };
      }
    }
    return null;
  };

  const getOwnerSpineNormPts = (owner: NonNullable<ReturnType<typeof getActiveRibbonOwner>>): Vec2[] => {
    if (owner.ownerKind === 'zone' && owner.zone?.groundRibbon?.spineControlPoints?.length && owner.zone.groundRibbon.spineControlPoints.length >= 2) {
      return owner.zone.groundRibbon.spineControlPoints.map((p) => ({ ...p }));
    }
    if (owner.ownerKind === 'instance') {
      const ov = ctx.spec.manualOverrides[owner.ownerId];
      if (ov?.spineControlPoints && ov.spineControlPoints.length >= 2) {
        return ov.spineControlPoints.map((p) => ({ ...p }));
      }
    }
    if (owner.ribbonSpine && owner.ribbonSpine.controlPointsMm.length >= 2) {
      return owner.ribbonSpine.controlPointsMm.map((p) => {
        const n = worldMmToZoneNorm(p, ctx.spec.sheet);
        return { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) };
      });
    }
    return [
      { x: 0.16, y: 0.5 },
      { x: 0.5, y: 0.54 },
      { x: 0.84, y: 0.5 },
    ];
  };

  const patchOwnerRibbon = (
    label: string,
    coalesceKey: string | undefined,
    patchZone: (gr: NonNullable<SpawnZone['groundRibbon']>, z: SpawnZone) => SpawnZone,
    patchInst: (ov: ElementManualOverride) => ElementManualOverride,
  ) => {
    const owner = getActiveRibbonOwner();
    if (!owner) return;
    if (owner.ownerKind === 'zone') {
      const id = owner.ownerId;
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          zones: prev.zones.map((z) => {
            if (z.id !== id) return z;
            const cur = z.groundRibbon ?? {
              enabled: true,
              style: 'open-loops',
              amplitudeMm: 12,
              density: 1.0,
            };
            return patchZone(cur, z);
          }),
        }),
        { historyLabel: label, coalesceKey },
      );
    } else {
      const id = owner.ownerId;
      callbacks.onSpecChange(
        (prev) => updateInstanceOverride(prev, id, patchInst),
        { historyLabel: label, coalesceKey },
      );
    }
  };

  const ribStyleSel = createSelect<RibbonFoldStyle>(
    'insp-ribbon-style',
    'Stile pieghe nastro',
    FOLD_STYLE_OPTIONS,
  );
  ribStyleSel.addEventListener('change', () => {
    const style = ribStyleSel.value as RibbonFoldStyle;
    patchOwnerRibbon(
      'Stile nastro',
      undefined,
      (gr, z) => ({
        ...z,
        groundRibbon: { ...gr, enabled: true, style, ribbonFoldStyle: style },
      }),
      (ov) => ({ ...ov, ribbonFoldStyle: style }),
    );
  });

  const ribContSeg = document.createElement('div');
  ribContSeg.className = 'comp-seg-group';
  ribContSeg.style.width = '100%';
  const ribContBtns = new Map<Continuity, HTMLButtonElement>();
  for (const c of CONTINUITY_OPTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-seg-btn';
    b.style.flex = '1';
    b.textContent = c.label;
    b.dataset.testid = `insp-ribbon-cont-${c.value}`;
    b.addEventListener('click', () => {
      patchOwnerRibbon(
        `Continuità ${c.label}`,
        undefined,
        (gr, z) => ({ ...z, groundRibbon: { ...gr, spineContinuity: c.value } }),
        (ov) => ({ ...ov, spineContinuity: c.value }),
      );
    });
    ribContBtns.set(c.value, b);
    ribContSeg.appendChild(b);
  }

  const ribAmpSlider = makeSliderField('Ampiezza', 1.5, 56, 0.5, 'mm', 'insp-ribbon-amp', (v) => {
    const owner = getActiveRibbonOwner();
    patchOwnerRibbon(
      'Ampiezza nastro',
      owner ? `rib-amp-${owner.ownerId}` : undefined,
      (gr, z) => ({ ...z, groundRibbon: { ...gr, amplitudeMm: v } }),
      (ov) => ov,
    );
  });
  const ribDensitySlider = makeSliderField('Densità', 0.3, 2.0, 0.05, '', 'insp-ribbon-density', (v) => {
    const owner = getActiveRibbonOwner();
    patchOwnerRibbon(
      'Densità nastro',
      owner ? `rib-den-${owner.ownerId}` : undefined,
      (gr, z) => ({ ...z, groundRibbon: { ...gr, density: v } }),
      (ov) => ov,
    );
  });
  const ribThickSlider = makeSliderField('Spessore', 0.25, 3.0, 0.05, '×', 'insp-ribbon-thick', (v) => {
    const owner = getActiveRibbonOwner();
    patchOwnerRibbon(
      'Spessore nastro',
      owner ? `rib-thk-${owner.ownerId}` : undefined,
      (gr, z) => ({ ...z, groundRibbon: { ...gr, ribbonThicknessScale: v } }),
      (ov) => ({ ...ov, ribbonThicknessScale: v }),
    );
  });
  const ribDampSlider = makeSliderField('Smorzamento pieghe', 0, 1, 0.05, '', 'insp-ribbon-damp', (v) => {
    const owner = getActiveRibbonOwner();
    patchOwnerRibbon(
      'Smorzamento pieghe',
      owner ? `rib-dmp-${owner.ownerId}` : undefined,
      (gr, z) => ({ ...z, groundRibbon: { ...gr, foldDamping: v } }),
      (ov) => ov,
    );
  });

  const ribGuideLbl = document.createElement('label');
  ribGuideLbl.className = 'comp-check-row';
  const ribGuideCb = document.createElement('input');
  ribGuideCb.type = 'checkbox';
  ribGuideCb.dataset.testid = 'insp-ribbon-show-guide';
  ribGuideCb.addEventListener('change', () => {
    patchOwnerRibbon(
      'Mostra guida spina',
      undefined,
      (gr, z) => ({ ...z, groundRibbon: { ...gr, showSpineGuide: ribGuideCb.checked } }),
      (ov) => ({ ...ov, showSpineGuide: ribGuideCb.checked }),
    );
  });
  const ribGuideSpan = document.createElement('span');
  ribGuideSpan.textContent = 'Mostra guida spina';
  ribGuideLbl.append(ribGuideCb, ribGuideSpan);

  const ribBtnsGrid = document.createElement('div');
  ribBtnsGrid.className = 'comp-action-row';

  const ribAddMidBtn = document.createElement('button');
  ribAddMidBtn.type = 'button';
  ribAddMidBtn.className = 'comp-btn';
  ribAddMidBtn.dataset.testid = 'btn-ribbon-add-mid';
  ribAddMidBtn.textContent = '+ Punto al centro';
  ribAddMidBtn.addEventListener('click', () => {
    const owner = getActiveRibbonOwner();
    if (!owner) return;
    const pts = getOwnerSpineNormPts(owner);
    const midIdx = Math.max(0, Math.floor(pts.length / 2) - 1);
    const a = pts[midIdx];
    const b = pts[Math.min(pts.length - 1, midIdx + 1)];
    const mid: Vec2 = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    const nextPts = [...pts.slice(0, midIdx + 1), mid, ...pts.slice(midIdx + 1)];
    patchOwnerRibbon(
      'Aggiungi punto spina',
      undefined,
      (gr, z) => ({ ...z, groundRibbon: { ...gr, spineControlPoints: nextPts, showSpineGuide: true } }),
      (ov) => ({ ...ov, spineControlPoints: nextPts, showSpineGuide: true }),
    );
  });

  const ribRevBtn = document.createElement('button');
  ribRevBtn.type = 'button';
  ribRevBtn.className = 'comp-btn';
  ribRevBtn.dataset.testid = 'btn-ribbon-reverse';
  ribRevBtn.textContent = 'Inverti spina';
  ribRevBtn.addEventListener('click', () => {
    const owner = getActiveRibbonOwner();
    if (!owner) return;
    const nextPts = getOwnerSpineNormPts(owner).reverse();
    patchOwnerRibbon(
      'Inverti spina',
      undefined,
      (gr, z) => ({
        ...z,
        origin: { ...nextPts[0] },
        end: { ...nextPts[nextPts.length - 1] },
        groundRibbon: { ...gr, spineControlPoints: nextPts },
      }),
      (ov) => ({ ...ov, spineControlPoints: nextPts }),
    );
  });

  const ribPopBtn = document.createElement('button');
  ribPopBtn.type = 'button';
  ribPopBtn.className = 'comp-btn';
  ribPopBtn.dataset.testid = 'btn-ribbon-pop-pt';
  ribPopBtn.textContent = 'Rimuovi ultimo punto';
  ribPopBtn.addEventListener('click', () => {
    const owner = getActiveRibbonOwner();
    if (!owner) return;
    const pts = getOwnerSpineNormPts(owner);
    if (pts.length <= 2) return;
    const nextPts = pts.slice(0, -1);
    patchOwnerRibbon(
      'Rimuovi punto spina',
      undefined,
      (gr, z) => ({
        ...z,
        end: { ...nextPts[nextPts.length - 1] },
        groundRibbon: { ...gr, spineControlPoints: nextPts },
      }),
      (ov) => ({ ...ov, spineControlPoints: nextPts }),
    );
  });

  const ribDelBtn = document.createElement('button');
  ribDelBtn.type = 'button';
  ribDelBtn.className = 'comp-btn is-danger';
  ribDelBtn.dataset.testid = 'btn-ribbon-delete';
  ribDelBtn.textContent = 'Elimina nastro';
  ribDelBtn.addEventListener('click', () => {
    const owner = getActiveRibbonOwner();
    if (!owner) return;
    if (owner.ownerKind === 'zone' && owner.zone) {
      if (isPureRibbonZone(owner.zone)) {
        if (callbacks.onDeleteZone) callbacks.onDeleteZone(owner.ownerId);
        else {
          callbacks.onSpecChange(
            (prev) => ({ ...prev, zones: prev.zones.filter((z) => z.id !== owner.ownerId) }),
            { historyLabel: 'Elimina nastro' },
          );
          callbacks.onSelect({ kind: 'none' });
        }
      } else {
        patchOwnerRibbon(
          'Disattiva nastro',
          undefined,
          (gr, z) => ({ ...z, groundRibbon: { ...gr, enabled: false } }),
          (ov) => ov,
        );
      }
    } else if (owner.ownerKind === 'instance') {
      callbacks.onSpecChange(
        (prev) =>
          updateInstanceOverride(prev, owner.ownerId, (ov) => ({
            ...ov,
            spineControlPoints: undefined,
          })),
        { historyLabel: 'Rimuovi spina personalizzata' },
      );
    }
  });

  ribBtnsGrid.append(ribAddMidBtn, ribRevBtn, ribPopBtn, ribDelBtn);

  ribbonCard.append(
    ribHead,
    makeLabeledField('Stile pieghe', ribStyleSel),
    makeLabeledField('Continuità spina', ribContSeg),
    ribAmpSlider.row,
    ribDensitySlider.row,
    ribThickSlider.row,
    ribDampSlider.row,
    ribGuideLbl,
    ribBtnsGrid,
  );

  panelProps.append(sheetCard, instCard, zoneCard, ribbonCard);

  // -------------------------------------------------------------------------
  // Build Oggetti Panel (Library + Inline Object Creator)
  // -------------------------------------------------------------------------
  const objHeaderRow = document.createElement('div');
  objHeaderRow.className = 'comp-insp-card-head';
  const objTitle = document.createElement('h3');
  objTitle.className = 'comp-insp-card-title';
  objTitle.textContent = 'Libreria Oggetti';
  const newCustomObjBtn = document.createElement('button');
  newCustomObjBtn.type = 'button';
  newCustomObjBtn.className = 'comp-btn is-primary';
  newCustomObjBtn.dataset.testid = 'btn-new-custom-object';
  newCustomObjBtn.textContent = '+ Crea nuovo oggetto';
  newCustomObjBtn.addEventListener('click', () => {
    const existingCount = (ctx.spec.customObjects ?? []).length;
    const base = createDefaultCustomObjectDef('rosetta', existingCount);
    base.id = `custom-obj-${Date.now().toString(36)}-${existingCount + 1}`;
    base.name = `Oggetto ${existingCount + 1}`;
    base.shortLabel = base.name;
    creatorDraft = base;
    creatorOpen = true;
    syncCreatorForm();
    inspBody.scrollTop = 0;
  });
  objHeaderRow.append(objTitle, newCustomObjBtn);

  // Inline Object Creator Card
  const creatorCard = document.createElement('div');
  creatorCard.className = 'comp-insp-card';
  creatorCard.dataset.testid = 'custom-object-creator';
  creatorCard.hidden = true;

  const creatorHead = document.createElement('div');
  creatorHead.className = 'comp-insp-card-head';
  const creatorTitle = document.createElement('h3');
  creatorTitle.className = 'comp-insp-card-title';
  creatorTitle.textContent = 'Crea / Modifica Oggetto';
  creatorHead.appendChild(creatorTitle);

  const creatorPreview = document.createElement('div');
  creatorPreview.className = 'comp-creator-preview';
  creatorPreview.dataset.testid = 'custom-obj-preview';

  const cNameInput = document.createElement('input');
  cNameInput.type = 'text';
  cNameInput.className = 'comp-input is-text';
  cNameInput.dataset.testid = 'custom-obj-name';
  cNameInput.placeholder = 'Nome oggetto (es. Fiore Prova)';
  cNameInput.addEventListener('input', () => {
    if (!creatorDraft) return;
    creatorDraft.name = cNameInput.value;
    creatorDraft.shortLabel = cNameInput.value.trim() || creatorDraft.shortLabel;
  });

  const cBodySel = createSelect<CustomObjectBodyKind>('custom-obj-body', 'Forma base', BODY_KIND_OPTIONS);
  cBodySel.addEventListener('change', () => {
    if (!creatorDraft) return;
    creatorDraft.baseBodyKind = cBodySel.value as CustomObjectBodyKind;
    renderCreatorPreview();
  });

  const cConnSel = createSelect<ElasticConnectorStyle | 'none'>(
    'custom-obj-connector',
    'Stelo elastico',
    CONNECTOR_OPTIONS,
  );
  cConnSel.addEventListener('change', () => {
    if (!creatorDraft) return;
    creatorDraft.connectorStyle = cConnSel.value as ElasticConnectorStyle | 'none';
    if (creatorDraft.connectorStyle === 'none') {
      creatorDraft.defaultReachMm = 0;
    } else if (creatorDraft.defaultReachMm < 12) {
      creatorDraft.defaultReachMm = 32;
    }
    cReachSlider.setValue(creatorDraft.defaultReachMm);
    renderCreatorPreview();
  });

  const cRigSel = createSelect<RigidityLevel>(
    'custom-obj-rigidity',
    'Rigidità',
    RIGIDITY_OPTIONS.map((r) => ({ value: r.value, label: r.label })),
  );
  cRigSel.addEventListener('change', () => {
    if (!creatorDraft) return;
    creatorDraft.rigidity = cRigSel.value as RigidityLevel;
  });

  const cBoundsSel = createSelect<BoundsKind>('custom-obj-bounds', 'Bounding Box', BOUNDS_OPTIONS);
  cBoundsSel.addEventListener('change', () => {
    if (!creatorDraft) return;
    creatorDraft.boundsKind = cBoundsSel.value as BoundsKind;
  });

  const cOverlapSel = createSelect<OverlapRule>(
    'custom-obj-overlap',
    'Sovrapposizione',
    OVERLAP_RULE_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
  );
  cOverlapSel.addEventListener('change', () => {
    if (!creatorDraft) return;
    const rule = cOverlapSel.value as OverlapRule;
    creatorDraft.overlapRule = rule;
    creatorDraft.maxOverlaps = rule === 'forbid' ? 0 : rule === 'limit' ? 1 : 99;
  });

  const cReachSlider = makeSliderField('Lunghezza stelo', 0, 160, 2, 'mm', 'custom-obj-reach', (v) => {
    if (!creatorDraft) return;
    creatorDraft.defaultReachMm = v;
    renderCreatorPreview();
  });
  const cLoopsSlider = makeSliderField('Anse', 1, 6, 1, '', 'custom-obj-loops', (v) => {
    if (!creatorDraft) return;
    creatorDraft.defaultLoopCount = v;
    renderCreatorPreview();
  });
  const cScaleSlider = makeSliderField('Scala', 0.35, 2.2, 0.05, '×', 'custom-obj-scale', (v) => {
    if (!creatorDraft) return;
    creatorDraft.scale = v;
    renderCreatorPreview();
  });
  const cLobesSlider = makeSliderField('Lobi / Rami', 2, 10, 1, '', 'custom-obj-lobes', (v) => {
    if (!creatorDraft) return;
    creatorDraft.lobeCount = v;
    renderCreatorPreview();
  });
  const cWhiskersSlider = makeSliderField('Baffi', 0, 16, 1, '', 'custom-obj-whiskers', (v) => {
    if (!creatorDraft) return;
    creatorDraft.whiskerCount = v;
    renderCreatorPreview();
  });
  const cWobbleSlider = makeSliderField('Irregolarità', 0, 1, 0.05, '', 'custom-obj-wobble', (v) => {
    if (!creatorDraft) return;
    creatorDraft.wobble = v;
    renderCreatorPreview();
  });

  const cDotLbl = document.createElement('label');
  cDotLbl.className = 'comp-check-row';
  const cDotCb = document.createElement('input');
  cDotCb.type = 'checkbox';
  cDotCb.dataset.testid = 'custom-obj-accent-dot';
  cDotCb.addEventListener('change', () => {
    if (!creatorDraft) return;
    creatorDraft.accentDot = cDotCb.checked;
    renderCreatorPreview();
  });
  const cDotSpan = document.createElement('span');
  cDotSpan.textContent = 'Puntino focale (inchiostro)';
  cDotLbl.append(cDotCb, cDotSpan);

  const cBtnsRow = document.createElement('div');
  cBtnsRow.className = 'comp-action-row';
  const cCancelBtn = document.createElement('button');
  cCancelBtn.type = 'button';
  cCancelBtn.className = 'comp-btn';
  cCancelBtn.textContent = 'Annulla';
  cCancelBtn.addEventListener('click', () => {
    creatorOpen = false;
    creatorDraft = null;
    syncCreatorForm();
  });
  const cSaveBtn = document.createElement('button');
  cSaveBtn.type = 'button';
  cSaveBtn.className = 'comp-btn is-primary';
  cSaveBtn.dataset.testid = 'btn-save-custom-object';
  cSaveBtn.textContent = 'Salva & Posiziona';
  cSaveBtn.addEventListener('click', () => {
    if (!creatorDraft) return;
    const cleanName = cNameInput.value.trim() || creatorDraft.name || 'Oggetto';
    const def: CustomObjectDefinition = {
      ...creatorDraft,
      name: cleanName,
      shortLabel: cleanName.slice(0, 18),
    };
    if (callbacks.onUpsertCustomObject) {
      callbacks.onUpsertCustomObject(def);
    } else {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          customObjects: [...(prev.customObjects ?? []).filter((x) => x.id !== def.id), def],
        }),
        { historyLabel: `Oggetto: ${def.name}` },
      );
    }
    callbacks.onSetActiveArchetype?.(def.id);
    callbacks.onSetTool?.('place-object');
    creatorOpen = false;
    creatorDraft = null;
    syncCreatorForm();
    mobileSheetOpen = false;
    syncInspectorVisibility();
  });
  cBtnsRow.append(cCancelBtn, cSaveBtn);

  const cRow1 = document.createElement('div');
  cRow1.className = 'comp-dims-row';
  cRow1.append(makeLabeledField('Forma base', cBodySel), makeLabeledField('Stelo', cConnSel));
  const cRow2 = document.createElement('div');
  cRow2.className = 'comp-dims-row';
  cRow2.append(makeLabeledField('Rigidità', cRigSel), makeLabeledField('Box', cBoundsSel));

  creatorCard.append(
    creatorHead,
    creatorPreview,
    makeLabeledField('Nome', cNameInput),
    cRow1,
    cRow2,
    makeLabeledField('Sovrapposizione', cOverlapSel),
    cReachSlider.row,
    cLoopsSlider.row,
    cScaleSlider.row,
    cLobesSlider.row,
    cWhiskersSlider.row,
    cWobbleSlider.row,
    cDotLbl,
    cBtnsRow,
  );

  const objGrid = document.createElement('div');
  objGrid.className = 'comp-obj-grid';
  objGrid.dataset.testid = 'object-library-grid';

  panelObjects.append(objHeaderRow, creatorCard, objGrid);

  function renderCreatorPreview(): void {
    if (!creatorDraft) return;
    try {
      const arch = buildCustomArchetype(creatorDraft);
      const previewSvg = renderArchetypeMiniSvg(arch, { width: 260, height: 120 });
      creatorPreview.replaceChildren(previewSvg);
    } catch {
      creatorPreview.replaceChildren();
    }
  }

  function syncCreatorForm(): void {
    const isOpen = creatorOpen && Boolean(creatorDraft);
    creatorCard.hidden = !isOpen;
    newCustomObjBtn.hidden = isOpen;
    syncEmptyStarterVisibility();
    if (!isOpen || !creatorDraft) return;
    cNameInput.value = creatorDraft.name;
    cBodySel.value = creatorDraft.baseBodyKind;
    cConnSel.value = creatorDraft.connectorStyle;
    cRigSel.value = creatorDraft.rigidity;
    cBoundsSel.value = creatorDraft.boundsKind;
    cOverlapSel.value = creatorDraft.overlapRule;
    cReachSlider.setValue(creatorDraft.defaultReachMm);
    cLoopsSlider.setValue(creatorDraft.defaultLoopCount);
    cScaleSlider.setValue(creatorDraft.scale);
    cLobesSlider.setValue(creatorDraft.lobeCount);
    cWhiskersSlider.setValue(creatorDraft.whiskerCount);
    cWobbleSlider.setValue(creatorDraft.wobble);
    cDotCb.checked = creatorDraft.accentDot;
    renderCreatorPreview();
  }

  function rebuildArchetypeSelects(): void {
    const allArchs = listElementArchetypes();
    const fill = (sel: HTMLSelectElement, includeSceneMix: boolean) => {
      const prevVal = sel.value;
      sel.replaceChildren();
      if (includeSceneMix) {
        const opt = document.createElement('option');
        opt.value = '__scene__';
        opt.textContent = 'Usa mix scena';
        sel.appendChild(opt);
      }
      for (const a of allArchs) {
        const opt = document.createElement('option');
        opt.value = a.id;
        opt.textContent = a.shortLabel || a.label;
        sel.appendChild(opt);
      }
      if ([...sel.options].some((o) => o.value === prevVal)) {
        sel.value = prevVal;
      }
    };
    fill(instTypeSel, false);
    fill(zoneMixSel, true);
  }

  function rebuildObjectLibrary(): void {
    const customList = ctx.spec.customObjects ?? [];
    const customById = new Map(customList.map((d) => [d.id, d]));
    const allArchs = listElementArchetypes();
    const activeId = ctx.activeArchetypeId ?? ctx.spec.typeMix.singleArchetypeId ?? 'rosetta-stelo';

    objGrid.replaceChildren();
    // Show custom objects first so newly created objects shine at the top
    const ordered = [
      ...allArchs.filter((a) => customById.has(a.id)),
      ...allArchs.filter((a) => !customById.has(a.id)),
    ];

    for (const arch of ordered) {
      const customDef = customById.get(arch.id);
      const card = document.createElement('div');
      card.className = 'comp-obj-card';
      card.classList.toggle('is-active', arch.id === activeId);
      card.setAttribute('role', 'button');
      card.tabIndex = 0;
      card.dataset.testid = `object-card-${arch.id}`;

      const activate = () => {
        callbacks.onSetActiveArchetype?.(arch.id);
        callbacks.onSetTool?.('place-object');
        mobileSheetOpen = false;
        syncInspectorVisibility();
      };
      card.addEventListener('click', (ev) => {
        if ((ev.target as Element)?.closest('button')) return;
        activate();
      });
      card.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activate();
        }
      });

      const thumb = document.createElement('div');
      thumb.className = 'comp-obj-thumb';
      thumb.appendChild(renderArchetypeMiniSvg(arch, { width: 120, height: 60 }));

      const nameEl = document.createElement('div');
      nameEl.className = 'comp-obj-name';
      nameEl.textContent = customDef?.name ?? (arch.shortLabel || arch.label);

      const meta = document.createElement('div');
      meta.className = 'comp-obj-meta';
      const bodyPart = arch.parts.find((p) => p.role === 'body' || p.role === 'crown') ?? arch.parts[0];
      const rigTxt = document.createElement('span');
      rigTxt.textContent = customDef
        ? `${rigidityShortLabel(customDef.rigidity)}`
        : rigidityShortLabel(bodyPart?.defaultRigidity.rigidity ?? 'rigid');
      meta.appendChild(rigTxt);

      if (customDef) {
        const actions = document.createElement('div');
        actions.className = 'comp-obj-card-actions';
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'comp-mini-icon-btn';
        editBtn.textContent = '✎';
        editBtn.title = 'Modifica oggetto';
        editBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          creatorDraft = { ...customDef };
          creatorOpen = true;
          syncCreatorForm();
          inspBody.scrollTop = 0;
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'comp-mini-icon-btn is-danger';
        delBtn.textContent = '×';
        delBtn.title = 'Elimina oggetto';
        delBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (callbacks.onDeleteCustomObject) {
            callbacks.onDeleteCustomObject(customDef.id);
          } else {
            callbacks.onSpecChange(
              (prev) => ({
                ...prev,
                customObjects: (prev.customObjects ?? []).filter((d) => d.id !== customDef.id),
              }),
              { historyLabel: 'Elimina oggetto' },
            );
          }
        });
        actions.append(editBtn, delBtn);
        meta.appendChild(actions);
      }

      card.append(thumb, nameEl, meta);
      objGrid.appendChild(card);
    }
  }

  // -------------------------------------------------------------------------
  // Build Livelli Panel (Quick Overlay Toggles + Scene Hierarchy)
  // -------------------------------------------------------------------------
  const layersOvCard = document.createElement('div');
  layersOvCard.className = 'comp-insp-card';
  const ovHead = document.createElement('div');
  ovHead.className = 'comp-insp-card-head';
  const ovTitle = document.createElement('h3');
  ovTitle.className = 'comp-insp-card-title';
  ovTitle.textContent = 'Guide sul foglio';
  ovHead.appendChild(ovTitle);
  layersOvCard.appendChild(ovHead);

  for (const item of OVERLAY_ITEMS.slice(0, 5).concat([OVERLAY_ITEMS[7]])) {
    const lbl = document.createElement('label');
    lbl.className = 'comp-check-row';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.addEventListener('change', () => {
      callbacks.onUpdateOverlays({ [item.key]: cb.checked });
    });
    const span = document.createElement('span');
    span.textContent = item.label;
    lbl.append(cb, span);
    overlayChecksLayers.set(item.key, cb);
    layersOvCard.appendChild(lbl);
  }

  const layersTreeCard = document.createElement('div');
  layersTreeCard.className = 'comp-insp-card';
  const ltHead = document.createElement('div');
  ltHead.className = 'comp-insp-card-head';
  const ltTitle = document.createElement('h3');
  ltTitle.className = 'comp-insp-card-title';
  ltTitle.textContent = 'Livelli Scena';
  const ltCountBadge = document.createElement('span');
  ltCountBadge.className = 'comp-insp-card-badge';
  ltHead.append(ltTitle, ltCountBadge);

  const layersList = document.createElement('div');
  layersList.className = 'comp-layer-list';
  layersList.dataset.testid = 'layers-list';

  layersTreeCard.append(ltHead, layersList);
  panelLayers.append(layersOvCard, layersTreeCard);

  function rebuildLayersTree(): void {
    const zones = ctx.spec.zones;
    ltCountBadge.textContent = `${zones.length}`;
    layersList.replaceChildren();

    if (zones.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'comp-layer-empty';
      empty.textContent = 'Nessun livello. Aggiungi un Oggetto, un’Area o una Spina Nastro.';
      layersList.appendChild(empty);
      return;
    }

    const groups: Array<{ title: string; color: string; items: SpawnZone[] }> = [
      { title: 'Nastri con Spina', color: '#0F766E', items: zones.filter((z) => isPureRibbonZone(z)) },
      { title: 'Aree', color: '#047857', items: zones.filter((z) => !isPureRibbonZone(z) && !z.isSingleObject) },
      { title: 'Oggetti Singoli', color: '#1D4ED8', items: zones.filter((z) => z.isSingleObject) },
    ];

    for (const grp of groups) {
      if (grp.items.length === 0) continue;
      const gHeading = document.createElement('div');
      gHeading.className = 'comp-menu-heading';
      gHeading.textContent = `${grp.title} (${grp.items.length})`;
      layersList.appendChild(gHeading);

      for (const z of grp.items) {
        const isSelected =
          (ctx.selection.kind === 'zone' && ctx.selection.zoneId === z.id) ||
          (ctx.selection.kind === 'instance' &&
            z.isSingleObject &&
            ctx.selection.instanceId === `${z.id}:0`);

        const row = document.createElement('div');
        row.className = 'comp-layer-row';
        row.classList.toggle('is-active', isSelected);
        row.classList.toggle('is-hidden', !z.enabled);
        row.addEventListener('click', (ev) => {
          if ((ev.target as Element)?.closest('button')) return;
          if (z.isSingleObject) {
            callbacks.onSelect({ kind: 'instance', instanceId: `${z.id}:0` });
          } else {
            callbacks.onSelect({ kind: 'zone', zoneId: z.id });
          }
        });

        const eyeBtn = document.createElement('button');
        eyeBtn.type = 'button';
        eyeBtn.className = 'comp-mini-icon-btn';
        eyeBtn.textContent = z.enabled ? '◉' : '○';
        eyeBtn.title = z.enabled ? 'Nascondi livello' : 'Mostra livello';
        eyeBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          callbacks.onSpecChange(
            (prev) => ({
              ...prev,
              zones: prev.zones.map((item) =>
                item.id === z.id ? { ...item, enabled: !item.enabled } : item,
              ),
            }),
            { historyLabel: z.enabled ? 'Nascondi livello' : 'Mostra livello' },
          );
        });

        const dot = document.createElement('span');
        dot.className = 'comp-layer-dot';
        dot.style.background = grp.color;

        const info = document.createElement('div');
        info.className = 'comp-layer-info';
        const nm = document.createElement('span');
        nm.className = 'comp-layer-name';
        nm.textContent = z.label || z.id;
        const sub = document.createElement('span');
        sub.className = 'comp-layer-sub';
        sub.textContent = isPureRibbonZone(z)
          ? `${z.groundRibbon?.style ?? 'open-loops'} · ${z.groundRibbon?.spineContinuity ?? 'G2'}`
          : z.isSingleObject
            ? getElementArchetype(z.assignedArchetypes?.[0]?.archetypeId ?? 'rosetta-stelo').shortLabel
            : `${z.shape} · ${z.count}`;
        info.append(nm, sub);

        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.className = 'comp-mini-icon-btn';
        dupBtn.textContent = '+';
        dupBtn.title = 'Duplica';
        dupBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const clone = cloneZoneWithNewId(z, new Set(ctx.spec.zones.map((item) => item.id)));
          callbacks.onSpecChange((prev) => ({ ...prev, zones: [...prev.zones, clone] }), {
            historyLabel: 'Duplica livello',
          });
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'comp-mini-icon-btn is-danger';
        delBtn.textContent = '×';
        delBtn.title = 'Elimina';
        delBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (callbacks.onDeleteZone) {
            callbacks.onDeleteZone(z.id);
          } else {
            callbacks.onSpecChange(
              (prev) => ({ ...prev, zones: prev.zones.filter((item) => item.id !== z.id) }),
              { historyLabel: 'Elimina livello' },
            );
          }
        });

        row.append(eyeBtn, dot, info, dupBtn, delBtn);
        layersList.appendChild(row);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Tab, Popover & Responsive Sheet Sync
  // -------------------------------------------------------------------------
  function selectionKey(sel: ComposerViewContext['selection']): string {
    if (sel.kind === 'none') return 'none';
    if (sel.kind === 'zone') return `z:${sel.zoneId}`;
    return `i:${sel.instanceId}`;
  }

  function getSheetGrabContextTitle(): string {
    if (activeTab === 'objects') return 'Oggetti';
    const sel = ctx.selection;
    if (sel.kind === 'zone') {
      const z = ctx.spec.zones.find((item) => item.id === sel.zoneId);
      if (z) return z.label || (isPureRibbonZone(z) ? 'Nastro' : 'Area');
    } else if (sel.kind === 'instance') {
      const elem = ctx.solved.elements.find((e) => e.instanceId === sel.instanceId);
      if (elem) {
        const customDef = (ctx.spec.customObjects ?? []).find((d) => d.id === elem.archetypeId);
        if (customDef?.name) return customDef.name;
        const arch = getElementArchetype(elem.archetypeId);
        return arch.shortLabel || arch.label;
      }
    }
    const fmtObj = FORMAT_OPTIONS.find((f) => f.id === ctx.spec.sheet.format);
    return `Foglio ${fmtObj?.short ?? 'Custom'}`;
  }

  function syncEmptyStarterVisibility(): void {
    const tool = ctx.activeTool ?? 'select';
    const isBlank =
      ctx.isBlankSheet ?? (ctx.spec.zones.length === 0 && ctx.solved.elements.length === 0);
    const isMobileSheetBlocking = window.innerWidth <= 780 && mobileSheetOpen;
    emptyStarter.hidden =
      !isBlank || starterDismissed || tool !== 'select' || creatorOpen || isMobileSheetBlocking;
  }

  function updateMobileSheetOffsetVar(): void {
    const isMobile = window.innerWidth <= 780;
    const h = isMobile && mobileSheetOpen ? inspector.offsetHeight || 0 : 0;
    document.documentElement.style.setProperty('--comp-active-sheet-h', `${h}px`);
  }

  function syncInspectorVisibility(): void {
    const sheetToggled = prevMobileSheetOpen !== mobileSheetOpen;
    prevMobileSheetOpen = mobileSheetOpen;
    root.classList.toggle('is-inspector-collapsed', inspectorCollapsed);
    inspector.classList.toggle('is-mobile-open', mobileSheetOpen);
    toggleInspectorBtn.setAttribute('aria-expanded', String(!inspectorCollapsed));
    toggleInspectorBtn.replaceChildren(
      makeIconSvg(inspectorCollapsed ? ICONS.panelRightClosed : ICONS.panelRightOpen),
    );
    syncEmptyStarterVisibility();
    syncMobileDockState();
    updateMobileSheetOffsetVar();
    if (sheetToggled && window.innerWidth <= 780) {
      const cam = canvas.getCamera();
      if (Math.abs(cam.zoom - 1) < 0.05) {
        requestAnimationFrame(() => canvas.fitToBounds());
      }
    }
  }

  function maybeRebuildObjectLibrary(force = false): void {
    if (ctx.isDragging && !force) return;
    const customSig = JSON.stringify(ctx.spec.customObjects ?? []);
    const activeId = ctx.activeArchetypeId ?? ctx.spec.typeMix.singleArchetypeId ?? 'rosetta-stelo';
    const sig = `${customSig}|${activeId}`;
    if (!force && sig === lastObjLibSig) return;
    lastObjLibSig = sig;
    rebuildObjectLibrary();
  }

  function maybeRebuildLayersTree(force = false): void {
    const zones = ctx.spec.zones;
    ltCountBadge.textContent = `${zones.length}`;
    if (ctx.isDragging && !force) return;
    const sig = JSON.stringify({
      sel: selectionKey(ctx.selection),
      zones: zones.map((z) => [
        z.id,
        z.label,
        z.enabled,
        z.shape,
        z.count,
        z.isSingleObject ? 1 : 0,
        z.groundRibbon?.enabled ? 1 : 0,
        z.groundRibbon?.style ?? '',
        z.groundRibbon?.spineContinuity ?? '',
        z.assignedArchetypes?.[0]?.archetypeId ?? '',
      ]),
    });
    if (!force && sig === lastLayersSig) return;
    lastLayersSig = sig;
    rebuildLayersTree();
  }

  function setInspectorTab(
    tab: StudioInspectorTab,
    openMobile: boolean,
    preserveCollapsed = false,
  ): void {
    activeTab = tab;
    panelProps.hidden = tab !== 'properties';
    panelObjects.hidden = tab !== 'objects';
    panelLayers.hidden = tab !== 'layers';

    tabPropsBtn.classList.toggle('is-active', tab === 'properties');
    tabObjectsBtn.classList.toggle('is-active', tab === 'objects');
    tabLayersBtn.classList.toggle('is-active', tab === 'layers');
    tabPropsBtn.setAttribute('aria-selected', String(tab === 'properties'));
    tabObjectsBtn.setAttribute('aria-selected', String(tab === 'objects'));
    tabLayersBtn.setAttribute('aria-selected', String(tab === 'layers'));

    subTabProps.classList.toggle('is-active', tab === 'properties');
    subTabLayers.classList.toggle('is-active', tab === 'layers');
    sheetSubTabs.hidden = tab === 'objects';
    sheetGrabTitle.textContent = getSheetGrabContextTitle();

    if (openMobile && window.innerWidth <= 780) {
      mobileSheetOpen = true;
    } else if (!preserveCollapsed && inspectorCollapsed && window.innerWidth > 780) {
      inspectorCollapsed = false;
    }
    if (tab === 'objects') {
      maybeRebuildObjectLibrary();
    } else if (tab === 'layers') {
      maybeRebuildLayersTree();
    }
    syncInspectorVisibility();
  }

  function setOverlaysPopoverOpen(open: boolean): void {
    overlaysPopoverOpen = open;
    overlayMenu.hidden = !open;
    toolOverlaysBtn.classList.toggle('is-active', open);
    toolOverlaysBtn.setAttribute('aria-expanded', String(open));
  }

  function syncMobileDockState(): void {
    const tool = ctx.activeTool ?? 'select';
    mSelectBtn.classList.toggle('is-active', tool === 'select' && !mobileSheetOpen);
    mObjectsBtn.classList.toggle('is-active', (mobileSheetOpen && activeTab === 'objects') || tool === 'place-object');
    mAreaBtn.classList.toggle('is-active', tool === 'draw-zone');
    mRibbonBtn.classList.toggle('is-active', tool === 'draw-ribbon');
    mPropsBtn.classList.toggle(
      'is-active',
      mobileSheetOpen && (activeTab === 'properties' || activeTab === 'layers'),
    );
    mPropsAlertDot.hidden = ctx.solved.telemetry.budgetExceededPairs <= 0;
  }

  function syncToolChipsBar(): void {
    const tool = ctx.activeTool ?? 'select';
    const showZone = tool === 'draw-zone';
    const showRibbon = tool === 'draw-ribbon';
    toolChipsBar.hidden = !showZone && !showRibbon;
    zoneShapeChipsWrap.hidden = !showZone;
    ribbonChipsWrap.hidden = !showRibbon;

    if (showZone) {
      const activeShape = ctx.activeDrawZoneShape ?? 'rect';
      for (const [shape, btn] of zoneShapeChipBtns) {
        btn.classList.toggle('is-primary', shape === activeShape);
      }
    }
    if (showRibbon) {
      const activeStyle = ctx.activeRibbonStyle ?? 'open-loops';
      for (const [style, btn] of ribbonStyleBtns) {
        btn.classList.toggle('is-primary', style === activeStyle);
      }
    }
  }

  function syncUI(): void {
    const tool = ctx.activeTool ?? 'select';
    const isBlank =
      ctx.isBlankSheet ?? (ctx.spec.zones.length === 0 && ctx.solved.elements.length === 0);

    if (!isBlank) {
      starterDismissed = false;
    }

    // 1. Rail tools (blur inactive button so no stale focus ring lingers after tool switch)
    const markTool = (btn: HTMLButtonElement, active: boolean) => {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      if (!active && document.activeElement === btn) {
        btn.blur();
      }
    };
    markTool(toolSelectBtn, tool === 'select');
    markTool(toolObjectBtn, tool === 'place-object');
    markTool(toolAreaBtn, tool === 'draw-zone');
    markTool(toolRibbonBtn, tool === 'draw-ribbon');
    markTool(toolPanBtn, tool === 'pan');

    // 2. Overlay checkboxes (both popover and Layers tab)
    for (const item of OVERLAY_ITEMS) {
      const val = Boolean(ctx.overlays[item.key]);
      const cb1 = overlayChecksMain.get(item.key);
      if (cb1) cb1.checked = val;
      const cb2 = overlayChecksLayers.get(item.key);
      if (cb2) cb2.checked = val;
    }

    // 3. Sheet readout & Empty starter
    const fmtObj = FORMAT_OPTIONS.find((f) => f.id === ctx.spec.sheet.format);
    const fmtShort = fmtObj?.short ?? 'Custom';
    const wMm = Math.round(ctx.spec.sheet.widthMm);
    const hMm = Math.round(ctx.spec.sheet.heightMm);
    sheetReadoutEl.textContent = `${fmtShort} · ${wMm} × ${hMm} mm`;
    starterTitle.textContent = `Foglio vuoto · ${fmtShort} (${wMm} × ${hMm} mm)`;
    syncEmptyStarterVisibility();

    // 4. Contextual chips bar
    syncToolChipsBar();

    // 5. Refresh custom archetype registry snapshot if needed (skip heavy SVG rebuilds when inactive/dragging)
    const customSig = JSON.stringify(ctx.spec.customObjects ?? []);
    if (customSig !== lastCustomSig) {
      lastCustomSig = customSig;
      lastObjLibSig = '';
      rebuildArchetypeSelects();
    }
    if (activeTab === 'objects') {
      maybeRebuildObjectLibrary();
    }

    // 6. Proprietà context-aware cards
    const owner = getActiveRibbonOwner();
    const sel = ctx.selection;
    let showSheet = true;
    let showInst = false;
    let showZone = false;
    let showRibbon = false;

    if (sel.kind === 'instance') {
      const elem = ctx.solved.elements.find((e) => e.instanceId === sel.instanceId);
      if (elem) {
        showSheet = false;
        showInst = true;
        showRibbon = Boolean(elem.ribbonSpine);
        instIdBadge.textContent = elem.instanceId;
        if (instTypeSel.value !== elem.archetypeId) instTypeSel.value = elem.archetypeId;
        const bodyPart = getPrimaryBodyPart(elem);
        const bodyRig = bodyPart?.rigidity;
        const activeRig = bodyRig?.rigidity ?? 'rigid';
        for (const [lvl, btn] of rigBtns) {
          btn.classList.toggle('is-active', lvl === activeRig);
          btn.setAttribute('aria-pressed', String(lvl === activeRig));
        }
        const bKind = bodyRig?.boundsKind ?? 'circle';
        if (instBoundsSel.value !== bKind) instBoundsSel.value = bKind;
        const ovVal = overlapSelectValue(bodyRig);
        if (instOverlapSel.value !== ovVal) instOverlapSel.value = ovVal;
        const ov = ctx.spec.manualOverrides[elem.instanceId];
        instScaleSlider.setValue(ov?.scale ?? elem.scale);
        instRotSlider.setValue(ov?.rotationDeg ?? 0);
        lockBtn.classList.toggle('is-active', elem.locked);
        lockBtn.textContent = elem.locked ? 'Bloccato' : 'Blocca (Pin)';
        resetInstBtn.hidden = !elem.hasManualOverride;
      }
    } else if (sel.kind === 'zone') {
      const z = ctx.spec.zones.find((item) => item.id === sel.zoneId);
      if (z) {
        showSheet = false;
        if (isPureRibbonZone(z)) {
          showZone = false;
          showRibbon = true;
        } else {
          showZone = true;
          showRibbon = Boolean(z.groundRibbon?.enabled);
          zoneIdBadge.textContent = z.id;
          if (document.activeElement !== zoneLabelInput && zoneLabelInput.value !== z.label) {
            zoneLabelInput.value = z.label;
          }
          if (zoneShapeSel.value !== z.shape) zoneShapeSel.value = z.shape;
          if (zoneDistSel.value !== z.distribution) zoneDistSel.value = z.distribution;
          countValEl.textContent = String(z.count);
          countDecBtn.disabled = z.count <= 0;
          countIncBtn.disabled = z.count >= 80;
          zoneReachSlider.setValue(z.reachMm);
          zoneSpacingSlider.setValue(z.minSpacingMm);
          const mixVal = z.assignedArchetypes?.[0]?.archetypeId ?? '__scene__';
          if (zoneMixSel.value !== mixVal) zoneMixSel.value = mixVal;
          groundToggleCb.checked = Boolean(z.groundRibbon?.enabled);
        }
      }
    }

    sheetCard.hidden = !showSheet;
    instCard.hidden = !showInst;
    zoneCard.hidden = !showZone;
    ribbonCard.hidden = !showRibbon;

    if (showSheet) {
      sheetDimBadge.textContent = `${wMm} × ${hMm}`;
      for (const [id, btn] of fmtBtns) {
        btn.classList.toggle('is-active', id === ctx.spec.sheet.format);
      }
      if (document.activeElement !== sheetWInput) sheetWInput.value = String(wMm);
      if (document.activeElement !== sheetHInput) sheetHInput.value = String(hMm);
      const isLand = ctx.spec.sheet.widthMm > ctx.spec.sheet.heightMm;
      orientPortBtn.classList.toggle('is-active', !isLand);
      orientLandBtn.classList.toggle('is-active', isLand);
      marginSlider.setValue(ctx.spec.sheet.marginMm);
      budgetSlider.setValue(ctx.spec.solver.maxAllowedRigidOverlaps);
      elasticitySlider.setValue(ctx.spec.solver.stemElasticity);
      if (document.activeElement !== seedValInput) seedValInput.value = String(ctx.spec.seed);
    }

    if (showRibbon && owner) {
      const gr = owner.zone?.groundRibbon;
      const ov = owner.ownerKind === 'instance' ? ctx.spec.manualOverrides[owner.ownerId] : undefined;
      const ptsCount = owner.ribbonSpine?.controlPointsMm.length ?? getOwnerSpineNormPts(owner).length;
      ribBadge.textContent = `${ptsCount} pt`;
      const effStyle: RibbonFoldStyle =
        ov?.ribbonFoldStyle ??
        gr?.ribbonFoldStyle ??
        (gr?.style && gr.style !== 'none' ? gr.style : 'open-loops');
      if (ribStyleSel.value !== effStyle) ribStyleSel.value = effStyle;
      const effCont: Continuity = ov?.spineContinuity ?? gr?.spineContinuity ?? 'G2';
      for (const [c, btn] of ribContBtns) {
        btn.classList.toggle('is-active', c === effCont);
      }
      ribAmpSlider.setValue(gr?.amplitudeMm ?? 12);
      ribDensitySlider.setValue(gr?.density ?? 1.0);
      ribThickSlider.setValue(ov?.ribbonThicknessScale ?? gr?.ribbonThicknessScale ?? 1.0);
      ribDampSlider.setValue(gr?.foldDamping ?? 0.85);
      ribGuideCb.checked = owner.ribbonSpine?.showGuide ?? gr?.showSpineGuide ?? true;
      ribAmpSlider.row.hidden = owner.ownerKind === 'instance';
      ribDensitySlider.row.hidden = owner.ownerKind === 'instance';
      ribDampSlider.row.hidden = owner.ownerKind === 'instance';
      ribPopBtn.disabled = ptsCount <= 2;
      ribDelBtn.textContent =
        owner.ownerKind === 'instance'
          ? 'Reset spina'
          : owner.zone && isPureRibbonZone(owner.zone)
            ? 'Elimina nastro'
            : 'Disattiva nastro';
    }

    sheetGrabTitle.textContent = getSheetGrabContextTitle();

    // 7. Layers panel (only rebuild DOM when active & changed)
    if (activeTab === 'layers') {
      maybeRebuildLayersTree();
    } else {
      ltCountBadge.textContent = `${ctx.spec.zones.length}`;
    }

    // 8. Mobile dock state
    syncMobileDockState();
  }

  // Global Listeners inside vDirect
  function onDocPointerDown(ev: PointerEvent): void {
    if (overlaysPopoverOpen && !overlayWrap.contains(ev.target as Node)) {
      setOverlaysPopoverOpen(false);
    }
  }

  function onWinKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape' && overlaysPopoverOpen) {
      ev.stopPropagation();
      setOverlaysPopoverOpen(false);
      toolOverlaysBtn.focus();
    }
  }

  const ro = new ResizeObserver(() => {
    updateMobileSheetOffsetVar();
  });
  ro.observe(inspector);

  document.addEventListener('pointerdown', onDocPointerDown);
  window.addEventListener('keydown', onWinKeyDown);

  // Register bridge for main.ts
  activeBridge = {
    commitPendingRibbon: () => canvas.commitPendingRibbon(),
    cancelPendingRibbon: () => canvas.cancelPendingRibbon(),
    getPendingRibbonCount: () => canvas.getPendingRibbonCount(),
    getCamera: () => canvas.getCamera(),
    openInspectorTab: (tab, openMobile = false) => setInspectorTab(tab, openMobile),
    toggleOverlaysPopover: () => setOverlaysPopoverOpen(!overlaysPopoverOpen),
    resetStarterDismissed: () => {
      starterDismissed = false;
      syncUI();
    },
    setMobileSheetOpen: (open: boolean) => {
      mobileSheetOpen = open;
      syncInspectorVisibility();
    },
  };

  // Initial render
  rebuildArchetypeSelects();
  lastCustomSig = JSON.stringify(ctx.spec.customObjects ?? []);
  maybeRebuildObjectLibrary(true);
  setInspectorTab('properties', false);
  syncUI();
  syncInspectorVisibility();
  requestAnimationFrame(() => canvas.fitToBounds());

  return {
    id: 'direct',
    update(nextCtx: ComposerViewContext): void {
      const prevSelKey = selectionKey(ctx.selection);
      ctx = nextCtx;
      canvas.update(nextCtx);
      const nextSelKey = selectionKey(nextCtx.selection);
      if (
        nextSelKey !== prevSelKey &&
        nextCtx.selection.kind !== 'none' &&
        activeTab === 'objects' &&
        !creatorOpen
      ) {
        setInspectorTab('properties', false, true);
      }
      syncUI();
    },
    focusTarget(hint: ComposerFocusHint): void {
      if (hint.instanceId) {
        callbacks.onSelect({ kind: 'instance', instanceId: hint.instanceId });
      } else if (hint.zoneId) {
        callbacks.onSelect({ kind: 'zone', zoneId: hint.zoneId });
      }
      setInspectorTab('properties', false);
    },
    fitCanvas(): void {
      canvas.fitToBounds();
    },
    destroy(): void {
      activeBridge = null;
      ro.disconnect();
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('keydown', onWinKeyDown);
      document.documentElement.style.setProperty('--comp-active-sheet-h', '0px');
      canvas.destroy();
      root.remove();
    },
  };
}
