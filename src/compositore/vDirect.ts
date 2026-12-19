/**
 * Versione A — Tavolo Diretto (`src/compositore/vDirect.ts`)
 *
 * Calm full-bleed Pure White Atelier drafting table:
 * - Zero permanent sidebars (>= 85% viewport area at 1440×900)
 * - Single slim 36px Context Bar (preset pills, Copia↔Variazione toggle, seed roll, clickable solver badge, Vista popover)
 * - Persistent shared interactive SVG viewport (`mountComposerCanvas`)
 * - Floating edge-clamped Context Pill (hidden when nothing is selected; docks cleanly <= 780px)
 */

import {
  listElementArchetypes,
  listScenePopulationPresets,
  type ArchetypeId,
  type BoundsKind,
  type ElementManualOverride,
  type RigidityLevel,
  type RigidityProfile,
  type ScenePopulationSpec,
  type SolvedElementInstance,
  type SpawnDistributionLaw,
  type SpawnZone,
  type SpawnZoneShape,
} from '../core/scenePopulation';
import { mountComposerCanvas } from './canvasView';
import type {
  ComposerFocusHint,
  ComposerOverlayFlags,
  ComposerVersionHandle,
  ComposerViewCallbacks,
  ComposerViewContext,
} from './types';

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
  { value: 'soft', label: 'Morbida', flexibility: 0.9 },
];

const BOUNDS_OPTIONS: readonly { value: BoundsKind; label: string }[] = [
  { value: 'none', label: 'Nessuno' },
  { value: 'circle', label: 'Cerchio' },
  { value: 'capsule', label: 'Capsula' },
  { value: 'obb', label: 'Box' },
];

const OVERLAP_OPTIONS: readonly { value: '0' | '1' | '2' | 'inf'; label: string }[] = [
  { value: '0', label: '0 (vietate)' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: 'inf', label: '∞' },
];

