/**
 * hand · Hand Studio — Unified Parametric Illustrator Shell (`src/compositore/main.ts`)
 *
 * Mounts into `#composer-app` (`compositore.html`) and owns:
 * - Default boot on Blank Canvas (`createBlankSceneSpec()` A4 210×297 mm) in `Studio`,
 *   unless `?preset=<key>` URL query param is passed.
 * - Slim single-row Top Bar (Desktop 44px / Mobile 46px, strict flex-wrap: nowrap):
 *   - Desktop Left: `H · Hand Studio` · `Nuovo Foglio ▾` · `Esempi di Gio ▾` (all 7 presets + Copia↔Variazione)
 *   - Center: Always-visible Active Tool / Mode Status Pill + live clickable conflict pill
 *   - Desktop Right: `Studio | Regole | Flusso | Confronta 3` · `↩ ↪` · `Origine` · `Esporta ▾`
 *   - Mobile: `H` · `Foglio & Esempi` pill · `↩ ↪` · `⋮` overflow sheet
 * - Shared live state, coalesced 60-step Undo/Redo, single-instance DOM reparenting
 *   (zero duplicate `data-testid`s across desktop popovers and mobile sheets).
 * - Full `window.__COMPOSER_LAB__` QA API.
 */

import './compositore.css';

import { PROVENANCE_SPECTRUM } from '../studio/provenance';
import {
  CANVAS_FORMATS,
  SCENE_POPULATION_PRESETS,
  addCustomObjectToSpec,
  addSingleObjectToSpec,
  cloneScenePopulationSpec,
  createBlankSceneSpec,
  createRibbonZoneSpec,
  getElementArchetype,
  listScenePopulationPresets,
  orientSheetSpec,
  removeCustomObjectFromSpec,
  removeZoneFromSpec,
  solveScenePopulation,
  syncCustomArchetypes,
  worldMmToZoneNorm,
  type CanvasFormatId,
  type CustomObjectDefinition,
  type ElementManualOverride,
  type RibbonFoldStyle,
  type ScenePopulationSpec,
  type SheetSpec,
  type SolvedScenePopulation,
  type SpawnZone,
  type SpawnZoneShape,
} from '../core/scenePopulation';
import type { Continuity, Vec2 } from '../core/types';
import { workFileNames } from '../pen/exportScene';
import { renderCompositionSvg } from './canvasView';
import {
  getActiveDirectBridge,
  mountDirectVersion,
  setDirectShellHooks,
} from './vDirect';
import { mountRulesVersion } from './vRules';
import { mountFlowVersion } from './vFlow';
import { mountCompareVersion } from './vCompare';
import {
  DEFAULT_COMPOSER_OVERLAYS,
  type CanvasHighlightLayer,
  type ComposerFocusHint,
  type ComposerOverlayFlags,
  type ComposerSelection,
  type ComposerToolId,
  type ComposerVersionHandle,
  type ComposerVersionId,
  type ComposerViewCallbacks,
  type ComposerViewContext,
} from './types';

// ---------------------------------------------------------------------------
// Constants & Types
// ---------------------------------------------------------------------------

const PRESETS_BY_KEY: Record<string, ScenePopulationSpec> = SCENE_POPULATION_PRESETS;
const ATTEMPT_COPY_ID = 'tre-specie-terreno';
const ATTEMPT_VARIATION_ID = 'variazione-tre-specie';
const MAX_HISTORY_STEPS = 60;
const SLIDER_COALESCE_WINDOW_MS = 350;

const PRESET_SHORT_LABELS: Record<string, string> = {
  'tre-specie-terreno': 'Copia: 3 Specie',
  'variazione-tre-specie': 'Variazione: 3 Specie',
  'gomitolo-elicoidale': 'Copia: Gomitolo',
  'cespuglio-diagonale-baffi': 'Copia: Nube & Baffi',
  'gradiente-anelli-corallo': 'Copia: Corallo',
  'due-fasce-radici': 'Due Fasce',
  'nastro-arioso-foglio': 'Nastro',
};

const PRESET_MOBILE_PILL_LABELS: Record<string, string> = {
  'tre-specie-terreno': 'Copia 3S',
  'variazione-tre-specie': 'Variaz. 3S',
  'gomitolo-elicoidale': 'Gomitolo',
  'cespuglio-diagonale-baffi': 'Nube & Baffi',
  'gradiente-anelli-corallo': 'Corallo',
  'due-fasce-radici': 'Due Fasce',
  'nastro-arioso-foglio': 'Nastro',
};

const FORMAT_CHIPS: readonly { id: CanvasFormatId; label: string }[] = [
  { id: 'a5', label: 'A5' },
  { id: 'a4', label: 'A4' },
  { id: 'a3', label: 'A3' },
  { id: 'quadrato', label: 'Quadrato' },
  { id: 'panoramico', label: 'Panoramico' },
  { id: 'custom', label: 'Custom' },
];

interface VersionTabDef {
  id: ComposerVersionId;
  label: string;
  title: string;
}

const VERSION_TABS: readonly VersionTabDef[] = [
  {
    id: 'direct',
    label: 'Studio',
    title: 'Studio parametrico Illustrator con manipolazione diretta',
  },
  {
    id: 'rules',
    label: 'Regole',
    title: 'Pila ordinata di regole parametriche ed editor grafico 1D Rule-3',
  },
  {
    id: 'flow',
    label: 'Flusso',
    title: 'Pipeline a 7 nodi causa→effetto con spotlight sul foglio',
  },
  {
    id: 'compare',
    label: 'Confronta 3',
    title: 'Confronta le 3 viste UI fianco a fianco sulla stessa composizione',
  },
];

const DEFAULT_PROV_RATIONALES: Record<string, string> = {
  U1: 'Richiesto da Gio: foglio bianco, cronologia Annulla/Ripeti, oggetti custom, aree e budget sovrapposizioni Bounding Box.',
  U2: 'Ispirato alle 6 tavole disegnate da Gio (#95), alla grammatica modulare e ai nastri su spina.',
  A1: 'Ricerca SOTA: campi spaziali 1D Rule-3 (step/C0/C1/C2) e leggi di distribuzione (Poisson, Catena).',
  A2: 'Motore matematico: connettori elastici G1/G2, deformazione Frenet anti-pinch su spina e rilassamento collisioni.',
  A3: 'Funzionalità bonus: esportazione SVG millimetrica e viste comparative affiancate.',
  H1: 'Ipotesi parametrica iniziale da calibrare nell’uso reale.',
  D1: 'Decisione aperta per Gio: vista predefinita, trigger risolutore e regola stelo sopra testa altrui.',
};

interface HistoryEntry {
  spec: ScenePopulationSpec;
  activePresetKey: string | null;
  label: string;
}

interface DragSession {
  preSpec: ScenePopulationSpec;
  preSpecJson: string;
  prePresetKey: string | null;
  label: string;
}

type MenuState =
  | null
  | 'new-sheet'
  | 'examples'
  | 'export'
  | 'mobile-examples'
  | 'mobile-overflow';

export interface ComposerLabQaState {
  activeVersion: ComposerVersionId;
  activePresetKey: string | null;
  activeTool: ComposerToolId;
  customObjectCount: number;
  isBlankSheet: boolean;
  spec: ScenePopulationSpec;
  telemetry: SolvedScenePopulation['telemetry'];
  elementCount: number;
  zoneCount: number;
  selection: ComposerSelection;
  overlays: ComposerOverlayFlags;
  provenanceView: boolean;
  canUndo: boolean;
  canRedo: boolean;
  elements: Array<{
    id: string;
    archetypeId: string;
    anchorPos: { x: number; y: number };
    finalHeadPos: { x: number; y: number };
    restHeadPos: { x: number; y: number };
    locked: boolean;
    hasManualOverride: boolean;
    scale: number;
    aspectRatio: number;
  }>;
}

export interface ComposerLabQaApi {
  setVersion(v: ComposerVersionId, hint?: ComposerFocusHint): void;
  setTool(tool: ComposerToolId): void;
  createBlank(sheet?: Partial<SheetSpec>): void;
  commitRibbon(): boolean;
  getCamera(): { zoom: number; panX: number; panY: number } | null;
  selectPreset(key: string): void;
  rollSeed(): void;
  setOverlays(patch: Partial<ComposerOverlayFlags>): void;
  setProvenanceView(on: boolean, filter?: string): void;
  select(sel: ComposerSelection): void;
  undo(): boolean;
  redo(): boolean;
  getState(): ComposerLabQaState;
}

declare global {
  interface Window {
    __COMPOSER_LAB__?: ComposerLabQaApi;
  }
}

// ---------------------------------------------------------------------------
// Utility Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function getPresetSpec(key: string): ScenePopulationSpec | null {
  return Object.prototype.hasOwnProperty.call(PRESETS_BY_KEY, key) ? PRESETS_BY_KEY[key] : null;
}

function isValidVersionId(value: string | null): value is ComposerVersionId {
  return value === 'direct' || value === 'rules' || value === 'flow' || value === 'compare';
}

function isValidToolId(value: string | null): value is ComposerToolId {
  return (
    value === 'select' ||
    value === 'place-object' ||
    value === 'draw-zone' ||
    value === 'draw-ribbon' ||
    value === 'pan'
  );
}

function selectionsEqual(a: ComposerSelection, b: ComposerSelection): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'none') return true;
  if (a.kind === 'zone' && b.kind === 'zone') {
    return a.zoneId === b.zoneId && a.spinePointIndex === b.spinePointIndex;
  }
  if (a.kind === 'instance' && b.kind === 'instance') {
    return (
      a.instanceId === b.instanceId &&
      a.partId === b.partId &&
      a.spinePointIndex === b.spinePointIndex
    );
  }
  return false;
}

function isOverrideEmpty(ov: ElementManualOverride): boolean {
  return (
    !ov.anchorOffsetMm &&
    !ov.headOffsetMm &&
    ov.rotationDeg === undefined &&
    ov.scale === undefined &&
    !ov.locked &&
    !ov.suspendRepulsion &&
    ov.archetypeId === undefined &&
    ov.bodyRigidity === undefined &&
    ov.connectorRigidity === undefined &&
    (!ov.spineControlPoints || ov.spineControlPoints.length < 2) &&
    ov.spineContinuity === undefined &&
    ov.ribbonFoldStyle === undefined &&
    ov.ribbonThicknessScale === undefined &&
    ov.showSpineGuide === undefined
  );
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type.toLowerCase();
    return (
      type !== 'range' &&
      type !== 'checkbox' &&
      type !== 'radio' &&
      type !== 'button' &&
      type !== 'submit' &&
      type !== 'reset'
    );
  }
  return false;
}

