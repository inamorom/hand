/**
 * Versione C — `Grafo Flusso` (`src/compositore/vFlow.ts`)
 *
 * Non-spaghetti left-to-right dataflow pipeline (7 connected numbered nodes)
 * paired with a persistent live SVG drafting sheet (`mountComposerCanvas`) and
 * a focused 320px right-hand node drawer (`data-testid="flow-drawer"`).
 *
 * Signature interaction (Spotlight Isolation):
 * - Default active node on load is `'final'` (calm monochrome ink on white paper).
 * - Clicking node `k` (`1..6`) opens ONLY node `k`'s parameter controls AND
 *   spotlights that exact stage on the live canvas via `onSetHighlight`.
 * - Clicking the active node again returns to `'final'` (`onSetHighlight(null)`).
 * - Node 4 (`fields`) embeds a persistent `mountDerivativeGraphEditor` in `'knots'`
 *   mode (Rule-3 `step/C0/C1/C2`).
 */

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
  type ElementArchetype,
  type GroundRibbonSpec,
  type RibbonFoldStyle,
  type ScenePopulationSpec,
  type SpawnDistributionLaw,
  type SpawnZone,
  type SpawnZoneShape,
  type SpatialFieldAxis,
  type SpatialFieldCombineMode,
  type SpatialFieldRule,
  type SpatialFieldTarget,
  type TypeMixEntry,
  type TypeMixMode,
} from '../core/scenePopulation';
import type { Continuity } from '../core/types';
import type { EnvelopeKnot } from '../core/envelopes';
import {
  mountDerivativeGraphEditor,
  type DerivativeGraphEditorHandle,
} from '../spine/graphEditor';
import { mountComposerCanvas, type ComposerCanvasHandle } from './canvasView';
import type {
  ComposerFlowStageId,
  ComposerFocusHint,
  ComposerOverlayFlags,
  ComposerVersionHandle,
  ComposerViewCallbacks,
  ComposerViewContext,
} from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------------------
// Static Pipeline Metadata & Italian Copy (Generic Atelier Terms)
// ---------------------------------------------------------------------------

interface FlowNodeMeta {
  id: ComposerFlowStageId;
  num: number;
  title: string;
  drawerTitle: string;
  color: string;
  prov?: string;
}

const FLOW_NODES: readonly FlowNodeMeta[] = [
  {
    id: 'zones',
    num: 1,
    title: 'Aree di partenza',
    drawerTitle: '1 · Aree di partenza',
    color: '#047857',
    prov: 'U1',
  },
  {
    id: 'distribution',
    num: 2,
    title: 'Distribuzione & Seme',
    drawerTitle: '2 · Distribuzione & Seme',
    color: '#4338CA',
    prov: 'A1',
  },
  {
    id: 'archetypes',
    num: 3,
    title: 'Mix Tipologie',
    drawerTitle: '3 · Mix Tipologie',
    color: '#1D4ED8',
    prov: 'U1',
  },
  {
    id: 'fields',
    num: 4,
    title: 'Campi Spaziali',
    drawerTitle: '4 · Campi Spaziali (Rule-3)',
    color: '#7C3AED',
    prov: 'A1',
  },
  {
    id: 'rigidity',
    num: 5,
    title: 'Rigidezza & Steli',
    drawerTitle: '5 · Rigidezza & Steli',
    color: '#0E7490',
    prov: 'U1',
  },
  {
    id: 'solver',
    num: 6,
    title: 'Risolutore Box',
    drawerTitle: '6 · Risolutore Box',
    color: '#BE123C',
    prov: 'U1',
  },
  {
    id: 'final',
    num: 7,
    title: 'Foglio Finale',
    drawerTitle: '7 · Foglio Finale',
    color: '#111214',
  },
];

const NODE_META_BY_ID: Record<ComposerFlowStageId, FlowNodeMeta> = FLOW_NODES.reduce(
  (acc, meta) => {
    acc[meta.id] = meta;
    return acc;
  },
  {} as Record<ComposerFlowStageId, FlowNodeMeta>,
);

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

const ZONE_SHAPE_OPTIONS: ReadonlyArray<{ id: SpawnZoneShape; label: string }> = [
  { id: 'line', label: 'Linea' },
  { id: 'band', label: 'Fascia' },
  { id: 'rect', label: 'Rettangolo' },
  { id: 'ellipse', label: 'Ellisse' },
  { id: 'arc-curve', label: 'Arco' },
  { id: 'cluster', label: 'Ceppo' },
];

const GROUND_STYLE_OPTIONS: ReadonlyArray<{
  id: GroundRibbonSpec['style'];
  label: string;
}> = [
  { id: 'scribble-soil', label: 'Suolo tratteggiato' },
  { id: 'root-tangle', label: 'Intreccio radici' },
  { id: 'wave-line', label: 'Onda continua' },
  { id: 'open-loops', label: 'Anse aperte' },
  { id: 'none', label: 'Nessuno' },
];

type SpineContinuityOptionId = Exclude<Continuity, 'C1'>;

const SPINE_CONTINUITY_OPTIONS: ReadonlyArray<{
  id: SpineContinuityOptionId;
  label: string;
  title: string;
}> = [
  { id: 'G0', label: 'G0', title: 'G0 — Spezzata (angoli vivi)' },
  { id: 'G1', label: 'G1', title: 'G1 — Tangenti continue' },
  { id: 'G2', label: 'G2', title: 'G2 — Curvatura fluida (Hobby)' },
];

const DISTRIBUTION_OPTIONS: ReadonlyArray<{
  id: SpawnDistributionLaw;
  label: string;
  short: string;
}> = [
  { id: 'poisson', label: 'Poisson (distanziato)', short: 'poisson' },
  { id: 'even', label: 'Uniforme', short: 'unif.' },
  { id: 'jittered', label: 'Jitter organico', short: 'jitter' },
  { id: 'cluster-burst', label: 'Grappolo', short: 'grapp.' },
  { id: 'gradient-density', label: 'Gradiente densità', short: 'grad.' },
  { id: 'chain-walk', label: 'Catena fluida', short: 'catena' },
];

const DIST_SHORT_BY_ID: Record<SpawnDistributionLaw, string> = DISTRIBUTION_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.short;
    return acc;
  },
  {} as Record<SpawnDistributionLaw, string>,
);

const GROWTH_MODE_OPTIONS: ReadonlyArray<{
  id: SpawnZone['growthAngleMode'];
  label: string;
}> = [
  { id: 'fixed', label: 'Angolo fisso' },
  { id: 'zone-normal', label: 'Normale alla zona' },
  { id: 'radial-out', label: 'Radiale uscente' },
  { id: 'tangent', label: 'Tangente alla zona' },
];

const TYPE_MIX_OPTIONS: ReadonlyArray<{
  id: TypeMixMode;
  label: string;
  short: string;
}> = [
  { id: 'single', label: 'Singola', short: 'singola' },
  { id: 'weighted-random', label: 'Casuale pesata', short: 'pesata' },
  { id: 'cycle', label: 'Ciclo ordinato', short: 'ciclo' },
  { id: 'spatial-gradient', label: 'Gradiente spaziale', short: 'grad.' },
  { id: 'zone-assigned', label: 'Per zona', short: 'zona' },
];

const MIX_SHORT_BY_ID: Record<TypeMixMode, string> = TYPE_MIX_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.short;
    return acc;
  },
  {} as Record<TypeMixMode, string>,
);

const FIELD_TARGET_OPTIONS: ReadonlyArray<{ id: SpatialFieldTarget; label: string }> = [
  { id: 'scale', label: 'Scala' },
  { id: 'reachMm', label: 'Slancio' },
  { id: 'leanDeg', label: 'Inclinazione°' },
  { id: 'aspectRatio', label: 'Proporzione' },
  { id: 'loopCount', label: 'Loop' },
  { id: 'rigidity', label: 'Rigidezza' },
  { id: 'density', label: 'Densità' },
];

const FIELD_AXIS_OPTIONS: ReadonlyArray<{ id: SpatialFieldAxis; label: string }> = [
  { id: 'x', label: 'X' },
  { id: 'y', label: 'Y' },
  { id: 'radial', label: 'Radiale' },
  { id: 'along-zone', label: 'Lungo zona' },
  { id: 'index', label: 'Indice' },
];

const FIELD_COMBINE_OPTIONS: ReadonlyArray<{
  id: SpatialFieldCombineMode;
  label: string;
}> = [
  { id: 'multiply', label: 'Moltiplica' },
  { id: 'add', label: 'Somma' },
  { id: 'replace', label: 'Sostituisci' },
];

const CONNECTOR_STYLE_OPTIONS: ReadonlyArray<{
  id: ElasticConnectorStyle | 'auto';
  label: string;
}> = [
  { id: 'auto', label: 'Automatico (tipologia)' },
  { id: 's-arc', label: 'Arco S morbido' },
  { id: 'looping-stem', label: 'Stelo ad occhielli' },
  { id: 'helical-coil', label: 'Elica ascendente' },
  { id: 'elastic-arch', label: 'Arco elastico' },
  { id: 'taut-bridge', label: 'Ponte teso' },
  { id: 'ribbon-flow', label: 'Nastro fluido' },
];

const BOUNDS_OVERRIDE_OPTIONS: ReadonlyArray<{
  id: BoundsKind | 'auto';
  label: string;
}> = [
  { id: 'auto', label: 'Auto' },
  { id: 'none', label: 'Nessuno' },
  { id: 'circle', label: 'Cerchio' },
  { id: 'capsule', label: 'Capsula' },
  { id: 'obb', label: 'Box' },
];

const OVERLAP_BUDGET_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: '0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 99, label: '∞' },
];

const FORMAT_OPTIONS: ReadonlyArray<{
  id: Exclude<CanvasFormatId, 'custom'>;
  label: string;
}> = [
  { id: 'a5', label: 'A5' },
  { id: 'a4', label: 'A4' },
  { id: 'a3', label: 'A3' },
  { id: 'quadrato', label: 'Quadrato' },
  { id: 'panoramico', label: 'Panoramico' },
];

const VIEW_OVERLAY_OPTIONS: ReadonlyArray<{
  key: keyof ComposerOverlayFlags;
  label: string;
}> = [
  { key: 'zones', label: 'Aree di partenza' },
  { key: 'bounds', label: 'Bounding Box & Collisioni' },
  { key: 'rigidity', label: 'Rigidezza (Rigido vs Morbido)' },
  { key: 'displacement', label: 'Vettori spostamento' },
  { key: 'fields', label: 'Campi spaziali' },
  { key: 'anchors', label: 'Punti di ancoraggio' },
  { key: 'margins', label: 'Margini foglio' },
  { key: 'ribbonSpines', label: 'Guide spina nastri' },
];

// ---------------------------------------------------------------------------
// Pure Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
  }
  return node;
}

