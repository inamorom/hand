/**
 * Versione B — `Regole & Campi` (`src/compositore/vRules.ts`)
 *
 * Structured 2-column Pure White Calm Atelier rule stack paired with the shared
 * interactive live SVG canvas:
 * - Left Column (`.comp-rules-rail`, 340px): 5 clean Accordion Cards
 *   (`data-testid="rules-accordion-1"` .. `rules-accordion-5`), only 1 open at a
 *   time by default (Card 2 open on initial load), with live summary badges and
 *   embedded Rule-3 `mountDerivativeGraphEditor` (`'knots'` mode) in Card 4.
 * - Right Column (`.comp-stage`): Slim Context Bar (Preset pills, `🎲 Seme`,
 *   `[data-testid="solver-status-badge"]`, `Vista ▾` popover) + persistent
 *   `mountComposerCanvas` supporting full direct canvas manipulation.
 * - Gentle Preview Sync: opening Card 2 highlights `zones`, Card 4 highlights
 *   `fields`, Card 5 highlights `solver` transiently (`dimFinishedInk: false`)
 *   without mutating persistent `overlays`.
 */

import type { EnvelopeKnot } from '../core/envelopes';
import type { Continuity } from '../core/types';
import {
  CANVAS_FORMATS,
  createDefaultSpawnZone,
  createDefaultSpatialField,
  listElementArchetypes,
  listScenePopulationPresets,
  orientSheetSpec,
  type ArchetypeId,
  type BoundsKind,
  type CanvasFormatId,
  type ElasticConnectorStyle,
  type GroundRibbonSpec,
  type RibbonFoldStyle,
  type ScenePopulationSpec,
  type SpatialFieldAxis,
  type SpatialFieldCombineMode,
  type SpatialFieldRule,
  type SpatialFieldTarget,
  type SpawnDistributionLaw,
  type SpawnZone,
  type SpawnZoneShape,
  type TypeMixEntry,
  type TypeMixMode,
} from '../core/scenePopulation';
import {
  mountDerivativeGraphEditor,
  type DerivativeGraphEditorHandle,
} from '../spine/graphEditor';
import { mountComposerCanvas, type ComposerCanvasHandle } from './canvasView';
import type {
  CanvasHighlightLayer,
  ComposerFlowStageId,
  ComposerFocusHint,
  ComposerOverlayFlags,
  ComposerVersionHandle,
  ComposerViewCallbacks,
  ComposerViewContext,
} from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

type AccordionId = 1 | 2 | 3 | 4 | 5;

const FORMAT_ITEMS: ReadonlyArray<{
  id: Exclude<CanvasFormatId, 'custom'>;
  label: string;
}> = [
  { id: 'a5', label: 'A5' },
  { id: 'a4', label: 'A4' },
  { id: 'a3', label: 'A3' },
  { id: 'quadrato', label: 'Quadrato' },
  { id: 'panoramico', label: 'Panoramico' },
];

const ATTEMPT_COPY_ID = 'tre-specie-terreno';
const ATTEMPT_VARIATION_ID = 'variazione-tre-specie';

const PRESET_SHORT_LABELS: Record<string, string> = {
  'tre-specie-terreno': 'Copia: 3 Specie',
  'variazione-tre-specie': 'Variazione: 3 Specie',
  'gomitolo-elicoidale': 'Copia: Gomitolo',
  'cespuglio-diagonale-baffi': 'Copia: Nube & Baffi',
  'gradiente-anelli-corallo': 'Copia: Corallo',
  'due-fasce-radici': 'Due Fasce',
  'nastro-arioso-foglio': 'Nastro',
};

const PRESET_ATTEMPT_HINTS: Record<string, string> = {
  'tre-specie-terreno': 'Tentativo 1 — Copia esatta di 094415976',
  'variazione-tre-specie': 'Tentativo 2 — Stessi principi, composizione e linee diverse',
};

const ZONE_SHAPES: ReadonlyArray<{ id: SpawnZoneShape; label: string }> = [
  { id: 'line', label: 'Linea' },
  { id: 'band', label: 'Fascia' },
  { id: 'rect', label: 'Rettangolo' },
  { id: 'ellipse', label: 'Ellisse' },
  { id: 'arc-curve', label: 'Arco' },
  { id: 'cluster', label: 'Ceppo' },
];

const ZONE_DISTRIBUTIONS: ReadonlyArray<{ id: SpawnDistributionLaw; label: string }> = [
  { id: 'poisson', label: 'Poisson' },
  { id: 'even', label: 'Uniforme' },
  { id: 'jittered', label: 'Jitter' },
  { id: 'cluster-burst', label: 'Grappolo' },
  { id: 'gradient-density', label: 'Gradiente' },
  { id: 'chain-walk', label: 'Catena' },
];

const GROWTH_ANGLE_MODES: ReadonlyArray<{
  id: SpawnZone['growthAngleMode'];
  label: string;
}> = [
  { id: 'fixed', label: 'Fisso' },
  { id: 'zone-normal', label: 'Normale' },
  { id: 'radial-out', label: 'Radiale' },
  { id: 'tangent', label: 'Tangente' },
];

const GROUND_STYLES: ReadonlyArray<{
  id: GroundRibbonSpec['style'];
  label: string;
}> = [
  { id: 'none', label: 'Nessuno' },
  { id: 'scribble-soil', label: 'Terreno ghirigori' },
  { id: 'root-tangle', label: 'Radici intrecciate' },
  { id: 'wave-line', label: 'Onda' },
  { id: 'open-loops', label: 'Anse aperte' },
];

type SpineContinuityOptionId = Exclude<Continuity, 'C1'>;

const SPINE_CONTINUITY_ITEMS: ReadonlyArray<{
  id: SpineContinuityOptionId;
  label: string;
  title: string;
}> = [
  { id: 'G0', label: 'G0', title: 'G0 — Spezzata (angoli vivi)' },
  { id: 'G1', label: 'G1', title: 'G1 — Tangenti continue' },
  { id: 'G2', label: 'G2', title: 'G2 — Curvatura fluida (Hobby)' },
];

const MIX_MODES: ReadonlyArray<{
  id: TypeMixMode;
  label: string;
  shortLabel: string;
}> = [
  { id: 'single', label: 'Singola', shortLabel: 'singola' },
  { id: 'weighted-random', label: 'Pesata', shortLabel: 'pesata' },
  { id: 'spatial-gradient', label: 'Gradiente', shortLabel: 'gradiente' },
  { id: 'cycle', label: 'Ciclo', shortLabel: 'ciclo' },
  { id: 'zone-assigned', label: 'Per zona', shortLabel: 'per zona' },
];

const GRADIENT_AXES: ReadonlyArray<{
  id: Exclude<SpatialFieldAxis, 'index'>;
  label: string;
}> = [
  { id: 'x', label: 'X' },
  { id: 'y', label: 'Y' },
  { id: 'radial', label: 'Radiale' },
  { id: 'along-zone', label: 'Lungo zona' },
];

const CONNECTOR_STYLES: ReadonlyArray<{
  id: ElasticConnectorStyle | 'auto';
  label: string;
}> = [
  { id: 'auto', label: 'Automatico (da tipologia)' },
  { id: 's-arc', label: 'Arco a S' },
  { id: 'looping-stem', label: 'Stelo con occhielli' },
  { id: 'helical-coil', label: 'Spira elicoidale' },
  { id: 'elastic-arch', label: 'Arco elastico' },
  { id: 'taut-bridge', label: 'Ponte teso' },
  { id: 'ribbon-flow', label: 'Nastro fluido' },
];

const FIELD_TARGETS: ReadonlyArray<{
  id: SpatialFieldTarget;
  label: string;
  short: string;
}> = [
  { id: 'scale', label: 'Scala', short: 'Scala' },
  { id: 'reachMm', label: 'Slancio', short: 'Slancio' },
  { id: 'leanDeg', label: 'Inclinazione°', short: 'Incl.°' },
  { id: 'aspectRatio', label: 'Proporzione', short: 'Prop.' },
  { id: 'loopCount', label: 'Loop', short: 'Loop' },
  { id: 'rigidity', label: 'Rigidezza', short: 'Rigid.' },
  { id: 'density', label: 'Densità', short: 'Dens.' },
];

const FIELD_AXES: ReadonlyArray<{
  id: SpatialFieldAxis;
  label: string;
  short: string;
}> = [
  { id: 'x', label: 'X', short: 'X' },
  { id: 'y', label: 'Y', short: 'Y' },
  { id: 'radial', label: 'Radiale', short: 'Rad' },
  { id: 'along-zone', label: 'Lungo zona', short: 'Zona' },
  { id: 'index', label: 'Indice', short: '#' },
];

const FIELD_COMBINE_MODES: ReadonlyArray<{
  id: SpatialFieldCombineMode;
  label: string;
}> = [
  { id: 'multiply', label: 'Moltiplica' },
  { id: 'add', label: 'Somma' },
  { id: 'replace', label: 'Sostituisci' },
];

const BOUNDS_MODES: ReadonlyArray<{
  id: BoundsKind | 'auto';
  label: string;
}> = [
  { id: 'auto', label: 'Auto' },
  { id: 'none', label: 'Nessuno' },
  { id: 'circle', label: 'Cerchio' },
  { id: 'capsule', label: 'Capsula' },
  { id: 'obb', label: 'Box' },
];

const OVERLAY_ITEMS: ReadonlyArray<{
  key: keyof ComposerOverlayFlags;
  label: string;
}> = [
  { key: 'zones', label: 'Zone di partenza' },
  { key: 'bounds', label: 'Bounding Box & Collisioni' },
  { key: 'rigidity', label: 'Rigidezza (Rigido vs Morbido)' },
  { key: 'displacement', label: 'Vettori spostamento' },
  { key: 'fields', label: 'Campi spaziali' },
  { key: 'margins', label: 'Margini foglio' },
  { key: 'anchors', label: 'Punti di ancoraggio' },
  { key: 'ribbonSpines', label: 'Guide spina nastri' },
];

const TARGET_LABEL_MAP = new Map(FIELD_TARGETS.map((t) => [t.id, t.label]));
const TARGET_SHORT_MAP = new Map(FIELD_TARGETS.map((t) => [t.id, t.short]));
const AXIS_LABEL_MAP = new Map(FIELD_AXES.map((a) => [a.id, a.label]));
const AXIS_SHORT_MAP = new Map(FIELD_AXES.map((a) => [a.id, a.short]));
const COMBINE_LABEL_MAP = new Map(FIELD_COMBINE_MODES.map((c) => [c.id, c.label]));
const MIX_SHORT_MAP = new Map(MIX_MODES.map((m) => [m.id, m.shortLabel]));

// ---------------------------------------------------------------------------
// Pure Geometry & Spec Mutation Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function isLinearShape(shape: SpawnZoneShape): boolean {
  return shape === 'line' || shape === 'arc-curve';
}