const VIEW_OVERLAY_ITEMS: readonly {
  key: keyof ComposerOverlayFlags;
  label: string;
  prov: string;
}[] = [
  { key: 'zones', label: 'Zone di partenza', prov: 'U1' },
  { key: 'bounds', label: 'Bounding Box & Collisioni', prov: 'U1' },
  { key: 'rigidity', label: 'Rigidezza (Rigido vs Morbido)', prov: 'U1' },
  { key: 'displacement', label: 'Vettori spostamento', prov: 'A2' },
  { key: 'fields', label: 'Campi spaziali', prov: 'A1' },
  { key: 'margins', label: 'Margini foglio', prov: 'U1' },
  { key: 'anchors', label: 'Ancoraggi', prov: 'U1' },
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function formatCompactSeed(seed: string | number): string {
  const s = String(seed);
  return s.length > 12 ? `${s.slice(0, 11)}…` : s;
}

function isLinearShape(shape: SpawnZoneShape): boolean {
  return shape === 'line' || shape === 'arc-curve';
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

function cloneZoneWithNewId(source: SpawnZone, existingIds: Set<string>): SpawnZone {
  let n = existingIds.size + 1;
  let nextId = `zone-${n}`;
  while (existingIds.has(nextId)) {
    n += 1;
    nextId = `zone-${n}`;
  }
  const shiftX = 0.04;
  const shiftY = 0.06;
  return {
    ...source,
    id: nextId,
    label: `Area ${n}`,
    origin: {
      x: clamp(source.origin.x + shiftX, 0.08, 0.92),
      y: clamp(source.origin.y + shiftY, 0.08, 0.92),
    },
    end: source.end
      ? {
          x: clamp(source.end.x + shiftX, 0.08, 0.92),
          y: clamp(source.end.y + shiftY, 0.08, 0.92),
        }
      : undefined,
    size: { ...source.size },
    groundRibbon: source.groundRibbon ? { ...source.groundRibbon } : undefined,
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
    if (nextShape === 'arc-curve' && arcBulge === undefined) {
      arcBulge = 0.14;
    }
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

  return {
    ...zone,
    shape: nextShape,
    origin,
    end,
    size,
    arcBulge,
  };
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

function findTargetElementInSvg(
  svg: SVGSVGElement,
  selection: ComposerViewContext['selection'],
): Element | null {
  if (selection.kind === 'instance') {
    const hitCircles = svg.querySelectorAll('circle.comp-hit-body[data-instance-id]');
    for (const el of hitCircles) {
      if (el.getAttribute('data-instance-id') === selection.instanceId) return el;
    }
    const instEls = svg.querySelectorAll('[data-instance-id]');
    for (const el of instEls) {
      if (
        el.getAttribute('data-instance-id') === selection.instanceId &&
        el.getAttribute('data-part-role') !== 'connector'
      ) {
        return el;
      }
    }
    for (const el of instEls) {
      if (el.getAttribute('data-instance-id') === selection.instanceId) return el;
    }
  } else if (selection.kind === 'zone') {
    const zoneEls = svg.querySelectorAll('path.comp-hit-zone[data-zone-id]');
    for (const el of zoneEls) {
      if (el.getAttribute('data-zone-id') === selection.zoneId) return el;
    }
  }
  return null;
}

function createSelect<T extends string>(
  testId: string,
  ariaLabel: string,
  options: readonly { value: T; label: string }[],
  prov?: string,
): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.className = 'comp-select';
  sel.dataset.testid = testId;
  sel.setAttribute('aria-label', ariaLabel);
  if (prov) sel.dataset.prov = prov;
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    sel.appendChild(o);
  }
  return sel;
}

function createPillGroup(label: string | null, control: HTMLElement, prov?: string): HTMLDivElement {
  const group = document.createElement('div');
  group.className = 'comp-pill-group';
  if (prov) group.dataset.prov = prov;
  if (label) {
    const span = document.createElement('span');
    span.className = 'comp-pill-label';
    span.textContent = label;
    group.appendChild(span);
  }
  group.appendChild(control);
  return group;
}

function createPillSep(): HTMLSpanElement {
  const sep = document.createElement('span');
  sep.className = 'comp-pill-sep';
  sep.setAttribute('aria-hidden', 'true');
  return sep;
}

export function mountDirectVersion(
  container: HTMLElement,
  initialCtx: ComposerViewContext,
  callbacks: ComposerViewCallbacks,
): ComposerVersionHandle {
  let ctx = initialCtx;
  let viewMenuOpen = false;
  let positionRaf = 0;

  // Root layout: calm single-column full-bleed stage
  const root = document.createElement('div');
  root.className = 'comp-direct';

  const stage = document.createElement('div');
  stage.className = 'comp-stage';

  // -------------------------------------------------------------------------
  // 1. Slim 36px Context Bar
  // -------------------------------------------------------------------------
  const contextBar = document.createElement('div');
  contextBar.className = 'comp-context-bar';

  const contextLeft = document.createElement('div');
  contextLeft.className = 'comp-context-left';

  const presets = listScenePopulationPresets();
  const presetGroup = document.createElement('div');
  presetGroup.className = 'comp-seg-group';
  presetGroup.style.flexWrap = 'nowrap';
  presetGroup.style.flexShrink = '0';
  presetGroup.dataset.prov = 'U2';
  presetGroup.setAttribute('role', 'group');
  presetGroup.setAttribute('aria-label', 'Composizioni predefinite');

  const presetButtons = new Map<string, HTMLButtonElement>();
  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.textContent = PRESET_SHORT_LABELS[preset.id] ?? preset.title;
    const hint = PRESET_ATTEMPT_HINTS[preset.id];
    btn.title = hint ? `${preset.title} · ${hint}` : preset.title;
    btn.dataset.presetId = preset.id;
    btn.dataset.testid = `preset-pill-${preset.id}`;
    btn.addEventListener('click', () => {
      callbacks.onSelectPreset(preset.id);
    });
    presetButtons.set(preset.id, btn);
    presetGroup.appendChild(btn);
  }

  const toggleAttemptBtn = document.createElement('button');
  toggleAttemptBtn.type = 'button';
  toggleAttemptBtn.className = 'comp-btn';
  toggleAttemptBtn.style.flexShrink = '0';
  toggleAttemptBtn.style.fontWeight = '600';
  toggleAttemptBtn.style.borderColor = 'var(--comp-border-strong)';
  toggleAttemptBtn.dataset.testid = 'btn-toggle-attempt';
  toggleAttemptBtn.dataset.prov = 'U2';
  toggleAttemptBtn.textContent = 'Copia ↔ Variazione';
  toggleAttemptBtn.title = 'Alterna in un clic tra Tentativo 1 (Copia esatta) e Tentativo 2 (Variazione libera)';
  toggleAttemptBtn.setAttribute('aria-pressed', 'false');
  toggleAttemptBtn.addEventListener('click', () => {
    const nextId =
      ctx.activePresetKey === ATTEMPT_COPY_ID ? ATTEMPT_VARIATION_ID : ATTEMPT_COPY_ID;
    callbacks.onSelectPreset(nextId);
  });

  const seedBtn = document.createElement('button');
  seedBtn.type = 'button';
  seedBtn.className = 'comp-btn';
  seedBtn.style.flexShrink = '0';
  seedBtn.dataset.testid = 'btn-roll-seed';
  seedBtn.dataset.prov = 'A1';
  seedBtn.title = 'Genera nuovo seme casuale';
  seedBtn.addEventListener('click', () => {
    callbacks.onRollSeed();
  });

  contextLeft.append(presetGroup, toggleAttemptBtn, seedBtn);

  const contextRight = document.createElement('div');
  contextRight.className = 'comp-context-right';

  const statusBadge = document.createElement('button');
  statusBadge.type = 'button';
  statusBadge.className = 'comp-status-pill is-ok';
  statusBadge.dataset.testid = 'solver-status-badge';
  statusBadge.dataset.prov = 'A2';
  const statusDot = document.createElement('span');
  statusDot.className = 'comp-status-dot';
  statusDot.setAttribute('aria-hidden', 'true');
  const statusText = document.createElement('span');
  statusText.textContent = '0 conflitti';
  statusBadge.append(statusDot, statusText);
  statusBadge.addEventListener('click', () => {
    callbacks.onUpdateOverlays({ bounds: !ctx.overlays.bounds });
  });

  const viewWrap = document.createElement('div');
  viewWrap.className = 'comp-popover-wrap';

  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.className = 'comp-btn';
  viewBtn.dataset.testid = 'btn-view-menu';
  viewBtn.dataset.prov = 'D1';
  viewBtn.textContent = 'Vista ▾';
  viewBtn.setAttribute('aria-haspopup', 'true');
  viewBtn.setAttribute('aria-expanded', 'false');

  const viewMenu = document.createElement('div');
  viewMenu.className = 'comp-view-menu';
  viewMenu.setAttribute('role', 'menu');
  viewMenu.hidden = true;

  const viewHeading = document.createElement('div');
  viewHeading.className = 'comp-menu-heading';
  viewHeading.textContent = 'Livelli sul foglio';
  viewMenu.appendChild(viewHeading);

  const overlayCheckboxes = new Map<keyof ComposerOverlayFlags, HTMLInputElement>();
  for (const item of VIEW_OVERLAY_ITEMS) {
    const label = document.createElement('label');
    label.className = 'comp-menu-check';
    label.dataset.prov = item.prov;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.testid = `overlay-toggle-${item.key}`;
    cb.addEventListener('change', () => {
      callbacks.onUpdateOverlays({ [item.key]: cb.checked });
    });
    const text = document.createElement('span');
    text.textContent = item.label;
    label.append(cb, text);
    overlayCheckboxes.set(item.key, cb);
    viewMenu.appendChild(label);
  }

  const menuSep = document.createElement('div');
  menuSep.className = 'comp-menu-sep';
  menuSep.setAttribute('role', 'separator');
  viewMenu.appendChild(menuSep);

  const fitItem = document.createElement('button');
  fitItem.type = 'button';
  fitItem.className = 'comp-menu-item';
  fitItem.dataset.testid = 'btn-view-fit';
  fitItem.textContent = 'Adatta vista (Fit)';
  viewMenu.appendChild(fitItem);

  viewWrap.append(viewBtn, viewMenu);
  contextRight.append(statusBadge, viewWrap);
  contextBar.append(contextLeft, contextRight);

  // -------------------------------------------------------------------------
  // 2. Persistent Shared Canvas Stage
  // -------------------------------------------------------------------------
  const canvasHost = document.createElement('div');
  canvasHost.className = 'comp-canvas-host';

  stage.append(contextBar, canvasHost);
  root.appendChild(stage);
  container.appendChild(root);

  const canvas = mountComposerCanvas(canvasHost, {
    initialContext: initialCtx,
    callbacks,
    showHintPill: false,
    showCamControls: true,
    showScaleBar: true,
    testId: 'composer-canvas-svg',
  });

  const svg = canvas.getSvgElement();
  const viewportFrame = svg.parentElement as HTMLElement;

  // Whisper hint pill (hidden while dragging or when context pill is open)
  const hintPill = document.createElement('div');
  hintPill.className = 'comp-hint-pill';
  hintPill.textContent = 'Trascina una zona o una testa · Doppio clic reset · 📌 blocca';
  viewportFrame.appendChild(hintPill);

  // -------------------------------------------------------------------------
  // 3. Floating Edge-Clamped Context Pill (inside viewport frame)
  // -------------------------------------------------------------------------
  const contextPill = document.createElement('div');
  contextPill.className = 'comp-context-pill';
  contextPill.dataset.testid = 'context-pill';
  contextPill.setAttribute('role', 'toolbar');
  contextPill.setAttribute('aria-label', 'Azioni elemento selezionato');
  contextPill.hidden = true;

  // --- Zone Panel ---
  const zonePanel = document.createElement('div');
  zonePanel.className = 'comp-pill-group';
  zonePanel.hidden = true;

  const zoneTitle = document.createElement('span');
  zoneTitle.className = 'comp-pill-label';
  zoneTitle.textContent = 'Area';

  const zoneShapeSel = createSelect('pill-zone-shape', 'Forma area di partenza', ZONE_SHAPE_OPTIONS);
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

  const zoneDistSel = createSelect(
    'pill-zone-distribution',
    'Legge di distribuzione',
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

  const countStepper = document.createElement('div');
  countStepper.className = 'comp-stepper';
  const countDecBtn = document.createElement('button');
  countDecBtn.type = 'button';
  countDecBtn.textContent = '−';
  countDecBtn.title = 'Riduci numero elementi';
  countDecBtn.dataset.testid = 'pill-zone-count-dec';
  countDecBtn.setAttribute('aria-label', 'Riduci conteggio');
  const countValEl = document.createElement('span');
  countValEl.className = 'comp-stepper-val';
  countValEl.dataset.testid = 'pill-zone-count-val';
  countValEl.textContent = '0';
  const countIncBtn = document.createElement('button');
  countIncBtn.type = 'button';
  countIncBtn.textContent = '+';
  countIncBtn.title = 'Aumenta numero elementi';
  countIncBtn.dataset.testid = 'pill-zone-count-inc';
  countIncBtn.setAttribute('aria-label', 'Aumenta conteggio');
  countStepper.append(countDecBtn, countValEl, countIncBtn);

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

  const groundBtn = document.createElement('button');
  groundBtn.type = 'button';
  groundBtn.className = 'comp-btn';
  groundBtn.dataset.testid = 'pill-zone-ground';
  groundBtn.dataset.prov = 'U2';
  groundBtn.textContent = 'Terreno continuo';
  groundBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: prev.zones.map((z) => {
          if (z.id !== targetId) return z;
          const cur = z.groundRibbon;
          const nextEnabled = !cur?.enabled;
          return {
            ...z,
            groundRibbon: {
              style: cur?.style && cur.style !== 'none' ? cur.style : 'scribble-soil',
              amplitudeMm: cur?.amplitudeMm ?? 6,
              density: cur?.density ?? 1.1,
              enabled: nextEnabled,
            },
          };
        }),
      }),
      { historyLabel: 'Terreno continuo' },
    );
  });

  const duplicateZoneBtn = document.createElement('button');
  duplicateZoneBtn.type = 'button';
  duplicateZoneBtn.className = 'comp-btn';
  duplicateZoneBtn.dataset.testid = 'pill-zone-duplicate';
  duplicateZoneBtn.dataset.prov = 'U1';
  duplicateZoneBtn.textContent = 'Duplica';
  duplicateZoneBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'zone') return;
    const targetId = ctx.selection.zoneId;
    const source = ctx.spec.zones.find((z) => z.id === targetId);
    if (!source) return;
    const existingIds = new Set(ctx.spec.zones.map((z) => z.id));
    const clone = cloneZoneWithNewId(source, existingIds);
    callbacks.onSpecChange(
      (prev) => ({
        ...prev,
        zones: [...prev.zones, clone],
      }),
      { historyLabel: 'Duplica area' },
    );
    callbacks.onSelect({ kind: 'zone', zoneId: clone.id });
  });

  const deleteZoneBtn = document.createElement('button');
  deleteZoneBtn.type = 'button';
  deleteZoneBtn.className = 'comp-btn is-danger';
  deleteZoneBtn.dataset.testid = 'pill-zone-delete';
  deleteZoneBtn.dataset.prov = 'U1';
  deleteZoneBtn.textContent = 'Elimina';
  deleteZoneBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'zone' || ctx.spec.zones.length <= 1) return;
    const targetId = ctx.selection.zoneId;
    const prefix = `${targetId}:`;
    callbacks.onSpecChange(
      (prev) => {
        if (prev.zones.length <= 1) return prev;
        const nextOverrides: Record<string, ElementManualOverride> = {};
        for (const [k, ov] of Object.entries(prev.manualOverrides)) {
          if (!k.startsWith(prefix)) nextOverrides[k] = ov;
        }
        return {
          ...prev,
          zones: prev.zones.filter((z) => z.id !== targetId),
          manualOverrides: nextOverrides,
        };
      },
      { historyLabel: 'Elimina area' },
    );
    callbacks.onSelect({ kind: 'none' });
  });

  zonePanel.append(
    zoneTitle,
    createPillSep(),
    createPillGroup('Forma', zoneShapeSel, 'U1'),
    createPillGroup('Distribuzione', zoneDistSel, 'A1'),
    createPillGroup('N', countStepper, 'U1'),
    groundBtn,
    createPillSep(),
    duplicateZoneBtn,
    deleteZoneBtn,
  );

  // --- Instance Panel ---
  const instancePanel = document.createElement('div');
  instancePanel.className = 'comp-pill-group';
  instancePanel.hidden = true;

  const archetypeOptions = listElementArchetypes().map((a) => ({
    value: a.id as ArchetypeId,
    label: a.shortLabel || a.label,
  }));
  const instTypeSel = createSelect(
    'pill-instance-archetype',
    'Tipologia elemento',
    archetypeOptions,
  );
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
  rigGroup.dataset.testid = 'pill-instance-rigidity';
  rigGroup.setAttribute('role', 'group');
  rigGroup.setAttribute('aria-label', 'Rigidezza corpo');
  const rigButtons = new Map<RigidityLevel, HTMLButtonElement>();
  for (const opt of RIGIDITY_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.textContent = opt.label;
    btn.dataset.testid = `pill-rigidity-${opt.value}`;
    btn.addEventListener('click', () => {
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
        { historyLabel: 'Rigidezza corpo' },
      );
    });
    rigButtons.set(opt.value, btn);
    rigGroup.appendChild(btn);
  }

  const instBoundsSel = createSelect(
    'pill-instance-bounds',
    'Forma Bounding Box',
    BOUNDS_OPTIONS,
  );
  instBoundsSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    const boundsKind = instBoundsSel.value as BoundsKind;
    callbacks.onSpecChange(
      (prev) =>
        updateInstanceOverride(prev, targetId, (ov) => ({
          ...ov,
          bodyRigidity: {
            ...ov.bodyRigidity,
            boundsKind,
          },
        })),
      { historyLabel: 'Bounding Box elemento' },
    );
  });

  const instOverlapSel = createSelect(
    'pill-instance-overlaps',
    'Sovrapposizioni consentite',
    OVERLAP_OPTIONS,
  );
  instOverlapSel.addEventListener('change', () => {
    if (ctx.selection.kind !== 'instance') return;
    const targetId = ctx.selection.instanceId;
    const val = instOverlapSel.value as '0' | '1' | '2' | 'inf';
    callbacks.onSpecChange(
      (prev) => {
        const nextSpec = updateInstanceOverride(prev, targetId, (ov) => {
          if (val === '0') {
            return {
              ...ov,
              bodyRigidity: { ...ov.bodyRigidity, overlapRule: 'forbid', maxOverlaps: 0 },
            };
          }
          if (val === 'inf') {
            return {
              ...ov,
              bodyRigidity: { ...ov.bodyRigidity, overlapRule: 'allow', maxOverlaps: 99 },
            };
          }
          const maxOverlaps = Number(val);
          return {
            ...ov,
            bodyRigidity: { ...ov.bodyRigidity, overlapRule: 'limit', maxOverlaps },
          };
        });
        if (val === '1' || val === '2') {
          const needed = Number(val);
          if (nextSpec.solver.maxAllowedRigidOverlaps < needed) {
            return {
              ...nextSpec,
              solver: { ...nextSpec.solver, maxAllowedRigidOverlaps: needed },
            };
          }
        }
        return nextSpec;
      },
      { historyLabel: 'Regola sovrapposizioni' },
    );
  });

  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.className = 'comp-btn';
  lockBtn.dataset.testid = 'pill-instance-lock';
  lockBtn.dataset.prov = 'U1';
  lockBtn.textContent = '📌 Blocca';
  lockBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    callbacks.onToggleInstanceLock(ctx.selection.instanceId);
  });

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'comp-btn';
  resetBtn.dataset.testid = 'pill-instance-reset';
  resetBtn.dataset.prov = 'U1';
  resetBtn.textContent = '↺ Reset pos.';
  resetBtn.hidden = true;
  resetBtn.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    callbacks.onResetInstanceOverride(ctx.selection.instanceId);
  });

  const editRulesLink = document.createElement('button');
  editRulesLink.type = 'button';
  editRulesLink.className = 'comp-pill-link';
  editRulesLink.dataset.testid = 'pill-instance-edit-rules';
  editRulesLink.dataset.prov = 'A1';
  editRulesLink.textContent = 'Modifica regole →';
  editRulesLink.addEventListener('click', () => {
    if (ctx.selection.kind !== 'instance') return;
    callbacks.onSwitchVersion('rules', {
      accordion: 4,
      instanceId: ctx.selection.instanceId,
    });
  });

  instancePanel.append(
    createPillGroup('Tipologia', instTypeSel, 'U1'),
    createPillGroup('Rigidezza', rigGroup, 'U1'),
    createPillGroup('Box', instBoundsSel, 'U1'),
    createPillGroup('Sovrapp.', instOverlapSel, 'U1'),
    lockBtn,
    resetBtn,
    createPillSep(),
    editRulesLink,
  );

  contextPill.append(zonePanel, instancePanel);
  viewportFrame.appendChild(contextPill);

  // -------------------------------------------------------------------------
  // Layout & Positioning Helpers
  // -------------------------------------------------------------------------
  function applyResponsiveBarLayout(): void {
    const narrow = (stage.clientWidth || window.innerWidth) <= 780;
    if (narrow) {
      contextBar.style.flexWrap = 'wrap';
      contextBar.style.height = 'auto';
      contextBar.style.minHeight = '32px';
    } else {
      contextBar.style.flexWrap = 'nowrap';
      contextBar.style.height = '36px';
      contextBar.style.minHeight = '36px';
    }
    contextLeft.style.flexWrap = 'nowrap';
    contextLeft.style.overflowX = 'auto';
    contextLeft.style.maxWidth = '100%';
    contextLeft.style.scrollbarWidth = 'none';
    contextRight.style.flexWrap = 'nowrap';
    contextRight.style.flexShrink = '0';
  }

  function clearInlinePillPosition(): void {
    contextPill.style.left = '';
    contextPill.style.right = '';
    contextPill.style.top = '';
    contextPill.style.bottom = '';
    contextPill.style.transform = '';
    contextPill.style.maxWidth = '';
  }

  function positionContextPill(): void {
    if (contextPill.hidden) return;
    const frameW = viewportFrame.clientWidth;
    const frameH = viewportFrame.clientHeight;
    if (frameW <= 0 || frameH <= 0) return;

    const isCompact = frameW <= 780 || window.innerWidth <= 780;
    if (isCompact) {
      clearInlinePillPosition();
      return;
    }

    const padX = 12;
    const safeTop = 10;
    const safeBottom = 46; // clears metric scale bar at bottom-left
    contextPill.style.maxWidth = `calc(100% - ${padX * 2}px)`;
    contextPill.style.right = 'auto';
    contextPill.style.bottom = 'auto';
    contextPill.style.transform = 'none';

    const pillW = Math.min(contextPill.offsetWidth || 420, frameW - padX * 2);
    const pillH = contextPill.offsetHeight || 42;

    const frameRect = viewportFrame.getBoundingClientRect();
    const targetEl = findTargetElementInSvg(svg, ctx.selection);

    let desiredLeft = (frameW - pillW) * 0.5;
    let desiredTop = frameH - pillH - safeBottom;

    if (targetEl) {
      const tr = targetEl.getBoundingClientRect();
      if (tr.width > 0 || tr.height > 0) {
        const cx = tr.left - frameRect.left + tr.width * 0.5;
        const topEdge = tr.top - frameRect.top;
        const botEdge = tr.bottom - frameRect.top;
        desiredLeft = cx - pillW * 0.5;

        const gap = 14;
        const belowTop = botEdge + gap;
        const aboveTop = topEdge - pillH - gap;
        if (belowTop + pillH <= frameH - safeBottom) {
          desiredTop = belowTop;
        } else if (aboveTop >= safeTop) {
          desiredTop = aboveTop;
        } else {
          desiredTop = frameH - pillH - safeBottom;
        }
      }
    }

    const maxLeft = Math.max(padX, frameW - pillW - padX);
    const maxTop = Math.max(safeTop, frameH - pillH - safeBottom);
    const clampedLeft = clamp(desiredLeft, padX, maxLeft);
    const clampedTop = clamp(desiredTop, safeTop, maxTop);

    contextPill.style.left = `${Math.round(clampedLeft)}px`;
    contextPill.style.top = `${Math.round(clampedTop)}px`;
  }

  function schedulePositionPill(): void {
    if (positionRaf) cancelAnimationFrame(positionRaf);
    positionRaf = requestAnimationFrame(() => {
      positionRaf = 0;
      if (!ctx.isDragging && !contextPill.hidden) {
        positionContextPill();
      }
    });
  }

  function setViewMenuOpen(open: boolean): void {
    viewMenuOpen = open;
    viewMenu.hidden = !open;
    viewBtn.classList.toggle('is-active', open);
    viewBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  viewBtn.addEventListener('click', (evt) => {
    evt.stopPropagation();
    setViewMenuOpen(!viewMenuOpen);
  });

  fitItem.addEventListener('click', () => {
    canvas.fitToBounds();
    setViewMenuOpen(false);
    schedulePositionPill();
  });

  function onDocPointerDown(evt: PointerEvent): void {
    if (!viewMenuOpen) return;
    if (!viewWrap.contains(evt.target as Node)) {
      setViewMenuOpen(false);
    }
  }

  function onWindowKeyDown(evt: KeyboardEvent): void {
    if (evt.key === 'Escape' && viewMenuOpen) {
      evt.stopPropagation();
      setViewMenuOpen(false);
      viewBtn.focus();
    }
  }

  function onViewportWheel(): void {
    if (!contextPill.hidden) schedulePositionPill();
  }

  function onViewportPointerUp(): void {
    if (!contextPill.hidden) schedulePositionPill();
  }

  document.addEventListener('pointerdown', onDocPointerDown);
  window.addEventListener('keydown', onWindowKeyDown);
  viewportFrame.addEventListener('wheel', onViewportWheel, { passive: true });
  viewportFrame.addEventListener('pointerup', onViewportPointerUp);

  const resizeObserver = new ResizeObserver(() => {
    applyResponsiveBarLayout();
    if (!contextPill.hidden && !ctx.isDragging) {
      positionContextPill();
    }
  });
  resizeObserver.observe(stage);
  resizeObserver.observe(viewportFrame);

  // -------------------------------------------------------------------------
  // State Sync (never destroys/recreates canvas SVG)
  // -------------------------------------------------------------------------
  function syncUI(): void {
    // 1. Preset pills
    for (const [id, btn] of presetButtons.entries()) {
      const active = ctx.activePresetKey === id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const isVariation = ctx.activePresetKey === ATTEMPT_VARIATION_ID;
    toggleAttemptBtn.setAttribute('aria-pressed', isVariation ? 'true' : 'false');
    toggleAttemptBtn.title =
      ctx.activePresetKey === ATTEMPT_COPY_ID
        ? 'Passa a Tentativo 2 — Variazione libera (stessi principi, composizione diversa)'
        : 'Passa a Tentativo 1 — Copia esatta di 094415976';

    // 2. Seed roll button
    seedBtn.textContent = `🎲 ${formatCompactSeed(ctx.spec.seed)}`;
    seedBtn.title = `Seme attuale: ${String(ctx.spec.seed)} — Clic per rigenerare`;

    // 3. Solver status badge
    const tel = ctx.solved.telemetry;
    const rigidOverlaps = tel.rigidPairOverlaps;
    const budgetExceeded = tel.budgetExceededPairs;
    const confWord = budgetExceeded === 1 ? 'conflitto' : 'conflitti';
    const touchWord = rigidOverlaps === 1 ? 'tocco' : 'tocchi';
    statusBadge.classList.toggle('is-ok', budgetExceeded === 0);
    statusBadge.classList.toggle('is-warn', false);
    statusBadge.classList.toggle('is-error', budgetExceeded > 0);
    statusBadge.setAttribute('aria-pressed', ctx.overlays.bounds ? 'true' : 'false');
    statusText.textContent =
      budgetExceeded > 0
        ? `${budgetExceeded} ${confWord}`
        : rigidOverlaps > 0
          ? `${rigidOverlaps} ${touchWord} ok`
          : '0 conflitti';
    statusBadge.title = [
      `${tel.elementCount} elem.`,
      `${budgetExceeded} conflitti fuori budget (${rigidOverlaps} tocchi rigidi totali)`,
      `${tel.softCrossingCount} incroci morbidi`,
      `${tel.softOverRigidCount} steli su rigidi`,
      `${tel.outOfMarginCount} fuori margine`,
      `${tel.solverMs.toFixed(1)} ms`,
      'Clic per mostrare/nascondere Bounding Box',
    ].join(' · ');

    // 4. View menu checkboxes
    for (const item of VIEW_OVERLAY_ITEMS) {
      const cb = overlayCheckboxes.get(item.key);
      if (cb) cb.checked = ctx.overlays[item.key];
    }

    // 5. Context Pill (hidden when selection.kind === 'none' or target missing)
    let pillVisible = false;
    if (ctx.selection.kind === 'zone') {
      const targetZoneId = ctx.selection.zoneId;
      const zone = ctx.spec.zones.find((z) => z.id === targetZoneId);
      if (zone) {
        pillVisible = true;
        zonePanel.hidden = false;
        instancePanel.hidden = true;
        zoneTitle.textContent = zone.label || 'Area';
        if (zoneShapeSel.value !== zone.shape) zoneShapeSel.value = zone.shape;
        if (zoneDistSel.value !== zone.distribution) zoneDistSel.value = zone.distribution;
        countValEl.textContent = String(zone.count);
        countDecBtn.disabled = zone.count <= 0;
        countIncBtn.disabled = zone.count >= 80;
        const groundOn = Boolean(zone.groundRibbon?.enabled);
        groundBtn.classList.toggle('is-active', groundOn);
        groundBtn.setAttribute('aria-pressed', groundOn ? 'true' : 'false');
        deleteZoneBtn.hidden = ctx.spec.zones.length <= 1;
      }
    } else if (ctx.selection.kind === 'instance') {
      const targetInstId = ctx.selection.instanceId;
      const elem = ctx.solved.elements.find((e) => e.instanceId === targetInstId);
      if (elem) {
        pillVisible = true;
        zonePanel.hidden = true;
        instancePanel.hidden = false;
        if (instTypeSel.value !== elem.archetypeId) {
          instTypeSel.value = elem.archetypeId;
        }
        const bodyPart = getPrimaryBodyPart(elem);
        const bodyRig = bodyPart?.rigidity;
        const activeRigLevel: RigidityLevel = bodyRig?.rigidity ?? 'rigid';
        for (const [level, btn] of rigButtons.entries()) {
          const active = level === activeRigLevel;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
        const bKind = bodyRig?.boundsKind ?? 'circle';
        if (instBoundsSel.value !== bKind) instBoundsSel.value = bKind;
        const ovVal = overlapSelectValue(bodyRig);
        if (instOverlapSel.value !== ovVal) instOverlapSel.value = ovVal;
        lockBtn.classList.toggle('is-active', elem.locked);
        lockBtn.setAttribute('aria-pressed', elem.locked ? 'true' : 'false');
        lockBtn.textContent = elem.locked ? '📌 Bloccato' : '📌 Blocca';
        resetBtn.hidden = !elem.hasManualOverride;
      }
    }

    contextPill.hidden = !pillVisible;
    contextPill.style.pointerEvents = ctx.isDragging ? 'none' : '';
    if (!pillVisible) {
      zonePanel.hidden = true;
      instancePanel.hidden = true;
    }

    // 6. Whisper hint pill hidden while dragging or when context pill is open
    hintPill.hidden = ctx.isDragging || pillVisible;

    if (pillVisible && !ctx.isDragging) {
      positionContextPill();
    }
  }

  // Initial sync & layout
  applyResponsiveBarLayout();
  syncUI();
  schedulePositionPill();

  return {
    id: 'direct',
    update(nextCtx: ComposerViewContext): void {
      ctx = nextCtx;
      canvas.update(nextCtx);
      syncUI();
    },
    focusTarget(hint: ComposerFocusHint): void {
      if (hint.instanceId) {
        callbacks.onSelect({ kind: 'instance', instanceId: hint.instanceId });
      } else if (hint.zoneId) {
        callbacks.onSelect({ kind: 'zone', zoneId: hint.zoneId });
      }
      schedulePositionPill();
    },
    fitCanvas(): void {
      canvas.fitToBounds();
      schedulePositionPill();
    },
    destroy(): void {
      if (positionRaf) cancelAnimationFrame(positionRaf);
      resizeObserver.disconnect();
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('keydown', onWindowKeyDown);
      viewportFrame.removeEventListener('wheel', onViewportWheel);
      viewportFrame.removeEventListener('pointerup', onViewportPointerUp);
      hintPill.remove();
      contextPill.remove();
      canvas.destroy();
      root.remove();
    },
  };
}