function createArrowSvg(color = '#8C9099', dashed = false): SVGSVGElement {
  const svg = svgEl('svg', {
    width: 16,
    height: 14,
    viewBox: '0 0 16 14',
    'aria-hidden': 'true',
  });
  svg.style.display = 'block';
  svg.appendChild(
    svgEl('line', {
      x1: 1,
      y1: 7,
      x2: 12,
      y2: 7,
      stroke: color,
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
      ...(dashed ? { 'stroke-dasharray': '2.5 2' } : {}),
    }),
  );
  svg.appendChild(
    svgEl('path', {
      d: 'M 9.5 3.5 L 13.5 7 L 9.5 10.5',
      fill: 'none',
      stroke: color,
      'stroke-width': 1.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  return svg;
}

function createArchetypeGlyph(pathD: string): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'comp-arch-icon',
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
  });
  svg.appendChild(
    svgEl('path', {
      d: pathD,
      fill: 'none',
      stroke: '#111214',
      'stroke-width': 1.55,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  return svg;
}

function formatFormatShort(spec: ScenePopulationSpec): string {
  switch (spec.sheet.format) {
    case 'a5':
      return 'A5';
    case 'a4':
      return 'A4';
    case 'a3':
      return 'A3';
    case 'quadrato':
      return 'Quadrato';
    case 'panoramico':
      return 'Panor.';
    case 'custom':
      return `${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)}`;
  }
}

function getEffectiveRibbonStyle(rib?: GroundRibbonSpec): GroundRibbonSpec['style'] {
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
    amplitudeMm: patch.amplitudeMm ?? prev?.amplitudeMm ?? 6,
    density: patch.density ?? prev?.density ?? 1.1,
    ...patch,
  };
}

function formatSeedShort(seed: string | number): string {
  const s = String(seed);
  return s.length > 9 ? `${s.slice(0, 8)}…` : s;
}

function formatZoneCount(n: number): string {
  return n === 1 ? '1 area' : `${n} aree`;
}

function formatFieldCount(n: number): string {
  return n === 1 ? '1 campo' : `${n} campi`;
}

function knotsKey(knots: readonly EnvelopeKnot[]): string {
  let out = '';
  for (let i = 0; i < knots.length; i++) {
    const k = knots[i];
    out += `${k.u.toFixed(4)},${k.v.toFixed(4)},${k.continuity ?? ''},${k.spanMode ?? ''},${k.slope ?? ''},${k.outSlope ?? ''};`;
  }
  return out;
}

function syncValue(input: HTMLInputElement | HTMLSelectElement, next: string): void {
  if (document.activeElement === input && input.tagName === 'INPUT' && input.type === 'text') {
    return;
  }
  if (input.value !== next) {
    input.value = next;
  }
}

function syncRange(input: HTMLInputElement, next: number): void {
  const formatted = String(next);
  if (input.value !== formatted) {
    input.value = formatted;
  }
}

function syncChecked(input: HTMLInputElement, next: boolean): void {
  if (input.checked !== next) {
    input.checked = next;
  }
}

function updateZoneById(
  spec: ScenePopulationSpec,
  zoneId: string,
  updater: (z: SpawnZone) => SpawnZone,
): ScenePopulationSpec {
  return {
    ...spec,
    zones: spec.zones.map((z) => (z.id === zoneId ? updater(z) : z)),
  };
}

function uniqueZoneId(zones: readonly SpawnZone[]): string {
  const used = new Set(zones.map((z) => z.id));
  let idx = zones.length + 1;
  while (used.has(`zone-${idx}`)) idx++;
  return `zone-${idx}`;
}

function uniqueFieldId(fields: readonly SpatialFieldRule[], base: string): string {
  const used = new Set(fields.map((f) => f.id));
  if (!used.has(base)) return base;
  let idx = 2;
  while (used.has(`${base}-${idx}`)) idx++;
  return `${base}-${idx}`;
}

function countManualOverrides(spec: ScenePopulationSpec): number {
  let count = 0;
  for (const ov of Object.values(spec.manualOverrides)) {
    if (
      ov.anchorOffsetMm ||
      ov.headOffsetMm ||
      ov.rotationDeg !== undefined ||
      ov.scale !== undefined ||
      ov.locked ||
      ov.suspendRepulsion ||
      ov.archetypeId ||
      ov.bodyRigidity ||
      ov.connectorRigidity ||
      ov.spineControlPoints ||
      ov.spineContinuity !== undefined ||
      ov.ribbonFoldStyle !== undefined ||
      ov.ribbonThicknessScale !== undefined ||
      ov.showSpineGuide !== undefined
    ) {
      count++;
    }
  }
  return count;
}

function activeTypeCount(spec: ScenePopulationSpec): number {
  if (spec.typeMix.mode === 'single') return 1;
  if (spec.typeMix.mode === 'zone-assigned') {
    const ids = new Set<string>();
    for (const z of spec.zones) {
      if (!z.enabled) continue;
      const list = z.assignedArchetypes?.length ? z.assignedArchetypes : spec.typeMix.entries;
      for (const e of list) {
        if (e.weight > 0) ids.add(e.archetypeId);
      }
    }
    return ids.size || 1;
  }
  return spec.typeMix.entries.filter((e) => e.weight > 0).length || 1;
}

interface SliderControl {
  row: HTMLDivElement;
  input: HTMLInputElement;
  valEl: HTMLSpanElement;
  labelEl: HTMLSpanElement;
}

function makeSlider(
  label: string,
  min: number,
  max: number,
  step: number,
  onInput: (val: number) => void,
  onCommit?: (val: number) => void,
): SliderControl {
  const row = el('div', 'comp-field-row');
  const head = el('div', 'comp-field-label');
  const labelEl = el('span', undefined, label);
  const valEl = el('span', 'comp-field-val', '');
  head.append(labelEl, valEl);

  const input = el('input', 'comp-range');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.addEventListener('input', () => {
    onInput(Number(input.value));
  });
  if (onCommit) {
    input.addEventListener('change', () => {
      onCommit(Number(input.value));
    });
  }

  row.append(head, input);
  return { row, input, valEl, labelEl };
}

function makeCheck(label: string, onChange: (checked: boolean) => void): {
  row: HTMLLabelElement;
  input: HTMLInputElement;
} {
  const row = el('label', 'comp-check-row');
  const input = el('input');
  input.type = 'checkbox';
  input.addEventListener('change', () => onChange(input.checked));
  const span = el('span', undefined, label);
  row.append(input, span);
  return { row, input };
}

function makeSelect<T extends string>(
  label: string,
  options: ReadonlyArray<{ id: T; label: string }>,
  onChange: (value: T) => void,
): { row: HTMLDivElement; select: HTMLSelectElement } {
  const row = el('div', 'comp-field-row');
  const lbl = el('div', 'comp-field-label');
  lbl.appendChild(el('span', undefined, label));
  const select = el('select', 'comp-select');
  for (const opt of options) {
    const o = el('option');
    o.value = opt.id;
    o.textContent = opt.label;
    select.appendChild(o);
  }
  select.addEventListener('change', () => onChange(select.value as T));
  row.append(lbl, select);
  return { row, select };
}

// ---------------------------------------------------------------------------
// Main Component Mount
// ---------------------------------------------------------------------------

export function mountFlowVersion(
  container: HTMLElement,
  initialCtx: ComposerViewContext,
  callbacks: ComposerViewCallbacks,
): ComposerVersionHandle {
  let ctx = initialCtx;
  let activeStage: ComposerFlowStageId = initialCtx.highlight?.activeStage ?? 'final';
  let drawerCollapsed = false;
  let selectedZoneId: string = initialCtx.spec.zones[0]?.id ?? '';
  let activeFieldId: string = initialCtx.spec.spatialFields[0]?.id ?? '';
  let viewMenuOpen = false;
  let graphHandle: DerivativeGraphEditorHandle | null = null;
  let lastGraphFieldId: string | null = null;
  let lastGraphKnotsSig = '';
  let lastGraphBoundsSig = '';
  let lastGraphTitleSig = '';
  let lastArchetypesSig = '';

  const presets = listScenePopulationPresets();

  // Root layout: top pipeline strip + bottom split body (canvas + 320px drawer)
  const root = el('div', 'comp-flow');

  // --- 1. Top Dataflow Pipeline Strip ----------------------------------------
  const strip = el('div', 'comp-flow-strip');
  strip.setAttribute('role', 'navigation');
  strip.setAttribute('aria-label', 'Pipeline compositiva a 7 stadi');
  const nodesRow = el('div', 'comp-flow-nodes');

  const nodeButtons = new Map<ComposerFlowStageId, HTMLButtonElement>();
  const nodeMetaEls = new Map<ComposerFlowStageId, HTMLSpanElement>();
  const nodeNumEls = new Map<ComposerFlowStageId, HTMLSpanElement>();
  const connEls: Array<{ el: HTMLDivElement; from: ComposerFlowStageId; to: ComposerFlowStageId }> = [];

  const solverBadge = el('span', 'comp-status-pill is-ok');
  solverBadge.dataset.testid = 'solver-status-badge';
  const solverDot = el('span', 'comp-status-dot');
  const solverText = el('span', undefined, '0 conflitti');
  solverBadge.append(solverDot, solverText);

  for (let i = 0; i < FLOW_NODES.length; i++) {
    const meta = FLOW_NODES[i];
    const btn = el('button', 'comp-flow-node');
    btn.type = 'button';
    btn.dataset.testid = `flow-node-${meta.id}`;
    btn.dataset.stageId = meta.id;
    btn.style.setProperty('--node-color', meta.color);
    if (meta.prov) {
      btn.dataset.prov = meta.prov;
    }

    const top = el('div', 'comp-flow-node-top');
    const num = el('span', 'comp-flow-node-num', String(meta.num));
    const title = el('span', 'comp-flow-node-title', meta.title);
    top.append(num, title);

    const metaRow = el('span', 'comp-flow-node-meta', '');
    if (meta.id === 'solver') {
      metaRow.style.display = 'flex';
      metaRow.style.alignItems = 'center';
      metaRow.style.gap = '4px';
      metaRow.appendChild(solverBadge);
    }

    btn.append(top, metaRow);
    btn.addEventListener('click', () => {
      if (meta.id === activeStage && meta.id !== 'final') {
        setActiveStage('final', true);
      } else {
        drawerCollapsed = false;
        setActiveStage(meta.id, true);
      }
    });

    nodeButtons.set(meta.id, btn);
    nodeMetaEls.set(meta.id, metaRow);
    nodeNumEls.set(meta.id, num);
    nodesRow.appendChild(btn);

    if (i < FLOW_NODES.length - 1) {
      const nextMeta = FLOW_NODES[i + 1];
      const conn = el('div', 'comp-flow-conn');
      conn.appendChild(createArrowSvg());
      nodesRow.appendChild(conn);
      connEls.push({ el: conn, from: meta.id, to: nextMeta.id });
    }
  }

  strip.appendChild(nodesRow);

  // --- 2. Bottom Split Body --------------------------------------------------
  const body = el('div', 'comp-flow-body');

  // Left: Slim Context Bar + Persistent Live Canvas
  const stageEl = el('div', 'comp-stage');
  const contextBar = el('div', 'comp-context-bar');
  const ctxLeft = el('div', 'comp-context-left');
  const ctxRight = el('div', 'comp-context-right');

  // Preset pills in context bar
  const presetPillWrap = el('div', 'comp-pill-wrap');
  presetPillWrap.dataset.prov = 'U2';
  const presetButtons = new Map<string, HTMLButtonElement>();
  for (const preset of presets) {
    const pBtn = el('button', 'comp-chip-btn', PRESET_SHORT_LABELS[preset.id] ?? preset.title);
    pBtn.type = 'button';
    const hint = PRESET_ATTEMPT_HINTS[preset.id];
    pBtn.title = hint ? `${preset.title} · ${hint}` : preset.title;
    pBtn.dataset.presetId = preset.id;
    pBtn.dataset.testid = `preset-pill-${preset.id}`;
    pBtn.addEventListener('click', () => callbacks.onSelectPreset(preset.id));
    presetButtons.set(preset.id, pBtn);
    presetPillWrap.appendChild(pBtn);
  }

  const toggleAttemptBtn = el('button', 'comp-btn', 'Copia ↔ Variazione');
  toggleAttemptBtn.type = 'button';
  toggleAttemptBtn.style.fontWeight = '600';
  toggleAttemptBtn.style.borderColor = 'var(--comp-border-strong)';
  toggleAttemptBtn.dataset.testid = 'btn-toggle-attempt';
  toggleAttemptBtn.dataset.prov = 'U2';
  toggleAttemptBtn.title =
    'Alterna in un clic tra Tentativo 1 (Copia esatta) e Tentativo 2 (Variazione libera)';
  toggleAttemptBtn.setAttribute('aria-pressed', 'false');
  toggleAttemptBtn.addEventListener('click', () => {
    const nextId =
      ctx.activePresetKey === ATTEMPT_COPY_ID ? ATTEMPT_VARIATION_ID : ATTEMPT_COPY_ID;
    callbacks.onSelectPreset(nextId);
  });

  ctxLeft.append(presetPillWrap, toggleAttemptBtn);

  // Roll seed button
  const rollSeedBtn = el('button', 'comp-btn', '🎲 Seme');
  rollSeedBtn.type = 'button';
  rollSeedBtn.title = 'Genera un nuovo seme casuale';
  rollSeedBtn.dataset.testid = 'btn-roll-seed';
  rollSeedBtn.addEventListener('click', () => callbacks.onRollSeed());

  // Vista ▾ popover
  const viewWrap = el('div', 'comp-popover-wrap');
  const viewMenuBtn = el('button', 'comp-btn', 'Vista ▾');
  viewMenuBtn.type = 'button';
  viewMenuBtn.dataset.testid = 'btn-view-menu';
  viewMenuBtn.setAttribute('aria-expanded', 'false');

  const viewMenu = el('div', 'comp-view-menu');
  viewMenu.hidden = true;
  viewMenu.appendChild(el('div', 'comp-menu-heading', 'Livelli diagnostici'));
  const viewCheckInputs = new Map<keyof ComposerOverlayFlags, HTMLInputElement>();
  for (const opt of VIEW_OVERLAY_OPTIONS) {
    const lbl = el('label');
    const chk = el('input');
    chk.type = 'checkbox';
    chk.addEventListener('change', () => {
      callbacks.onUpdateOverlays({ [opt.key]: chk.checked });
    });
    lbl.append(chk, el('span', undefined, opt.label));
    viewCheckInputs.set(opt.key, chk);
    viewMenu.appendChild(lbl);
  }
  viewMenu.appendChild(el('div', 'comp-menu-sep'));
  const fitMenuBtn = el('button', undefined, 'Adatta foglio alla vista');
  fitMenuBtn.type = 'button';
  fitMenuBtn.addEventListener('click', () => {
    canvasHandle.fitToBounds();
    setViewMenuOpen(false);
  });
  viewMenu.appendChild(fitMenuBtn);
  viewWrap.append(viewMenuBtn, viewMenu);

  // Drawer re-open button (visible only when collapsed)
  const reopenDrawerBtn = el('button', 'comp-btn', 'Pannello');
  reopenDrawerBtn.type = 'button';
  reopenDrawerBtn.title = 'Mostra pannello nodo';
  reopenDrawerBtn.hidden = true;
  reopenDrawerBtn.addEventListener('click', () => {
    drawerCollapsed = false;
    syncDrawerVisibility();
  });

  ctxRight.append(rollSeedBtn, viewWrap, reopenDrawerBtn);
  contextBar.append(ctxLeft, ctxRight);

  const canvasHost = el('div', 'comp-canvas-host');
  stageEl.append(contextBar, canvasHost);

  const canvasHandle: ComposerCanvasHandle = mountComposerCanvas(canvasHost, {
    initialContext: initialCtx,
    callbacks,
    showCamControls: true,
    showScaleBar: true,
    showHintPill: true,
    testId: 'composer-canvas-svg',
  });

  // Right: 320px Focused Node Drawer
  const drawer = el('aside', 'comp-flow-drawer');
  drawer.dataset.testid = 'flow-drawer';
  const drawerHead = el('div', 'comp-flow-drawer-head');
  const drawerHeadLeft = el('div');
  drawerHeadLeft.style.display = 'inline-flex';
  drawerHeadLeft.style.alignItems = 'center';
  drawerHeadLeft.style.gap = '7px';
  drawerHeadLeft.style.minWidth = '0';

  const drawerNumBadge = el('span', 'comp-flow-node-num', '7');
  const drawerTitle = el('h2', 'comp-flow-drawer-title', '7 · Foglio Finale');
  drawerHeadLeft.append(drawerNumBadge, drawerTitle);

  const drawerCloseBtn = el('button', 'comp-icon-btn', '×');
  drawerCloseBtn.type = 'button';
  drawerCloseBtn.title = 'Comprimi pannello';
  drawerCloseBtn.setAttribute('aria-label', 'Comprimi pannello');
  drawerCloseBtn.addEventListener('click', () => {
    drawerCollapsed = true;
    syncDrawerVisibility();
  });
  drawerHead.append(drawerHeadLeft, drawerCloseBtn);

  const drawerBody = el('div', 'comp-flow-drawer-body');
  drawer.append(drawerHead, drawerBody);

  body.append(stageEl, drawer);
  root.append(strip, body);
  container.appendChild(root);

  // ---------------------------------------------------------------------------
  // Focused Drawer Panels (persistent DOM for drag smoothness & graph editor)
  // ---------------------------------------------------------------------------

  const panels = new Map<ComposerFlowStageId, HTMLDivElement>();

  function createStagePanel(stageId: ComposerFlowStageId): HTMLDivElement {
    const p = el('div');
    p.style.display = 'flex';
    p.style.flexDirection = 'column';
    p.style.gap = '10px';
    p.style.overflow = 'visible';
    p.dataset.stagePanel = stageId;
    p.hidden = true;
    const meta = NODE_META_BY_ID[stageId];
    if (meta.prov) {
      p.dataset.prov = meta.prov;
    }
    drawerBody.appendChild(p);
    panels.set(stageId, p);
    return p;
  }

  // ---- Panel 1: Zones (`zones`) --------------------------------------------
  const pZones = createStagePanel('zones');
  const zChipWrap = el('div', 'comp-zone-chips');
  const zActionRow = el('div', 'comp-pill-wrap');
  const zAddBtn = el('button', 'comp-btn', '+ Aggiungi');
  zAddBtn.type = 'button';
  zAddBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => {
        const id = uniqueZoneId(prev.zones);
        const z = createDefaultSpawnZone('band', prev.zones.length);
        z.id = id;
        z.label = `Area ${prev.zones.length + 1}`;
        selectedZoneId = id;
        return { ...prev, zones: [...prev.zones, z] };
      },
      { historyLabel: 'Aggiungi area di partenza' },
    );
    callbacks.onSelect({ kind: 'zone', zoneId: selectedZoneId });
    emitHighlight();
  });

  const zDupBtn = el('button', 'comp-btn', 'Duplica');
  zDupBtn.type = 'button';
  zDupBtn.addEventListener('click', () => {
    const targetId = getSelectedZone()?.id;
    if (!targetId) return;
    callbacks.onSpecChange(
      (prev) => {
        const src = prev.zones.find((z) => z.id === targetId);
        if (!src) return prev;
        const id = uniqueZoneId(prev.zones);
        const copy: SpawnZone = {
          ...src,
          id,
          label: `${src.label} copia`,
          origin: { x: clamp(src.origin.x + 0.04, 0.05, 0.95), y: clamp(src.origin.y + 0.06, 0.05, 0.95) },
          end: src.end
            ? { x: clamp(src.end.x + 0.04, 0.05, 0.95), y: clamp(src.end.y + 0.06, 0.05, 0.95) }
            : undefined,
          size: { ...src.size },
          groundRibbon: src.groundRibbon
            ? {
                ...src.groundRibbon,
                spineControlPoints: src.groundRibbon.spineControlPoints?.map((pt) => ({
                  x: clamp(pt.x + 0.04, 0.04, 0.96),
                  y: clamp(pt.y + 0.06, 0.04, 0.96),
                })),
              }
            : undefined,
          assignedArchetypes: src.assignedArchetypes?.map((e) => ({ ...e })),
        };
        selectedZoneId = id;
        return { ...prev, zones: [...prev.zones, copy] };
      },
      { historyLabel: 'Duplica area di partenza' },
    );
    callbacks.onSelect({ kind: 'zone', zoneId: selectedZoneId });
    emitHighlight();
  });

  const zDelBtn = el('button', 'comp-btn is-danger', 'Elimina');
  zDelBtn.type = 'button';
  zDelBtn.addEventListener('click', () => {
    const targetId = getSelectedZone()?.id;
    if (!targetId || ctx.spec.zones.length <= 1) return;
    callbacks.onSpecChange(
      (prev) => {
        if (prev.zones.length <= 1) return prev;
        const nextZones = prev.zones.filter((z) => z.id !== targetId);
        selectedZoneId = nextZones[0].id;
        return { ...prev, zones: nextZones };
      },
      { historyLabel: 'Elimina area di partenza' },
    );
    callbacks.onSelect({ kind: 'zone', zoneId: selectedZoneId });
    emitHighlight();
  });
  zActionRow.append(zAddBtn, zDupBtn, zDelBtn);

  const zEmptyHint = el(
    'div',
    'comp-telemetry-strip',
    'Foglio bianco — premi «+ Aggiungi» per creare un’area di partenza.',
  );
  zEmptyHint.hidden = true;

  const zFieldsWrap = el('div');
  zFieldsWrap.style.display = 'flex';
  zFieldsWrap.style.flexDirection = 'column';
  zFieldsWrap.style.gap = '10px';

  const zHeadInline = el('div', 'comp-field-inline');
  const zLabelInput = el('input', 'comp-input');
  zLabelInput.type = 'text';
  zLabelInput.style.flex = '1 1 auto';
  zLabelInput.setAttribute('aria-label', 'Nome area di partenza');
  zLabelInput.addEventListener('input', () => {
    const zId = getSelectedZone()?.id;
    if (!zId) return;
    callbacks.onSpecChange(
      (prev) => updateZoneById(prev, zId, (z) => ({ ...z, label: zLabelInput.value })),
      { historyLabel: 'Rinomina area', coalesceKey: `zlabel:${zId}` },
    );
  });
  const zEnabledChk = makeCheck('Attiva', (checked) => {
    const zId = getSelectedZone()?.id;
    if (!zId) return;
    callbacks.onSpecChange(
      (prev) => updateZoneById(prev, zId, (z) => ({ ...z, enabled: checked })),
      { historyLabel: checked ? 'Attiva area' : 'Disattiva area' },
    );
  });
  zHeadInline.append(zLabelInput, zEnabledChk.row);

  const zShapeSel = makeSelect<SpawnZoneShape>('Forma area', ZONE_SHAPE_OPTIONS, (shape) => {
    const zId = getSelectedZone()?.id;
    if (!zId) return;
    callbacks.onSpecChange(
      (prev) =>
        updateZoneById(prev, zId, (z) => {
          const isLinear = shape === 'line' || shape === 'arc-curve';
          const next: SpawnZone = { ...z, shape };
          if (isLinear && !next.end) {
            next.origin = { x: clamp(z.origin.x - 0.25, 0.08, 0.8), y: z.origin.y };
            next.end = { x: clamp(z.origin.x + 0.25, 0.2, 0.92), y: z.origin.y };
          }
          if (shape === 'arc-curve' && next.arcBulge === undefined) {
            next.arcBulge = 0.12;
          }
          return next;
        }),
      { historyLabel: 'Cambia forma area' },
    );
  });

  const zOriginX = makeSlider(
    'Posizione X',
    0.05,
    0.95,
    0.01,
    (v) => mutateSelectedZone((z) => ({ ...z, origin: { ...z.origin, x: v } }), 'z-ox'),
  );
  const zOriginY = makeSlider(
    'Posizione Y',
    0.05,
    0.95,
    0.01,
    (v) => mutateSelectedZone((z) => ({ ...z, origin: { ...z.origin, y: v } }), 'z-oy'),
  );
  const zEndX = makeSlider(
    'Estremo X',
    0.05,
    0.95,
    0.01,
    (v) =>
      mutateSelectedZone(
        (z) => ({ ...z, end: { x: v, y: z.end?.y ?? z.origin.y } }),
        'z-ex',
      ),
  );
  const zEndY = makeSlider(
    'Estremo Y',
    0.05,
    0.95,
    0.01,
    (v) =>
      mutateSelectedZone(
        (z) => ({ ...z, end: { x: z.end?.x ?? z.origin.x + 0.4, y: v } }),
        'z-ey',
      ),
  );
  const zBulge = makeSlider(
    'Curvatura arco',
    -0.5,
    0.5,
    0.02,
    (v) => mutateSelectedZone((z) => ({ ...z, arcBulge: v }), 'z-bulge'),
  );
  const zSizeX = makeSlider(
    'Larghezza',
    0.04,
    0.95,
    0.01,
    (v) => mutateSelectedZone((z) => ({ ...z, size: { ...z.size, x: v } }), 'z-sx'),
  );
  const zSizeY = makeSlider(
    'Altezza',
    0.02,
    0.95,
    0.01,
    (v) => mutateSelectedZone((z) => ({ ...z, size: { ...z.size, y: v } }), 'z-sy'),
  );
  const zRot = makeSlider(
    'Rotazione (°)',
    -180,
    180,
    1,
    (v) => mutateSelectedZone((z) => ({ ...z, rotationDeg: v }), 'z-rot'),
  );
  const zReach = makeSlider(
    'Lunghezza stelo (mm)',
    0,
    220,
    2,
    (v) => mutateSelectedZone((z) => ({ ...z, reachMm: v }), 'z-reach'),
  );
  const zMarginChk = makeCheck('Rispetta margini foglio', (checked) =>
    mutateSelectedZone((z) => ({ ...z, respectSheetMargin: checked })),
  );

  const zPosGrid = el('div', 'comp-field-grid');
  zPosGrid.append(zOriginX.row, zOriginY.row);
  const zEndGrid = el('div', 'comp-field-grid');
  zEndGrid.append(zEndX.row, zEndY.row);
  const zSizeGrid = el('div', 'comp-field-grid');
  zSizeGrid.append(zSizeX.row, zSizeY.row);

  // Ground ribbon box (`#95` continuous ground line + `#121` ribbon-on-spine, provenance U2)
  const zRibbonBox = el('div');
  zRibbonBox.style.display = 'flex';
  zRibbonBox.style.flexDirection = 'column';
  zRibbonBox.style.gap = '7px';
  zRibbonBox.style.padding = '8px 9px';
  zRibbonBox.style.borderRadius = 'var(--spine-radius-sm)';
  zRibbonBox.style.border = '1px solid var(--comp-border)';
  zRibbonBox.style.background = 'var(--comp-bg)';
  zRibbonBox.dataset.prov = 'U2';

  const zRibbonToggle = makeCheck('Terreno / Nastro continuo', (checked) =>
    mutateSelectedZone((z) => {
      const curEff = getEffectiveRibbonStyle(z.groundRibbon);
      const nextStyle: RibbonFoldStyle =
        curEff !== 'none'
          ? curEff
          : (z.groundRibbon?.ribbonFoldStyle ??
            (z.groundRibbon?.style && z.groundRibbon.style !== 'none'
              ? z.groundRibbon.style
              : 'scribble-soil'));
      return {
        ...z,
        groundRibbon: patchGroundRibbon(z, {
          enabled: checked,
          style: nextStyle,
          ribbonFoldStyle: nextStyle,
        }),
      };
    }),
  );
  const zRibbonStyle = makeSelect<GroundRibbonSpec['style']>(
    'Stile nastro',
    GROUND_STYLE_OPTIONS,
    (style) =>
      mutateSelectedZone((z) => ({
        ...z,
        groundRibbon:
          style === 'none'
            ? patchGroundRibbon(z, {
                enabled: false,
                style: 'none',
                ribbonFoldStyle: undefined,
              })
            : patchGroundRibbon(z, {
                enabled: true,
                style,
                ribbonFoldStyle: style,
              }),
      })),
  );
  zRibbonStyle.select.dataset.testid = 'flow-ribbon-style-select';

  const zRibbonContRow = el('div', 'comp-field-row');
  zRibbonContRow.appendChild(el('div', 'comp-field-label', 'Continuità spina'));
  const zRibbonContSeg = el('div', 'comp-seg-group');
  zRibbonContSeg.dataset.testid = 'flow-ribbon-continuity';
  const zRibbonContBtns = new Map<SpineContinuityOptionId, HTMLButtonElement>();
  for (const opt of SPINE_CONTINUITY_OPTIONS) {
    const btn = el('button', 'comp-seg-btn', opt.label);
    btn.type = 'button';
    btn.title = opt.title;
    btn.dataset.spineContinuity = opt.id;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () =>
      mutateSelectedZone((z) => ({
        ...z,
        groundRibbon: patchGroundRibbon(z, { spineContinuity: opt.id }),
      })),
    );
    zRibbonContBtns.set(opt.id, btn);
    zRibbonContSeg.appendChild(btn);
  }
  zRibbonContRow.appendChild(zRibbonContSeg);

  const zRibbonAmp = makeSlider(
    'Ampiezza (mm)',
    1.5,
    56,
    0.5,
    (v) =>
      mutateSelectedZone(
        (z) => ({
          ...z,
          groundRibbon: patchGroundRibbon(z, { amplitudeMm: v }),
        }),
        'z-rib-amp',
      ),
  );
  const zRibbonDens = makeSlider(
    'Densità tratto',
    0.3,
    2.0,
    0.05,
    (v) =>
      mutateSelectedZone(
        (z) => ({
          ...z,
          groundRibbon: patchGroundRibbon(z, { density: v }),
        }),
        'z-rib-dens',
      ),
  );
  const zRibbonGuideChk = makeCheck('Guida spina', (checked) =>
    mutateSelectedZone((z) => ({
      ...z,
      groundRibbon: patchGroundRibbon(z, { showSpineGuide: checked }),
    })),
  );
  zRibbonGuideChk.input.dataset.testid = 'flow-toggle-spine-guide';

  const zRibbonSub = el('div');
  zRibbonSub.style.display = 'flex';
  zRibbonSub.style.flexDirection = 'column';
  zRibbonSub.style.gap = '7px';
  const zRibbonGrid = el('div', 'comp-field-grid');
  zRibbonGrid.append(zRibbonAmp.row, zRibbonDens.row);
  zRibbonSub.append(zRibbonStyle.row, zRibbonContRow, zRibbonGrid, zRibbonGuideChk.row);
  zRibbonBox.append(zRibbonToggle.row, zRibbonSub);

  zFieldsWrap.append(
    zHeadInline,
    zShapeSel.row,
    zPosGrid,
    zEndGrid,
    zBulge.row,
    zSizeGrid,
    zRot.row,
    zReach.row,
    zMarginChk.row,
    zRibbonBox,
  );

  pZones.append(zChipWrap, zActionRow, zEmptyHint, zFieldsWrap);

  // ---- Panel 2: Distribution & Seed (`distribution`) -----------------------
  const pDist = createStagePanel('distribution');
  const dSeedRow = el('div', 'comp-field-row');
  dSeedRow.appendChild(el('div', 'comp-field-label', 'Seme globale'));
  const dSeedInline = el('div', 'comp-field-inline');
  const dSeedInput = el('input', 'comp-input');
  dSeedInput.type = 'text';
  dSeedInput.style.flex = '1 1 auto';
  dSeedInput.setAttribute('aria-label', 'Seme deterministico');
  dSeedInput.addEventListener('input', () => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, seed: dSeedInput.value }),
      { historyLabel: 'Modifica seme', coalesceKey: 'seed-input' },
    );
  });
  const dSeedBtn = el('button', 'comp-btn', '🎲 Seme');
  dSeedBtn.type = 'button';
  dSeedBtn.addEventListener('click', () => callbacks.onRollSeed());
  dSeedInline.append(dSeedInput, dSeedBtn);
  dSeedRow.appendChild(dSeedInline);

  const dZoneChipWrap = el('div', 'comp-zone-chips');
  const dEmptyHint = el(
    'div',
    'comp-telemetry-strip',
    'Foglio bianco — aggiungi un’area nello stadio 1 per regolare la distribuzione.',
  );
  dEmptyHint.hidden = true;

  const dZoneFieldsWrap = el('div');
  dZoneFieldsWrap.style.display = 'flex';
  dZoneFieldsWrap.style.flexDirection = 'column';
  dZoneFieldsWrap.style.gap = '10px';

  const dLawSel = makeSelect<SpawnDistributionLaw>(
    'Legge di distribuzione',
    DISTRIBUTION_OPTIONS,
    (distribution) => mutateSelectedZone((z) => ({ ...z, distribution })),
  );
  const dCount = makeSlider(
    'Conteggio elementi',
    0,
    60,
    1,
    (v) => mutateSelectedZone((z) => ({ ...z, count: Math.round(v) }), 'd-count'),
  );
  const dSpacing = makeSlider(
    'Spaziatura minima (mm)',
    2,
    80,
    1,
    (v) => mutateSelectedZone((z) => ({ ...z, minSpacingMm: v }), 'd-spacing'),
  );
  const dJitter = makeSlider(
    'Variazione casuale (jitter)',
    0,
    1,
    0.02,
    (v) => mutateSelectedZone((z) => ({ ...z, jitter: v }), 'd-jitter'),
  );
  const dDensityBias = makeSlider(
    'Bias densità',
    -1,
    1,
    0.05,
    (v) => mutateSelectedZone((z) => ({ ...z, densityBias: v }), 'd-bias'),
  );
  const dClusterSpread = makeSlider(
    'Ampiezza grappolo',
    0.05,
    1,
    0.02,
    (v) => mutateSelectedZone((z) => ({ ...z, clusterSpread: v }), 'd-cluster'),
  );

  const dGrowthMode = makeSelect<SpawnZone['growthAngleMode']>(
    'Orientamento iniziale',
    GROWTH_MODE_OPTIONS,
    (growthAngleMode) => mutateSelectedZone((z) => ({ ...z, growthAngleMode })),
  );
  const dGrowthAngle = makeSlider(
    'Angolo di crescita (°)',
    -180,
    180,
    1,
    (v) => mutateSelectedZone((z) => ({ ...z, growthAngleDeg: v }), 'd-angle'),
  );
  const dFanSpread = makeSlider(
    'Apertura ventaglio (°)',
    0,
    160,
    1,
    (v) => mutateSelectedZone((z) => ({ ...z, fanSpreadDeg: v }), 'd-fan'),
  );
  const dAngleJitter = makeSlider(
    'Variazione angolo (°)',
    0,
    90,
    1,
    (v) => mutateSelectedZone((z) => ({ ...z, angleJitterDeg: v }), 'd-ajitter'),
  );
  const dSummary = el('div', 'comp-telemetry-strip');

  dZoneFieldsWrap.append(
    dLawSel.row,
    dCount.row,
    dSpacing.row,
    dJitter.row,
    dDensityBias.row,
    dClusterSpread.row,
    dGrowthMode.row,
    dGrowthAngle.row,
    dFanSpread.row,
    dAngleJitter.row,
  );

  pDist.append(dSeedRow, dZoneChipWrap, dEmptyHint, dZoneFieldsWrap, dSummary);

  // ---- Panel 3: Archetypes (`archetypes`) ----------------------------------
  const pArch = createStagePanel('archetypes');
  const aModeSel = makeSelect<TypeMixMode>('Modalità mix', TYPE_MIX_OPTIONS, (mode) => {
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        typeMix: {
          ...prev.typeMix,
          mode,
          gradientAxis: prev.typeMix.gradientAxis ?? 'x',
          gradientBlend: prev.typeMix.gradientBlend ?? 0,
        },
      }),
      { historyLabel: 'Modalità mix tipologie' },
    );
  });

  const aGradWrap = el('div', 'comp-field-grid');
  const aGradAxisSel = makeSelect<Exclude<SpatialFieldAxis, 'index'>>(
    'Asse gradiente',
    [
      { id: 'x', label: 'X' },
      { id: 'y', label: 'Y' },
      { id: 'radial', label: 'Radiale' },
      { id: 'along-zone', label: 'Lungo zona' },
    ],
    (gradientAxis) => {
      callbacks.onSpecChange(
        (prev) => ({ ...prev, typeMix: { ...prev.typeMix, gradientAxis } }),
        { historyLabel: 'Asse gradiente tipologie' },
      );
    },
  );
  const aGradBlend = makeSlider(
    'Sfumatura',
    0,
    1,
    0.05,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({ ...prev, typeMix: { ...prev.typeMix, gradientBlend: v } }),
        { historyLabel: 'Sfumatura gradiente', coalesceKey: 'mix-blend' },
      ),
  );
  aGradWrap.append(aGradAxisSel.row, aGradBlend.row);

  const aZoneChipWrap = el('div', 'comp-zone-chips');
  const aGrid = el('div', 'comp-arch-grid');

  interface ArchCardRefs {
    card: HTMLDivElement;
    countBadge: HTMLSpanElement;
    sliderWrap: HTMLDivElement;
    slider: HTMLInputElement;
    valEl: HTMLSpanElement;
  }
  const archCardRefs = new Map<ArchetypeId, ArchCardRefs>();

  function syncArchetypeGrid(spec: ScenePopulationSpec): ElementArchetype[] {
    const liveArchetypes = listElementArchetypes();
    const customIds = new Set((spec.customObjects ?? []).map((co) => co.id));
    const sig = liveArchetypes
      .map(
        (a) =>
          `${a.id}|${a.shortLabel}|${a.label}|${a.iconSvgPath}|${a.paramSignature ?? ''}|${
            customIds.has(a.id) ? 1 : 0
          }`,
      )
      .join('||');

    if (sig !== lastArchetypesSig) {
      lastArchetypesSig = sig;
      archCardRefs.clear();
      const frag = document.createDocumentFragment();
      for (const arch of liveArchetypes) {
        const isCustom = customIds.has(arch.id);
        const card = el('div', 'comp-arch-card');
        card.dataset.archetypeId = arch.id;
        card.dataset.customObject = isCustom ? 'true' : 'false';
        card.title = isCustom
          ? `${arch.label} (oggetto personalizzato) — ${arch.description}`
          : arch.description;
        card.style.cursor = 'pointer';

        const top = el('div', 'comp-arch-top');
        const glyph = createArchetypeGlyph(arch.iconSvgPath);
        const name = el('span', 'comp-arch-name', arch.shortLabel);
        name.style.flex = '1 1 auto';
        const countBadge = el('span', 'comp-field-val', '');
        countBadge.style.color = 'var(--comp-muted)';
        top.append(glyph, name, countBadge);

        const sliderWrap = el('div');
        sliderWrap.style.display = 'flex';
        sliderWrap.style.alignItems = 'center';
        sliderWrap.style.gap = '6px';
        const slider = el('input', 'comp-range');
        slider.type = 'range';
        slider.min = '0';
        slider.max = '10';
        slider.step = '1';
        slider.setAttribute('aria-label', `Peso ${arch.label}`);
        slider.addEventListener('click', (e) => e.stopPropagation());
        slider.addEventListener('input', () => {
          const nextW = Number(slider.value);
          setArchetypeWeight(arch.id, nextW);
        });
        const valEl = el('span', 'comp-field-val', '0');
        valEl.style.minWidth = '18px';
        valEl.style.textAlign = 'right';
        sliderWrap.append(slider, valEl);

        card.addEventListener('click', () => {
          if (ctx.spec.typeMix.mode === 'single') {
            callbacks.onSpecChange(
              (prev) => ({
                ...prev,
                typeMix: { ...prev.typeMix, singleArchetypeId: arch.id },
              }),
              { historyLabel: `Tipologia ${arch.shortLabel}` },
            );
          } else {
            const currentW = readArchetypeWeight(ctx.spec, arch.id);
            setArchetypeWeight(arch.id, currentW > 0 ? 0 : 1);
          }
        });

        card.append(top, sliderWrap);
        archCardRefs.set(arch.id, { card, countBadge, sliderWrap, slider, valEl });
        frag.appendChild(card);
      }
      aGrid.replaceChildren(frag);
    }

    return liveArchetypes;
  }

  syncArchetypeGrid(initialCtx.spec);

  pArch.append(aModeSel.row, aGradWrap, aZoneChipWrap, aGrid);

  // ---- Panel 4: Spatial Fields (`fields`, Rule-3 Graph Editor) -------------
  const pFields = createStagePanel('fields');
  const fChipWrap = el('div', 'comp-zone-chips');
  const fActionRow = el('div', 'comp-pill-wrap');
  const fAddBtn = el('button', 'comp-btn', '+ Campo');
  fAddBtn.type = 'button';
  fAddBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => {
        const nextField = createDefaultSpatialField('scale', 'x');
        nextField.id = uniqueFieldId(prev.spatialFields, nextField.id);
        activeFieldId = nextField.id;
        return { ...prev, spatialFields: [...prev.spatialFields, nextField] };
      },
      { historyLabel: 'Aggiungi campo spaziale' },
    );
    emitHighlight();
  });
  const fDelBtn = el('button', 'comp-btn is-danger', 'Elimina');
  fDelBtn.type = 'button';
  fDelBtn.addEventListener('click', () => {
    const fId = getActiveField()?.id;
    if (!fId) return;
    callbacks.onSpecChange(
      (prev) => {
        const next = prev.spatialFields.filter((f) => f.id !== fId);
        activeFieldId = next[0]?.id ?? '';
        return { ...prev, spatialFields: next };
      },
      { historyLabel: 'Elimina campo spaziale' },
    );
    emitHighlight();
  });
  fActionRow.append(fAddBtn, fDelBtn);

  const fEmptyHint = el('div', 'comp-telemetry-strip', 'Nessun campo spaziale attivo. Premi + Campo.');
  fEmptyHint.hidden = true;

  const fControlsWrap = el('div');
  fControlsWrap.style.display = 'flex';
  fControlsWrap.style.flexDirection = 'column';
  fControlsWrap.style.gap = '9px';
  fControlsWrap.style.overflow = 'visible';

  const fEnableRow = makeCheck('Campo attivo', (checked) =>
    mutateActiveField((f) => ({ ...f, enabled: checked })),
  );

  const fTargetRow = el('div', 'comp-field-row');
  fTargetRow.appendChild(el('div', 'comp-field-label', 'Obiettivo'));
  const fTargetPills = el('div', 'comp-pill-wrap');
  const fTargetBtns = new Map<SpatialFieldTarget, HTMLButtonElement>();
  for (const opt of FIELD_TARGET_OPTIONS) {
    const b = el('button', 'comp-chip-btn', opt.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      mutateActiveField((f) => {
        const def = createDefaultSpatialField(opt.id, f.axis);
        return {
          ...f,
          target: opt.id,
          label: def.label,
          combineMode: def.combineMode,
          valueMin: def.valueMin,
          valueMax: def.valueMax,
          unit: def.unit,
          knots: def.knots,
        };
      }, 'Obiettivo campo');
    });
    fTargetBtns.set(opt.id, b);
    fTargetPills.appendChild(b);
  }
  fTargetRow.appendChild(fTargetPills);

  const fAxisRow = el('div', 'comp-field-row');
  fAxisRow.appendChild(el('div', 'comp-field-label', 'Asse spaziale'));
  const fAxisPills = el('div', 'comp-pill-wrap');
  const fAxisBtns = new Map<SpatialFieldAxis, HTMLButtonElement>();
  for (const opt of FIELD_AXIS_OPTIONS) {
    const b = el('button', 'comp-chip-btn', opt.label);
    b.type = 'button';
    b.addEventListener('click', () =>
      mutateActiveField((f) => ({ ...f, axis: opt.id }), 'Asse campo'),
    );
    fAxisBtns.set(opt.id, b);
    fAxisPills.appendChild(b);
  }
  fAxisRow.appendChild(fAxisPills);

  const fCombineSel = makeSelect<SpatialFieldCombineMode>(
    'Combinazione',
    FIELD_COMBINE_OPTIONS,
    (combineMode) => mutateActiveField((f) => ({ ...f, combineMode }), 'Combinazione campo'),
  );

  // Embedded Rule-3 Derivative Graph Editor Dock (persistent!)
  const fGraphDock = el('div', 'comp-field-graph-dock');
  fGraphDock.dataset.testid = 'field-graph-dock';

  fControlsWrap.append(
    fEnableRow.row,
    fTargetRow,
    fAxisRow,
    fCombineSel.row,
    fGraphDock,
  );
  pFields.append(fChipWrap, fActionRow, fEmptyHint, fControlsWrap);

  // ---- Panel 5: Rigidity & Elastic Stems (`rigidity`) ----------------------
  const pRig = createStagePanel('rigidity');
  const rConnSel = makeSelect<ElasticConnectorStyle | 'auto'>(
    'Stile connettore globale',
    CONNECTOR_STYLE_OPTIONS,
    (connectorStyleOverride) =>
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: { ...prev.rigidityPolicy, connectorStyleOverride },
        }),
        { historyLabel: 'Stile connettore' },
      ),
  );
  const rFlexBias = makeSlider(
    'Flessibilità globale',
    -1,
    1,
    0.05,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: { ...prev.rigidityPolicy, globalFlexibilityBias: v },
        }),
        { historyLabel: 'Flessibilità globale', coalesceKey: 'rig-flex' },
      ),
  );
  const rStemElast = makeSlider(
    'Elasticità steli',
    0,
    1,
    0.02,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({ ...prev, solver: { ...prev.solver, stemElasticity: v } }),
        { historyLabel: 'Elasticità steli', coalesceKey: 'stem-elast' },
      ),
  );
  const rAllowSoft = makeCheck('Steli possono sovrapporsi', (checked) =>
    callbacks.onSpecChange(
      (prev) => ({ ...prev, solver: { ...prev.solver, allowSoftOverlap: checked } }),
      { historyLabel: 'Incrocio steli' },
    ),
  );
  const rAllowSoftRigid = makeCheck('Steli sopra corpi rigidi', (checked) =>
    callbacks.onSpecChange(
      (prev) => ({ ...prev, solver: { ...prev.solver, allowSoftOverRigid: checked } }),
      { historyLabel: 'Steli su corpi rigidi' },
    ),
  );
  const rSummary = el('div', 'comp-telemetry-strip');
  const rResetOverridesBtn = el('button', 'comp-btn', 'Reset override manuali');
  rResetOverridesBtn.type = 'button';
  rResetOverridesBtn.hidden = true;
  rResetOverridesBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({ ...prev, manualOverrides: {} }),
      { historyLabel: 'Reset override manuali' },
    );
  });

  pRig.append(
    rConnSel.row,
    rFlexBias.row,
    rStemElast.row,
    rAllowSoft.row,
    rAllowSoftRigid.row,
    rSummary,
    rResetOverridesBtn,
  );

  // ---- Panel 6: Solver & Bounding Boxes (`solver`) -------------------------
  const pSolver = createStagePanel('solver');
  const sBoundsRow = el('div', 'comp-field-row');
  sBoundsRow.appendChild(el('div', 'comp-field-label', 'Volume di rispetto'));
  const sBoundsPills = el('div', 'comp-pill-wrap');
  const sBoundsBtns = new Map<BoundsKind | 'auto', HTMLButtonElement>();
  for (const opt of BOUNDS_OVERRIDE_OPTIONS) {
    const b = el('button', 'comp-chip-btn', opt.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: { ...prev.rigidityPolicy, rigidBoundsOverride: opt.id },
        }),
        { historyLabel: 'Tipo bounding box' },
      );
    });
    sBoundsBtns.set(opt.id, b);
    sBoundsPills.appendChild(b);
  }
  sBoundsRow.appendChild(sBoundsPills);

  const sPadding = makeSlider(
    'Margine di rispetto (mm)',
    0,
    16,
    0.5,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          rigidityPolicy: { ...prev.rigidityPolicy, rigidPaddingMm: v },
        }),
        { historyLabel: 'Margine bounding box', coalesceKey: 'rig-pad' },
      ),
  );

  const sOverlapRow = el('div', 'comp-field-row');
  sOverlapRow.appendChild(el('div', 'comp-field-label', 'Sovrapposizioni rigide max'));
  const sOverlapPills = el('div', 'comp-pill-wrap');
  const sOverlapBtns = new Map<number, HTMLButtonElement>();
  for (const opt of OVERLAP_BUDGET_OPTIONS) {
    const b = el('button', 'comp-chip-btn', opt.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          solver: { ...prev.solver, maxAllowedRigidOverlaps: opt.value },
        }),
        { historyLabel: 'Budget sovrapposizioni' },
      );
    });
    sOverlapBtns.set(opt.value, b);
    sOverlapPills.appendChild(b);
  }
  sOverlapRow.appendChild(sOverlapPills);

  const sRepulsion = makeSlider(
    'Intensità risolutore',
    0,
    1,
    0.02,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({ ...prev, solver: { ...prev.solver, repulsionStrength: v } }),
        { historyLabel: 'Intensità repulsione', coalesceKey: 'solver-rep' },
      ),
  );
  const sIterations = makeSlider(
    'Iterazioni (0 = saltato)',
    0,
    40,
    1,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({ ...prev, solver: { ...prev.solver, iterations: Math.round(v) } }),
        { historyLabel: 'Iterazioni risolutore', coalesceKey: 'solver-iter' },
      ),
  );
  const sMarginsChk = makeCheck('Rispetta margini foglio', (checked) =>
    callbacks.onSpecChange(
      (prev) => ({ ...prev, solver: { ...prev.solver, respectMargins: checked } }),
      { historyLabel: 'Margini risolutore' },
    ),
  );

  const sBypassNote = el('div', 'comp-flow-bypass', 'Risolutore in bypass: rilassamento saltato');
  sBypassNote.style.marginLeft = '0';
  sBypassNote.hidden = true;

  const sTelemetry = el('div', 'comp-telemetry-strip');
  sTelemetry.style.flexDirection = 'column';
  sTelemetry.style.alignItems = 'stretch';
  sTelemetry.style.gap = '4px';

  const sTelLine1 = el('div');
  const sTelLine2 = el('div');
  const sTelLine3 = el('div');
  const sTelLine4 = el('div');
  sTelemetry.append(sTelLine1, sTelLine2, sTelLine3, sTelLine4);

  pSolver.append(
    sBoundsRow,
    sPadding.row,
    sOverlapRow,
    sRepulsion.row,
    sIterations.row,
    sBypassNote,
    sMarginsChk.row,
    sTelemetry,
  );

  // ---- Panel 7: Final Sheet (`final`) --------------------------------------
  const pFinal = createStagePanel('final');
  const fnFormatRow = el('div', 'comp-field-row');
  fnFormatRow.appendChild(el('div', 'comp-field-label', 'Formato foglio'));
  const fnFormatPills = el('div', 'comp-pill-wrap');
  const fnFormatBtns = new Map<Exclude<CanvasFormatId, 'custom'>, HTMLButtonElement>();
  for (const opt of FORMAT_OPTIONS) {
    const b = el('button', 'comp-chip-btn', opt.label);
    b.type = 'button';
    b.dataset.formatId = opt.id;
    b.addEventListener('click', () => {
      const dim = CANVAS_FORMATS[opt.id];
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          sheet: {
            ...prev.sheet,
            format: opt.id,
            widthMm: dim.widthMm,
            heightMm: dim.heightMm,
          },
        }),
        { historyLabel: `Formato ${opt.label}` },
      );
    });
    fnFormatBtns.set(opt.id, b);
    fnFormatPills.appendChild(b);
  }
  const fnSwapBtn = el('button', 'comp-chip-btn', '⇄ L/A');
  fnSwapBtn.type = 'button';
  fnSwapBtn.title = 'Alterna Verticale / Orizzontale';
  fnSwapBtn.addEventListener('click', () => {
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        sheet: orientSheetSpec(
          prev.sheet,
          prev.sheet.widthMm <= prev.sheet.heightMm ? 'landscape' : 'portrait',
        ),
      }),
      { historyLabel: 'Ruota orientamento foglio' },
    );
  });
  fnFormatPills.appendChild(fnSwapBtn);
  fnFormatRow.appendChild(fnFormatPills);

  const fnMargin = makeSlider(
    'Margine foglio (mm)',
    0,
    40,
    1,
    (v) =>
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          sheet: { ...prev.sheet, marginMm: v, marginEdges: undefined },
        }),
        { historyLabel: 'Margine foglio', coalesceKey: 'sheet-margin' },
      ),
  );
  const fnMonoChk = makeCheck('Solo inchiostro nero (#111214)', (checked) =>
    callbacks.onSpecChange(
      (prev) => ({ ...prev, monochromeBlack: checked }),
      { historyLabel: checked ? 'Modalità monocromatica' : 'Modalità colori accento' },
    ),
  );

  const fnPresetLabel = el('div', 'comp-field-label', 'Preset composizioni');
  const fnPresetGrid = el('div', 'comp-mini-preset-grid');
  fnPresetGrid.dataset.prov = 'U2';
  const fnPresetBtns = new Map<string, HTMLButtonElement>();
  for (const preset of presets) {
    const b = el('button', 'comp-btn', preset.title);
    b.type = 'button';
    const hint = PRESET_ATTEMPT_HINTS[preset.id];
    b.title = hint ? `${preset.title} · ${hint}` : preset.title;
    b.style.whiteSpace = 'normal';
    b.style.textAlign = 'left';
    b.style.justifyContent = 'flex-start';
    b.style.padding = '6px 8px';
    b.addEventListener('click', () => callbacks.onSelectPreset(preset.id));
    fnPresetBtns.set(preset.id, b);
    fnPresetGrid.appendChild(b);
  }

  const fnActions = el('div');
  fnActions.style.display = 'flex';
  fnActions.style.flexDirection = 'column';
  fnActions.style.gap = '6px';
  const fnRollBtn = el('button', 'comp-btn', '🎲 Nuovo Seme');
  fnRollBtn.type = 'button';
  fnRollBtn.addEventListener('click', () => callbacks.onRollSeed());

  const fnExportRow = el('div', 'comp-field-grid');
  const fnExportSvgBtn = el('button', 'comp-btn', 'Esporta SVG');
  fnExportSvgBtn.type = 'button';
  fnExportSvgBtn.addEventListener('click', () => callbacks.onExportSvg());
  const fnCopyJsonBtn = el('button', 'comp-btn', 'Copia JSON');
  fnCopyJsonBtn.type = 'button';
  fnCopyJsonBtn.addEventListener('click', () => callbacks.onCopyJson());
  fnExportRow.append(fnExportSvgBtn, fnCopyJsonBtn);
  fnActions.append(fnRollBtn, fnExportRow);

  const fnSummary = el('div', 'comp-telemetry-strip');

  pFinal.append(
    fnFormatRow,
    fnMargin.row,
    fnMonoChk.row,
    fnPresetLabel,
    fnPresetGrid,
    fnActions,
    fnSummary,
  );

  // ---------------------------------------------------------------------------
  // State Helpers & Mutations
  // ---------------------------------------------------------------------------

  function getSelectedZone(): SpawnZone | undefined {
    const { zones } = ctx.spec;
    if (!zones.length) return undefined;
    const found = zones.find((z) => z.id === selectedZoneId);
    if (found) return found;
    selectedZoneId = zones[0].id;
    return zones[0];
  }

  function mutateSelectedZone(
    updater: (z: SpawnZone) => SpawnZone,
    coalesceKey?: string,
  ): void {
    const zone = getSelectedZone();
    if (!zone) return;
    callbacks.onSpecChange(
      (prev) => updateZoneById(prev, zone.id, updater),
      coalesceKey
        ? { historyLabel: `Modifica ${zone.label}`, coalesceKey: `${coalesceKey}:${zone.id}` }
        : { historyLabel: `Modifica ${zone.label}` },
    );
  }

  function getActiveField(): SpatialFieldRule | undefined {
    const { spatialFields } = ctx.spec;
    if (!spatialFields.length) return undefined;
    const found = spatialFields.find((f) => f.id === activeFieldId);
    if (found) return found;
    activeFieldId = spatialFields[0].id;
    return spatialFields[0];
  }

  function mutateActiveField(
    updater: (f: SpatialFieldRule) => SpatialFieldRule,
    historyLabel = 'Modifica campo spaziale',
  ): void {
    const field = getActiveField();
    if (!field) return;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        spatialFields: prev.spatialFields.map((f) => (f.id === field.id ? updater(f) : f)),
      }),
      { historyLabel },
    );
  }

  function getEntriesForEditing(spec: ScenePopulationSpec): TypeMixEntry[] {
    if (spec.typeMix.mode === 'zone-assigned') {
      const z = spec.zones.find((item) => item.id === selectedZoneId) ?? spec.zones[0];
      if (z?.assignedArchetypes?.length) return z.assignedArchetypes;
    }
    return spec.typeMix.entries;
  }

  function readArchetypeWeight(spec: ScenePopulationSpec, archId: ArchetypeId): number {
    const entries = getEntriesForEditing(spec);
    return entries.find((e) => e.archetypeId === archId)?.weight ?? 0;
  }

  function setArchetypeWeight(archId: ArchetypeId, weight: number): void {
    const w = clamp(Math.round(weight), 0, 10);
    callbacks.onSpecChange(
      (prev) => {
        const updateList = (entries: readonly TypeMixEntry[]): TypeMixEntry[] => {
          const exists = entries.some((e) => e.archetypeId === archId);
          if (exists) {
            return entries.map((e) => (e.archetypeId === archId ? { ...e, weight: w } : e));
          }
          return [...entries, { archetypeId: archId, weight: w }];
        };
        if (prev.typeMix.mode === 'zone-assigned') {
          const zId =
            prev.zones.find((z) => z.id === selectedZoneId)?.id ?? prev.zones[0]?.id;
          if (!zId) return prev;
          return updateZoneById(prev, zId, (z) => ({
            ...z,
            assignedArchetypes: updateList(z.assignedArchetypes ?? prev.typeMix.entries),
          }));
        }
        return {
          ...prev,
          typeMix: {
            ...prev.typeMix,
            entries: updateList(prev.typeMix.entries),
          },
        };
      },
      { historyLabel: 'Peso tipologia', coalesceKey: `arch-w:${archId}` },
    );
  }

  function emitHighlight(): void {
    if (activeStage === 'final') {
      callbacks.onSetHighlight(null);
      return;
    }
    const z = getSelectedZone();
    const f = getActiveField();
    callbacks.onSetHighlight({
      activeStage,
      dimFinishedInk: true,
      focusZoneId: activeStage === 'zones' ? (z?.id ?? null) : null,
      focusFieldId: activeStage === 'fields' ? (f?.id ?? null) : null,
    });
  }

  function setActiveStage(next: ComposerFlowStageId, notify: boolean): void {
    activeStage = next;
    syncDrawerVisibility();
    syncPipelineHeader();
    syncActivePanel();
    if (notify) {
      emitHighlight();
    }
  }

  function setViewMenuOpen(open: boolean): void {
    viewMenuOpen = open;
    viewMenu.hidden = !open;
    viewMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    viewMenuBtn.classList.toggle('is-active', open);
  }

  viewMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setViewMenuOpen(!viewMenuOpen);
  });

  const onDocPointerDown = (e: PointerEvent): void => {
    if (viewMenuOpen && !viewWrap.contains(e.target as Node)) {
      setViewMenuOpen(false);
    }
  };
  const onDocKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && viewMenuOpen) {
      setViewMenuOpen(false);
    }
  };
  document.addEventListener('pointerdown', onDocPointerDown);
  document.addEventListener('keydown', onDocKeyDown);

  // ---------------------------------------------------------------------------
  // Sync Routines (surgical, never tearing down active inputs or graph editor)
  // ---------------------------------------------------------------------------

  function syncDrawerVisibility(): void {
    body.classList.toggle('is-drawer-collapsed', drawerCollapsed);
    drawer.hidden = drawerCollapsed;
    reopenDrawerBtn.hidden = !drawerCollapsed;
    const meta = NODE_META_BY_ID[activeStage];
    drawerNumBadge.textContent = String(meta.num);
    drawerNumBadge.style.background = resolveNodeColor(activeStage);
    drawerTitle.textContent = meta.drawerTitle;
    for (const [id, panel] of panels) {
      panel.hidden = id !== activeStage;
    }
    if (!drawerCollapsed && activeStage === 'fields') {
      ensureGraphEditorSynced();
    }
  }

  function resolveNodeColor(id: ComposerFlowStageId): string {
    if (id !== 'solver') return NODE_META_BY_ID[id].color;
    const { spec, solved } = ctx;
    if (solved.telemetry.budgetExceededPairs > 0) {
      return '#BE123C';
    }
    if (spec.solver.iterations === 0 || solved.telemetry.outOfMarginCount > 0) {
      return '#B45309';
    }
    return '#047857';
  }

  function syncZoneChips(wrap: HTMLDivElement, onPick: (id: string) => void): void {
    const zones = ctx.spec.zones;
    const sig = zones.map((z) => `${z.id}:${z.label}:${z.enabled ? 1 : 0}`).join('|');
    if (wrap.dataset.sig !== sig) {
      wrap.dataset.sig = sig;
      wrap.replaceChildren();
      for (const z of zones) {
        const chip = el('button', 'comp-zone-chip', z.enabled ? z.label : `${z.label} (off)`);
        chip.type = 'button';
        chip.dataset.zoneChipId = z.id;
        chip.addEventListener('click', () => onPick(z.id));
        wrap.appendChild(chip);
      }
    }
    for (const child of Array.from(wrap.children)) {
      const btn = child as HTMLButtonElement;
      btn.classList.toggle('is-active', btn.dataset.zoneChipId === selectedZoneId);
    }
  }

  function syncPipelineHeader(): void {
    const { spec, solved } = ctx;
    const tel = solved.telemetry;
    const bypassed = spec.solver.iterations === 0;
    const enabledZones = spec.zones.filter((z) => z.enabled).length;
    const firstZone = getSelectedZone() ?? spec.zones[0];
    const lawShort = firstZone ? DIST_SHORT_BY_ID[firstZone.distribution] : '—';
    const enabledFields = spec.spatialFields.filter((f) => f.enabled).length;
    const elastPct = Math.round(spec.solver.stemElasticity * 100);
    const incrociShort = spec.solver.allowSoftOverlap
      ? `${tel.softCrossingCount} incroci`
      : 'no incroci';

    // Update node colors & active states
    for (const meta of FLOW_NODES) {
      const btn = nodeButtons.get(meta.id);
      const numEl = nodeNumEls.get(meta.id);
      if (!btn || !numEl) continue;
      const color = resolveNodeColor(meta.id);
      btn.style.setProperty('--node-color', color);
      numEl.style.background = color;
      const isAct = activeStage === meta.id;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      if (meta.id === 'solver') {
        btn.style.borderStyle = bypassed ? 'dashed' : '';
        btn.style.borderColor = bypassed ? '#B45309' : '';
      }
    }

    // Update telemetry text on nodes 1..5 & 7
    const setMeta = (id: ComposerFlowStageId, text: string): void => {
      const node = nodeMetaEls.get(id);
      if (node && node.textContent !== text) {
        node.textContent = text;
      }
    };
    const isBlank = spec.zones.length === 0 && solved.elements.length === 0;
    setMeta('zones', formatZoneCount(enabledZones));
    setMeta(
      'distribution',
      isBlank ? 'Foglio bianco' : `${lawShort} · ${tel.elementCount} elem`,
    );
    setMeta('archetypes', `${activeTypeCount(spec)} tipi · ${MIX_SHORT_BY_ID[spec.typeMix.mode]}`);
    setMeta('fields', formatFieldCount(enabledFields));
    setMeta('rigidity', `${elastPct}% · ${incrociShort}`);
    setMeta('final', `${formatFormatShort(spec)} · ${formatSeedShort(spec.seed)}`);

    // Update live solver status badge on Node 6 (single unambiguous data-testid)
    solverBadge.classList.remove('is-ok', 'is-warn', 'is-error');
    if (bypassed) {
      solverBadge.classList.add('is-warn');
      solverBadge.style.borderStyle = 'dashed';
      solverText.textContent = 'saltato';
      solverBadge.title = `Risolutore saltato (0 iterazioni) · ${tel.budgetExceededPairs} conflitti fuori budget (${tel.rigidPairOverlaps} tocchi rigidi)`;
    } else if (tel.budgetExceededPairs > 0) {
      solverBadge.style.borderStyle = '';
      solverBadge.classList.add('is-error');
      solverText.textContent =
        tel.budgetExceededPairs === 1 ? '1 conflitto' : `${tel.budgetExceededPairs} conflitti`;
      solverBadge.title = `${tel.budgetExceededPairs} conflitti fuori budget (${tel.rigidPairOverlaps} tocchi rigidi totali)`;
    } else if (tel.rigidPairOverlaps > 0) {
      solverBadge.style.borderStyle = '';
      solverBadge.classList.add('is-ok');
      solverText.textContent =
        tel.rigidPairOverlaps === 1 ? '1 tocco ok' : `${tel.rigidPairOverlaps} tocchi ok`;
      solverBadge.title = `0 conflitti fuori budget · ${tel.rigidPairOverlaps} tocchi rigidi consentiti · ${tel.softCrossingCount} incroci morbidi · ${tel.solverMs.toFixed(1)} ms`;
    } else {
      solverBadge.style.borderStyle = '';
      solverBadge.classList.add('is-ok');
      solverText.textContent = '0 conflitti';
      solverBadge.title = `${tel.softCrossingCount} incroci morbidi permessi · ${tel.solverMs.toFixed(1)} ms`;
    }

    // Style arrows around node 6 dashed when bypassed
    for (const c of connEls) {
      const isBypassArrow = bypassed && (c.from === 'rigidity' || c.from === 'solver');
      const key = isBypassArrow ? 'dash' : 'solid';
      if (c.el.dataset.style !== key) {
        c.el.dataset.style = key;
        c.el.replaceChildren(createArrowSvg(isBypassArrow ? '#B45309' : '#8C9099', isBypassArrow));
      }
    }
  }

  function syncContextBar(): void {
    for (const [id, btn] of presetButtons) {
      btn.classList.toggle('is-active', ctx.activePresetKey === id);
    }
    const isVariation = ctx.activePresetKey === ATTEMPT_VARIATION_ID;
    toggleAttemptBtn.setAttribute('aria-pressed', isVariation ? 'true' : 'false');
    toggleAttemptBtn.title =
      ctx.activePresetKey === ATTEMPT_COPY_ID
        ? 'Passa a Tentativo 2 — Variazione libera (stessi principi, composizione diversa)'
        : 'Passa a Tentativo 1 — Copia esatta di 094415976';
    for (const [key, chk] of viewCheckInputs) {
      syncChecked(chk, Boolean(ctx.overlays[key]));
    }
  }

  function ensureGraphEditorSynced(): void {
    const field = getActiveField();
    if (!field) return;

    const sigKnots = knotsKey(field.knots);
    const sigBounds = `${field.valueMin}:${field.valueMax}:${field.unit}`;
    const axisLabel =
      FIELD_AXIS_OPTIONS.find((a) => a.id === field.axis)?.label ?? field.axis;
    const targetLabel =
      FIELD_TARGET_OPTIONS.find((t) => t.id === field.target)?.label ?? field.target;
    const sigTitle = `${field.label}|${axisLabel}|${targetLabel}`;
    const safeScale = Math.max(0.5, (field.valueMax - field.valueMin) * 0.45);

    if (!graphHandle) {
      graphHandle = mountDerivativeGraphEditor(fGraphDock, {
        mode: 'knots',
        knots: field.knots,
        yMin: field.valueMin,
        yMax: field.valueMax,
        unit: field.unit,
        title: field.label,
        subtitle: `${axisLabel} → ${targetLabel}`,
        safeScale,
        onChange: (nextKnots) => {
          const targetId = getActiveField()?.id;
          if (!targetId) return;
          lastGraphKnotsSig = knotsKey(nextKnots);
          callbacks.onSpecChange(
            (prev) => ({
              ...prev,
              spatialFields: prev.spatialFields.map((f) =>
                f.id === targetId ? { ...f, knots: nextKnots } : f,
              ),
            }),
            { historyLabel: 'Curva campo spaziale', coalesceKey: `field-knots:${targetId}` },
          );
        },
      });
      lastGraphFieldId = field.id;
      lastGraphKnotsSig = sigKnots;
      lastGraphBoundsSig = sigBounds;
      lastGraphTitleSig = sigTitle;
      return;
    }

    if (
      field.id !== lastGraphFieldId ||
      sigKnots !== lastGraphKnotsSig ||
      sigBounds !== lastGraphBoundsSig ||
      sigTitle !== lastGraphTitleSig
    ) {
      graphHandle.update({
        mode: 'knots',
        knots: field.knots,
        yMin: field.valueMin,
        yMax: field.valueMax,
        unit: field.unit,
        title: field.label,
        subtitle: `${axisLabel} → ${targetLabel}`,
        safeScale,
      });
      lastGraphFieldId = field.id;
      lastGraphKnotsSig = sigKnots;
      lastGraphBoundsSig = sigBounds;
      lastGraphTitleSig = sigTitle;
    }
  }

  function syncActivePanel(): void {
    const { spec, solved } = ctx;
    const tel = solved.telemetry;

    if (activeStage === 'zones') {
      const z = getSelectedZone();
      syncZoneChips(zChipWrap, (id) => {
        selectedZoneId = id;
        callbacks.onSelect({ kind: 'zone', zoneId: id });
        emitHighlight();
        syncActivePanel();
      });
      zDupBtn.disabled = !z;
      zDelBtn.disabled = spec.zones.length <= 1;
      zEmptyHint.hidden = Boolean(z);
      zFieldsWrap.hidden = !z;
      if (!z) return;
      syncValue(zLabelInput, z.label);
      syncChecked(zEnabledChk.input, z.enabled);
      syncValue(zShapeSel.select, z.shape);

      const isLinear = z.shape === 'line' || z.shape === 'arc-curve';
      zOriginX.labelEl.textContent = isLinear ? 'Inizio X' : 'Centro X';
      zOriginY.labelEl.textContent = isLinear ? 'Inizio Y' : 'Centro Y';
      syncRange(zOriginX.input, z.origin.x);
      zOriginX.valEl.textContent = `${Math.round(z.origin.x * 100)}%`;
      syncRange(zOriginY.input, z.origin.y);
      zOriginY.valEl.textContent = `${Math.round(z.origin.y * 100)}%`;

      zEndGrid.hidden = !isLinear;
      if (isLinear) {
        const ex = z.end?.x ?? 0.8;
        const ey = z.end?.y ?? z.origin.y;
        syncRange(zEndX.input, ex);
        zEndX.valEl.textContent = `${Math.round(ex * 100)}%`;
        syncRange(zEndY.input, ey);
        zEndY.valEl.textContent = `${Math.round(ey * 100)}%`;
      }
      zBulge.row.hidden = z.shape !== 'arc-curve';
      const bulge = z.arcBulge ?? 0.12;
      syncRange(zBulge.input, bulge);
      zBulge.valEl.textContent = `${bulge >= 0 ? '+' : ''}${Math.round(bulge * 100)}%`;

      zSizeGrid.hidden = isLinear;
      zRot.row.hidden = isLinear;
      syncRange(zSizeX.input, z.size.x);
      zSizeX.valEl.textContent = `${Math.round(z.size.x * 100)}%`;
      syncRange(zSizeY.input, z.size.y);
      zSizeY.valEl.textContent = `${Math.round(z.size.y * 100)}%`;
      syncRange(zRot.input, z.rotationDeg);
      zRot.valEl.textContent = `${Math.round(z.rotationDeg)}°`;

      syncRange(zReach.input, z.reachMm);
      zReach.valEl.textContent = `${Math.round(z.reachMm)} mm`;
      syncChecked(zMarginChk.input, z.respectSheetMargin);

      const rib = z.groundRibbon;
      const effStyle = getEffectiveRibbonStyle(rib);
      const ribOn = effStyle !== 'none';
      syncChecked(zRibbonToggle.input, ribOn);
      zRibbonSub.hidden = !ribOn;
      syncValue(zRibbonStyle.select, ribOn ? effStyle : 'none');

      const rawCont = rib?.spineContinuity ?? 'G2';
      const activeCont: SpineContinuityOptionId = rawCont === 'C1' ? 'G1' : rawCont;
      for (const [cid, btn] of zRibbonContBtns) {
        const active = activeCont === cid;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }

      const amp = rib?.amplitudeMm ?? 6;
      const dens = rib?.density ?? 1.1;
      syncRange(zRibbonAmp.input, amp);
      zRibbonAmp.valEl.textContent = `${amp.toFixed(1)} mm`;
      syncRange(zRibbonDens.input, dens);
      zRibbonDens.valEl.textContent = `${dens.toFixed(2)}×`;

      const hasCustomSpine = Boolean(rib?.spineControlPoints && rib.spineControlPoints.length >= 2);
      syncChecked(zRibbonGuideChk.input, rib?.showSpineGuide ?? hasCustomSpine);
      return;
    }

    if (activeStage === 'distribution') {
      const z = getSelectedZone();
      syncValue(dSeedInput, String(spec.seed));
      syncZoneChips(dZoneChipWrap, (id) => {
        selectedZoneId = id;
        callbacks.onSelect({ kind: 'zone', zoneId: id });
        syncActivePanel();
      });
      dEmptyHint.hidden = Boolean(z);
      dZoneFieldsWrap.hidden = !z;
      const enabledZones = spec.zones.filter((item) => item.enabled).length;
      if (!z) {
        dSummary.textContent = `Foglio bianco · ${formatFormatShort(spec)}`;
        return;
      }
      syncValue(dLawSel.select, z.distribution);
      syncRange(dCount.input, z.count);
      dCount.valEl.textContent = String(z.count);
      syncRange(dSpacing.input, z.minSpacingMm);
      dSpacing.valEl.textContent = `${Math.round(z.minSpacingMm)} mm`;
      syncRange(dJitter.input, z.jitter);
      dJitter.valEl.textContent = `${Math.round(z.jitter * 100)}%`;

      dDensityBias.row.hidden = z.distribution !== 'gradient-density';
      const bias = z.densityBias ?? 0;
      syncRange(dDensityBias.input, bias);
      dDensityBias.valEl.textContent = `${bias >= 0 ? '+' : ''}${bias.toFixed(2)}`;

      dClusterSpread.row.hidden = z.distribution !== 'cluster-burst';
      const spread = z.clusterSpread ?? 0.45;
      syncRange(dClusterSpread.input, spread);
      dClusterSpread.valEl.textContent = `${Math.round(spread * 100)}%`;

      syncValue(dGrowthMode.select, z.growthAngleMode);
      syncRange(dGrowthAngle.input, z.growthAngleDeg);
      dGrowthAngle.valEl.textContent = `${Math.round(z.growthAngleDeg)}°`;
      syncRange(dFanSpread.input, z.fanSpreadDeg);
      dFanSpread.valEl.textContent = `${Math.round(z.fanSpreadDeg)}°`;
      syncRange(dAngleJitter.input, z.angleJitterDeg);
      dAngleJitter.valEl.textContent = `${Math.round(z.angleJitterDeg)}°`;

      dSummary.textContent = `${tel.elementCount} elementi totali · ${formatZoneCount(enabledZones)}`;
      return;
    }

    if (activeStage === 'archetypes') {
      const mode = spec.typeMix.mode;
      syncValue(aModeSel.select, mode);
      aGradWrap.hidden = mode !== 'spatial-gradient';
      if (mode === 'spatial-gradient') {
        syncValue(aGradAxisSel.select, spec.typeMix.gradientAxis ?? 'x');
        const blend = spec.typeMix.gradientBlend ?? 0;
        syncRange(aGradBlend.input, blend);
        aGradBlend.valEl.textContent = `${Math.round(blend * 100)}%`;
      }
      aZoneChipWrap.hidden = mode !== 'zone-assigned';
      if (mode === 'zone-assigned') {
        syncZoneChips(aZoneChipWrap, (id) => {
          selectedZoneId = id;
          syncActivePanel();
        });
      }

      // Refresh archetype list dynamically so user-created custom objects appear immediately
      const liveArchetypes = syncArchetypeGrid(spec);

      // Count solved elements per archetype
      const counts = new Map<string, number>();
      for (const elem of solved.elements) {
        counts.set(elem.archetypeId, (counts.get(elem.archetypeId) ?? 0) + 1);
      }

      for (const arch of liveArchetypes) {
        const refs = archCardRefs.get(arch.id);
        if (!refs) continue;
        const c = counts.get(arch.id) ?? 0;
        refs.countBadge.textContent = c > 0 ? `×${c}` : '';
        if (mode === 'single') {
          const isAct = spec.typeMix.singleArchetypeId === arch.id;
          refs.card.classList.toggle('is-active', isAct);
          refs.sliderWrap.hidden = true;
        } else {
          const w = readArchetypeWeight(spec, arch.id);
          refs.card.classList.toggle('is-active', w > 0);
          refs.sliderWrap.hidden = false;
          syncRange(refs.slider, w);
          refs.valEl.textContent = String(w);
        }
      }
      return;
    }

    if (activeStage === 'fields') {
      const fields = spec.spatialFields;
      const fSig = fields
        .map((f) => `${f.id}:${f.target}:${f.enabled ? 1 : 0}`)
        .join('|');
      if (fChipWrap.dataset.sig !== fSig) {
        fChipWrap.dataset.sig = fSig;
        fChipWrap.replaceChildren();
        for (const f of fields) {
          const label =
            FIELD_TARGET_OPTIONS.find((t) => t.id === f.target)?.label ?? f.label;
          const chip = el('button', 'comp-zone-chip', f.enabled ? label : `${label} (off)`);
          chip.type = 'button';
          chip.dataset.fieldChipId = f.id;
          chip.addEventListener('click', () => {
            activeFieldId = f.id;
            emitHighlight();
            syncActivePanel();
          });
          fChipWrap.appendChild(chip);
        }
      }
      const field = getActiveField();
      for (const child of Array.from(fChipWrap.children)) {
        const btn = child as HTMLButtonElement;
        btn.classList.toggle('is-active', btn.dataset.fieldChipId === field?.id);
      }
      fDelBtn.disabled = !field;
      fEmptyHint.hidden = Boolean(field);
      fControlsWrap.hidden = !field;
      if (!field) return;

      syncChecked(fEnableRow.input, field.enabled);
      for (const [id, b] of fTargetBtns) {
        b.classList.toggle('is-active', field.target === id);
      }
      for (const [id, b] of fAxisBtns) {
        b.classList.toggle('is-active', field.axis === id);
      }
      syncValue(fCombineSel.select, field.combineMode);
      ensureGraphEditorSynced();
      return;
    }

    if (activeStage === 'rigidity') {
      syncValue(rConnSel.select, spec.rigidityPolicy.connectorStyleOverride);
      const bias = spec.rigidityPolicy.globalFlexibilityBias;
      syncRange(rFlexBias.input, bias);
      rFlexBias.valEl.textContent = `${bias >= 0 ? '+' : ''}${Math.round(bias * 100)}%`;

      const elast = spec.solver.stemElasticity;
      syncRange(rStemElast.input, elast);
      rStemElast.valEl.textContent = `${Math.round(elast * 100)}%`;

      syncChecked(rAllowSoft.input, spec.solver.allowSoftOverlap);
      syncChecked(rAllowSoftRigid.input, spec.solver.allowSoftOverRigid ?? true);

      let rigidParts = 0;
      let semiParts = 0;
      let softParts = 0;
      for (const elem of solved.elements) {
        for (const p of elem.parts) {
          if (p.rigidity.rigidity === 'rigid') rigidParts++;
          else if (p.rigidity.rigidity === 'semi') semiParts++;
          else softParts++;
        }
      }
      rSummary.textContent = `${rigidParts} rigidi · ${semiParts} semi · ${softParts} morbidi · ${tel.softCrossingCount} incroci`;

      const ovCount = countManualOverrides(spec);
      rResetOverridesBtn.hidden = ovCount === 0;
      if (ovCount > 0) {
        rResetOverridesBtn.textContent = `Reset override manuali (${ovCount})`;
      }
      return;
    }

    if (activeStage === 'solver') {
      const bOverride = spec.rigidityPolicy.rigidBoundsOverride;
      for (const [id, b] of sBoundsBtns) {
        b.classList.toggle('is-active', bOverride === id);
      }
      const padMm = spec.rigidityPolicy.rigidPaddingMm ?? 2.0;
      syncRange(sPadding.input, padMm);
      sPadding.valEl.textContent = `${padMm.toFixed(1)} mm`;

      const maxOv = spec.solver.maxAllowedRigidOverlaps;
      for (const [val, b] of sOverlapBtns) {
        b.classList.toggle('is-active', val === 99 ? maxOv >= 99 : maxOv === val);
      }

      syncRange(sRepulsion.input, spec.solver.repulsionStrength);
      sRepulsion.valEl.textContent = `${Math.round(spec.solver.repulsionStrength * 100)}%`;
      syncRange(sIterations.input, spec.solver.iterations);
      sIterations.valEl.textContent =
        spec.solver.iterations === 0 ? '0 (saltato)' : String(spec.solver.iterations);
      syncChecked(sMarginsChk.input, spec.solver.respectMargins);
      sBypassNote.hidden = spec.solver.iterations !== 0;

      sTelLine1.textContent = `Conflitti fuori budget: ${tel.budgetExceededPairs} (tocchi rigidi: ${tel.rigidPairOverlaps})`;
      sTelLine2.textContent = `Incroci morbidi: ${tel.softCrossingCount} · su rigido: ${tel.softOverRigidCount}`;
      sTelLine3.textContent = `Fuori margine: ${tel.outOfMarginCount} · spost.: ${tel.maxDisplacementMm.toFixed(1)} mm max`;
      sTelLine4.textContent = `Iterazioni: ${tel.iterationsRun} · ${tel.solverMs.toFixed(1)} ms${tel.converged ? ' · ok' : ''}`;
      return;
    }

    if (activeStage === 'final') {
      for (const [id, b] of fnFormatBtns) {
        b.classList.toggle('is-active', spec.sheet.format === id);
      }
      syncRange(fnMargin.input, spec.sheet.marginMm);
      fnMargin.valEl.textContent = `${Math.round(spec.sheet.marginMm)} mm`;
      syncChecked(fnMonoChk.input, spec.monochromeBlack);

      for (const [id, b] of fnPresetBtns) {
        b.classList.toggle('is-active', ctx.activePresetKey === id);
      }
      const isBlank = spec.zones.length === 0 && solved.elements.length === 0;
      fnSummary.textContent = isBlank
        ? `Foglio bianco · ${formatFormatShort(spec)} (${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)} mm)`
        : `${tel.elementCount} elementi · ${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)} mm · seme ${spec.seed}`;
    }
  }

  function syncAll(): void {
    // Keep selectedZoneId valid if zones changed (e.g., undo or preset switch)
    if (ctx.spec.zones.length && !ctx.spec.zones.some((z) => z.id === selectedZoneId)) {
      selectedZoneId = ctx.spec.zones[0].id;
    }
    if (
      ctx.spec.spatialFields.length &&
      !ctx.spec.spatialFields.some((f) => f.id === activeFieldId)
    ) {
      activeFieldId = ctx.spec.spatialFields[0].id;
    }
    // Sync selection -> zoneId when user picks a zone directly on the canvas
    if (ctx.selection.kind === 'zone' && ctx.selection.zoneId !== selectedZoneId) {
      selectedZoneId = ctx.selection.zoneId;
    }
    syncContextBar();
    syncPipelineHeader();
    syncDrawerVisibility();
    syncActivePanel();
  }

  // Initial render
  syncAll();

  return {
    id: 'flow',

    update(nextCtx: ComposerViewContext): void {
      ctx = nextCtx;
      canvasHandle.update(nextCtx);
      syncAll();
    },

    focusTarget(hint: ComposerFocusHint): void {
      if (hint.zoneId) {
        selectedZoneId = hint.zoneId;
      }
      const nextStage: ComposerFlowStageId =
        hint.flowStage ??
        (hint.zoneId
          ? 'zones'
          : hint.accordion === 1
            ? 'final'
            : hint.accordion === 2
              ? 'zones'
              : hint.accordion === 3
                ? 'archetypes'
                : hint.accordion === 4
                  ? 'fields'
                  : hint.accordion === 5
                    ? 'solver'
                    : 'final');
      drawerCollapsed = false;
      setActiveStage(nextStage, true);
    },

    fitCanvas(): void {
      canvasHandle.fitToBounds();
    },

    destroy(): void {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
      graphHandle?.destroy();
      graphHandle = null;
      canvasHandle.destroy();
      root.remove();
    },
  };
}