function nextUniqueId(prefix: string, existingIds: Iterable<string>): string {
  const used = new Set(existingIds);
  for (let i = 1; i < 9999; i++) {
    const candidate = `${prefix}-${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}-${Date.now()}`;
}

function formatShortSeed(seed: string | number): string {
  const raw = String(seed).trim();
  if (!raw) return 'seme —';
  if (/^\d+$/.test(raw) && raw.length <= 6) {
    return `seme ${raw}`;
  }
  return raw.length > 11 ? `${raw.slice(0, 10)}…` : raw;
}

function formatSheetShort(spec: ScenePopulationSpec): string {
  switch (spec.sheet.format) {
    case 'a5':
      return 'A5';
    case 'a4':
      return 'A4';
    case 'a3':
      return 'A3';
    case 'quadrato':
      return 'Quad.';
    case 'panoramico':
      return 'Pan.';
    case 'custom':
      return `${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)}`;
  }
}

function getEffectiveGroundStyle(rib?: GroundRibbonSpec): GroundRibbonSpec['style'] {
  if (!rib || !rib.enabled || rib.style === 'none') return 'none';
  return rib.ribbonFoldStyle ?? rib.style;
}

function patchGroundRibbon(
  z: SpawnZone,
  patch: Partial<GroundRibbonSpec>,
): GroundRibbonSpec {
  const prev = z.groundRibbon;
  const fallbackStyle: RibbonFoldStyle =
    prev?.ribbonFoldStyle ??
    (prev?.style && prev.style !== 'none' ? prev.style : 'scribble-soil');
  return {
    ...prev,
    enabled: patch.enabled ?? prev?.enabled ?? true,
    style: patch.style ?? prev?.style ?? fallbackStyle,
    amplitudeMm: patch.amplitudeMm ?? prev?.amplitudeMm ?? 6.5,
    density: patch.density ?? prev?.density ?? 1.15,
    ...patch,
  };
}

function getZoneRectMetrics(zone: SpawnZone): {
  cx: number;
  cy: number;
  w: number;
  h: number;
} {
  if (isLinearShape(zone.shape) && zone.end) {
    const cx = 0.5 * (zone.origin.x + zone.end.x);
    const cy = 0.5 * (zone.origin.y + zone.end.y);
    const chord = Math.hypot(zone.end.x - zone.origin.x, zone.end.y - zone.origin.y);
    return {
      cx: clamp(cx, 0, 1),
      cy: clamp(cy, 0, 1),
      w: clamp(chord > 0.02 ? chord : zone.size.x, 0.05, 0.96),
      h: clamp(zone.size.y, 0.02, 0.95),
    };
  }
  return {
    cx: clamp(zone.origin.x, 0, 1),
    cy: clamp(zone.origin.y, 0, 1),
    w: clamp(zone.size.x, 0.05, 0.96),
    h: clamp(zone.size.y, 0.02, 0.95),
  };
}

function applyZoneCenter(zone: SpawnZone, nextCx: number, nextCy: number): SpawnZone {
  const cx = clamp(nextCx, 0.03, 0.97);
  const cy = clamp(nextCy, 0.03, 0.97);
  if (isLinearShape(zone.shape) && zone.end) {
    const curCx = 0.5 * (zone.origin.x + zone.end.x);
    const curCy = 0.5 * (zone.origin.y + zone.end.y);
    const dx = cx - curCx;
    const dy = cy - curCy;
    return {
      ...zone,
      origin: {
        x: clamp(zone.origin.x + dx, 0.02, 0.98),
        y: clamp(zone.origin.y + dy, 0.02, 0.98),
      },
      end: {
        x: clamp(zone.end.x + dx, 0.02, 0.98),
        y: clamp(zone.end.y + dy, 0.02, 0.98),
      },
    };
  }
  return {
    ...zone,
    origin: { x: cx, y: cy },
  };
}

function applyZoneWidth(zone: SpawnZone, nextW: number): SpawnZone {
  const w = clamp(nextW, 0.05, 0.95);
  if (isLinearShape(zone.shape) && zone.end) {
    const curCx = 0.5 * (zone.origin.x + zone.end.x);
    const curCy = 0.5 * (zone.origin.y + zone.end.y);
    const vx = zone.end.x - zone.origin.x;
    const vy = zone.end.y - zone.origin.y;
    const len = Math.hypot(vx, vy);
    const ux = len > 1e-4 ? vx / len : 1;
    const uy = len > 1e-4 ? vy / len : 0;
    const half = 0.5 * w;
    return {
      ...zone,
      origin: {
        x: clamp(curCx - ux * half, 0.02, 0.98),
        y: clamp(curCy - uy * half, 0.02, 0.98),
      },
      end: {
        x: clamp(curCx + ux * half, 0.02, 0.98),
        y: clamp(curCy + uy * half, 0.02, 0.98),
      },
      size: { ...zone.size, x: w },
    };
  }
  return {
    ...zone,
    size: { ...zone.size, x: w },
  };
}

function convertZoneShape(zone: SpawnZone, nextShape: SpawnZoneShape): SpawnZone {
  if (zone.shape === nextShape) return zone;
  const wasLinear = isLinearShape(zone.shape);
  const willBeLinear = isLinearShape(nextShape);

  if (wasLinear && willBeLinear) {
    const end = zone.end ?? {
      x: clamp(zone.origin.x + Math.max(0.3, zone.size.x), 0.1, 0.94),
      y: zone.origin.y,
    };
    return {
      ...zone,
      shape: nextShape,
      end,
      arcBulge: nextShape === 'arc-curve' ? (zone.arcBulge ?? 0.14) : zone.arcBulge,
    };
  }

  if (!wasLinear && willBeLinear) {
    const hw = clamp(zone.size.x * 0.5, 0.1, 0.42);
    const cy = clamp(zone.origin.y, 0.08, 0.92);
    return {
      ...zone,
      shape: nextShape,
      origin: { x: clamp(zone.origin.x - hw, 0.06, 0.94), y: cy },
      end: { x: clamp(zone.origin.x + hw, 0.06, 0.94), y: cy },
      arcBulge: nextShape === 'arc-curve' ? (zone.arcBulge ?? 0.14) : zone.arcBulge,
    };
  }

  if (wasLinear && !willBeLinear) {
    const m = getZoneRectMetrics(zone);
    const nextH =
      nextShape === 'band'
        ? clamp(Math.max(zone.size.y, 0.09), 0.06, 0.24)
        : clamp(Math.max(zone.size.y, 0.24), 0.14, 0.68);
    return {
      ...zone,
      shape: nextShape,
      origin: { x: clamp(m.cx, 0.08, 0.92), y: clamp(m.cy, 0.08, 0.92) },
      end: undefined,
      size: { x: clamp(m.w, 0.16, 0.86), y: nextH },
    };
  }

  // 2D -> 2D
  let nextW = zone.size.x;
  let nextH = zone.size.y;
  if (nextShape === 'cluster') {
    nextW = clamp(nextW, 0.14, 0.36);
    nextH = clamp(nextH, 0.1, 0.28);
  } else if (nextShape === 'rect' || nextShape === 'ellipse') {
    nextH = Math.max(nextH, 0.18);
  }
  return {
    ...zone,
    shape: nextShape,
    size: { x: nextW, y: nextH },
  };
}

function changeFieldTarget(
  field: SpatialFieldRule,
  nextTarget: SpatialFieldTarget,
): SpatialFieldRule {
  if (field.target === nextTarget) return field;
  const tpl = createDefaultSpatialField(nextTarget, field.axis);
  const oldMin = field.valueMin;
  const oldSpan = Math.max(1e-4, field.valueMax - field.valueMin);
  const newMin = tpl.valueMin;
  const newSpan = Math.max(1e-4, tpl.valueMax - tpl.valueMin);
  const ratio = newSpan / oldSpan;
  const roundDigits = newSpan <= 4 ? 100 : newSpan <= 40 ? 10 : 1;

  const remappedKnots: EnvelopeKnot[] = field.knots.map((k) => {
    const t = clamp((k.v - oldMin) / oldSpan, 0, 1);
    const v = Math.round((newMin + t * newSpan) * roundDigits) / roundDigits;
    const next: EnvelopeKnot = { ...k, v };
    if (typeof k.slope === 'number' && Number.isFinite(k.slope)) {
      next.slope = k.slope * ratio;
    }
    if (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) {
      next.outSlope = k.outSlope * ratio;
    }
    return next;
  });

  return {
    ...field,
    target: nextTarget,
    label: tpl.label,
    combineMode: tpl.combineMode,
    valueMin: tpl.valueMin,
    valueMax: tpl.valueMax,
    unit: tpl.unit,
    knots: remappedKnots.length >= 2 ? remappedKnots : tpl.knots,
  };
}

function safeScaleForField(field: SpatialFieldRule): number {
  const lo = Math.min(field.valueMin, field.valueMax);
  const hi = Math.max(field.valueMin, field.valueMax);
  if (lo < 0 && hi > 0) {
    return Math.max(1e-3, Math.min(Math.abs(lo), Math.abs(hi)) * 0.72);
  }
  return lo + (hi - lo) * 0.85;
}

function countActiveArchetypes(spec: ScenePopulationSpec): number {
  if (spec.typeMix.mode === 'single') return 1;
  if (spec.typeMix.mode === 'zone-assigned') {
    const ids = new Set<string>();
    for (const z of spec.zones) {
      const list = z.assignedArchetypes?.length
        ? z.assignedArchetypes
        : spec.typeMix.entries;
      for (const e of list) {
        if (e.weight > 0) ids.add(e.archetypeId);
      }
    }
    return Math.max(1, ids.size);
  }
  const active = spec.typeMix.entries.filter((e) => e.weight > 0);
  return Math.max(1, active.length);
}

function stageToAccordion(stage: ComposerFlowStageId): AccordionId {
  switch (stage) {
    case 'zones':
    case 'distribution':
      return 2;
    case 'archetypes':
    case 'rigidity':
      return 3;
    case 'fields':
      return 4;
    case 'solver':
      return 5;
    case 'final':
      return 1;
  }
}

function syncRangeControl(
  input: HTMLInputElement,
  val: number,
  expandMax = false,
): void {
  if (!Number.isFinite(val)) return;
  if (expandMax) {
    const curMax = Number(input.max);
    if (Number.isFinite(curMax) && val > curMax) {
      input.max = String(Math.ceil(val));
    }
  }
  const str = String(val);
  if (input.value !== str) {
    input.value = str;
  }
}

function syncTextInput(input: HTMLInputElement, nextVal: string): void {
  if (document.activeElement === input) return;
  if (input.value !== nextVal) {
    input.value = nextVal;
  }
}

// ---------------------------------------------------------------------------
// Small DOM Builders (Persistent Element Factories)
// ---------------------------------------------------------------------------

interface RangeRowHandle {
  row: HTMLDivElement;
  labelSpan: HTMLSpanElement;
  valSpan: HTMLSpanElement;
  input: HTMLInputElement;
}

function createRangeRow(opts: {
  label: string;
  min: number;
  max: number;
  step: number;
  testId?: string;
  prov?: string;
  onInput: (num: number) => void;
}): RangeRowHandle {
  const row = document.createElement('div');
  row.className = 'comp-field-row';
  if (opts.prov) row.setAttribute('data-prov', opts.prov);

  const lbl = document.createElement('div');
  lbl.className = 'comp-field-label';
  const labelSpan = document.createElement('span');
  labelSpan.textContent = opts.label;
  const valSpan = document.createElement('span');
  valSpan.className = 'comp-field-val';
  lbl.append(labelSpan, valSpan);

  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'comp-range';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);
  input.setAttribute('aria-label', opts.label);
  if (opts.testId) input.dataset.testid = opts.testId;
  input.addEventListener('input', () => {
    const n = Number(input.value);
    if (Number.isFinite(n)) opts.onInput(n);
  });

  row.append(lbl, input);
  return { row, labelSpan, valSpan, input };
}

interface AccordionCardHandle {
  id: AccordionId;
  card: HTMLElement;
  headBtn: HTMLButtonElement;
  badgeEl: HTMLSpanElement;
  body: HTMLDivElement;
}

function createAccordionCard(opts: {
  id: AccordionId;
  title: string;
  fullTitle: string;
  prov?: string;
  onToggle: (id: AccordionId) => void;
}): AccordionCardHandle {
  const card = document.createElement('section');
  card.className = 'comp-accordion-card';
  card.dataset.testid = `rules-accordion-${opts.id}`;
  card.setAttribute('aria-label', opts.fullTitle);
  if (opts.prov) card.setAttribute('data-prov', opts.prov);

  const headBtn = document.createElement('button');
  headBtn.type = 'button';
  headBtn.className = 'comp-accordion-head';
  headBtn.title = opts.fullTitle;
  headBtn.setAttribute('aria-expanded', 'false');

  const titleWrap = document.createElement('span');
  titleWrap.className = 'comp-accordion-title';
  const numSpan = document.createElement('span');
  numSpan.className = 'comp-accordion-num';
  numSpan.textContent = String(opts.id);
  const titleText = document.createElement('span');
  titleText.textContent = opts.title;
  titleWrap.append(numSpan, titleText);

  const badgeEl = document.createElement('span');
  badgeEl.className = 'comp-accordion-badge';

  headBtn.append(titleWrap, badgeEl);
  headBtn.addEventListener('click', () => opts.onToggle(opts.id));

  const body = document.createElement('div');
  body.className = 'comp-accordion-body';

  card.append(headBtn, body);
  return { id: opts.id, card, headBtn, badgeEl, body };
}

// ---------------------------------------------------------------------------
// Main Versione B Mount
// ---------------------------------------------------------------------------