function formatShortLabel(format: CanvasFormatId, w: number, h: number): string {
  switch (format) {
    case 'a5':
      return 'A5';
    case 'a4':
      return 'A4';
    case 'a3':
      return 'A3';
    case 'quadrato':
      return 'Quadr.';
    case 'panoramico':
      return 'Panoramico';
    case 'custom':
      return `${Math.round(w)}×${Math.round(h)}`;
  }
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function buildDrawnZone(
  spec: ScenePopulationSpec,
  shape: SpawnZoneShape,
  startNorm: Vec2,
  endNorm: Vec2,
  activeArchetypeId: string,
): SpawnZone {
  const existingIds = new Set(spec.zones.map((z) => z.id));
  let idx = spec.zones.length + 1;
  while (existingIds.has(`zone-${idx}`)) idx += 1;
  const id = `zone-${idx}`;

  const x0 = clamp(startNorm.x, 0.03, 0.97);
  const y0 = clamp(startNorm.y, 0.03, 0.97);
  const x1 = clamp(endNorm.x, 0.03, 0.97);
  const y1 = clamp(endNorm.y, 0.03, 0.97);
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const dx = Math.max(0.08, Math.abs(x1 - x0));
  const dy = Math.max(0.06, Math.abs(y1 - y0));

  const isLine = shape === 'line' || shape === 'arc-curve';
  const defaultCount =
    shape === 'line' || shape === 'arc-curve'
      ? 5
      : shape === 'band'
        ? 6
        : shape === 'cluster'
          ? 5
          : shape === 'ellipse'
            ? 7
            : 8;

  const arch = getElementArchetype(activeArchetypeId);

  return {
    id,
    label: `Area ${idx}`,
    enabled: true,
    shape,
    origin: isLine ? { x: x0, y: y0 } : { x: cx, y: cy },
    end: isLine ? { x: x1, y: y1 } : undefined,
    size: isLine
      ? { x: dx, y: 0.06 }
      : { x: dx, y: shape === 'band' ? clamp(dy, 0.06, 0.25) : dy },
    arcBulge: shape === 'arc-curve' ? 0.14 : undefined,
    rotationDeg: 0,
    distribution: isLine ? 'even' : shape === 'cluster' ? 'cluster-burst' : 'poisson',
    count: defaultCount,
    minSpacingMm: 16,
    jitter: shape === 'line' ? 0.1 : 0.22,
    growthAngleDeg: 90,
    growthAngleMode: 'fixed',
    fanSpreadDeg: 0,
    angleJitterDeg: 10,
    reachMm: clamp(arch.defaultReachMm, 0, 120),
    respectSheetMargin: true,
    assignedArchetypes: [{ archetypeId: activeArchetypeId, weight: 1 }],
  };
}

// ---------------------------------------------------------------------------
// Main Application Mount
// ---------------------------------------------------------------------------

function mountCompositoreApp(mountEl: HTMLElement): void {
  const params = new URLSearchParams(window.location.search);
  const queryVersion = params.get('v');
  const queryPreset = params.get('preset');

  let activeVersion: ComposerVersionId = isValidVersionId(queryVersion) ? queryVersion : 'direct';

  const requestedPreset = queryPreset ? getPresetSpec(queryPreset) : null;
  let activePresetKey: string | null = requestedPreset ? requestedPreset.id : null;
  let spec: ScenePopulationSpec = requestedPreset
    ? cloneScenePopulationSpec(requestedPreset)
    : createBlankSceneSpec({ format: 'a4', widthMm: 210, heightMm: 297, marginMm: 10 });
  let solved: SolvedScenePopulation = solveScenePopulation(spec);
  let selection: ComposerSelection = { kind: 'none' };
  let overlays: ComposerOverlayFlags = { ...DEFAULT_COMPOSER_OVERLAYS };
  let highlight: CanvasHighlightLayer | null = null;
  let provenanceView = false;
  let provFilter = 'all';
  let isDragging = false;
  let openMenu: MenuState = null;
  let seedRollCounter = 0;

  // Parametric Illustrator tool state
  let activeTool: ComposerToolId = 'select';
  let activeArchetypeId = 'rosetta-stelo';
  let activeDrawZoneShape: SpawnZoneShape = 'rect';
  let activeRibbonStyle: RibbonFoldStyle = 'open-loops';
  let activeRibbonContinuity: Continuity = 'G2';
  let pendingRibbonCount = 0;

  // Draft sheet settings inside "Nuovo Foglio" popover/sheet
  let draftSheet: SheetSpec = {
    format: 'a4',
    widthMm: 210,
    heightMm: 297,
    marginMm: 10,
  };

  // Coalesced Undo / Redo state (max 60 steps)
  const past: HistoryEntry[] = [];
  const future: HistoryEntry[] = [];
  let dragSession: DragSession | null = null;
  let lastCoalesceKey: string | null = null;
  let lastCoalesceTime = 0;

  let mountedVersion: ComposerVersionHandle | null = null;

  document.body.dataset.provenanceView = 'off';
  document.body.dataset.provFilter = 'all';
  document.body.dataset.activeVersion = activeVersion;

  mountEl.classList.add('is-locked-viewport');

  // -------------------------------------------------------------------------
  // Persistent App Shell DOM
  // -------------------------------------------------------------------------
  const appRoot = document.createElement('div');
  appRoot.className = 'comp-app is-locked-viewport';

  const header = document.createElement('header');
  header.className = 'comp-header';

  // --- LEFT: Brand + Desktop Popovers (Nuovo Foglio / Esempi di Gio) + Mobile Pill ---
  const hdrLeft = document.createElement('div');
  hdrLeft.className = 'comp-hdr-left';

  const brand = document.createElement('div');
  brand.className = 'comp-brand';
  const brandMark = document.createElement('span');
  brandMark.className = 'comp-brand-mark';
  brandMark.textContent = 'H';
  brandMark.setAttribute('aria-hidden', 'true');
  const brandText = document.createElement('div');
  brandText.className = 'comp-brand-text';
  const brandTitle = document.createElement('h1');
  brandTitle.className = 'comp-brand-title';
  brandTitle.textContent = 'Hand Studio';
  brandText.appendChild(brandTitle);
  brand.append(brandMark, brandText);

  // Desktop: Nuovo Foglio ▾
  const newSheetWrap = document.createElement('div');
  newSheetWrap.className = 'comp-popover-wrap comp-desktop-only';
  const newSheetBtn = document.createElement('button');
  newSheetBtn.type = 'button';
  newSheetBtn.className = 'comp-btn';
  newSheetBtn.dataset.testid = 'btn-new-sheet';
  newSheetBtn.dataset.prov = 'U1';
  newSheetBtn.dataset.provInline = 'true';
  newSheetBtn.dataset.provWhy = 'Crea un nuovo foglio vuoto (A5, A4, A3, Quadrato, Panoramico o Custom).';
  newSheetBtn.textContent = 'Nuovo Foglio ▾';
  newSheetBtn.setAttribute('aria-haspopup', 'true');
  newSheetBtn.setAttribute('aria-expanded', 'false');
  const newSheetPopover = document.createElement('div');
  newSheetPopover.className = 'comp-menu is-align-left is-sheet-panel';
  newSheetPopover.hidden = true;
  newSheetWrap.append(newSheetBtn, newSheetPopover);

  // Desktop: Esempi di Gio ▾
  const examplesWrap = document.createElement('div');
  examplesWrap.className = 'comp-popover-wrap comp-desktop-only';
  const examplesBtn = document.createElement('button');
  examplesBtn.type = 'button';
  examplesBtn.className = 'comp-btn';
  examplesBtn.dataset.testid = 'btn-examples-menu';
  examplesBtn.dataset.prov = 'U2';
  examplesBtn.dataset.provInline = 'true';
  examplesBtn.dataset.provWhy = 'I 7 esempi curati ispirati alle tavole disegnate da Gio.';
  examplesBtn.textContent = 'Esempi di Gio ▾';
  examplesBtn.setAttribute('aria-haspopup', 'true');
  examplesBtn.setAttribute('aria-expanded', 'false');
  const examplesPopover = document.createElement('div');
  examplesPopover.className = 'comp-menu is-align-left is-examples-panel';
  examplesPopover.hidden = true;
  examplesWrap.append(examplesBtn, examplesPopover);

  // Mobile: Sheet / Examples Pill
  const mobileSheetPill = document.createElement('button');
  mobileSheetPill.type = 'button';
  mobileSheetPill.className = 'comp-mobile-sheet-pill';
  mobileSheetPill.dataset.testid = 'mobile-sheet-pill';
  mobileSheetPill.dataset.prov = 'U1';
  mobileSheetPill.dataset.provInline = 'true';
  mobileSheetPill.dataset.provWhy = 'Imposta formato foglio o carica gli esempi di Gio.';
  mobileSheetPill.setAttribute('aria-haspopup', 'dialog');
  mobileSheetPill.setAttribute('aria-expanded', 'false');
  const mobileSheetPillLabel = document.createElement('span');
  mobileSheetPillLabel.className = 'comp-mobile-sheet-pill-label';
  mobileSheetPillLabel.textContent = 'Vuoto · A4';
  const mobileSheetPillCaret = document.createElement('span');
  mobileSheetPillCaret.textContent = '▾';
  mobileSheetPillCaret.setAttribute('aria-hidden', 'true');
  mobileSheetPill.append(mobileSheetPillLabel, mobileSheetPillCaret);

  hdrLeft.append(brand, newSheetWrap, examplesWrap, mobileSheetPill);

  // --- CENTER: Always-Visible Active Status Pill + Live Conflict Pill ---
  const hdrCenter = document.createElement('div');
  hdrCenter.className = 'comp-hdr-center';

  const activeStatusPill = document.createElement('div');
  activeStatusPill.className = 'comp-active-status';
  activeStatusPill.dataset.testid = 'active-status-pill';
  activeStatusPill.setAttribute('aria-live', 'polite');

  const activeStatusDot = document.createElement('span');
  activeStatusDot.className = 'comp-active-status-dot';
  activeStatusDot.setAttribute('aria-hidden', 'true');

  const activeStatusText = document.createElement('span');
  activeStatusText.className = 'comp-active-status-text';
  activeStatusText.textContent = 'Seleziona · Foglio vuoto A4';

  const statusCommitBtn = document.createElement('button');
  statusCommitBtn.type = 'button';
  statusCommitBtn.className = 'comp-inline-chip-btn is-primary';
  statusCommitBtn.dataset.testid = 'btn-commit-ribbon';
  statusCommitBtn.textContent = 'Fine';
  statusCommitBtn.hidden = true;
  statusCommitBtn.addEventListener('click', () => {
    getActiveDirectBridge()?.commitPendingRibbon();
  });

  const statusCancelBtn = document.createElement('button');
  statusCancelBtn.type = 'button';
  statusCancelBtn.className = 'comp-inline-chip-btn';
  statusCancelBtn.dataset.testid = 'status-cancel-tool';
  statusCancelBtn.textContent = '×';
  statusCancelBtn.title = 'Torna a Seleziona (Esc)';
  statusCancelBtn.setAttribute('aria-label', 'Annulla strumento');
  statusCancelBtn.hidden = true;
  statusCancelBtn.addEventListener('click', () => {
    getActiveDirectBridge()?.cancelPendingRibbon();
    setTool('select');
  });

  activeStatusPill.append(activeStatusDot, activeStatusText, statusCommitBtn, statusCancelBtn);

  const statusBadge = document.createElement('button');
  statusBadge.type = 'button';
  statusBadge.className = 'comp-status-pill is-ok';
  statusBadge.dataset.testid = 'solver-status-badge';
  statusBadge.dataset.prov = 'A2';
  statusBadge.dataset.provInline = 'true';
  const statusDot = document.createElement('span');
  statusDot.className = 'comp-status-dot';
  statusDot.setAttribute('aria-hidden', 'true');
  const statusBadgeText = document.createElement('span');
  statusBadgeText.textContent = '0 conflitti';
  statusBadge.append(statusDot, statusBadgeText);
  statusBadge.addEventListener('click', () => {
    updateOverlays({ bounds: !overlays.bounds });
  });

  hdrCenter.append(activeStatusPill, statusBadge);

  // --- RIGHT: Version Switch, Undo/Redo, Origine, Esporta ▾, Mobile ⋮ ---
  const hdrRight = document.createElement('div');
  hdrRight.className = 'comp-hdr-right';

  const versionGroup = document.createElement('div');
  versionGroup.className = 'comp-seg-group';
  versionGroup.setAttribute('role', 'group');
  versionGroup.setAttribute('aria-label', 'Vista di lavoro Hand Studio');
  versionGroup.dataset.prov = 'D1';
  versionGroup.dataset.provInline = 'true';

  const versionTabBtns = new Map<ComposerVersionId, HTMLButtonElement>();
  for (const tab of VERSION_TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.dataset.testid = `version-tab-${tab.id}`;
    btn.textContent = tab.label;
    btn.title = tab.title;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      switchVersion(tab.id);
      setOpenMenu(null);
    });
    versionTabBtns.set(tab.id, btn);
    versionGroup.appendChild(btn);
  }

  const versionDesktopSlot = document.createElement('div');
  versionDesktopSlot.className = 'comp-desktop-only';
  versionDesktopSlot.appendChild(versionGroup);

  // Shared Undo / Redo (single DOM pair for both Desktop & Mobile!)
  const historyGroup = document.createElement('div');
  historyGroup.className = 'comp-seg-group';
  historyGroup.setAttribute('role', 'group');
  historyGroup.setAttribute('aria-label', 'Cronologia Annulla e Ripeti');

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'comp-seg-btn';
  undoBtn.dataset.testid = 'btn-undo';
  undoBtn.dataset.prov = 'U1';
  undoBtn.dataset.provInline = 'true';
  undoBtn.textContent = '↩';
  undoBtn.title = 'Annulla (Ctrl+Z)';
  undoBtn.setAttribute('aria-label', 'Annulla (Ctrl+Z)');
  undoBtn.disabled = true;
  undoBtn.addEventListener('click', () => performUndo());

  const redoBtn = document.createElement('button');
  redoBtn.type = 'button';
  redoBtn.className = 'comp-seg-btn';
  redoBtn.dataset.testid = 'btn-redo';
  redoBtn.dataset.prov = 'U1';
  redoBtn.dataset.provInline = 'true';
  redoBtn.textContent = '↪';
  redoBtn.title = 'Ripeti (Ctrl+Shift+Z)';
  redoBtn.setAttribute('aria-label', 'Ripeti (Ctrl+Shift+Z)');
  redoBtn.disabled = true;
  redoBtn.addEventListener('click', () => performRedo());

  historyGroup.append(undoBtn, redoBtn);

  // Origine toggle (shared single button, reparented into Mobile Overflow sheet on <=780px)
  const provToggleBtn = document.createElement('button');
  provToggleBtn.type = 'button';
  provToggleBtn.className = 'comp-btn';
  provToggleBtn.dataset.testid = 'toggle-provenance-xray';
  provToggleBtn.textContent = 'Origine';
  provToggleBtn.title = 'Mostra o nasconde la mappa Origine a 7 colori (X-Ray)';
  provToggleBtn.setAttribute('aria-pressed', 'false');
  provToggleBtn.addEventListener('click', () => {
    setProvenanceView(!provenanceView);
    if (isMobileViewport()) setOpenMenu(null);
  });

  const provDesktopSlot = document.createElement('div');
  provDesktopSlot.className = 'comp-desktop-only';
  provDesktopSlot.appendChild(provToggleBtn);

  // Export menu (single buttons shared across desktop popover & mobile overflow sheet)
  const exportWrap = document.createElement('div');
  exportWrap.className = 'comp-popover-wrap comp-desktop-only';

  const exportMenuBtn = document.createElement('button');
  exportMenuBtn.type = 'button';
  exportMenuBtn.className = 'comp-btn';
  exportMenuBtn.dataset.testid = 'btn-export-menu';
  exportMenuBtn.textContent = 'Esporta ▾';
  exportMenuBtn.setAttribute('aria-haspopup', 'menu');
  exportMenuBtn.setAttribute('aria-expanded', 'false');

  const exportMenuEl = document.createElement('div');
  exportMenuEl.className = 'comp-menu';
  exportMenuEl.setAttribute('role', 'menu');
  exportMenuEl.hidden = true;

  const exportActionsBlock = document.createElement('div');
  exportActionsBlock.style.display = 'flex';
  exportActionsBlock.style.flexDirection = 'column';
  exportActionsBlock.style.gap = '2px';

  const exportSvgBtn = document.createElement('button');
  exportSvgBtn.type = 'button';
  exportSvgBtn.className = 'comp-menu-item';
  exportSvgBtn.dataset.testid = 'btn-export-svg';
  exportSvgBtn.dataset.prov = 'A3';
  exportSvgBtn.dataset.provInline = 'true';
  exportSvgBtn.innerHTML = '<span>Esporta SVG (mm)</span><span class="spine-menu-item-meta">.svg</span>';
  exportSvgBtn.addEventListener('click', () => exportSvg());

  const copyJsonBtn = document.createElement('button');
  copyJsonBtn.type = 'button';
  copyJsonBtn.className = 'comp-menu-item';
  copyJsonBtn.dataset.testid = 'btn-copy-json';
  copyJsonBtn.innerHTML = '<span>Copia JSON</span><span class="spine-menu-item-meta">{ }</span>';
  copyJsonBtn.addEventListener('click', () => copyJson());

  const exportSep = document.createElement('div');
  exportSep.className = 'comp-menu-sep';

  const makeNavItem = (label: string, href: string): HTMLAnchorElement => {
    const a = document.createElement('a');
    a.className = 'comp-menu-item';
    a.href = href;
    a.innerHTML = `<span>${label}</span><span class="spine-menu-item-meta">↗</span>`;
    a.addEventListener('click', () => setOpenMenu(null));
    return a;
  };

  exportActionsBlock.append(
    exportSvgBtn,
    copyJsonBtn,
    exportSep,
    makeNavItem('Hub', './index.html'),
    makeNavItem('Spine Lab', './spine_lab.html'),
    makeNavItem('Tratto Studio', './tratto_lab.html'),
  );
  exportMenuEl.appendChild(exportActionsBlock);
  exportWrap.append(exportMenuBtn, exportMenuEl);

  // Mobile Overflow `⋮`
  const mobileOverflowBtn = document.createElement('button');
  mobileOverflowBtn.type = 'button';
  mobileOverflowBtn.className = 'comp-mobile-overflow-btn';
  mobileOverflowBtn.dataset.testid = 'mobile-overflow-btn';
  mobileOverflowBtn.textContent = '⋮';
  mobileOverflowBtn.setAttribute('aria-label', 'Altre opzioni');
  mobileOverflowBtn.setAttribute('aria-haspopup', 'dialog');
  mobileOverflowBtn.setAttribute('aria-expanded', 'false');

  hdrRight.append(versionDesktopSlot, historyGroup, provDesktopSlot, exportWrap, mobileOverflowBtn);
  header.append(hdrLeft, hdrCenter, hdrRight);

  // -------------------------------------------------------------------------
  // Shared Reusable Panels: Nuovo Foglio & Esempi di Gio (zero duplicate IDs!)
  // -------------------------------------------------------------------------
  const newSheetContent = document.createElement('div');
  newSheetContent.style.display = 'flex';
  newSheetContent.style.flexDirection = 'column';
  newSheetContent.style.gap = '6px';

  const nsHeading = document.createElement('div');
  nsHeading.className = 'comp-menu-heading';
  nsHeading.textContent = 'Nuovo Foglio Vuoto';

  const nsFmtGrid = document.createElement('div');
  nsFmtGrid.className = 'comp-format-grid';
  const nsFmtBtns = new Map<CanvasFormatId, HTMLButtonElement>();
  for (const f of FORMAT_CHIPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-format-btn';
    b.textContent = f.label;
    b.dataset.testid = `new-sheet-format-${f.id}`;
    b.addEventListener('click', () => {
      draftSheet.format = f.id;
      if (f.id !== 'custom') {
        const dims = CANVAS_FORMATS[f.id];
        if (f.id === 'a5' || f.id === 'a4' || f.id === 'a3') {
          const isLand = draftSheet.widthMm > draftSheet.heightMm;
          draftSheet.widthMm = isLand ? Math.max(dims.widthMm, dims.heightMm) : Math.min(dims.widthMm, dims.heightMm);
          draftSheet.heightMm = isLand ? Math.min(dims.widthMm, dims.heightMm) : Math.max(dims.widthMm, dims.heightMm);
        } else {
          draftSheet.widthMm = dims.widthMm;
          draftSheet.heightMm = dims.heightMm;
        }
      }
      syncNewSheetDraftUI();
    });
    nsFmtBtns.set(f.id, b);
    nsFmtGrid.appendChild(b);
  }

  const nsDimsRow = document.createElement('div');
  nsDimsRow.className = 'comp-dims-row-3';
  const nsWInput = document.createElement('input');
  nsWInput.type = 'number';
  nsWInput.className = 'comp-input';
  nsWInput.min = '40';
  nsWInput.max = '1200';
  nsWInput.setAttribute('aria-label', 'Larghezza (mm)');
  nsWInput.dataset.testid = 'new-sheet-w';
  const nsHInput = document.createElement('input');
  nsHInput.type = 'number';
  nsHInput.className = 'comp-input';
  nsHInput.min = '40';
  nsHInput.max = '1200';
  nsHInput.setAttribute('aria-label', 'Altezza (mm)');
  nsHInput.dataset.testid = 'new-sheet-h';
  nsWInput.addEventListener('input', () => {
    draftSheet.format = 'custom';
    draftSheet.widthMm = clamp(Number(nsWInput.value) || 210, 40, 1200);
    syncNewSheetDraftButtons();
  });
  nsHInput.addEventListener('input', () => {
    draftSheet.format = 'custom';
    draftSheet.heightMm = clamp(Number(nsHInput.value) || 297, 40, 1200);
    syncNewSheetDraftButtons();
  });

  const makeField = (label: string, el: HTMLElement) => {
    const wrap = document.createElement('div');
    wrap.className = 'comp-field-row';
    const lbl = document.createElement('div');
    lbl.className = 'comp-field-label';
    lbl.textContent = label;
    wrap.append(lbl, el);
    return wrap;
  };

  const nsOrientSeg = document.createElement('div');
  nsOrientSeg.className = 'comp-seg-group';
  nsOrientSeg.style.width = '100%';
  const nsPortBtn = document.createElement('button');
  nsPortBtn.type = 'button';
  nsPortBtn.className = 'comp-seg-btn';
  nsPortBtn.style.flex = '1';
  nsPortBtn.textContent = 'Verticale';
  nsPortBtn.dataset.testid = 'new-sheet-portrait';
  nsPortBtn.addEventListener('click', () => {
    draftSheet = orientSheetSpec(draftSheet, 'portrait');
    syncNewSheetDraftUI();
  });
  const nsLandBtn = document.createElement('button');
  nsLandBtn.type = 'button';
  nsLandBtn.className = 'comp-seg-btn';
  nsLandBtn.style.flex = '1';
  nsLandBtn.textContent = 'Orizzontale';
  nsLandBtn.dataset.testid = 'new-sheet-landscape';
  nsLandBtn.addEventListener('click', () => {
    draftSheet = orientSheetSpec(draftSheet, 'landscape');
    syncNewSheetDraftUI();
  });
  nsOrientSeg.append(nsPortBtn, nsLandBtn);

  const nsMarginInput = document.createElement('input');
  nsMarginInput.type = 'number';
  nsMarginInput.className = 'comp-input';
  nsMarginInput.min = '0';
  nsMarginInput.max = '60';
  nsMarginInput.setAttribute('aria-label', 'Margine (mm)');
  nsMarginInput.dataset.testid = 'new-sheet-margin';
  nsMarginInput.addEventListener('input', () => {
    draftSheet.marginMm = clamp(Number(nsMarginInput.value) || 0, 0, 60);
  });

  nsDimsRow.append(
    makeField('L (mm)', nsWInput),
    makeField('A (mm)', nsHInput),
    makeField('Marg.', nsMarginInput),
  );

  const nsCreateBtn = document.createElement('button');
  nsCreateBtn.type = 'button';
  nsCreateBtn.className = 'comp-btn is-primary';
  nsCreateBtn.dataset.testid = 'btn-create-blank-sheet';
  nsCreateBtn.textContent = 'Crea foglio vuoto';
  nsCreateBtn.addEventListener('click', () => {
    createBlankSheet({ ...draftSheet });
    setOpenMenu(null);
  });

  newSheetContent.append(
    nsHeading,
    nsFmtGrid,
    nsDimsRow,
    nsOrientSeg,
    nsCreateBtn,
  );

  // Shared Examples Content (Pinned Copia ↔ Variazione + all 7 Gio presets)
  const examplesContent = document.createElement('div');
  examplesContent.style.display = 'flex';
  examplesContent.style.flexDirection = 'column';
  examplesContent.style.gap = '2px';

  const exHeading = document.createElement('div');
  exHeading.className = 'comp-menu-heading';
  exHeading.textContent = 'Esempi curati di Gio (7)';

  const toggleAttemptBtn = document.createElement('button');
  toggleAttemptBtn.type = 'button';
  toggleAttemptBtn.className = 'comp-menu-item is-accent';
  toggleAttemptBtn.dataset.testid = 'btn-toggle-attempt';
  toggleAttemptBtn.dataset.prov = 'U2';
  toggleAttemptBtn.innerHTML = '<span>Copia ↔ Variazione</span><span class="spine-menu-item-meta">1 clic</span>';
  toggleAttemptBtn.addEventListener('click', () => {
    const nextKey =
      activePresetKey === ATTEMPT_COPY_ID ? ATTEMPT_VARIATION_ID : ATTEMPT_COPY_ID;
    selectPreset(nextKey);
    setOpenMenu(null);
  });

  const exSep = document.createElement('div');
  exSep.className = 'comp-menu-sep';

  examplesContent.append(exHeading, toggleAttemptBtn, exSep);

  const presetBtns = new Map<string, HTMLButtonElement>();
  for (const preset of listScenePopulationPresets()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'comp-menu-item';
    b.dataset.testid = `preset-pill-${preset.id}`;
    b.dataset.presetId = preset.id;
    const lbl = document.createElement('span');
    lbl.textContent = PRESET_SHORT_LABELS[preset.id] ?? preset.title;
    const meta = document.createElement('span');
    meta.className = 'spine-menu-item-meta';
    meta.textContent = `${preset.zones.length} z`;
    b.append(lbl, meta);
    b.addEventListener('click', () => {
      selectPreset(preset.id);
      setOpenMenu(null);
    });
    presetBtns.set(preset.id, b);
    examplesContent.appendChild(b);
  }

  // Mobile Global Sheet (hosts Foglio & Esempi OR Overflow Menu ⋮)
  const globalBackdrop = document.createElement('div');
  globalBackdrop.className = 'comp-global-sheet-backdrop';
  globalBackdrop.hidden = true;
  globalBackdrop.addEventListener('click', () => setOpenMenu(null));

  const globalSheet = document.createElement('div');
  globalSheet.className = 'comp-global-sheet';
  globalSheet.setAttribute('role', 'dialog');
  globalSheet.hidden = true;

  const globalSheetHead = document.createElement('div');
  globalSheetHead.className = 'comp-global-sheet-head';
  const globalSheetTitle = document.createElement('h2');
  globalSheetTitle.className = 'comp-global-sheet-title';
  globalSheetTitle.textContent = 'Foglio & Esempi';
  const globalSheetClose = document.createElement('button');
  globalSheetClose.type = 'button';
  globalSheetClose.className = 'comp-sheet-close-btn';
  globalSheetClose.textContent = '×';
  globalSheetClose.setAttribute('aria-label', 'Chiudi menu');
  globalSheetClose.addEventListener('click', () => setOpenMenu(null));
  globalSheetHead.append(globalSheetTitle, globalSheetClose);

  const globalSheetBody = document.createElement('div');
  globalSheetBody.className = 'comp-global-sheet-body';
  globalSheet.append(globalSheetHead, globalSheetBody);

  // Mobile extra actions inside overflow sheet
  const mobileSeedBtn = document.createElement('button');
  mobileSeedBtn.type = 'button';
  mobileSeedBtn.className = 'comp-menu-item';
  mobileSeedBtn.textContent = 'Nuovo seme';
  mobileSeedBtn.addEventListener('click', () => {
    rollSeed();
    setOpenMenu(null);
  });
  const mobileFitBtn = document.createElement('button');
  mobileFitBtn.type = 'button';
  mobileFitBtn.className = 'comp-menu-item';
  mobileFitBtn.textContent = 'Adatta foglio (Fit)';
  mobileFitBtn.addEventListener('click', () => {
    mountedVersion?.fitCanvas?.();
    setOpenMenu(null);
  });

  // --- Rule 4 Provenance X-Ray Bar (fixed bottom overlay => 0px shift!) ---
  const provBar = document.createElement('div');
  provBar.className = 'spine-prov-bar';
  provBar.dataset.testid = 'provenance-bar';
  provBar.setAttribute('aria-live', 'polite');
  provBar.style.position = 'fixed';
  provBar.style.left = '0';
  provBar.style.right = '0';
  provBar.style.bottom = '0';
  provBar.style.zIndex = '58';
  provBar.style.maxHeight = '42vh';
  provBar.style.overflowY = 'auto';
  provBar.style.borderTop = '1px solid var(--comp-border-strong)';
  provBar.style.borderBottom = 'none';
  provBar.style.boxShadow = '0 -6px 20px rgba(17, 18, 20, 0.1)';

  const provBarHead = document.createElement('div');
  provBarHead.className = 'comp-prov-bar-head';

  const provChipsWrap = document.createElement('div');
  provChipsWrap.className = 'spine-prov-chips';
  const provChipBtns = new Map<string, HTMLButtonElement>();

  const allChipBtn = document.createElement('button');
  allChipBtn.type = 'button';
  allChipBtn.className = 'spine-prov-chip';
  allChipBtn.textContent = 'Tutti (7)';
  allChipBtn.addEventListener('click', () => setProvFilter('all'));
  provChipBtns.set('all', allChipBtn);
  provChipsWrap.appendChild(allChipBtn);

  for (const pSpec of PROVENANCE_SPECTRUM) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'spine-prov-chip';
    chip.dataset.testid = `prov-chip-${pSpec.badge}`;
    chip.title = pSpec.description;
    chip.innerHTML = `<span class="spine-prov-chip-code" style="background:${pSpec.color}">${pSpec.badge}</span><span>${pSpec.label}</span>`;
    chip.addEventListener('click', () => {
      setProvFilter(provFilter === pSpec.badge ? 'all' : pSpec.badge);
    });
    provChipBtns.set(pSpec.badge, chip);
    provChipsWrap.appendChild(chip);
  }

  const provCloseBtn = document.createElement('button');
  provCloseBtn.type = 'button';
  provCloseBtn.className = 'comp-btn comp-prov-close-btn comp-mobile-only';
  provCloseBtn.dataset.testid = 'prov-bar-close';
  provCloseBtn.textContent = 'Chiudi ×';
  provCloseBtn.setAttribute('aria-label', 'Chiudi Origine');
  provCloseBtn.addEventListener('click', () => setProvenanceView(false));

  provBarHead.append(provChipsWrap, provCloseBtn);

  const provReasonEl = document.createElement('div');
  provReasonEl.className = 'spine-prov-reason';
  provReasonEl.dataset.testid = 'provenance-readout';
  const defaultProvReason =
    'Tocca o passa su un controllo evidenziato per leggerne l’origine.';
  provReasonEl.textContent = defaultProvReason;
  provBar.append(provBarHead, provReasonEl);

  // --- Main View Host ---
  const mainEl = document.createElement('main');
  mainEl.className = 'comp-main';

  appRoot.append(header, mainEl, globalBackdrop, globalSheet, provBar);
  mountEl.replaceChildren(appRoot);

  // -------------------------------------------------------------------------
  // Responsive Reparenting (single DOM instance per testid!)
  // -------------------------------------------------------------------------
  function isMobileViewport(): boolean {
    return window.innerWidth <= 780;
  }

  function reparentDesktopControls(): void {
    if (!newSheetPopover.contains(newSheetContent)) newSheetPopover.replaceChildren(newSheetContent);
    if (!examplesPopover.contains(examplesContent)) examplesPopover.replaceChildren(examplesContent);
    if (!versionDesktopSlot.contains(versionGroup)) versionDesktopSlot.appendChild(versionGroup);
    if (!provDesktopSlot.contains(provToggleBtn)) provDesktopSlot.appendChild(provToggleBtn);
    if (!exportMenuEl.contains(exportActionsBlock)) exportMenuEl.replaceChildren(exportActionsBlock);
    globalSheet.hidden = true;
    globalBackdrop.hidden = true;
    versionGroup.style.width = '';
    versionGroup.style.flexWrap = 'nowrap';
  }

  function syncNewSheetDraftButtons(): void {
    for (const [id, b] of nsFmtBtns) {
      b.classList.toggle('is-active', id === draftSheet.format);
    }
    const isLand = draftSheet.widthMm > draftSheet.heightMm;
    nsPortBtn.classList.toggle('is-active', !isLand);
    nsLandBtn.classList.toggle('is-active', isLand);
  }

  function syncNewSheetDraftUI(): void {
    syncNewSheetDraftButtons();
    nsWInput.value = String(Math.round(draftSheet.widthMm));
    nsHInput.value = String(Math.round(draftSheet.heightMm));
    nsMarginInput.value = String(Math.round(draftSheet.marginMm));
  }

  function setOpenMenu(next: MenuState): void {
    openMenu = next;
    const isMob = isMobileViewport();

    // Reset button states
    newSheetBtn.classList.toggle('is-active', next === 'new-sheet');
    newSheetBtn.setAttribute('aria-expanded', String(next === 'new-sheet'));
    examplesBtn.classList.toggle('is-active', next === 'examples');
    examplesBtn.setAttribute('aria-expanded', String(next === 'examples'));
    exportMenuBtn.classList.toggle('is-active', next === 'export');
    exportMenuBtn.setAttribute('aria-expanded', String(next === 'export'));
    mobileSheetPill.setAttribute('aria-expanded', String(next === 'mobile-examples'));
    mobileOverflowBtn.classList.toggle('is-active', next === 'mobile-overflow');
    mobileOverflowBtn.setAttribute('aria-expanded', String(next === 'mobile-overflow'));

    if (!isMob) {
      reparentDesktopControls();
      newSheetPopover.hidden = next !== 'new-sheet';
      examplesPopover.hidden = next !== 'examples';
      exportMenuEl.hidden = next !== 'export';
      if (next === 'new-sheet') {
        draftSheet = { ...spec.sheet };
        syncNewSheetDraftUI();
      }
      return;
    }

    // Mobile sheet modes
    newSheetPopover.hidden = true;
    examplesPopover.hidden = true;
    exportMenuEl.hidden = true;

    if (next === 'mobile-examples') {
      getActiveDirectBridge()?.setMobileSheetOpen(false);
      draftSheet = { ...spec.sheet };
      syncNewSheetDraftUI();
      globalSheetTitle.textContent = 'Foglio & Esempi';
      globalSheetBody.replaceChildren(newSheetContent, makeMenuSep(), examplesContent);
      globalBackdrop.hidden = false;
      globalSheet.hidden = false;
    } else if (next === 'mobile-overflow') {
      getActiveDirectBridge()?.setMobileSheetOpen(false);
      globalSheetTitle.textContent = 'Menu & Esporta';
      versionGroup.style.width = '100%';
      versionGroup.style.flexWrap = 'wrap';
      const vistaHeading = document.createElement('div');
      vistaHeading.className = 'comp-menu-heading';
      vistaHeading.textContent = 'Vista di lavoro';
      const quickHeading = document.createElement('div');
      quickHeading.className = 'comp-menu-heading';
      quickHeading.textContent = 'Azioni rapide';
      const provRow = document.createElement('div');
      provRow.style.display = 'flex';
      provRow.style.gap = '6px';
      provToggleBtn.style.flex = '1';
      provRow.appendChild(provToggleBtn);
      globalSheetBody.replaceChildren(
        vistaHeading,
        versionGroup,
        makeMenuSep(),
        quickHeading,
        provRow,
        mobileSeedBtn,
        mobileFitBtn,
        makeMenuSep(),
        exportActionsBlock,
      );
      globalBackdrop.hidden = false;
      globalSheet.hidden = false;
    } else {
      globalBackdrop.hidden = true;
      globalSheet.hidden = true;
      // Restore desktop slots neatly if needed later
      reparentDesktopControls();
    }
  }

  function makeMenuSep(): HTMLDivElement {
    const s = document.createElement('div');
    s.className = 'comp-menu-sep';
    return s;
  }

  // -------------------------------------------------------------------------
  // State, History & Status Sync
  // -------------------------------------------------------------------------

  function isBlankSheetNow(): boolean {
    return spec.zones.length === 0 && solved.elements.length === 0;
  }

  function sanitizeSelection(): void {
    const sel = selection;
    if (sel.kind === 'zone') {
      if (!spec.zones.some((z) => z.id === sel.zoneId)) selection = { kind: 'none' };
    } else if (sel.kind === 'instance') {
      if (!solved.elements.some((e) => e.instanceId === sel.instanceId)) selection = { kind: 'none' };
    }
  }

  function buildViewContext(): ComposerViewContext {
    return {
      spec,
      solved,
      selection,
      overlays: { ...overlays },
      highlight,
      activePresetKey,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      undoLabel: past.length > 0 ? past[past.length - 1].label : null,
      redoLabel: future.length > 0 ? future[future.length - 1].label : null,
      isDragging,
      activeTool,
      activeArchetypeId,
      activeDrawZoneShape,
      activeRibbonStyle,
      activeRibbonContinuity,
      isBlankSheet: isBlankSheetNow(),
    };
  }

  function syncHeaderStatus(): void {
    const isBlank = isBlankSheetNow();
    const fmt = formatShortLabel(spec.sheet.format, spec.sheet.widthMm, spec.sheet.heightMm);

    // Mobile pill label
    const presetShort = activePresetKey
      ? PRESET_MOBILE_PILL_LABELS[activePresetKey] ?? PRESET_SHORT_LABELS[activePresetKey] ?? 'Esempio'
      : isBlank
        ? 'Vuoto'
        : 'Scena';
    mobileSheetPillLabel.textContent = `${presetShort} · ${fmt}`;

    // Preset menu active highlight
    for (const [key, b] of presetBtns) {
      b.classList.toggle('is-active', key === activePresetKey);
    }
    toggleAttemptBtn.setAttribute(
      'aria-pressed',
      String(activePresetKey === ATTEMPT_VARIATION_ID),
    );

    // Active Tool / Mode status pill
    let statusMsg = '';
    let armed = false;
    let showCommit = false;
    let showCancel = false;

    if (activeTool === 'place-object') {
      const arch = getElementArchetype(activeArchetypeId);
      const customDef = (spec.customObjects ?? []).find((d) => d.id === activeArchetypeId);
      const name = customDef?.name ?? arch.shortLabel ?? arch.label;
      statusMsg = `Posiziona: ${name} · Tocca il foglio`;
      armed = true;
      showCancel = true;
    } else if (activeTool === 'draw-zone') {
      const shapeLbl =
        activeDrawZoneShape === 'line'
          ? 'Linea'
          : activeDrawZoneShape === 'band'
            ? 'Fascia'
            : activeDrawZoneShape === 'rect'
              ? 'Rettangolo'
              : activeDrawZoneShape === 'ellipse'
                ? 'Ellisse'
                : activeDrawZoneShape === 'arc-curve'
                  ? 'Arco'
                  : 'Ceppo';
      statusMsg = `Area (${shapeLbl}) · Trascina sul foglio`;
      armed = true;
      showCancel = true;
    } else if (activeTool === 'draw-ribbon') {
      statusMsg =
        pendingRibbonCount >= 2
          ? `Spina Nastro · ${pendingRibbonCount} punti`
          : pendingRibbonCount === 1
            ? 'Spina Nastro · 1 punto, aggiungi'
            : 'Spina Nastro · Tocca per punti';
      armed = true;
      showCommit = pendingRibbonCount >= 2;
      showCancel = true;
    } else if (activeTool === 'pan') {
      statusMsg = 'Mano · Trascina vista';
      showCancel = true;
    } else if (selection.kind === 'zone') {
      const selZoneId = selection.zoneId;
      const z = spec.zones.find((item) => item.id === selZoneId);
      statusMsg = z
        ? z.count === 0 && z.groundRibbon?.enabled
          ? `Nastro · ${z.label}`
          : `Area · ${z.label} (${z.count})`
        : `Seleziona · ${fmt}`;
    } else if (selection.kind === 'instance') {
      const selInstId = selection.instanceId;
      const el = solved.elements.find((e) => e.instanceId === selInstId);
      const arch = el ? getElementArchetype(el.archetypeId) : null;
      statusMsg = arch ? `Oggetto · ${arch.shortLabel}` : `Seleziona · ${fmt}`;
    } else {
      statusMsg = isBlank ? `Seleziona · Foglio vuoto ${fmt}` : `Seleziona · ${fmt}`;
    }

    activeStatusText.textContent = statusMsg;
    activeStatusPill.classList.toggle('is-armed', armed);
    statusCommitBtn.hidden = !showCommit;
    statusCommitBtn.textContent = pendingRibbonCount >= 2 ? `Fine (${pendingRibbonCount})` : 'Fine';
    statusCancelBtn.hidden = !showCancel;

    // Live conflict badge
    const tel = solved.telemetry;
    const rigidOverlaps = tel.rigidPairOverlaps;
    const budgetExceeded = tel.budgetExceededPairs;
    statusBadge.classList.toggle('is-ok', budgetExceeded === 0);
    statusBadge.classList.toggle('is-warn', false);
    statusBadge.classList.toggle('is-error', budgetExceeded > 0);
    statusBadge.setAttribute('aria-pressed', String(overlays.bounds));
    const isMob = isMobileViewport();
    if (budgetExceeded > 0) {
      statusBadgeText.textContent = isMob
        ? `${budgetExceeded} confl.`
        : `${budgetExceeded} ${budgetExceeded === 1 ? 'conflitto' : 'conflitti'}`;
    } else if (rigidOverlaps > 0) {
      statusBadgeText.textContent = isMob
        ? `${rigidOverlaps} ok`
        : `${rigidOverlaps} ${rigidOverlaps === 1 ? 'tocco ok' : 'tocchi ok'}`;
    } else {
      statusBadgeText.textContent = isMob ? '0 ok' : '0 conflitti';
    }
    statusBadge.title = `${tel.elementCount} elem. · ${budgetExceeded} conflitti · ${tel.solverMs.toFixed(1)} ms · Clic per Bounding Box`;
  }

  function syncUndoRedoButtons(): void {
    const canUndo = past.length > 0;
    const canRedo = future.length > 0;
    undoBtn.disabled = !canUndo;
    redoBtn.disabled = !canRedo;
    undoBtn.title = canUndo ? `Annulla: ${past[past.length - 1].label} (Ctrl+Z)` : 'Annulla (Ctrl+Z)';
    redoBtn.title = canRedo ? `Ripeti: ${future[future.length - 1].label} (Ctrl+Shift+Z)` : 'Ripeti (Ctrl+Shift+Z)';
  }

  function syncVersionTabs(): void {
    document.body.dataset.activeVersion = activeVersion;
    for (const [id, btn] of versionTabBtns) {
      const active = id === activeVersion;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function pushContext(): void {
    syncUndoRedoButtons();
    syncHeaderStatus();
    mountedVersion?.update(buildViewContext());
  }

  function pushHistoryEntry(entry: HistoryEntry): void {
    past.push(entry);
    while (past.length > MAX_HISTORY_STEPS) past.shift();
    future.length = 0;
  }

  function resetCoalescing(): void {
    lastCoalesceKey = null;
    lastCoalesceTime = 0;
  }

  function applySpecMutation(
    updater: (prev: ScenePopulationSpec) => ScenePopulationSpec,
    opts?: {
      historyLabel?: string;
      recordHistory?: boolean;
      coalesceKey?: string;
      nextPresetKey?: string | null;
    },
  ): void {
    const prevSpec = spec;
    const prevPresetKey = activePresetKey;
    const nextSpec = updater(prevSpec);
    if (nextSpec === prevSpec && opts?.nextPresetKey === undefined) return;

    const shouldRecord = opts?.recordHistory !== false && !dragSession;
    if (shouldRecord) {
      const now = performance.now();
      const cKey = opts?.coalesceKey ?? null;
      const canCoalesce =
        cKey !== null &&
        cKey === lastCoalesceKey &&
        now - lastCoalesceTime <= SLIDER_COALESCE_WINDOW_MS &&
        past.length > 0;
      if (!canCoalesce) {
        pushHistoryEntry({
          spec: cloneScenePopulationSpec(prevSpec),
          activePresetKey: prevPresetKey,
          label: opts?.historyLabel ?? 'Modifica',
        });
        lastCoalesceKey = cKey;
      }
      lastCoalesceTime = cKey !== null ? now : 0;
      if (cKey === null) lastCoalesceKey = null;
    }

    spec = nextSpec;
    if (opts?.nextPresetKey !== undefined) {
      activePresetKey = opts.nextPresetKey;
    }
    solved = solveScenePopulation(spec);
    sanitizeSelection();
    pushContext();
  }

  function beginDrag(label: string): void {
    resetCoalescing();
    dragSession = {
      preSpec: cloneScenePopulationSpec(spec),
      preSpecJson: JSON.stringify(spec),
      prePresetKey: activePresetKey,
      label: label || 'Trascinamento',
    };
    isDragging = true;
    pushContext();
  }

  function endDrag(): void {
    const session = dragSession;
    dragSession = null;
    isDragging = false;
    resetCoalescing();

    if (session) {
      const postJson = JSON.stringify(spec);
      if (postJson !== session.preSpecJson) {
        pushHistoryEntry({
          spec: session.preSpec,
          activePresetKey: session.prePresetKey,
          label: session.label,
        });
      }
    }
    pushContext();
  }

  function performUndo(): boolean {
    if (past.length === 0) return false;
    dragSession = null;
    isDragging = false;
    resetCoalescing();

    const prevEntry = past.pop()!;
    future.push({
      spec: cloneScenePopulationSpec(spec),
      activePresetKey,
      label: prevEntry.label,
    });
    while (future.length > MAX_HISTORY_STEPS) future.shift();

    spec = cloneScenePopulationSpec(prevEntry.spec);
    activePresetKey = prevEntry.activePresetKey;
    solved = solveScenePopulation(spec);
    sanitizeSelection();
    pushContext();
    return true;
  }

  function performRedo(): boolean {
    if (future.length === 0) return false;
    dragSession = null;
    isDragging = false;
    resetCoalescing();

    const nextEntry = future.pop()!;
    past.push({
      spec: cloneScenePopulationSpec(spec),
      activePresetKey,
      label: nextEntry.label,
    });
    while (past.length > MAX_HISTORY_STEPS) past.shift();

    spec = cloneScenePopulationSpec(nextEntry.spec);
    activePresetKey = nextEntry.activePresetKey;
    solved = solveScenePopulation(spec);
    sanitizeSelection();
    pushContext();
    return true;
  }

  function selectPreset(presetKey: string): void {
    const presetSpec = getPresetSpec(presetKey);
    if (!presetSpec) return;
    resetCoalescing();
    dragSession = null;
    isDragging = false;
    pushHistoryEntry({
      spec: cloneScenePopulationSpec(spec),
      activePresetKey,
      label: `Esempio: ${presetSpec.title}`,
    });
    activePresetKey = presetKey;
    activeTool = 'select';
    pendingRibbonCount = 0;
    spec = cloneScenePopulationSpec(presetSpec);
    selection = { kind: 'none' };
    solved = solveScenePopulation(spec);
    if (isMobileViewport()) {
      getActiveDirectBridge()?.setMobileSheetOpen(false);
    }
    pushContext();
    window.setTimeout(() => mountedVersion?.fitCanvas?.(), 20);
  }

  function createBlankSheet(sheetPatch?: Partial<SheetSpec>): void {
    resetCoalescing();
    dragSession = null;
    isDragging = false;
    pushHistoryEntry({
      spec: cloneScenePopulationSpec(spec),
      activePresetKey,
      label: 'Nuovo foglio vuoto',
    });
    activePresetKey = null;
    activeTool = 'select';
    pendingRibbonCount = 0;
    selection = { kind: 'none' };
    spec = createBlankSceneSpec(sheetPatch);
    solved = solveScenePopulation(spec);
    getActiveDirectBridge()?.resetStarterDismissed();
    if (isMobileViewport()) {
      getActiveDirectBridge()?.setMobileSheetOpen(false);
    }
    pushContext();
    window.setTimeout(() => mountedVersion?.fitCanvas?.(), 20);
  }

  function setTool(tool: ComposerToolId): void {
    if (activeTool === tool) return;
    if (activeTool === 'draw-ribbon' && tool !== 'draw-ribbon') {
      pendingRibbonCount = 0;
    }
    activeTool = tool;
    pushContext();
  }

  function rollSeed(): void {
    seedRollCounter += 1;
    const prevStr = String(spec.seed);
    const basePrefix = prevStr.replace(/-\d+$/, '').replace(/[^a-zA-Z0-9_-]/g, '');
    const prefix = basePrefix && basePrefix.length <= 12 && !/^\d+$/.test(basePrefix) ? basePrefix : 'seme';
    let candidate = `${prefix}-${Math.floor(100 + Math.random() * 8900)}`;
    if (candidate === prevStr) candidate = `${prefix}-${100 + ((seedRollCounter * 97) % 8900)}`;
    applySpecMutation((prev) => ({ ...prev, seed: candidate }), { historyLabel: 'Nuovo seme' });
  }

  function setSelection(next: ComposerSelection): void {
    if (selectionsEqual(selection, next)) return;
    selection = next;
    pushContext();
  }

  function updateOverlays(patch: Partial<ComposerOverlayFlags>): void {
    overlays = { ...overlays, ...patch };
    pushContext();
  }

  function setHighlight(next: CanvasHighlightLayer | null): void {
    highlight = next ? { ...next } : null;
    pushContext();
  }

  function toggleInstanceLock(instanceId: string): void {
    applySpecMutation(
      (prev) => {
        const cur = prev.manualOverrides[instanceId] ?? { instanceId };
        const nextLocked = !cur.locked;
        const nextOv: ElementManualOverride = {
          ...cur,
          instanceId,
          locked: nextLocked ? true : undefined,
        };
        const nextOverrides = { ...prev.manualOverrides };
        if (isOverrideEmpty(nextOv)) delete nextOverrides[instanceId];
        else nextOverrides[instanceId] = nextOv;
        return { ...prev, manualOverrides: nextOverrides };
      },
      { historyLabel: 'Blocca / sblocca oggetto' },
    );
  }

  function resetInstanceOverride(instanceId: string): void {
    if (!spec.manualOverrides[instanceId]) return;
    applySpecMutation(
      (prev) => {
        if (!prev.manualOverrides[instanceId]) return prev;
        const nextOverrides = { ...prev.manualOverrides };
        delete nextOverrides[instanceId];
        return { ...prev, manualOverrides: nextOverrides };
      },
      { historyLabel: 'Ripristina oggetto' },
    );
  }

  function resolveOwnerNormControlPoints(ownerKind: 'zone' | 'instance', ownerId: string): Vec2[] {
    if (ownerKind === 'zone') {
      const z = spec.zones.find((item) => item.id === ownerId);
      if (z?.groundRibbon?.spineControlPoints && z.groundRibbon.spineControlPoints.length >= 2) {
        return z.groundRibbon.spineControlPoints.map((p) => ({ ...p }));
      }
      const sz = solved.zones.find((item) => item.zoneId === ownerId);
      if (sz?.ribbonSpine?.controlPointsMm && sz.ribbonSpine.controlPointsMm.length >= 2) {
        return sz.ribbonSpine.controlPointsMm.map((p) => {
          const n = worldMmToZoneNorm(p, spec.sheet);
          return { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) };
        });
      }
    } else {
      const ov = spec.manualOverrides[ownerId];
      if (ov?.spineControlPoints && ov.spineControlPoints.length >= 2) {
        return ov.spineControlPoints.map((p) => ({ ...p }));
      }
      const el = solved.elements.find((e) => e.instanceId === ownerId);
      if (el?.ribbonSpine?.controlPointsMm && el.ribbonSpine.controlPointsMm.length >= 2) {
        return el.ribbonSpine.controlPointsMm.map((p) => {
          const n = worldMmToZoneNorm(p, spec.sheet);
          return { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) };
        });
      }
    }
    return [
      { x: 0.16, y: 0.5 },
      { x: 0.5, y: 0.54 },
      { x: 0.84, y: 0.5 },
    ];
  }

  function writeSpineControlPoints(
    prev: ScenePopulationSpec,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
    pts: Vec2[],
  ): ScenePopulationSpec {
    if (ownerKind === 'zone') {
      return {
        ...prev,
        zones: prev.zones.map((z) => {
          if (z.id !== ownerId) return z;
          const isPureRibbon = z.count === 0;
          const cur = z.groundRibbon ?? {
            enabled: true,
            style: activeRibbonStyle,
            amplitudeMm: 12,
            density: 1.0,
          };
          return {
            ...z,
            origin: isPureRibbon ? { ...pts[0] } : z.origin,
            end: isPureRibbon ? { ...pts[pts.length - 1] } : z.end,
            groundRibbon: {
              ...cur,
              enabled: true,
              spineControlPoints: pts,
              showSpineGuide: true,
            },
          };
        }),
      };
    }
    const curOv = prev.manualOverrides[ownerId] ?? { instanceId: ownerId };
    return {
      ...prev,
      manualOverrides: {
        ...prev.manualOverrides,
        [ownerId]: {
          ...curOv,
          spineControlPoints: pts,
          showSpineGuide: true,
        },
      },
    };
  }

  // -------------------------------------------------------------------------
  // Export, Clipboard & Provenance X-Ray
  // -------------------------------------------------------------------------
  function exportSvg(): void {
    // The margins are a guide of the screen: the file is always the clean drawing
    // (lista unica 55 / E14, B4). The file takes the name of the sheet (57 / W31).
    const svgString = renderCompositionSvg(solved, {
      monochromeBlack: spec.monochromeBlack,
      includeBackground: true,
      includeMargins: false,
    });
    const filename = workFileNames(spec.title || spec.id || 'composizione').svg;
    downloadTextFile(filename, svgString, 'image/svg+xml;charset=utf-8');
    setOpenMenu(null);
  }

  let copyFeedbackTimer: number | null = null;
  function copyJson(): void {
    const payload = {
      spec: cloneScenePopulationSpec(spec),
      telemetry: solved.telemetry,
    };
    setOpenMenu(null);
    void copyTextToClipboard(JSON.stringify(payload, null, 2)).then((ok) => {
      exportMenuBtn.textContent = ok ? 'Copiato ✓' : 'Errore copia';
      if (copyFeedbackTimer !== null) window.clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = window.setTimeout(() => {
        exportMenuBtn.textContent = 'Esporta ▾';
      }, 1800);
    });
  }

  function setProvFilter(filter: string): void {
    provFilter = filter;
    document.body.dataset.provFilter = filter;
    for (const [code, btn] of provChipBtns) {
      const active = code === filter;
      btn.setAttribute('aria-pressed', String(active));
      btn.style.borderColor = active ? 'var(--comp-ink)' : '';
      btn.style.background = active ? 'var(--comp-surface)' : '';
      btn.style.fontWeight = active ? '700' : '500';
    }
  }

  function setProvenanceView(on: boolean, filter?: string): void {
    provenanceView = Boolean(on);
    document.body.dataset.provenanceView = provenanceView ? 'on' : 'off';
    provToggleBtn.classList.toggle('is-active', provenanceView);
    provToggleBtn.setAttribute('aria-pressed', String(provenanceView));
    if (provenanceView && isMobileViewport()) {
      getActiveDirectBridge()?.setMobileSheetOpen(false);
    }
    if (filter !== undefined) setProvFilter(filter);
    else if (!provenanceView) {
      setProvFilter('all');
      provReasonEl.textContent = defaultProvReason;
    }
  }

  function updateProvReadoutFromTarget(target: EventTarget | null): void {
    if (!provenanceView) return;
    const el = target instanceof Element ? target.closest('[data-prov]') : null;
    if (!el) return;
    const rawCode = el.getAttribute('data-prov') ?? '';
    const pSpec = PROVENANCE_SPECTRUM.find((s) => s.badge === rawCode || s.id === rawCode);
    const badge = pSpec?.badge ?? rawCode;
    const label = pSpec ? `${pSpec.badge} · ${pSpec.label}` : rawCode;
    const why =
      el.getAttribute('data-prov-why') ||
      el.getAttribute('data-prov-reason') ||
      DEFAULT_PROV_RATIONALES[badge] ||
      pSpec?.description ||
      '';
    provReasonEl.textContent = why ? `[${label}] ${why}` : `[${label}]`;
  }

  // -------------------------------------------------------------------------
  // Shared Callbacks Contract & Version Mounting
  // -------------------------------------------------------------------------
  setDirectShellHooks({
    onPendingRibbonChange(count) {
      pendingRibbonCount = count;
      syncHeaderStatus();
    },
    onOpenExamples() {
      setOpenMenu(isMobileViewport() ? 'mobile-examples' : 'examples');
    },
  });

  const callbacks: ComposerViewCallbacks = {
    onSpecChange(updater, opts) {
      applySpecMutation(updater, opts);
    },
    onBeginDrag(label) {
      beginDrag(label);
    },
    onEndDrag() {
      endDrag();
    },
    onSelect(next) {
      setSelection(next);
    },
    onSelectPreset(presetKey) {
      selectPreset(presetKey);
    },
    onRollSeed() {
      rollSeed();
    },
    onUpdateOverlays(patch) {
      updateOverlays(patch);
    },
    onSetHighlight(next) {
      setHighlight(next);
    },
    onSwitchVersion(version, hint) {
      switchVersion(version, hint);
    },
    onResetInstanceOverride(instanceId) {
      resetInstanceOverride(instanceId);
    },
    onToggleInstanceLock(instanceId) {
      toggleInstanceLock(instanceId);
    },
    onUndo() {
      performUndo();
    },
    onRedo() {
      performRedo();
    },
    onExportSvg() {
      exportSvg();
    },
    onCopyJson() {
      copyJson();
    },
    onSetTool(tool) {
      setTool(tool);
    },
    onSetActiveArchetype(archetypeId) {
      activeArchetypeId = archetypeId;
      pushContext();
    },
    onSetDrawZoneShape(shape) {
      activeDrawZoneShape = shape;
      pushContext();
    },
    onSetRibbonDrawOptions(opts) {
      if (opts.style) activeRibbonStyle = opts.style;
      if (opts.continuity) activeRibbonContinuity = opts.continuity;
      pushContext();
    },
    onNewBlankSheet(sheet) {
      createBlankSheet(sheet);
    },
    onPlaceSingleObject(archetypeId, anchorNorm, headNorm) {
      const result = addSingleObjectToSpec(spec, archetypeId, anchorNorm, headNorm);
      applySpecMutation(() => result.spec, {
        historyLabel: 'Posiziona oggetto',
        nextPresetKey: activePresetKey,
      });
      activeTool = 'select';
      selection = { kind: 'instance', instanceId: result.instanceId };
      pushContext();
      getActiveDirectBridge()?.openInspectorTab('properties', false);
    },
    onDrawZoneComplete(shape, startNorm, endNorm) {
      const zone = buildDrawnZone(spec, shape, startNorm, endNorm, activeArchetypeId);
      applySpecMutation(
        (prev) => ({ ...prev, zones: [...prev.zones, zone] }),
        { historyLabel: 'Disegna area' },
      );
      activeTool = 'select';
      selection = { kind: 'zone', zoneId: zone.id };
      pushContext();
      getActiveDirectBridge()?.openInspectorTab('properties', false);
    },
    onCreateRibbon(controlPointsNorm, opts) {
      const existingIds = new Set(spec.zones.map((z) => z.id));
      let idx = 1;
      while (existingIds.has(`ribbon-${idx}`)) idx += 1;
      const zone = createRibbonZoneSpec(controlPointsNorm, {
        id: `ribbon-${idx}`,
        label: `Nastro ${idx}`,
        ribbonFoldStyle: opts?.style ?? activeRibbonStyle,
        spineContinuity: opts?.continuity ?? activeRibbonContinuity,
        amplitudeMm: 12,
        density: 1.0,
        showSpineGuide: true,
      });
      pendingRibbonCount = 0;
      applySpecMutation(
        (prev) => ({ ...prev, zones: [...prev.zones, zone] }),
        { historyLabel: 'Crea spina nastro' },
      );
      activeTool = 'select';
      selection = { kind: 'zone', zoneId: zone.id };
      pushContext();
      getActiveDirectBridge()?.openInspectorTab('properties', false);
    },
    onUpdateRibbonSpinePoint(ownerKind, ownerId, pointIndex, normPos, phase) {
      if (phase === 'move' && !dragSession) {
        beginDrag('Piega spina nastro');
      }
      const pts = resolveOwnerNormControlPoints(ownerKind, ownerId);
      if (pointIndex >= 0 && pointIndex < pts.length) {
        pts[pointIndex] = { x: clamp(normPos.x, 0, 1), y: clamp(normPos.y, 0, 1) };
        applySpecMutation(
          (prev) => writeSpineControlPoints(prev, ownerKind, ownerId, pts),
          { recordHistory: false },
        );
      }
      if (phase === 'commit') {
        endDrag();
      }
    },
    onInsertRibbonSpinePoint(ownerKind, ownerId, insertAfterIndex, normPos) {
      const pts = resolveOwnerNormControlPoints(ownerKind, ownerId);
      const insertAt = clamp(insertAfterIndex + 1, 1, pts.length);
      pts.splice(insertAt, 0, { x: clamp(normPos.x, 0, 1), y: clamp(normPos.y, 0, 1) });
      applySpecMutation(
        (prev) => writeSpineControlPoints(prev, ownerKind, ownerId, pts),
        { historyLabel: 'Inserisci punto spina' },
      );
      selection =
        ownerKind === 'zone'
          ? { kind: 'zone', zoneId: ownerId, spinePointIndex: insertAt }
          : { kind: 'instance', instanceId: ownerId, spinePointIndex: insertAt };
      pushContext();
    },
    onUpsertCustomObject(def: CustomObjectDefinition) {
      const next = addCustomObjectToSpec(spec, def);
      syncCustomArchetypes(next.customObjects ?? []);
      activeArchetypeId = def.id;
      applySpecMutation(() => next, { historyLabel: `Oggetto: ${def.name}` });
    },
    onDeleteCustomObject(defId: string) {
      const next = removeCustomObjectFromSpec(spec, defId);
      syncCustomArchetypes(next.customObjects ?? []);
      if (activeArchetypeId === defId) activeArchetypeId = 'rosetta-stelo';
      applySpecMutation(() => next, { historyLabel: 'Elimina oggetto personalizzato' });
    },
    onDeleteZone(zoneId: string) {
      const next = removeZoneFromSpec(spec, zoneId);
      applySpecMutation(() => next, { historyLabel: 'Elimina livello' });
      if (selection.kind === 'zone' && selection.zoneId === zoneId) {
        selection = { kind: 'none' };
      } else if (selection.kind === 'instance' && selection.instanceId.startsWith(`${zoneId}:`)) {
        selection = { kind: 'none' };
      }
      pushContext();
    },
  };

  function mountActiveVersion(hint?: ComposerFocusHint): void {
    const initialCtx = buildViewContext();
    switch (activeVersion) {
      case 'direct':
        mountedVersion = mountDirectVersion(mainEl, initialCtx, callbacks);
        break;
      case 'rules':
        mountedVersion = mountRulesVersion(mainEl, initialCtx, callbacks);
        break;
      case 'flow':
        mountedVersion = mountFlowVersion(mainEl, initialCtx, callbacks);
        break;
      case 'compare':
        mountedVersion = mountCompareVersion(mainEl, initialCtx, callbacks);
        break;
    }
    if (hint) mountedVersion.focusTarget?.(hint);
  }

  function switchVersion(version: ComposerVersionId, hint?: ComposerFocusHint): void {
    setOpenMenu(null);
    if (version === activeVersion && mountedVersion) {
      if (hint) mountedVersion.focusTarget?.(hint);
      return;
    }
    if (dragSession) {
      dragSession = null;
      isDragging = false;
    }
    resetCoalescing();
    mountedVersion?.destroy();
    mountedVersion = null;
    mainEl.replaceChildren();
    highlight = null;
    activeVersion = version;
    syncVersionTabs();
    syncHeaderStatus();
    mountActiveVersion(hint);
  }

  // -------------------------------------------------------------------------
  // Header Click Listeners & Keyboard Shortcuts
  // -------------------------------------------------------------------------
  newSheetBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenMenu(openMenu === 'new-sheet' ? null : 'new-sheet');
  });
  examplesBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenMenu(openMenu === 'examples' ? null : 'examples');
  });
  exportMenuBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenMenu(openMenu === 'export' ? null : 'export');
  });
  mobileSheetPill.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenMenu(openMenu === 'mobile-examples' ? null : 'mobile-examples');
  });
  mobileOverflowBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setOpenMenu(openMenu === 'mobile-overflow' ? null : 'mobile-overflow');
  });

  document.addEventListener('pointerdown', (ev) => {
    if (!openMenu || openMenu === 'mobile-examples' || openMenu === 'mobile-overflow') return;
    const t = ev.target as Node | null;
    if (
      !t ||
      (!newSheetWrap.contains(t) && !examplesWrap.contains(t) && !exportWrap.contains(t))
    ) {
      setOpenMenu(null);
    }
  });

  window.addEventListener('resize', () => {
    if (!isMobileViewport() && (openMenu === 'mobile-examples' || openMenu === 'mobile-overflow')) {
      setOpenMenu(null);
    } else if (isMobileViewport() && (openMenu === 'new-sheet' || openMenu === 'examples' || openMenu === 'export')) {
      setOpenMenu(null);
    }
    syncHeaderStatus();
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (openMenu) {
        ev.preventDefault();
        setOpenMenu(null);
        return;
      }
      if (activeTool === 'draw-ribbon') {
        getActiveDirectBridge()?.cancelPendingRibbon();
        setTool('select');
        return;
      }
      if (activeTool !== 'select') {
        setTool('select');
        return;
      }
    }

    if (isEditableKeyboardTarget(ev.target)) return;

    // Undo / Redo
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey) {
      const k = ev.key.toLowerCase();
      if (k === 'z' && !ev.shiftKey) {
        if (past.length > 0) {
          ev.preventDefault();
          performUndo();
        }
      } else if ((k === 'z' && ev.shiftKey) || k === 'y') {
        if (future.length > 0) {
          ev.preventDefault();
          performRedo();
        }
      }
      return;
    }

    // Single-key Illustrator shortcuts (Studio mode only)
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && activeVersion === 'direct') {
      const k = ev.key.toLowerCase();
      if (k === 'v') {
        ev.preventDefault();
        setTool('select');
      } else if (k === 'o') {
        ev.preventDefault();
        getActiveDirectBridge()?.openInspectorTab('objects', false);
        setTool('place-object');
      } else if (k === 'a') {
        ev.preventDefault();
        setTool('draw-zone');
      } else if (k === 'r') {
        ev.preventDefault();
        setTool('draw-ribbon');
      } else if (k === 'h') {
        ev.preventDefault();
        setTool('pan');
      } else if (k === 'f') {
        ev.preventDefault();
        getActiveDirectBridge()?.toggleOverlaysPopover();
      }
    }
  });

  appRoot.addEventListener('pointerover', (ev) => updateProvReadoutFromTarget(ev.target));
  appRoot.addEventListener('pointerdown', (ev) => updateProvReadoutFromTarget(ev.target));
  appRoot.addEventListener('focusin', (ev) => updateProvReadoutFromTarget(ev.target));

  // -------------------------------------------------------------------------
  // Initial Mount & QA Hook (`window.__COMPOSER_LAB__`)
  // -------------------------------------------------------------------------
  setProvFilter('all');
  syncVersionTabs();
  syncUndoRedoButtons();
  syncHeaderStatus();
  mountActiveVersion();

  window.__COMPOSER_LAB__ = {
    setVersion(v: ComposerVersionId, hint?: ComposerFocusHint): void {
      if (!isValidVersionId(v)) return;
      switchVersion(v, hint);
    },
    setTool(tool: ComposerToolId): void {
      if (!isValidToolId(tool)) return;
      setTool(tool);
    },
    createBlank(sheet?: Partial<SheetSpec>): void {
      createBlankSheet(sheet);
    },
    commitRibbon(): boolean {
      return getActiveDirectBridge()?.commitPendingRibbon() ?? false;
    },
    getCamera(): { zoom: number; panX: number; panY: number } | null {
      return getActiveDirectBridge()?.getCamera() ?? null;
    },
    selectPreset(key: string): void {
      selectPreset(key);
    },
    rollSeed(): void {
      rollSeed();
    },
    setOverlays(patch: Partial<ComposerOverlayFlags>): void {
      updateOverlays(patch);
    },
    setProvenanceView(on: boolean, filter?: string): void {
      setProvenanceView(on, filter);
    },
    select(sel: ComposerSelection): void {
      setSelection(sel);
    },
    undo(): boolean {
      return performUndo();
    },
    redo(): boolean {
      return performRedo();
    },
    getState(): ComposerLabQaState {
      return {
        activeVersion,
        activePresetKey,
        activeTool,
        customObjectCount: (spec.customObjects ?? []).length,
        isBlankSheet: isBlankSheetNow(),
        spec: cloneScenePopulationSpec(spec),
        telemetry: solved.telemetry,
        elementCount: solved.elements.length,
        zoneCount: solved.zones.length,
        selection: { ...selection },
        overlays: { ...overlays },
        provenanceView,
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        elements: solved.elements.map((e) => ({
          id: e.instanceId,
          archetypeId: e.archetypeId,
          anchorPos: { ...e.anchorPos },
          finalHeadPos: { ...e.finalHeadPos },
          restHeadPos: { ...e.restHeadPos },
          locked: e.locked,
          hasManualOverride: e.hasManualOverride,
          scale: e.scale,
          aspectRatio: e.aspectRatio,
        })),
      };
    },
  };
}

// Boot on `#composer-app`
const mountNode = document.getElementById('composer-app');
if (mountNode) {
  mountCompositoreApp(mountNode);
}