export function mountRulesVersion(
  container: HTMLElement,
  initialCtx: ComposerViewContext,
  callbacks: ComposerViewCallbacks,
): ComposerVersionHandle {
  let ctx = initialCtx;
  let openCard: AccordionId | null = 2;
  let selectedZoneId = initialCtx.spec.zones[0]?.id ?? '';
  let selectedFieldId = initialCtx.spec.spatialFields[0]?.id ?? '';
  let lastFiniteOverlaps =
    initialCtx.spec.solver.maxAllowedRigidOverlaps < 99
      ? clamp(Math.round(initialCtx.spec.solver.maxAllowedRigidOverlaps), 0, 5)
      : 0;
  let viewMenuOpen = false;
  let isEmittingFromGraph = false;
  let lastZoneChipsSig = '';
  let lastFieldChipsSig = '';
  let lastArchetypesSig = '';

  const presets = listScenePopulationPresets();

  // Root 2-column layout
  const root = document.createElement('div');
  root.className = 'comp-rules';

  // Left Column: Rule Stack Rail
  const rail = document.createElement('aside');
  rail.className = 'comp-rules-rail';
  rail.setAttribute('aria-label', 'Regole e Campi');

  // Right Column: Context Bar + Persistent Canvas
  const stage = document.createElement('section');
  stage.className = 'comp-stage';

  // =========================================================================
  // Right Column: Slim Context Bar + Canvas
  // =========================================================================

  const contextBar = document.createElement('div');
  contextBar.className = 'comp-context-bar';

  const contextLeft = document.createElement('div');
  contextLeft.className = 'comp-context-left';

  const topPresetWrap = document.createElement('div');
  topPresetWrap.className = 'comp-pill-wrap';
  topPresetWrap.setAttribute('data-prov', 'U2');
  topPresetWrap.setAttribute('data-prov-inline', 'true');
  const topPresetBtns = new Map<string, HTMLButtonElement>();
  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = PRESET_SHORT_LABELS[preset.id] ?? preset.title;
    const hint = PRESET_ATTEMPT_HINTS[preset.id];
    btn.title = hint ? `${preset.title} · ${hint}` : preset.title;
    btn.dataset.presetKey = preset.id;
    btn.dataset.testid = `preset-pill-${preset.id}`;
    btn.addEventListener('click', () => callbacks.onSelectPreset(preset.id));
    topPresetBtns.set(preset.id, btn);
    topPresetWrap.append(btn);
  }

  const topToggleAttemptBtn = document.createElement('button');
  topToggleAttemptBtn.type = 'button';
  topToggleAttemptBtn.className = 'comp-btn';
  topToggleAttemptBtn.style.fontWeight = '600';
  topToggleAttemptBtn.style.borderColor = 'var(--comp-border-strong)';
  topToggleAttemptBtn.dataset.testid = 'btn-toggle-attempt';
  topToggleAttemptBtn.dataset.prov = 'U2';
  topToggleAttemptBtn.textContent = 'Copia ↔ Variazione';
  topToggleAttemptBtn.title = 'Alterna in un clic tra Tentativo 1 (Copia esatta) e Tentativo 2 (Variazione libera)';
  topToggleAttemptBtn.setAttribute('aria-pressed', 'false');
  topToggleAttemptBtn.addEventListener('click', () => {
    const nextId =
      ctx.activePresetKey === ATTEMPT_COPY_ID ? ATTEMPT_VARIATION_ID : ATTEMPT_COPY_ID;
    callbacks.onSelectPreset(nextId);
  });

  const topSeedBtn = document.createElement('button');
  topSeedBtn.type = 'button';
  topSeedBtn.className = 'comp-btn';
  topSeedBtn.dataset.testid = 'btn-roll-seed';
  topSeedBtn.title = 'Genera un nuovo seme casuale';
  topSeedBtn.addEventListener('click', () => callbacks.onRollSeed());

  contextLeft.append(topPresetWrap, topToggleAttemptBtn, topSeedBtn);

  const contextRight = document.createElement('div');
  contextRight.className = 'comp-context-right';

  // Unique [data-testid="solver-status-badge"] visible without scrolling
  const solverStatusBtn = document.createElement('button');
  solverStatusBtn.type = 'button';
  solverStatusBtn.className = 'comp-status-pill';
  solverStatusBtn.dataset.testid = 'solver-status-badge';
  solverStatusBtn.setAttribute('data-prov', 'A2');
  solverStatusBtn.setAttribute('data-prov-inline', 'true');
  const solverStatusDot = document.createElement('span');
  solverStatusDot.className = 'comp-status-dot';
  const solverStatusText = document.createElement('span');
  solverStatusBtn.append(solverStatusDot, solverStatusText);
  solverStatusBtn.addEventListener('click', () => {
    callbacks.onUpdateOverlays({ bounds: !ctx.overlays.bounds });
  });

  // Vista ▾ popover
  const viewPopoverWrap = document.createElement('div');
  viewPopoverWrap.className = 'comp-popover-wrap';

  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.className = 'comp-btn';
  viewBtn.dataset.testid = 'btn-view-menu';
  viewBtn.textContent = 'Vista ▾';
  viewBtn.setAttribute('aria-haspopup', 'true');
  viewBtn.setAttribute('aria-expanded', 'false');

  const viewMenu = document.createElement('div');
  viewMenu.className = 'comp-view-menu';
  viewMenu.setAttribute('role', 'menu');
  viewMenu.hidden = true;

  const viewMenuHeading = document.createElement('div');
  viewMenuHeading.className = 'comp-menu-heading';
  viewMenuHeading.textContent = 'Livelli diagnostici';
  viewMenu.append(viewMenuHeading);

  const overlayCheckboxes = new Map<keyof ComposerOverlayFlags, HTMLInputElement>();
  for (const item of OVERLAY_ITEMS) {
    const lbl = document.createElement('label');
    lbl.className = 'comp-menu-check';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.overlayKey = item.key;
    cb.addEventListener('change', () => {
      callbacks.onUpdateOverlays({ [item.key]: cb.checked });
    });
    const txt = document.createElement('span');
    txt.textContent = item.label;
    lbl.append(cb, txt);
    overlayCheckboxes.set(item.key, cb);
    viewMenu.append(lbl);
  }

  const viewSep = document.createElement('div');
  viewSep.className = 'comp-menu-sep';
  viewMenu.append(viewSep);

  const monoCheckLbl = document.createElement('label');
  monoCheckLbl.className = 'comp-menu-check';
  const monoCheckCb = document.createElement('input');
  monoCheckCb.type = 'checkbox';
  monoCheckCb.addEventListener('change', () => {
    const checked = monoCheckCb.checked;
    callbacks.onSpecChange(
      (prev) => ({ ...prev, monochromeBlack: checked }),
      { historyLabel: checked ? 'Inchiostro monocromo' : 'Mostra accenti colore' },
    );
  });
  const monoCheckSpan = document.createElement('span');
  monoCheckSpan.textContent = 'Inchiostro monocromo';
  monoCheckLbl.append(monoCheckCb, monoCheckSpan);
  viewMenu.append(monoCheckLbl);

  const fitViewBtn = document.createElement('button');
  fitViewBtn.type = 'button';
  fitViewBtn.className = 'comp-menu-item';
  fitViewBtn.textContent = 'Adatta vista (Fit)';
  fitViewBtn.addEventListener('click', () => {
    canvasHandle.fitToBounds();
    setViewMenuOpen(false);
  });
  viewMenu.append(fitViewBtn);

  viewPopoverWrap.append(viewBtn, viewMenu);
  contextRight.append(solverStatusBtn, viewPopoverWrap);
  contextBar.append(contextLeft, contextRight);

  function setViewMenuOpen(open: boolean): void {
    viewMenuOpen = open;
    viewMenu.hidden = !open;
    viewBtn.classList.toggle('is-active', open);
    viewBtn.setAttribute('aria-expanded', String(open));
  }

  viewBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setViewMenuOpen(!viewMenuOpen);
  });

  const canvasHost = document.createElement('div');
  canvasHost.className = 'comp-canvas-host';

  stage.append(contextBar, canvasHost);

  // Persistent interactive SVG canvas (direct drag works seamlessly in Version B)
  const canvasHandle: ComposerCanvasHandle = mountComposerCanvas(canvasHost, {
    initialContext: initialCtx,
    callbacks,
    showHintPill: true,
    showCamControls: true,
    showScaleBar: true,
  });

  // =========================================================================
  // Gentle Preview Sync Helper
  // =========================================================================

  function computeHighlightForCard(cardId: AccordionId | null): CanvasHighlightLayer | null {
    if (cardId === 2) {
      return {
        activeStage: 'zones',
        dimFinishedInk: false,
        focusZoneId: selectedZoneId || null,
      };
    }
    if (cardId === 4) {
      return {
        activeStage: 'fields',
        dimFinishedInk: false,
        focusFieldId: selectedFieldId || null,
      };
    }
    if (cardId === 5) {
      return {
        activeStage: 'solver',
        dimFinishedInk: false,
      };
    }
    return null;
  }

  function applyOpenCardVisuals(): void {
    for (const c of allCards) {
      const isOpen = openCard === c.id;
      c.card.classList.toggle('is-open', isOpen);
      c.headBtn.setAttribute('aria-expanded', String(isOpen));
    }
  }

  function setOpenCard(next: AccordionId | null, emitHighlight: boolean): void {
    openCard = next;
    applyOpenCardVisuals();
    if (emitHighlight) {
      callbacks.onSetHighlight(computeHighlightForCard(openCard));
    }
    if (openCard === 4) {
      syncFieldGraphEditor(true);
    }
  }

  function handleAccordionToggle(id: AccordionId): void {
    const next: AccordionId | null = openCard === id ? null : id;
    setOpenCard(next, true);
  }

  // =========================================================================
  // Card 1 — Foglio & Margini
  // =========================================================================

  const card1 = createAccordionCard({
    id: 1,
    title: 'Foglio & Margini',
    fullTitle: 'Foglio & Margini',
    onToggle: handleAccordionToggle,
  });

  // Format pills + Swap W/H
  const formatRow = document.createElement('div');
  formatRow.className = 'comp-field-row';
  const formatLbl = document.createElement('div');
  formatLbl.className = 'comp-field-label';
  const formatTitleSpan = document.createElement('span');
  formatTitleSpan.textContent = 'Formato foglio';
  const sheetDimsVal = document.createElement('span');
  sheetDimsVal.className = 'comp-field-val';
  formatLbl.append(formatTitleSpan, sheetDimsVal);

  const formatLine = document.createElement('div');
  formatLine.className = 'comp-field-inline';

  const formatSeg = document.createElement('div');
  formatSeg.className = 'comp-seg-group';
  const formatBtns = new Map<Exclude<CanvasFormatId, 'custom'>, HTMLButtonElement>();
  for (const item of FORMAT_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.textContent = item.label;
    btn.dataset.formatId = item.id;
    btn.addEventListener('click', () => {
      const dims = CANVAS_FORMATS[item.id];
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          sheet: {
            ...prev.sheet,
            format: item.id,
            widthMm: dims.widthMm,
            heightMm: dims.heightMm,
          },
        }),
        { historyLabel: `Formato ${item.label}` },
      );
    });
    formatBtns.set(item.id, btn);
    formatSeg.append(btn);
  }

  const swapWhBtn = document.createElement('button');
  swapWhBtn.type = 'button';
  swapWhBtn.className = 'comp-icon-btn';
  swapWhBtn.textContent = '⇄';
  swapWhBtn.title = 'Alterna Verticale / Orizzontale';
  swapWhBtn.setAttribute('aria-label', 'Alterna orientamento foglio');
  swapWhBtn.dataset.testid = 'btn-swap-wh';
  swapWhBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        sheet: orientSheetSpec(
          prev.sheet,
          prev.sheet.widthMm <= prev.sheet.heightMm ? 'landscape' : 'portrait',
        ),
      }),
      { historyLabel: 'Scambia orientamento foglio' },
    );
  });

  formatLine.append(formatSeg, swapWhBtn);

  // Portrait / Landscape quick flip (via orientSheetSpec)
  const orientLine = document.createElement('div');
  orientLine.className = 'comp-field-inline';
  const orientLbl = document.createElement('span');
  orientLbl.className = 'comp-field-label';
  orientLbl.textContent = 'Orientamento';

  const orientSeg = document.createElement('div');
  orientSeg.className = 'comp-seg-group';
  orientSeg.dataset.testid = 'sheet-orientation-group';

  const orientPortraitBtn = document.createElement('button');
  orientPortraitBtn.type = 'button';
  orientPortraitBtn.className = 'comp-seg-btn';
  orientPortraitBtn.textContent = 'Verticale';
  orientPortraitBtn.dataset.sheetOrientation = 'portrait';
  orientPortraitBtn.dataset.testid = 'btn-orient-portrait';
  orientPortraitBtn.setAttribute('aria-pressed', 'false');
  orientPortraitBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        sheet: orientSheetSpec(prev.sheet, 'portrait'),
      }),
      { historyLabel: 'Orientamento verticale' },
    );
  });

  const orientLandscapeBtn = document.createElement('button');
  orientLandscapeBtn.type = 'button';
  orientLandscapeBtn.className = 'comp-seg-btn';
  orientLandscapeBtn.textContent = 'Orizzontale';
  orientLandscapeBtn.dataset.sheetOrientation = 'landscape';
  orientLandscapeBtn.dataset.testid = 'btn-orient-landscape';
  orientLandscapeBtn.setAttribute('aria-pressed', 'false');
  orientLandscapeBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        sheet: orientSheetSpec(prev.sheet, 'landscape'),
      }),
      { historyLabel: 'Orientamento orizzontale' },
    );
  });

  orientSeg.append(orientPortraitBtn, orientLandscapeBtn);
  orientLine.append(orientLbl, orientSeg);

  formatRow.append(formatLbl, formatLine, orientLine);

  // Margin slider
  const marginSlider = createRangeRow({
    label: 'Margini (mm)',
    min: 0,
    max: 45,
    step: 1,
    onInput: (mm) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          sheet: {
            ...prev.sheet,
            marginMm: mm,
            marginEdges: undefined,
          },
        }),
        { historyLabel: 'Margini foglio', coalesceKey: 'sheet-margin' },
      );
    },
  });

  // Rispetta margini toggle
  const respectMarginsLbl = document.createElement('label');
  respectMarginsLbl.className = 'comp-check-row';
  const respectMarginsCb = document.createElement('input');
  respectMarginsCb.type = 'checkbox';
  respectMarginsCb.addEventListener('change', () => {
    const checked = respectMarginsCb.checked;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        solver: { ...prev.solver, respectMargins: checked },
      }),
      { historyLabel: checked ? 'Rispetta margini ON' : 'Rispetta margini OFF' },
    );
  });
  const respectMarginsSpan = document.createElement('span');
  respectMarginsSpan.textContent = 'Rispetta margini';
  respectMarginsLbl.append(respectMarginsCb, respectMarginsSpan);

  // Seed input + 🎲 roll button
  const seedRow = document.createElement('div');
  seedRow.className = 'comp-field-row';
  const seedLbl = document.createElement('div');
  seedLbl.className = 'comp-field-label';
  const seedTitle = document.createElement('span');
  seedTitle.textContent = 'Seme deterministico';
  seedLbl.append(seedTitle);

  const seedInline = document.createElement('div');
  seedInline.className = 'comp-field-inline';
  const seedInput = document.createElement('input');
  seedInput.type = 'text';
  seedInput.className = 'comp-input';
  seedInput.style.flex = '1 1 auto';
  seedInput.setAttribute('aria-label', 'Seme composizione');
  seedInput.addEventListener('input', () => {
    const raw = seedInput.value;
    callbacks.onSpecChange(
      (prev) => ({ ...prev, seed: raw }),
      { historyLabel: 'Modifica seme', coalesceKey: 'sheet-seed' },
    );
  });
  const card1RollBtn = document.createElement('button');
  card1RollBtn.type = 'button';
  card1RollBtn.className = 'comp-btn';
  card1RollBtn.textContent = '🎲 Nuovo';
  card1RollBtn.title = 'Genera un nuovo seme casuale';
  card1RollBtn.addEventListener('click', () => callbacks.onRollSeed());
  seedInline.append(seedInput, card1RollBtn);
  seedRow.append(seedLbl, seedInline);

  // Preset chips
  const card1PresetsRow = document.createElement('div');
  card1PresetsRow.className = 'comp-field-row';
  card1PresetsRow.setAttribute('data-prov', 'U2');
  const card1PresetsLbl = document.createElement('div');
  card1PresetsLbl.className = 'comp-field-label';
  card1PresetsLbl.textContent = 'Preset compositivi';
  const card1PresetGrid = document.createElement('div');
  card1PresetGrid.className = 'comp-mini-preset-grid';
  const card1PresetBtns = new Map<string, HTMLButtonElement>();
  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-btn';
    btn.textContent = PRESET_SHORT_LABELS[preset.id] ?? preset.title;
    const hint = PRESET_ATTEMPT_HINTS[preset.id];
    btn.title = hint ? `${preset.title} · ${hint}` : preset.title;
    btn.dataset.presetId = preset.id;
    btn.addEventListener('click', () => callbacks.onSelectPreset(preset.id));
    card1PresetBtns.set(preset.id, btn);
    card1PresetGrid.append(btn);
  }
  card1PresetsRow.append(card1PresetsLbl, card1PresetGrid);

  card1.body.append(
    formatRow,
    marginSlider.row,
    respectMarginsLbl,
    seedRow,
    card1PresetsRow,
  );

  // =========================================================================
  // Card 2 — Aree di Partenza (Semina) (DEFAULT OPEN, data-prov="U1")
  // =========================================================================

  const card2 = createAccordionCard({
    id: 2,
    title: 'Aree di Partenza',
    fullTitle: 'Aree di Partenza (Semina)',
    prov: 'U1',
    onToggle: handleAccordionToggle,
  });

  function updateActiveZone(
    updater: (z: SpawnZone) => SpawnZone,
    opts?: { historyLabel?: string; coalesceKey?: string },
  ): void {
    const targetId = selectedZoneId || ctx.spec.zones[0]?.id;
    if (!targetId) return;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => (z.id === targetId ? updater(z) : z)),
      }),
      opts,
    );
  }

  // Zone chips + Add / Duplicate / Delete
  const zoneHeaderRow = document.createElement('div');
  zoneHeaderRow.className = 'comp-field-row';
  const zoneChipsWrap = document.createElement('div');
  zoneChipsWrap.className = 'comp-zone-chips';

  const zoneActionsRow = document.createElement('div');
  zoneActionsRow.className = 'comp-pill-wrap';

  const addZoneBtn = document.createElement('button');
  addZoneBtn.type = 'button';
  addZoneBtn.className = 'comp-btn';
  addZoneBtn.dataset.testid = 'btn-add-zone';
  addZoneBtn.textContent = '+ Aggiungi';
  addZoneBtn.addEventListener('click', () => {
    const newId = nextUniqueId(
      'zone',
      ctx.spec.zones.map((z) => z.id),
    );
    const created = createDefaultSpawnZone('band', ctx.spec.zones.length);
    const nextZone: SpawnZone = {
      ...created,
      id: newId,
      label: `Area ${ctx.spec.zones.length + 1}`,
    };
    selectedZoneId = nextZone.id;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: [...prev.zones, nextZone],
      }),
      { historyLabel: 'Aggiungi area di partenza' },
    );
    callbacks.onSelect({ kind: 'zone', zoneId: nextZone.id });
    if (openCard === 2) {
      callbacks.onSetHighlight(computeHighlightForCard(2));
    }
  });

  const dupZoneBtn = document.createElement('button');
  dupZoneBtn.type = 'button';
  dupZoneBtn.className = 'comp-btn';
  dupZoneBtn.dataset.testid = 'btn-duplicate-zone';
  dupZoneBtn.textContent = 'Duplica';
  dupZoneBtn.addEventListener('click', () => {
    const cur = getActiveZone();
    if (!cur) return;
    const newId = nextUniqueId(
      'zone',
      ctx.spec.zones.map((z) => z.id),
    );
    const dx = 0.05;
    const dy = 0.06;
    const copy: SpawnZone = {
      ...cur,
      id: newId,
      label: `${cur.label} copia`,
      origin: {
        x: clamp(cur.origin.x + dx, 0.06, 0.94),
        y: clamp(cur.origin.y + dy, 0.06, 0.94),
      },
      end: cur.end
        ? {
            x: clamp(cur.end.x + dx, 0.06, 0.94),
            y: clamp(cur.end.y + dy, 0.06, 0.94),
          }
        : undefined,
      size: { ...cur.size },
      groundRibbon: cur.groundRibbon
        ? {
            ...cur.groundRibbon,
            spineControlPoints: cur.groundRibbon.spineControlPoints?.map((pt) => ({
              x: clamp(pt.x + dx, 0.04, 0.96),
              y: clamp(pt.y + dy, 0.04, 0.96),
            })),
          }
        : undefined,
      assignedArchetypes: cur.assignedArchetypes
        ? cur.assignedArchetypes.map((e) => ({ ...e }))
        : undefined,
    };
    selectedZoneId = copy.id;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: [...prev.zones, copy],
      }),
      { historyLabel: 'Duplica area di partenza' },
    );
    callbacks.onSelect({ kind: 'zone', zoneId: copy.id });
    if (openCard === 2) {
      callbacks.onSetHighlight(computeHighlightForCard(2));
    }
  });

  const delZoneBtn = document.createElement('button');
  delZoneBtn.type = 'button';
  delZoneBtn.className = 'comp-btn is-danger';
  delZoneBtn.dataset.testid = 'btn-delete-zone';
  delZoneBtn.textContent = 'Elimina';
  delZoneBtn.addEventListener('click', () => {
    if (ctx.spec.zones.length <= 1) return;
    const targetId = selectedZoneId || ctx.spec.zones[0]?.id;
    if (!targetId) return;
    const remaining = ctx.spec.zones.filter((z) => z.id !== targetId);
    selectedZoneId = remaining[0]?.id ?? '';
    callbacks.onSpecChange(
      (prev) => {
        const nextOverrides = { ...prev.manualOverrides };
        for (const key of Object.keys(nextOverrides)) {
          if (key.startsWith(`${targetId}:`)) delete nextOverrides[key];
        }
        return {
          ...prev,
          zones: prev.zones.filter((z) => z.id !== targetId),
          manualOverrides: nextOverrides,
        };
      },
      { historyLabel: 'Elimina area di partenza' },
    );
    callbacks.onSelect(
      selectedZoneId ? { kind: 'zone', zoneId: selectedZoneId } : { kind: 'none' },
    );
    if (openCard === 2) {
      callbacks.onSetHighlight(computeHighlightForCard(2));
    }
  });

  zoneActionsRow.append(addZoneBtn, dupZoneBtn, delZoneBtn);
  zoneHeaderRow.append(zoneChipsWrap, zoneActionsRow);

  const zoneEmptyNote = document.createElement('div');
  zoneEmptyNote.className = 'comp-telemetry-strip';
  zoneEmptyNote.textContent =
    'Foglio bianco — premi «+ Aggiungi» per creare un’area di partenza.';
  zoneEmptyNote.hidden = true;

  const zoneFieldsWrap = document.createElement('div');
  zoneFieldsWrap.style.display = 'flex';
  zoneFieldsWrap.style.flexDirection = 'column';
  zoneFieldsWrap.style.gap = '10px';

  // Enabled toggle for active zone
  const zoneEnabledRow = document.createElement('div');
  zoneEnabledRow.className = 'comp-field-inline';
  const zoneEnabledLbl = document.createElement('label');
  zoneEnabledLbl.className = 'comp-check-row';
  const zoneEnabledCb = document.createElement('input');
  zoneEnabledCb.type = 'checkbox';
  zoneEnabledCb.addEventListener('change', () => {
    const enabled = zoneEnabledCb.checked;
    updateActiveZone((z) => ({ ...z, enabled }), {
      historyLabel: enabled ? 'Attiva area' : 'Disattiva area',
    });
  });
  const zoneEnabledText = document.createElement('span');
  zoneEnabledText.textContent = 'Area attiva';
  zoneEnabledLbl.append(zoneEnabledCb, zoneEnabledText);
  const zoneActiveNameEl = document.createElement('span');
  zoneActiveNameEl.className = 'comp-field-val';
  zoneEnabledRow.append(zoneEnabledLbl, zoneActiveNameEl);

  // Shape pills
  const shapeRow = document.createElement('div');
  shapeRow.className = 'comp-field-row';
  const shapeLbl = document.createElement('div');
  shapeLbl.className = 'comp-field-label';
  shapeLbl.textContent = 'Forma';
  const shapePills = document.createElement('div');
  shapePills.className = 'comp-pill-wrap';
  const shapeBtns = new Map<SpawnZoneShape, HTMLButtonElement>();
  for (const s of ZONE_SHAPES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = s.label;
    btn.dataset.zoneShape = s.id;
    btn.addEventListener('click', () => {
      updateActiveZone((z) => convertZoneShape(z, s.id), {
        historyLabel: `Forma area: ${s.label}`,
      });
    });
    shapeBtns.set(s.id, btn);
    shapePills.append(btn);
  }
  shapeRow.append(shapeLbl, shapePills);

  // Distribution pills
  const distRow = document.createElement('div');
  distRow.className = 'comp-field-row';
  distRow.setAttribute('data-prov', 'A1');
  const distLbl = document.createElement('div');
  distLbl.className = 'comp-field-label';
  distLbl.textContent = 'Distribuzione';
  const distPills = document.createElement('div');
  distPills.className = 'comp-pill-wrap';
  const distBtns = new Map<SpawnDistributionLaw, HTMLButtonElement>();
  for (const d of ZONE_DISTRIBUTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = d.label;
    btn.dataset.zoneDistribution = d.id;
    btn.addEventListener('click', () => {
      updateActiveZone((z) => ({ ...z, distribution: d.id }), {
        historyLabel: `Distribuzione: ${d.label}`,
      });
    });
    distBtns.set(d.id, btn);
    distPills.append(btn);
  }
  distRow.append(distLbl, distPills);

  // Count slider (0..60)
  const zoneCountSlider = createRangeRow({
    label: 'Numero elementi',
    min: 0,
    max: 60,
    step: 1,
    testId: 'zone-count-slider',
    onInput: (count) => {
      updateActiveZone((z) => ({ ...z, count: Math.round(count) }), {
        historyLabel: 'Numero elementi area',
        coalesceKey: `zone-count:${selectedZoneId}`,
      });
    },
  });

  // Min spacing + Reach
  const spacingReachGrid = document.createElement('div');
  spacingReachGrid.className = 'comp-field-grid';

  const minSpacingSlider = createRangeRow({
    label: 'Spaziatura min',
    min: 0,
    max: 80,
    step: 1,
    onInput: (mm) => {
      updateActiveZone((z) => ({ ...z, minSpacingMm: mm }), {
        historyLabel: 'Spaziatura minima',
        coalesceKey: `zone-spacing:${selectedZoneId}`,
      });
    },
  });

  const reachSlider = createRangeRow({
    label: 'Slancio / Reach',
    min: 0,
    max: 220,
    step: 2,
    onInput: (mm) => {
      updateActiveZone((z) => ({ ...z, reachMm: mm }), {
        historyLabel: 'Slancio connettori',
        coalesceKey: `zone-reach:${selectedZoneId}`,
      });
    },
  });
  spacingReachGrid.append(minSpacingSlider.row, reachSlider.row);

  // Growth angle mode + Growth angle + Fan spread
  const angleModeRow = document.createElement('div');
  angleModeRow.className = 'comp-field-row';
  const angleModeLbl = document.createElement('div');
  angleModeLbl.className = 'comp-field-label';
  angleModeLbl.textContent = 'Modalità angolo';
  const angleModePills = document.createElement('div');
  angleModePills.className = 'comp-pill-wrap';
  const angleModeBtns = new Map<SpawnZone['growthAngleMode'], HTMLButtonElement>();
  for (const m of GROWTH_ANGLE_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = m.label;
    btn.dataset.angleMode = m.id;
    btn.addEventListener('click', () => {
      updateActiveZone((z) => ({ ...z, growthAngleMode: m.id }), {
        historyLabel: `Modalità angolo: ${m.label}`,
      });
    });
    angleModeBtns.set(m.id, btn);
    angleModePills.append(btn);
  }
  angleModeRow.append(angleModeLbl, angleModePills);

  const angleGrid = document.createElement('div');
  angleGrid.className = 'comp-field-grid';
  const growthAngleSlider = createRangeRow({
    label: 'Angolo crescita',
    min: -180,
    max: 180,
    step: 1,
    onInput: (deg) => {
      updateActiveZone((z) => ({ ...z, growthAngleDeg: deg }), {
        historyLabel: 'Angolo crescita',
        coalesceKey: `zone-angle:${selectedZoneId}`,
      });
    },
  });
  const fanSpreadSlider = createRangeRow({
    label: 'Ventaglio',
    min: 0,
    max: 180,
    step: 1,
    onInput: (deg) => {
      updateActiveZone((z) => ({ ...z, fanSpreadDeg: deg }), {
        historyLabel: 'Apertura ventaglio',
        coalesceKey: `zone-fan:${selectedZoneId}`,
      });
    },
  });
  angleGrid.append(growthAngleSlider.row, fanSpreadSlider.row);

  // X / Y / Width / Height sliders
  const xywhGrid = document.createElement('div');
  xywhGrid.className = 'comp-field-grid';

  const zoneXSlider = createRangeRow({
    label: 'Posizione X',
    min: 5,
    max: 95,
    step: 1,
    onInput: (pct) => {
      updateActiveZone(
        (z) => {
          const m = getZoneRectMetrics(z);
          return applyZoneCenter(z, pct / 100, m.cy);
        },
        { historyLabel: 'Posizione X area', coalesceKey: `zone-x:${selectedZoneId}` },
      );
    },
  });

  const zoneYSlider = createRangeRow({
    label: 'Posizione Y',
    min: 5,
    max: 95,
    step: 1,
    onInput: (pct) => {
      updateActiveZone(
        (z) => {
          const m = getZoneRectMetrics(z);
          return applyZoneCenter(z, m.cx, pct / 100);
        },
        { historyLabel: 'Posizione Y area', coalesceKey: `zone-y:${selectedZoneId}` },
      );
    },
  });

  const zoneWSlider = createRangeRow({
    label: 'Larghezza',
    min: 5,
    max: 95,
    step: 1,
    onInput: (pct) => {
      updateActiveZone((z) => applyZoneWidth(z, pct / 100), {
        historyLabel: 'Larghezza area',
        coalesceKey: `zone-w:${selectedZoneId}`,
      });
    },
  });

  const zoneHSlider = createRangeRow({
    label: 'Altezza',
    min: 2,
    max: 95,
    step: 1,
    onInput: (pct) => {
      updateActiveZone((z) => ({ ...z, size: { ...z.size, y: pct / 100 } }), {
        historyLabel: 'Altezza area',
        coalesceKey: `zone-h:${selectedZoneId}`,
      });
    },
  });

  xywhGrid.append(zoneXSlider.row, zoneYSlider.row, zoneWSlider.row, zoneHSlider.row);

  // Conditional arc bulge slider (for shape === 'arc-curve')
  const arcBulgeSlider = createRangeRow({
    label: 'Curvatura arco',
    min: -60,
    max: 60,
    step: 2,
    onInput: (pct) => {
      updateActiveZone((z) => ({ ...z, arcBulge: pct / 100 }), {
        historyLabel: 'Curvatura arco',
        coalesceKey: `zone-bulge:${selectedZoneId}`,
      });
    },
  });

  // Ground ribbon style + spine continuity + spine guide toggle
  const groundRow = document.createElement('div');
  groundRow.className = 'comp-field-row';
  groundRow.setAttribute('data-prov', 'U2');
  const groundLbl = document.createElement('div');
  groundLbl.className = 'comp-field-label';
  groundLbl.textContent = 'Terreno / Nastro continuo';
  const groundPills = document.createElement('div');
  groundPills.className = 'comp-pill-wrap';
  const groundBtns = new Map<GroundRibbonSpec['style'], HTMLButtonElement>();
  for (const g of GROUND_STYLES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = g.label;
    btn.dataset.groundStyle = g.id;
    btn.addEventListener('click', () => {
      updateActiveZone(
        (z) => ({
          ...z,
          groundRibbon:
            g.id === 'none'
              ? patchGroundRibbon(z, {
                  enabled: false,
                  style: 'none',
                  ribbonFoldStyle: undefined,
                })
              : patchGroundRibbon(z, {
                  enabled: true,
                  style: g.id,
                  ribbonFoldStyle: g.id,
                }),
        }),
        { historyLabel: `Terreno / Nastro: ${g.label}` },
      );
    });
    groundBtns.set(g.id, btn);
    groundPills.append(btn);
  }

  // Spine continuity (G0 | G1 | G2) + Guida spina toggle (shown when ribbon active)
  const groundSpineControls = document.createElement('div');
  groundSpineControls.style.display = 'flex';
  groundSpineControls.style.flexDirection = 'column';
  groundSpineControls.style.gap = '6px';
  groundSpineControls.style.marginTop = '4px';
  groundSpineControls.hidden = true;

  const ribbonContLine = document.createElement('div');
  ribbonContLine.className = 'comp-field-inline';
  const ribbonContLbl = document.createElement('span');
  ribbonContLbl.className = 'comp-field-label';
  ribbonContLbl.textContent = 'Continuità spina';
  const ribbonContSeg = document.createElement('div');
  ribbonContSeg.className = 'comp-seg-group';
  ribbonContSeg.dataset.testid = 'rules-ribbon-continuity';
  const ribbonContBtns = new Map<SpineContinuityOptionId, HTMLButtonElement>();
  for (const item of SPINE_CONTINUITY_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.textContent = item.label;
    btn.title = item.title;
    btn.dataset.spineContinuity = item.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      updateActiveZone(
        (z) => ({
          ...z,
          groundRibbon: patchGroundRibbon(z, { spineContinuity: item.id }),
        }),
        { historyLabel: `Continuità spina: ${item.label}` },
      );
    });
    ribbonContBtns.set(item.id, btn);
    ribbonContSeg.append(btn);
  }
  ribbonContLine.append(ribbonContLbl, ribbonContSeg);

  const ribbonGuideLbl = document.createElement('label');
  ribbonGuideLbl.className = 'comp-check-row';
  const ribbonGuideCb = document.createElement('input');
  ribbonGuideCb.type = 'checkbox';
  ribbonGuideCb.dataset.testid = 'toggle-ribbon-spine-guide';
  ribbonGuideCb.addEventListener('change', () => {
    const show = ribbonGuideCb.checked;
    updateActiveZone(
      (z) => ({
        ...z,
        groundRibbon: patchGroundRibbon(z, { showSpineGuide: show }),
      }),
      { historyLabel: show ? 'Guida spina ON' : 'Guida spina OFF' },
    );
  });
  const ribbonGuideSpan = document.createElement('span');
  ribbonGuideSpan.textContent = 'Guida spina';
  ribbonGuideLbl.append(ribbonGuideCb, ribbonGuideSpan);

  groundSpineControls.append(ribbonContLine, ribbonGuideLbl);
  groundRow.append(groundLbl, groundPills, groundSpineControls);

  zoneFieldsWrap.append(
    zoneEnabledRow,
    shapeRow,
    distRow,
    zoneCountSlider.row,
    spacingReachGrid,
    angleModeRow,
    angleGrid,
    xywhGrid,
    arcBulgeSlider.row,
    groundRow,
  );

  card2.body.append(zoneHeaderRow, zoneEmptyNote, zoneFieldsWrap);

  // =========================================================================
  // Card 3 — Mix Tipologie & Rigidezza (data-prov="U1")
  // =========================================================================

  const card3 = createAccordionCard({
    id: 3,
    title: 'Mix & Rigidezza',
    fullTitle: 'Mix Tipologie & Rigidezza',
    prov: 'U1',
    onToggle: handleAccordionToggle,
  });

  // Mode pills
  const mixModeRow = document.createElement('div');
  mixModeRow.className = 'comp-field-row';
  const mixModeLbl = document.createElement('div');
  mixModeLbl.className = 'comp-field-label';
  mixModeLbl.textContent = 'Modalità distribuzione tipologie';
  const mixModePills = document.createElement('div');
  mixModePills.className = 'comp-pill-wrap';
  const mixModeBtns = new Map<TypeMixMode, HTMLButtonElement>();
  for (const m of MIX_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = m.label;
    btn.dataset.mixMode = m.id;
    btn.addEventListener('click', () => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          typeMix: {
            ...prev.typeMix,
            mode: m.id,
            gradientAxis:
              m.id === 'spatial-gradient'
                ? (prev.typeMix.gradientAxis ?? 'x')
                : prev.typeMix.gradientAxis,
          },
        }),
        { historyLabel: `Modalità mix: ${m.label}` },
      );
    });
    mixModeBtns.set(m.id, btn);
    mixModePills.append(btn);
  }
  mixModeRow.append(mixModeLbl, mixModePills);

  // Conditional spatial-gradient sub-controls
  const mixGradWrap = document.createElement('div');
  mixGradWrap.className = 'comp-field-row';
  const mixGradLbl = document.createElement('div');
  mixGradLbl.className = 'comp-field-label';
  mixGradLbl.textContent = 'Asse gradiente tipologie';
  const mixGradPills = document.createElement('div');
  mixGradPills.className = 'comp-pill-wrap';
  const mixGradAxisBtns = new Map<
    Exclude<SpatialFieldAxis, 'index'>,
    HTMLButtonElement
  >();
  for (const ax of GRADIENT_AXES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = ax.label;
    btn.addEventListener('click', () => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          typeMix: { ...prev.typeMix, gradientAxis: ax.id },
        }),
        { historyLabel: `Asse gradiente: ${ax.label}` },
      );
    });
    mixGradAxisBtns.set(ax.id, btn);
    mixGradPills.append(btn);
  }
  const mixGradBlendSlider = createRangeRow({
    label: 'Sfumatura transizione',
    min: 0,
    max: 100,
    step: 5,
    onInput: (pct) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          typeMix: { ...prev.typeMix, gradientBlend: pct / 100 },
        }),
        { historyLabel: 'Sfumatura gradiente tipologie', coalesceKey: 'mix-blend' },
      );
    },
  });
  mixGradWrap.append(mixGradLbl, mixGradPills, mixGradBlendSlider.row);

  // Conditional zone-assigned context label
  const zoneMixHint = document.createElement('div');
  zoneMixHint.className = 'comp-field-label';
  zoneMixHint.hidden = true;

  // Compact 8-archetype grid (persistent sliders!)
  const archGrid = document.createElement('div');
  archGrid.className = 'comp-arch-grid';

  interface ArchCardControls {
    card: HTMLDivElement;
    valEl: HTMLSpanElement;
    slider: HTMLInputElement;
  }
  const archControls = new Map<ArchetypeId, ArchCardControls>();

  function setArchetypeWeight(archetypeId: ArchetypeId, nextWeight: number): void {
    const w = clamp(Math.round(nextWeight), 0, 10);
    callbacks.onSpecChange(
      (prev) => {
        const updateEntries = (list: TypeMixEntry[]): TypeMixEntry[] => {
          const existingIdx = list.findIndex((e) => e.archetypeId === archetypeId);
          if (w <= 0) {
            const filtered = list.filter((e) => e.archetypeId !== archetypeId);
            return filtered.length > 0
              ? filtered
              : [{ archetypeId, weight: 0 }];
          }
          if (existingIdx >= 0) {
            return list.map((e, i) =>
              i === existingIdx ? { ...e, weight: w } : e,
            );
          }
          return [...list, { archetypeId, weight: w }];
        };

        if (prev.typeMix.mode === 'zone-assigned') {
          const targetId = selectedZoneId || prev.zones[0]?.id;
          return {
            ...prev,
            zones: prev.zones.map((z) => {
              if (z.id !== targetId) return z;
              const base = z.assignedArchetypes?.length
                ? z.assignedArchetypes
                : prev.typeMix.entries;
              return {
                ...z,
                assignedArchetypes: updateEntries(base),
              };
            }),
          };
        }

        return {
          ...prev,
          typeMix: {
            ...prev.typeMix,
            entries: updateEntries(prev.typeMix.entries),
          },
        };
      },
      {
        historyLabel: `Peso tipologia ${archetypeId}`,
        coalesceKey: `arch-weight:${archetypeId}`,
      },
    );
  }

  function syncArchetypeGrid(spec: ScenePopulationSpec): void {
    const liveArchetypes = listElementArchetypes();
    const customObjects = spec.customObjects ?? [];
    const customIds = new Set(customObjects.map((co) => co.id));
    const archSig = liveArchetypes
      .map(
        (a) =>
          `${a.id}|${a.shortLabel}|${a.label}|${a.iconSvgPath}|${a.paramSignature ?? ''}|${
            customIds.has(a.id) ? 1 : 0
          }`,
      )
      .join('||');
    const customSig = customObjects
      .map(
        (co) =>
          `${co.id}|${co.name}|${co.shortLabel ?? ''}|${co.baseBodyKind}|${co.connectorStyle}|${co.scale}|${co.wobble}|${co.lobeCount}|${co.crownDensity}|${co.whiskerCount}|${co.accentDot ? 1 : 0}`,
      )
      .join('||');
    const sig = `${archSig}###${customSig}`;
    if (sig === lastArchetypesSig) return;

    lastArchetypesSig = sig;
    archControls.clear();
    const frag = document.createDocumentFragment();

    for (const arch of liveArchetypes) {
      const isCustom = customIds.has(arch.id);
      const card = document.createElement('div');
      card.className = 'comp-arch-card';
      card.dataset.archetypeId = arch.id;
      card.dataset.customObject = isCustom ? 'true' : 'false';
      card.title = isCustom
        ? `${arch.label} (oggetto personalizzato) — ${arch.description}`
        : `${arch.label} — ${arch.description}`;

      const top = document.createElement('div');
      top.className = 'comp-arch-top';

      const iconSvg = document.createElementNS(SVG_NS, 'svg');
      iconSvg.setAttribute('viewBox', '0 0 24 24');
      iconSvg.setAttribute('aria-hidden', 'true');
      iconSvg.setAttribute('class', 'comp-arch-icon');
      const iconPath = document.createElementNS(SVG_NS, 'path');
      iconPath.setAttribute('d', arch.iconSvgPath);
      iconPath.setAttribute('fill', 'none');
      iconPath.setAttribute('stroke', 'currentColor');
      iconPath.setAttribute('stroke-width', '1.6');
      iconPath.setAttribute('stroke-linecap', 'round');
      iconPath.setAttribute('stroke-linejoin', 'round');
      iconSvg.append(iconPath);

      const nameEl = document.createElement('span');
      nameEl.className = 'comp-arch-name';
      nameEl.textContent = arch.shortLabel;

      const valEl = document.createElement('span');
      valEl.className = 'comp-field-val';
      valEl.style.marginLeft = 'auto';

      top.append(iconSvg, nameEl, valEl);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'comp-range';
      slider.min = '0';
      slider.max = '10';
      slider.step = '1';
      slider.setAttribute('aria-label', `Peso ${arch.shortLabel}`);
      slider.addEventListener('input', (ev) => {
        ev.stopPropagation();
        setArchetypeWeight(arch.id, Number(slider.value));
      });
      slider.addEventListener('click', (ev) => ev.stopPropagation());

      card.addEventListener('click', () => {
        if (ctx.spec.typeMix.mode === 'single') {
          callbacks.onSpecChange(
            (prev) => ({
              ...prev,
              typeMix: { ...prev.typeMix, singleArchetypeId: arch.id },
            }),
            { historyLabel: `Tipologia singola: ${arch.shortLabel}` },
          );
        } else {
          // Convenient toggle: click card header to add/boost or zero out
          const curW = getArchetypeWeight(ctx.spec, arch.id);
          setArchetypeWeight(arch.id, curW > 0 ? 0 : 2);
        }
      });

      card.append(top, slider);
      archControls.set(arch.id, { card, valEl, slider });
      frag.append(card);
    }

    archGrid.replaceChildren(frag);
  }

  syncArchetypeGrid(initialCtx.spec);

  // Global Rigidity Controls
  const connStyleRow = document.createElement('div');
  connStyleRow.className = 'comp-field-row';
  const connStyleLbl = document.createElement('label');
  connStyleLbl.className = 'comp-field-label';
  connStyleLbl.textContent = 'Stile connettore morbido';
  const connStyleSelect = document.createElement('select');
  connStyleSelect.className = 'comp-select';
  connStyleSelect.setAttribute('aria-label', 'Stile connettore morbido');
  for (const st of CONNECTOR_STYLES) {
    const opt = document.createElement('option');
    opt.value = st.id;
    opt.textContent = st.label;
    connStyleSelect.append(opt);
  }
  connStyleSelect.addEventListener('change', () => {
    const next = connStyleSelect.value as ElasticConnectorStyle | 'auto';
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        rigidityPolicy: { ...prev.rigidityPolicy, connectorStyleOverride: next },
      }),
      { historyLabel: 'Stile connettore morbido' },
    );
  });
  connStyleRow.append(connStyleLbl, connStyleSelect);

  const globalFlexSlider = createRangeRow({
    label: 'Flessibilità globale',
    min: -100,
    max: 100,
    step: 5,
    onInput: (pct) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: {
            ...prev.rigidityPolicy,
            globalFlexibilityBias: pct / 100,
          },
        }),
        { historyLabel: 'Flessibilità globale', coalesceKey: 'rigidity-flex' },
      );
    },
  });

  const allowSoftOverlapLbl = document.createElement('label');
  allowSoftOverlapLbl.className = 'comp-check-row';
  const allowSoftOverlapCb = document.createElement('input');
  allowSoftOverlapCb.type = 'checkbox';
  allowSoftOverlapCb.dataset.testid = 'toggle-allow-soft-overlap';
  allowSoftOverlapCb.addEventListener('change', () => {
    const checked = allowSoftOverlapCb.checked;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        solver: { ...prev.solver, allowSoftOverlap: checked },
      }),
      {
        historyLabel: checked
          ? 'Steli possono sovrapporsi'
          : 'Limita incroci steli',
      },
    );
  });
  const allowSoftOverlapSpan = document.createElement('span');
  allowSoftOverlapSpan.textContent = 'Steli possono sovrapporsi';
  allowSoftOverlapLbl.append(allowSoftOverlapCb, allowSoftOverlapSpan);

  const allowSoftOverRigidLbl = document.createElement('label');
  allowSoftOverRigidLbl.className = 'comp-check-row';
  allowSoftOverRigidLbl.setAttribute('data-prov', 'D1');
  allowSoftOverRigidLbl.setAttribute('data-prov-inline', 'true');
  const allowSoftOverRigidCb = document.createElement('input');
  allowSoftOverRigidCb.type = 'checkbox';
  allowSoftOverRigidCb.dataset.testid = 'toggle-allow-soft-over-rigid';
  allowSoftOverRigidCb.addEventListener('change', () => {
    const checked = allowSoftOverRigidCb.checked;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        solver: { ...prev.solver, allowSoftOverRigid: checked },
      }),
      {
        historyLabel: checked
          ? 'Steli sopra teste rigide ON'
          : 'Steli sopra teste rigide OFF',
      },
    );
  });
  const allowSoftOverRigidSpan = document.createElement('span');
  allowSoftOverRigidSpan.textContent = 'Steli sopra teste rigide';
  allowSoftOverRigidLbl.append(allowSoftOverRigidCb, allowSoftOverRigidSpan);

  // Reset manual overrides button (visible when Object.keys(manualOverrides).length > 0)
  const resetOverridesBtn = document.createElement('button');
  resetOverridesBtn.type = 'button';
  resetOverridesBtn.className = 'comp-btn is-danger';
  resetOverridesBtn.dataset.testid = 'btn-reset-overrides';
  resetOverridesBtn.hidden = true;
  resetOverridesBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, manualOverrides: {} }),
      { historyLabel: 'Reset spostamenti manuali' },
    );
  });

  card3.body.append(
    mixModeRow,
    mixGradWrap,
    zoneMixHint,
    archGrid,
    connStyleRow,
    globalFlexSlider.row,
    allowSoftOverlapLbl,
    allowSoftOverRigidLbl,
    resetOverridesBtn,
  );

  // =========================================================================
  // Card 4 — Campi Spaziali (Grafici 1D Rule-3) (data-prov="A1")
  // =========================================================================

  const card4 = createAccordionCard({
    id: 4,
    title: 'Campi Spaziali',
    fullTitle: 'Campi Spaziali (Grafici 1D Rule-3)',
    prov: 'A1',
    onToggle: handleAccordionToggle,
  });

  function updateActiveField(
    updater: (f: SpatialFieldRule) => SpatialFieldRule,
    opts?: { historyLabel?: string; coalesceKey?: string },
  ): void {
    const targetId = selectedFieldId || ctx.spec.spatialFields[0]?.id;
    if (!targetId) return;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        spatialFields: prev.spatialFields.map((f) =>
          f.id === targetId ? updater(f) : f,
        ),
      }),
      opts,
    );
  }

  // Field chips + actions + Attivo toggle
  const fieldHeaderRow = document.createElement('div');
  fieldHeaderRow.className = 'comp-field-row';
  const fieldChipsWrap = document.createElement('div');
  fieldChipsWrap.className = 'comp-zone-chips';

  const fieldActionsLine = document.createElement('div');
  fieldActionsLine.className = 'comp-field-inline';

  const fieldBtnsLeft = document.createElement('div');
  fieldBtnsLeft.className = 'comp-pill-wrap';

  const addFieldBtn = document.createElement('button');
  addFieldBtn.type = 'button';
  addFieldBtn.className = 'comp-btn';
  addFieldBtn.dataset.testid = 'btn-add-field';
  addFieldBtn.textContent = '+ Campo';
  addFieldBtn.addEventListener('click', () => {
    const usedTargets = new Set(ctx.spec.spatialFields.map((f) => f.target));
    const preferredOrder: SpatialFieldTarget[] = [
      'scale',
      'aspectRatio',
      'leanDeg',
      'reachMm',
      'loopCount',
      'rigidity',
      'density',
    ];
    const nextTarget =
      preferredOrder.find((t) => !usedTargets.has(t)) ?? 'scale';
    const created = createDefaultSpatialField(nextTarget, 'x');
    const uniqueId = nextUniqueId(
      `field-${nextTarget}`,
      ctx.spec.spatialFields.map((f) => f.id),
    );
    const nextField: SpatialFieldRule = { ...created, id: uniqueId };
    selectedFieldId = nextField.id;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        spatialFields: [...prev.spatialFields, nextField],
      }),
      { historyLabel: `Aggiungi campo ${TARGET_LABEL_MAP.get(nextTarget) ?? nextTarget}` },
    );
    if (openCard === 4) {
      callbacks.onSetHighlight(computeHighlightForCard(4));
    }
  });

  const delFieldBtn = document.createElement('button');
  delFieldBtn.type = 'button';
  delFieldBtn.className = 'comp-btn is-danger';
  delFieldBtn.dataset.testid = 'btn-delete-field';
  delFieldBtn.textContent = 'Elimina';
  delFieldBtn.addEventListener('click', () => {
    const targetId = selectedFieldId || ctx.spec.spatialFields[0]?.id;
    if (!targetId) return;
    const remaining = ctx.spec.spatialFields.filter((f) => f.id !== targetId);
    selectedFieldId = remaining[0]?.id ?? '';
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        spatialFields: prev.spatialFields.filter((f) => f.id !== targetId),
      }),
      { historyLabel: 'Elimina campo spaziale' },
    );
    if (openCard === 4) {
      callbacks.onSetHighlight(computeHighlightForCard(4));
    }
  });

  fieldBtnsLeft.append(addFieldBtn, delFieldBtn);

  const fieldEnabledLbl = document.createElement('label');
  fieldEnabledLbl.className = 'comp-check-row';
  const fieldEnabledCb = document.createElement('input');
  fieldEnabledCb.type = 'checkbox';
  fieldEnabledCb.addEventListener('change', () => {
    const enabled = fieldEnabledCb.checked;
    updateActiveField((f) => ({ ...f, enabled }), {
      historyLabel: enabled ? 'Attiva campo spaziale' : 'Disattiva campo spaziale',
    });
  });
  const fieldEnabledSpan = document.createElement('span');
  fieldEnabledSpan.textContent = 'Attivo';
  fieldEnabledLbl.append(fieldEnabledCb, fieldEnabledSpan);

  fieldActionsLine.append(fieldBtnsLeft, fieldEnabledLbl);
  fieldHeaderRow.append(fieldChipsWrap, fieldActionsLine);

  // Field parameter controls container (hidden when 0 fields)
  const fieldControlsWrap = document.createElement('div');
  fieldControlsWrap.className = 'comp-field-row';
  fieldControlsWrap.style.gap = '9px';

  // Target pills
  const targetRow = document.createElement('div');
  targetRow.className = 'comp-field-row';
  const targetLbl = document.createElement('div');
  targetLbl.className = 'comp-field-label';
  targetLbl.textContent = 'Grandezza modulata';
  const targetPills = document.createElement('div');
  targetPills.className = 'comp-pill-wrap';
  const targetBtns = new Map<SpatialFieldTarget, HTMLButtonElement>();
  for (const t of FIELD_TARGETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = t.label;
    btn.dataset.fieldTarget = t.id;
    btn.addEventListener('click', () => {
      updateActiveField((f) => changeFieldTarget(f, t.id), {
        historyLabel: `Target campo: ${t.label}`,
      });
    });
    targetBtns.set(t.id, btn);
    targetPills.append(btn);
  }
  targetRow.append(targetLbl, targetPills);

  // Axis pills
  const axisRow = document.createElement('div');
  axisRow.className = 'comp-field-row';
  const axisLbl = document.createElement('div');
  axisLbl.className = 'comp-field-label';
  axisLbl.textContent = 'Asse spaziale';
  const axisPills = document.createElement('div');
  axisPills.className = 'comp-pill-wrap';
  const axisBtns = new Map<SpatialFieldAxis, HTMLButtonElement>();
  for (const a of FIELD_AXES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = a.label;
    btn.dataset.fieldAxis = a.id;
    btn.addEventListener('click', () => {
      updateActiveField((f) => ({ ...f, axis: a.id }), {
        historyLabel: `Asse campo: ${a.label}`,
      });
    });
    axisBtns.set(a.id, btn);
    axisPills.append(btn);
  }
  axisRow.append(axisLbl, axisPills);

  // Combine mode segmented buttons
  const combineRow = document.createElement('div');
  combineRow.className = 'comp-field-row';
  const combineLbl = document.createElement('div');
  combineLbl.className = 'comp-field-label';
  combineLbl.textContent = 'Combinazione';
  const combineSeg = document.createElement('div');
  combineSeg.className = 'comp-seg-group';
  const combineBtns = new Map<SpatialFieldCombineMode, HTMLButtonElement>();
  for (const c of FIELD_COMBINE_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.textContent = c.label;
    btn.dataset.fieldCombine = c.id;
    btn.addEventListener('click', () => {
      updateActiveField((f) => ({ ...f, combineMode: c.id }), {
        historyLabel: `Combinazione campo: ${c.label}`,
      });
    });
    combineBtns.set(c.id, btn);
    combineSeg.append(btn);
  }
  combineRow.append(combineLbl, combineSeg);

  // Value Min / Max numeric inputs
  const minMaxGrid = document.createElement('div');
  minMaxGrid.className = 'comp-field-grid';

  const minRow = document.createElement('div');
  minRow.className = 'comp-field-row';
  const minLbl = document.createElement('label');
  minLbl.className = 'comp-field-label';
  minLbl.textContent = 'Valore min';
  const fieldMinInput = document.createElement('input');
  fieldMinInput.type = 'number';
  fieldMinInput.step = 'any';
  fieldMinInput.className = 'comp-input';
  fieldMinInput.setAttribute('aria-label', 'Valore minimo campo');
  fieldMinInput.addEventListener('change', () => {
    const v = Number(fieldMinInput.value);
    if (!Number.isFinite(v)) return;
    updateActiveField(
      (f) => ({
        ...f,
        valueMin: v,
        valueMax: f.valueMax > v ? f.valueMax : v + 1,
      }),
      { historyLabel: 'Minimo campo spaziale' },
    );
  });
  minRow.append(minLbl, fieldMinInput);

  const maxRow = document.createElement('div');
  maxRow.className = 'comp-field-row';
  const maxLbl = document.createElement('label');
  maxLbl.className = 'comp-field-label';
  maxLbl.textContent = 'Valore max';
  const fieldMaxInput = document.createElement('input');
  fieldMaxInput.type = 'number';
  fieldMaxInput.step = 'any';
  fieldMaxInput.className = 'comp-input';
  fieldMaxInput.setAttribute('aria-label', 'Valore massimo campo');
  fieldMaxInput.addEventListener('change', () => {
    const v = Number(fieldMaxInput.value);
    if (!Number.isFinite(v)) return;
    updateActiveField(
      (f) => ({
        ...f,
        valueMax: v,
        valueMin: f.valueMin < v ? f.valueMin : v - 1,
      }),
      { historyLabel: 'Massimo campo spaziale' },
    );
  });
  maxRow.append(maxLbl, fieldMaxInput);
  minMaxGrid.append(minRow, maxRow);

  fieldControlsWrap.append(targetRow, axisRow, combineRow, minMaxGrid);

  // Embedded Rule-3 Derivative Graph Editor Dock (persistent!)
  const fieldGraphDock = document.createElement('div');
  fieldGraphDock.className = 'comp-field-graph-dock';
  fieldGraphDock.dataset.testid = 'field-graph-dock';
  fieldGraphDock.style.minHeight = '220px';
  fieldGraphDock.style.overflow = 'visible';

  const fieldGraphMount = document.createElement('div');
  fieldGraphMount.style.width = '100%';
  fieldGraphMount.style.overflow = 'visible';

  const fieldEmptyNote = document.createElement('div');
  fieldEmptyNote.className = 'comp-telemetry-strip';
  fieldEmptyNote.textContent =
    'Nessun campo spaziale attivo. Premi «+ Campo» per aggiungere un grafico 1D Rule-3.';
  fieldEmptyNote.hidden = true;

  fieldGraphDock.append(fieldGraphMount, fieldEmptyNote);

  let graphEditor: DerivativeGraphEditorHandle | null = null;
  let lastGraphFieldId: string | null = null;

  function handleGraphKnotsChange(nextKnots: EnvelopeKnot[]): void {
    const targetId = selectedFieldId || ctx.spec.spatialFields[0]?.id;
    if (!targetId) return;
    isEmittingFromGraph = true;
    try {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          spatialFields: prev.spatialFields.map((f) =>
            f.id === targetId
              ? { ...f, knots: nextKnots.map((k) => ({ ...k })) }
              : f,
          ),
        }),
        {
          historyLabel: 'Modifica curva campo',
          coalesceKey: `field-knots:${targetId}`,
        },
      );
    } finally {
      isEmittingFromGraph = false;
    }
  }

  function syncFieldGraphEditor(forceUpdate = false): void {
    const field = getActiveField();
    if (!field) {
      fieldGraphMount.hidden = true;
      fieldEmptyNote.hidden = false;
      return;
    }

    fieldGraphMount.hidden = false;
    fieldEmptyNote.hidden = true;

    const title = `${TARGET_LABEL_MAP.get(field.target) ?? field.target} · ${
      AXIS_LABEL_MAP.get(field.axis) ?? field.axis
    }`;
    const subtitle = COMBINE_LABEL_MAP.get(field.combineMode) ?? field.combineMode;
    const signed = field.valueMin < 0 && field.valueMax > 0;
    const safeScale = safeScaleForField(field);

    if (!graphEditor) {
      graphEditor = mountDerivativeGraphEditor(fieldGraphMount, {
        mode: 'knots',
        knots: field.knots,
        yMin: field.valueMin,
        yMax: field.valueMax,
        unit: field.unit,
        title,
        subtitle,
        safeScale,
        signedCurvatureStyle: signed,
        onChange: handleGraphKnotsChange,
      });
      lastGraphFieldId = field.id;
      return;
    }

    if (isEmittingFromGraph && !forceUpdate && lastGraphFieldId === field.id) {
      return;
    }

    lastGraphFieldId = field.id;
    graphEditor.update({
      mode: 'knots',
      knots: field.knots,
      yMin: field.valueMin,
      yMax: field.valueMax,
      unit: field.unit,
      title,
      subtitle,
      safeScale,
      signedCurvatureStyle: signed,
      onChange: handleGraphKnotsChange,
    });
  }

  card4.body.append(fieldHeaderRow, fieldControlsWrap, fieldGraphDock);

  // =========================================================================
  // Card 5 — Spazio & Bounding Box (data-prov="U1")
  // =========================================================================

  const card5 = createAccordionCard({
    id: 5,
    title: 'Spazio & Box',
    fullTitle: 'Spazio & Bounding Box',
    prov: 'U1',
    onToggle: handleAccordionToggle,
  });

  // Volume pills (Auto | Nessuno | Cerchio | Capsula | Box)
  const boundsRow = document.createElement('div');
  boundsRow.className = 'comp-field-row';
  const boundsLbl = document.createElement('div');
  boundsLbl.className = 'comp-field-label';
  boundsLbl.textContent = 'Volume di rispetto (Bounding Box)';
  const boundsPills = document.createElement('div');
  boundsPills.className = 'comp-pill-wrap';
  const boundsBtns = new Map<BoundsKind | 'auto', HTMLButtonElement>();
  for (const b of BOUNDS_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = b.label;
    btn.dataset.boundsKind = b.id;
    btn.addEventListener('click', () => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: { ...prev.rigidityPolicy, rigidBoundsOverride: b.id },
        }),
        { historyLabel: `Bounding Box: ${b.label}` },
      );
    });
    boundsBtns.set(b.id, btn);
    boundsPills.append(btn);
  }
  boundsRow.append(boundsLbl, boundsPills);

  // Margine di rispetto (mm)
  const paddingSlider = createRangeRow({
    label: 'Margine di rispetto (mm)',
    min: 0,
    max: 15,
    step: 0.5,
    onInput: (mm) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: { ...prev.rigidityPolicy, rigidPaddingMm: mm },
        }),
        { historyLabel: 'Margine di rispetto', coalesceKey: 'solver-padding' },
      );
    },
  });

  // Sovrapposizioni rigide max (0..5 slider + ∞ toggle)
  const maxOverlapsRow = document.createElement('div');
  maxOverlapsRow.className = 'comp-field-row';
  const maxOverlapsHead = document.createElement('div');
  maxOverlapsHead.className = 'comp-field-label';
  const maxOverlapsTitle = document.createElement('span');
  maxOverlapsTitle.textContent = 'Sovrapposizioni rigide max';
  const maxOverlapsVal = document.createElement('span');
  maxOverlapsVal.className = 'comp-field-val';
  maxOverlapsHead.append(maxOverlapsTitle, maxOverlapsVal);

  const maxOverlapsInline = document.createElement('div');
  maxOverlapsInline.className = 'comp-field-inline';

  const maxOverlapsSlider = document.createElement('input');
  maxOverlapsSlider.type = 'range';
  maxOverlapsSlider.className = 'comp-range';
  maxOverlapsSlider.min = '0';
  maxOverlapsSlider.max = '5';
  maxOverlapsSlider.step = '1';
  maxOverlapsSlider.style.flex = '1 1 auto';
  maxOverlapsSlider.dataset.testid = 'max-overlaps-slider';
  maxOverlapsSlider.setAttribute('aria-label', 'Sovrapposizioni rigide max');
  maxOverlapsSlider.addEventListener('input', () => {
    const val = clamp(Math.round(Number(maxOverlapsSlider.value)), 0, 5);
    lastFiniteOverlaps = val;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        solver: { ...prev.solver, maxAllowedRigidOverlaps: val },
        rigidityPolicy: {
          ...prev.rigidityPolicy,
          rigidOverlapRule: val === 0 ? undefined : 'limit',
        },
      }),
      { historyLabel: 'Budget sovrapposizioni rigide', coalesceKey: 'solver-overlaps' },
    );
  });

  const overlapsInfBtn = document.createElement('button');
  overlapsInfBtn.type = 'button';
  overlapsInfBtn.className = 'comp-btn';
  overlapsInfBtn.dataset.testid = 'btn-overlaps-infinite';
  overlapsInfBtn.textContent = '∞';
  overlapsInfBtn.title = 'Consenti sovrapposizioni rigide illimitate';
  overlapsInfBtn.addEventListener('click', () => {
    const currentlyInf =
      ctx.spec.rigidityPolicy.rigidOverlapRule === 'allow' ||
      ctx.spec.solver.maxAllowedRigidOverlaps >= 99;
    if (currentlyInf) {
      const nextVal = lastFiniteOverlaps;
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          solver: { ...prev.solver, maxAllowedRigidOverlaps: nextVal },
          rigidityPolicy: {
            ...prev.rigidityPolicy,
            rigidOverlapRule: nextVal === 0 ? undefined : 'limit',
          },
        }),
        { historyLabel: `Sovrapposizioni rigide max: ${nextVal}` },
      );
    } else {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          solver: { ...prev.solver, maxAllowedRigidOverlaps: 99 },
          rigidityPolicy: {
            ...prev.rigidityPolicy,
            rigidOverlapRule: 'allow',
          },
        }),
        { historyLabel: 'Sovrapposizioni rigide libere (∞)' },
      );
    }
  });

  maxOverlapsInline.append(maxOverlapsSlider, overlapsInfBtn);
  maxOverlapsRow.append(maxOverlapsHead, maxOverlapsInline);

  // Elasticità connettori morbidi (0..100%)
  const elasticitySlider = createRangeRow({
    label: 'Elasticità connettori morbidi',
    min: 0,
    max: 100,
    step: 1,
    prov: 'A2',
    onInput: (pct) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          solver: { ...prev.solver, stemElasticity: pct / 100 },
        }),
        { historyLabel: 'Elasticità connettori', coalesceKey: 'solver-elasticity' },
      );
    },
  });

  // Intensità risolutore (0..100%)
  const strengthSlider = createRangeRow({
    label: 'Intensità risolutore',
    min: 0,
    max: 100,
    step: 1,
    prov: 'A2',
    onInput: (pct) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          solver: { ...prev.solver, repulsionStrength: pct / 100 },
        }),
        { historyLabel: 'Intensità risolutore', coalesceKey: 'solver-strength' },
      );
    },
  });

  // Iterazioni (0..40, shows "Spento" when 0)
  const iterationsSlider = createRangeRow({
    label: 'Iterazioni risolutore',
    min: 0,
    max: 40,
    step: 1,
    prov: 'D1',
    testId: 'solver-iterations-slider',
    onInput: (iters) => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          solver: { ...prev.solver, iterations: Math.round(iters) },
        }),
        { historyLabel: 'Iterazioni risolutore', coalesceKey: 'solver-iters' },
      );
    },
  });

  // Live Telemetry Box
  const telemetryBox = document.createElement('div');
  telemetryBox.className = 'comp-telemetry-strip';
  telemetryBox.dataset.testid = 'rules-solver-telemetry';
  telemetryBox.setAttribute('data-prov', 'A2');

  const telemetryLine1 = document.createElement('span');
  const telemetryLine2 = document.createElement('span');
  telemetryBox.append(telemetryLine1, telemetryLine2);

  card5.body.append(
    boundsRow,
    paddingSlider.row,
    maxOverlapsRow,
    elasticitySlider.row,
    strengthSlider.row,
    iterationsSlider.row,
    telemetryBox,
  );

  const allCards: AccordionCardHandle[] = [card1, card2, card3, card4, card5];
  for (const c of allCards) {
    rail.append(c.card);
  }

  root.append(rail, stage);
  container.replaceChildren(root);

  // =========================================================================
  // Selection / State Lookup Helpers
  // =========================================================================

  function getActiveZone(): SpawnZone | undefined {
    return (
      ctx.spec.zones.find((z) => z.id === selectedZoneId) ?? ctx.spec.zones[0]
    );
  }

  function getActiveField(): SpatialFieldRule | undefined {
    return (
      ctx.spec.spatialFields.find((f) => f.id === selectedFieldId) ??
      ctx.spec.spatialFields[0]
    );
  }

  function getArchetypeWeight(
    spec: ScenePopulationSpec,
    archetypeId: ArchetypeId,
  ): number {
    if (spec.typeMix.mode === 'zone-assigned') {
      const activeZone =
        spec.zones.find((z) => z.id === selectedZoneId) ?? spec.zones[0];
      const list = activeZone?.assignedArchetypes?.length
        ? activeZone.assignedArchetypes
        : spec.typeMix.entries;
      return list.find((e) => e.archetypeId === archetypeId)?.weight ?? 0;
    }
    return (
      spec.typeMix.entries.find((e) => e.archetypeId === archetypeId)?.weight ?? 0
    );
  }

  // =========================================================================
  // Sync UI from Context (Non-Destructive)
  // =========================================================================

  function syncZoneChips(): void {
    const zones = ctx.spec.zones;
    const idSig = zones.map((z) => z.id).join('|');
    if (idSig !== lastZoneChipsSig) {
      lastZoneChipsSig = idSig;
      const frag = document.createDocumentFragment();
      for (const z of zones) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'comp-zone-chip';
        chip.dataset.zoneChipId = z.id;
        chip.addEventListener('click', () => {
          selectedZoneId = z.id;
          callbacks.onSelect({ kind: 'zone', zoneId: z.id });
          if (openCard === 2) {
            callbacks.onSetHighlight(computeHighlightForCard(2));
          }
          syncAllFromCtx(false);
        });
        frag.append(chip);
      }
      zoneChipsWrap.replaceChildren(frag);
    }

    const byId = new Map(zones.map((z) => [z.id, z]));
    for (const el of Array.from(zoneChipsWrap.children)) {
      const btn = el as HTMLButtonElement;
      const zid = btn.dataset.zoneChipId ?? '';
      const z = byId.get(zid);
      if (z) {
        const label = `${z.label} (${z.count})`;
        if (btn.textContent !== label) btn.textContent = label;
        btn.style.opacity = z.enabled ? '' : '0.52';
      }
      btn.classList.toggle('is-active', zid === selectedZoneId);
    }
  }

  function syncFieldChips(): void {
    const fields = ctx.spec.spatialFields;
    const idSig = fields.map((f) => f.id).join('|');
    if (idSig !== lastFieldChipsSig) {
      lastFieldChipsSig = idSig;
      const frag = document.createDocumentFragment();
      for (const f of fields) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'comp-zone-chip';
        chip.dataset.fieldChipId = f.id;
        chip.addEventListener('click', () => {
          selectedFieldId = f.id;
          if (openCard === 4) {
            callbacks.onSetHighlight(computeHighlightForCard(4));
          }
          syncAllFromCtx(false);
          syncFieldGraphEditor(true);
        });
        frag.append(chip);
      }
      fieldChipsWrap.replaceChildren(frag);
    }

    const byId = new Map(fields.map((f) => [f.id, f]));
    for (const el of Array.from(fieldChipsWrap.children)) {
      const btn = el as HTMLButtonElement;
      const fid = btn.dataset.fieldChipId ?? '';
      const f = byId.get(fid);
      if (f) {
        const tShort = TARGET_SHORT_MAP.get(f.target) ?? f.target;
        const aShort = AXIS_SHORT_MAP.get(f.axis) ?? f.axis;
        const label = `${tShort} · ${aShort}`;
        if (btn.textContent !== label) btn.textContent = label;
        btn.title = `${f.label} (${f.enabled ? 'attivo' : 'disattivo'})`;
        btn.style.opacity = f.enabled ? '' : '0.52';
      }
      btn.classList.toggle('is-active', fid === selectedFieldId);
    }
  }

  function syncAllFromCtx(updateCanvas = true): void {
    const { spec, solved, overlays, selection, activePresetKey } = ctx;
    const tel = solved.telemetry;

    // Keep selectedZoneId synchronized with canvas selection & existing zones
    if (selection.kind === 'zone' && spec.zones.some((z) => z.id === selection.zoneId)) {
      selectedZoneId = selection.zoneId;
    } else if (selection.kind === 'instance') {
      const elem = solved.elements.find((e) => e.instanceId === selection.instanceId);
      if (elem && spec.zones.some((z) => z.id === elem.zoneId)) {
        selectedZoneId = elem.zoneId;
      }
    }
    if (!spec.zones.some((z) => z.id === selectedZoneId)) {
      selectedZoneId = spec.zones[0]?.id ?? '';
    }
    if (!spec.spatialFields.some((f) => f.id === selectedFieldId)) {
      selectedFieldId = spec.spatialFields[0]?.id ?? '';
    }

    // --- Right Column Context Bar ---
    for (const [id, btn] of topPresetBtns) {
      btn.classList.toggle('is-active', activePresetKey === id);
    }
    const isVariation = activePresetKey === ATTEMPT_VARIATION_ID;
    topToggleAttemptBtn.setAttribute('aria-pressed', isVariation ? 'true' : 'false');
    topToggleAttemptBtn.title =
      activePresetKey === ATTEMPT_COPY_ID
        ? 'Passa a Tentativo 2 — Variazione libera (stessi principi, composizione diversa)'
        : 'Passa a Tentativo 1 — Copia esatta di 094415976';
    const seedLabel = String(spec.seed).trim();
    topSeedBtn.textContent = `🎲 ${seedLabel.length > 10 ? `${seedLabel.slice(0, 9)}…` : seedLabel || 'Seme'}`;

    const confWord = tel.budgetExceededPairs === 1 ? 'conflitto' : 'conflitti';
    const touchWord = tel.rigidPairOverlaps === 1 ? 'tocco' : 'tocchi';
    const crossWord = tel.softCrossingCount === 1 ? 'incrocio' : 'incroci';
    const overlapSummary =
      tel.budgetExceededPairs > 0
        ? `${tel.budgetExceededPairs} ${confWord}`
        : tel.rigidPairOverlaps > 0
          ? `${tel.rigidPairOverlaps} ${touchWord} ok`
          : '0 conflitti';
    const solverOff = spec.solver.iterations === 0;
    solverStatusText.textContent = solverOff
      ? `Spento · ${overlapSummary} · ${tel.softCrossingCount} ${crossWord}`
      : `${overlapSummary} · ${tel.softCrossingCount} ${crossWord}`;
    solverStatusBtn.dataset.rigidOverlaps = String(tel.rigidPairOverlaps);
    solverStatusBtn.dataset.budgetExceeded = String(tel.budgetExceededPairs);
    solverStatusBtn.dataset.softCrossings = String(tel.softCrossingCount);
    solverStatusBtn.dataset.outOfMargin = String(tel.outOfMarginCount);
    solverStatusBtn.classList.remove('is-ok', 'is-warn', 'is-error');
    if (tel.budgetExceededPairs > 0) {
      solverStatusBtn.classList.add('is-error');
    } else if (tel.outOfMarginCount > 0 || solverOff) {
      solverStatusBtn.classList.add('is-warn');
    } else {
      solverStatusBtn.classList.add('is-ok');
    }
    solverStatusBtn.title = `Conflitti fuori budget: ${tel.budgetExceededPairs} (tocchi rigidi: ${tel.rigidPairOverlaps}) · Incroci morbidi: ${tel.softCrossingCount} · ${tel.solverMs.toFixed(1)} ms · Clic per alternare Bounding Box`;

    for (const [key, cb] of overlayCheckboxes) {
      cb.checked = Boolean(overlays[key]);
    }
    monoCheckCb.checked = spec.monochromeBlack;

    // --- Card 1: Foglio & Margini ---
    card1.badgeEl.textContent = `${formatSheetShort(spec)} · ${formatShortSeed(spec.seed)}`;
    sheetDimsVal.textContent = `${Math.round(spec.sheet.widthMm)} × ${Math.round(spec.sheet.heightMm)} mm`;
    for (const [fid, btn] of formatBtns) {
      btn.classList.toggle('is-active', spec.sheet.format === fid);
    }
    const isSquareSheet = Math.abs(spec.sheet.widthMm - spec.sheet.heightMm) < 1e-3;
    const isLandscapeSheet = spec.sheet.widthMm > spec.sheet.heightMm;
    const isPortraitActive = !isSquareSheet && !isLandscapeSheet;
    const isLandscapeActive = !isSquareSheet && isLandscapeSheet;
    orientPortraitBtn.classList.toggle('is-active', isPortraitActive);
    orientPortraitBtn.setAttribute('aria-pressed', String(isPortraitActive));
    orientLandscapeBtn.classList.toggle('is-active', isLandscapeActive);
    orientLandscapeBtn.setAttribute('aria-pressed', String(isLandscapeActive));
    swapWhBtn.title = isLandscapeSheet
      ? 'Passa a Verticale (Portrait)'
      : 'Passa a Orizzontale (Landscape)';
    syncRangeControl(marginSlider.input, Math.round(spec.sheet.marginMm), true);
    marginSlider.valSpan.textContent = `${Math.round(spec.sheet.marginMm)} mm`;
    respectMarginsCb.checked = spec.solver.respectMargins;
    syncTextInput(seedInput, String(spec.seed));
    for (const [pid, btn] of card1PresetBtns) {
      btn.classList.toggle('is-active', activePresetKey === pid);
    }

    // --- Card 2: Aree di Partenza ---
    const isBlankSheet = spec.zones.length === 0 && solved.elements.length === 0;
    const enabledZonesCount = spec.zones.filter((z) => z.enabled).length;
    card2.badgeEl.textContent = isBlankSheet
      ? 'Foglio bianco'
      : `${enabledZonesCount} ${enabledZonesCount === 1 ? 'area' : 'aree'} · ${tel.elementCount} elem`;
    syncZoneChips();
    delZoneBtn.hidden = spec.zones.length <= 1;

    const activeZone = getActiveZone();
    dupZoneBtn.disabled = !activeZone;
    zoneEmptyNote.hidden = Boolean(activeZone);
    zoneFieldsWrap.hidden = !activeZone;
    if (activeZone) {
      zoneEnabledCb.checked = activeZone.enabled;
      zoneActiveNameEl.textContent = activeZone.label;
      for (const [sid, btn] of shapeBtns) {
        btn.classList.toggle('is-active', activeZone.shape === sid);
      }
      for (const [did, btn] of distBtns) {
        btn.classList.toggle('is-active', activeZone.distribution === did);
      }
      syncRangeControl(zoneCountSlider.input, activeZone.count, true);
      zoneCountSlider.valSpan.textContent = String(activeZone.count);

      syncRangeControl(minSpacingSlider.input, Math.round(activeZone.minSpacingMm), true);
      minSpacingSlider.valSpan.textContent = `${Math.round(activeZone.minSpacingMm)} mm`;

      syncRangeControl(reachSlider.input, Math.round(activeZone.reachMm), true);
      reachSlider.valSpan.textContent = `${Math.round(activeZone.reachMm)} mm`;

      for (const [mid, btn] of angleModeBtns) {
        btn.classList.toggle('is-active', activeZone.growthAngleMode === mid);
      }
      syncRangeControl(growthAngleSlider.input, Math.round(activeZone.growthAngleDeg));
      growthAngleSlider.valSpan.textContent = `${Math.round(activeZone.growthAngleDeg)}°`;

      syncRangeControl(fanSpreadSlider.input, Math.round(activeZone.fanSpreadDeg));
      fanSpreadSlider.valSpan.textContent = `${Math.round(activeZone.fanSpreadDeg)}°`;

      const rect = getZoneRectMetrics(activeZone);
      const xPct = Math.round(rect.cx * 100);
      const yPct = Math.round(rect.cy * 100);
      const wPct = Math.round(rect.w * 100);
      const hPct = Math.round(rect.h * 100);

      syncRangeControl(zoneXSlider.input, xPct);
      zoneXSlider.valSpan.textContent = `${xPct}%`;
      syncRangeControl(zoneYSlider.input, yPct);
      zoneYSlider.valSpan.textContent = `${yPct}%`;
      syncRangeControl(zoneWSlider.input, wPct);
      zoneWSlider.valSpan.textContent = `${wPct}%`;
      syncRangeControl(zoneHSlider.input, hPct);
      zoneHSlider.valSpan.textContent = `${hPct}%`;

      const isArc = activeZone.shape === 'arc-curve';
      arcBulgeSlider.row.hidden = !isArc;
      if (isArc) {
        const bPct = Math.round((activeZone.arcBulge ?? 0.14) * 100);
        syncRangeControl(arcBulgeSlider.input, bPct);
        arcBulgeSlider.valSpan.textContent = `${bPct >= 0 ? '+' : ''}${bPct}%`;
      }

      const rib = activeZone.groundRibbon;
      const activeGround = getEffectiveGroundStyle(rib);
      for (const [gid, btn] of groundBtns) {
        btn.classList.toggle('is-active', activeGround === gid);
      }
      const ribActive = activeGround !== 'none';
      groundSpineControls.hidden = !ribActive;
      if (ribActive) {
        const rawCont = rib?.spineContinuity ?? 'G2';
        const activeCont: SpineContinuityOptionId = rawCont === 'C1' ? 'G1' : rawCont;
        for (const [cid, btn] of ribbonContBtns) {
          const active = activeCont === cid;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', String(active));
        }
        const hasCustomSpine = Boolean(
          rib?.spineControlPoints && rib.spineControlPoints.length >= 2,
        );
        ribbonGuideCb.checked = rib?.showSpineGuide ?? hasCustomSpine;
      }
    }

    // --- Card 3: Mix Tipologie & Rigidezza ---
    const activeTypes = countActiveArchetypes(spec);
    const mixShort = MIX_SHORT_MAP.get(spec.typeMix.mode) ?? spec.typeMix.mode;
    card3.badgeEl.textContent = `${activeTypes} ${
      activeTypes === 1 ? 'tipo' : 'tipi'
    } · ${mixShort}`;

    for (const [mid, btn] of mixModeBtns) {
      btn.classList.toggle('is-active', spec.typeMix.mode === mid);
    }

    const isGrad = spec.typeMix.mode === 'spatial-gradient';
    mixGradWrap.hidden = !isGrad;
    if (isGrad) {
      const gAxis = spec.typeMix.gradientAxis ?? 'x';
      for (const [aid, btn] of mixGradAxisBtns) {
        btn.classList.toggle('is-active', gAxis === aid);
      }
      const bPct = Math.round((spec.typeMix.gradientBlend ?? 0) * 100);
      syncRangeControl(mixGradBlendSlider.input, bPct);
      mixGradBlendSlider.valSpan.textContent = `${bPct}%`;
    }

    const isZoneAssigned = spec.typeMix.mode === 'zone-assigned';
    zoneMixHint.hidden = !isZoneAssigned;
    if (isZoneAssigned && activeZone) {
      zoneMixHint.textContent = `Pesi per area selezionata: ${activeZone.label}`;
    }

    // Refresh archetype grid dynamically when customObjects or registry changes
    syncArchetypeGrid(spec);

    const isSingle = spec.typeMix.mode === 'single';
    for (const [archId, ctrl] of archControls) {
      if (isSingle) {
        const active = spec.typeMix.singleArchetypeId === archId;
        ctrl.card.classList.toggle('is-active', active);
        ctrl.valEl.textContent = active ? '●' : '';
        ctrl.slider.hidden = true;
      } else {
        const w = getArchetypeWeight(spec, archId);
        ctrl.card.classList.toggle('is-active', w > 0);
        ctrl.valEl.textContent = w > 0 ? `×${w}` : '0';
        ctrl.slider.hidden = false;
        syncRangeControl(ctrl.slider, w, true);
      }
    }

    connStyleSelect.value = spec.rigidityPolicy.connectorStyleOverride;
    const flexPct = Math.round(spec.rigidityPolicy.globalFlexibilityBias * 100);
    syncRangeControl(globalFlexSlider.input, flexPct);
    globalFlexSlider.valSpan.textContent = `${flexPct > 0 ? '+' : ''}${flexPct}%`;

    allowSoftOverlapCb.checked = spec.solver.allowSoftOverlap;
    allowSoftOverRigidCb.checked = spec.solver.allowSoftOverRigid !== false;

    const overrideCount = Object.keys(spec.manualOverrides).length;
    resetOverridesBtn.hidden = overrideCount === 0;
    if (overrideCount > 0) {
      resetOverridesBtn.textContent = `↺ Reset spostamenti manuali (${overrideCount})`;
    }

    // --- Card 4: Campi Spaziali ---
    const activeFieldsCount = spec.spatialFields.filter((f) => f.enabled).length;
    card4.badgeEl.textContent =
      activeFieldsCount === 0
        ? '0 campi attivi'
        : activeFieldsCount === 1
          ? '1 campo attivo'
          : `${activeFieldsCount} campi attivi`;
    syncFieldChips();

    const activeField = getActiveField();
    delFieldBtn.disabled = !activeField;
    fieldEnabledLbl.hidden = !activeField;
    fieldControlsWrap.hidden = !activeField;

    if (activeField) {
      fieldEnabledCb.checked = activeField.enabled;
      for (const [tid, btn] of targetBtns) {
        btn.classList.toggle('is-active', activeField.target === tid);
      }
      for (const [aid, btn] of axisBtns) {
        btn.classList.toggle('is-active', activeField.axis === aid);
      }
      for (const [cid, btn] of combineBtns) {
        btn.classList.toggle('is-active', activeField.combineMode === cid);
      }
      syncTextInput(fieldMinInput, String(activeField.valueMin));
      syncTextInput(fieldMaxInput, String(activeField.valueMax));
    }

    syncFieldGraphEditor(false);

    // --- Card 5: Spazio & Bounding Box ---
    card5.badgeEl.textContent = `${overlapSummary} · ${tel.softCrossingCount} ${crossWord}`;
    for (const [bid, btn] of boundsBtns) {
      btn.classList.toggle('is-active', spec.rigidityPolicy.rigidBoundsOverride === bid);
    }

    const padVal = spec.rigidityPolicy.rigidPaddingMm ?? 2.0;
    syncRangeControl(paddingSlider.input, padVal, true);
    paddingSlider.valSpan.textContent =
      spec.rigidityPolicy.rigidPaddingMm === undefined
        ? 'Auto'
        : `${padVal.toFixed(1)} mm`;

    const isInfinite =
      spec.rigidityPolicy.rigidOverlapRule === 'allow' ||
      spec.solver.maxAllowedRigidOverlaps >= 99;
    if (!isInfinite) {
      lastFiniteOverlaps = clamp(Math.round(spec.solver.maxAllowedRigidOverlaps), 0, 5);
    }
    maxOverlapsVal.textContent = isInfinite
      ? '∞'
      : String(Math.round(spec.solver.maxAllowedRigidOverlaps));
    maxOverlapsSlider.disabled = isInfinite;
    syncRangeControl(
      maxOverlapsSlider,
      isInfinite ? lastFiniteOverlaps : Math.round(spec.solver.maxAllowedRigidOverlaps),
    );
    overlapsInfBtn.classList.toggle('is-active', isInfinite);
    overlapsInfBtn.setAttribute('aria-pressed', String(isInfinite));

    const elastPct = Math.round(spec.solver.stemElasticity * 100);
    syncRangeControl(elasticitySlider.input, elastPct);
    elasticitySlider.valSpan.textContent = `${elastPct}%`;

    const strPct = Math.round(spec.solver.repulsionStrength * 100);
    syncRangeControl(strengthSlider.input, strPct);
    strengthSlider.valSpan.textContent = `${strPct}%`;

    const iters = Math.round(spec.solver.iterations);
    syncRangeControl(iterationsSlider.input, iters);
    iterationsSlider.valSpan.textContent = iters === 0 ? 'Spento' : String(iters);

    const softModeLabel = spec.solver.allowSoftOverlap ? 'permessi' : 'limitati';
    const rigidDetail =
      tel.budgetExceededPairs > 0
        ? `${tel.budgetExceededPairs} ${
            tel.budgetExceededPairs === 1 ? 'conflitto fuori budget' : 'conflitti fuori budget'
          } (${tel.rigidPairOverlaps} tocchi)`
        : tel.rigidPairOverlaps > 0
          ? `0 conflitti · ${tel.rigidPairOverlaps} ${
              tel.rigidPairOverlaps === 1 ? 'tocco ok' : 'tocchi ok'
            }`
          : '0 conflitti rigidi';
    telemetryLine1.textContent = `${rigidDetail} · ${tel.softCrossingCount} incroci morbidi ${softModeLabel}`;
    const marginText =
      tel.outOfMarginCount === 0
        ? 'margini OK'
        : `avviso: ${tel.outOfMarginCount} fuori margine`;
    telemetryLine2.textContent = `${tel.solverMs.toFixed(1)} ms · ${marginText}`;
    telemetryBox.style.borderColor =
      tel.budgetExceededPairs > 0
        ? 'rgba(190, 18, 60, 0.45)'
        : tel.outOfMarginCount > 0
          ? 'rgba(180, 83, 9, 0.45)'
          : '';

    // Update persistent canvas
    if (updateCanvas) {
      canvasHandle.update(ctx);
    }
  }

  // =========================================================================
  // Document-Level Popover Dismiss Listeners
  // =========================================================================

  const onDocPointerDown = (ev: PointerEvent) => {
    if (!viewMenuOpen) return;
    const target = ev.target as Node | null;
    if (target && viewPopoverWrap.contains(target)) return;
    setViewMenuOpen(false);
  };

  const onDocKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && viewMenuOpen) {
      setViewMenuOpen(false);
    }
  };

  document.addEventListener('pointerdown', onDocPointerDown);
  document.addEventListener('keydown', onDocKeyDown);

  // Initial render (Card 2 open by default; calm initial highlight unchanged)
  applyOpenCardVisuals();
  syncAllFromCtx(false);

  return {
    id: 'rules',

    update(nextCtx: ComposerViewContext): void {
      ctx = nextCtx;
      syncAllFromCtx(true);
    },

    focusTarget(hint: ComposerFocusHint): void {
      if (hint.zoneId && ctx.spec.zones.some((z) => z.id === hint.zoneId)) {
        selectedZoneId = hint.zoneId;
      } else if (hint.instanceId) {
        const elem = ctx.solved.elements.find(
          (e) => e.instanceId === hint.instanceId,
        );
        if (elem && ctx.spec.zones.some((z) => z.id === elem.zoneId)) {
          selectedZoneId = elem.zoneId;
        }
      }

      let targetCard: AccordionId | null = openCard;
      if (hint.accordion !== undefined) {
        targetCard = hint.accordion;
      } else if (hint.flowStage !== undefined) {
        targetCard = stageToAccordion(hint.flowStage);
      } else if (hint.zoneId) {
        targetCard = 2;
      }

      setOpenCard(targetCard, true);
      syncAllFromCtx(false);

      if (targetCard !== null) {
        const cardHandle = allCards.find((c) => c.id === targetCard);
        cardHandle?.card.scrollIntoView({ block: 'nearest' });
      }
    },

    fitCanvas(): void {
      canvasHandle.fitToBounds();
    },

    destroy(): void {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
      graphEditor?.destroy();
      graphEditor = null;
      canvasHandle.destroy();
      container.replaceChildren();
    },
  };
}
