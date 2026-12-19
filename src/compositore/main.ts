/**
 * hand · Compositore — Unified App Shell (`src/compositore/main.ts`)
 *
 * Mounts into `#composer-app` (`compositore.html`) and owns:
 * - Single Sticky Top Bar (<= 48px, 5 calm items):
 *   1. Brand `H` + `Compositore` (`Popolazione generica`)
 *   2. Shared switcher `[Tavolo Diretto | Regole & Campi | Grafo Flusso | Confronta 3]`
 *   3. `[↩ | ↪]` shared Undo/Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl+Y`)
 *   4. `Origine` (Rule 4 Provenance X-Ray, OFF by default, 0px layout shift)
 *   5. `Esporta ▾` popover (SVG mm, Copia JSON, Hub, Spine Lab, Tratto Studio)
 * - One shared live state (`spec`, `solved`, `selection`, `overlays`, `highlight`)
 * - Coalesced history stack (max 60 steps; drag snapshot + 350ms slider coalescing)
 * - Clean version switching preserving `spec`, `solved`, `selection`, `overlays`, history
 * - `window.__COMPOSER_LAB__` QA & usability testing hook
 */

import './compositore.css';

import { PROVENANCE_SPECTRUM } from '../studio/provenance';
import {
  SCENE_POPULATION_PRESETS,
  cloneScenePopulationSpec,
  solveScenePopulation,
  type ElementManualOverride,
  type ScenePopulationSpec,
  type SolvedScenePopulation,
} from '../core/scenePopulation';
import { renderCompositionSvg } from './canvasView';
import { mountDirectVersion } from './vDirect';
import { mountRulesVersion } from './vRules';
import { mountFlowVersion } from './vFlow';
import { mountCompareVersion } from './vCompare';
import {
  DEFAULT_COMPOSER_OVERLAYS,
  type CanvasHighlightLayer,
  type ComposerFocusHint,
  type ComposerOverlayFlags,
  type ComposerSelection,
  type ComposerVersionHandle,
  type ComposerVersionId,
  type ComposerViewCallbacks,
  type ComposerViewContext,
} from './types';

// ---------------------------------------------------------------------------
// Constants & Types
// ---------------------------------------------------------------------------

const INITIAL_PRESET_KEY = 'tre-specie-terreno';
const PRESETS_BY_KEY: Record<string, ScenePopulationSpec> = SCENE_POPULATION_PRESETS;
const MAX_HISTORY_STEPS = 60;
const SLIDER_COALESCE_WINDOW_MS = 350;

interface VersionTabDef {
  id: ComposerVersionId;
  label: string;
  title: string;
}

const VERSION_TABS: readonly VersionTabDef[] = [
  {
    id: 'direct',
    label: 'Tavolo Diretto',
    title: 'Versione A — Foglio pieno (>= 85%) con manipolazione diretta di zone e corpi rigidi',
  },
  {
    id: 'rules',
    label: 'Regole & Campi',
    title: 'Versione B — Pila ordinata di 5 regole parametriche ed editor grafico 1D Rule-3',
  },
  {
    id: 'flow',
    label: 'Grafo Flusso',
    title: 'Versione C — Pipeline a 7 nodi causa→effetto con spotlight sul foglio',
  },
  {
    id: 'compare',
    label: 'Confronta 3',
    title: 'Confronta le 3 versioni UI fianco a fianco sulla stessa composizione',
  },
];

const DEFAULT_PROV_RATIONALES: Record<string, string> = {
  U1: 'Richiesto da Gio: cronologia Annulla/Ripeti, aree di partenza, rigidezza corpo/connettore e budget sovrapposizioni Bounding Box.',
  U2: 'Ispirato alle 6 tavole disegnate da Gio (#95), alla grammatica modulare a socket e al terreno continuo.',
  A1: 'Ricerca SOTA: campi spaziali 1D Rule-3 (step/C0/C1/C2) e leggi di distribuzione (Poisson, Catena).',
  A2: 'Motore matematico: connettori elastici G1/G2, rilassamento collisioni iterativo e telemetria live.',
  A3: 'Funzionalità bonus: esportazione SVG millimetrica e viste comparative affiancate.',
  H1: 'Ipotesi parametrica iniziale da calibrare nell’uso reale sul tavolo compositivo.',
  D1: 'Decisione aperta per Gio: versione iniziale (A/B/C), trigger risolutore live vs manuale e regola stelo sopra testa altrui.',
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

export interface ComposerLabQaState {
  activeVersion: ComposerVersionId;
  activePresetKey: string | null;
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

function getPresetSpec(key: string): ScenePopulationSpec | null {
  return Object.prototype.hasOwnProperty.call(PRESETS_BY_KEY, key) ? PRESETS_BY_KEY[key] : null;
}

function isValidVersionId(value: string | null): value is ComposerVersionId {
  return value === 'direct' || value === 'rules' || value === 'flow' || value === 'compare';
}

function selectionsEqual(a: ComposerSelection, b: ComposerSelection): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'none') return true;
  if (a.kind === 'zone' && b.kind === 'zone') return a.zoneId === b.zoneId;
  if (a.kind === 'instance' && b.kind === 'instance') {
    return a.instanceId === b.instanceId && a.partId === b.partId;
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
    ov.connectorRigidity === undefined
  );
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return true;
  if (target.tagName === 'INPUT') {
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

// ---------------------------------------------------------------------------
// Main Application Mount
// ---------------------------------------------------------------------------

function mountCompositoreApp(mountEl: HTMLElement): void {
  // Optional URL query override (?v=direct|rules|flow|compare), strictly defaulting to 'direct'
  const queryVersion = new URLSearchParams(window.location.search).get('v');
  let activeVersion: ComposerVersionId = isValidVersionId(queryVersion) ? queryVersion : 'direct';

  const initialPreset =
    getPresetSpec(INITIAL_PRESET_KEY) ?? Object.values(PRESETS_BY_KEY)[0];
  let activePresetKey: string | null = initialPreset?.id ?? null;
  let spec: ScenePopulationSpec = cloneScenePopulationSpec(initialPreset);
  let solved: SolvedScenePopulation = solveScenePopulation(spec);
  let selection: ComposerSelection = { kind: 'none' };
  let overlays: ComposerOverlayFlags = { ...DEFAULT_COMPOSER_OVERLAYS };
  let highlight: CanvasHighlightLayer | null = null;
  let provenanceView = false;
  let provFilter = 'all';
  let isDragging = false;
  let exportMenuOpen = false;
  let seedRollCounter = 0;

  // Coalesced Undo / Redo state (max 60 steps)
  const past: HistoryEntry[] = [];
  const future: HistoryEntry[] = [];
  let dragSession: DragSession | null = null;
  let lastCoalesceKey: string | null = null;
  let lastCoalesceTime = 0;

  let mountedVersion: ComposerVersionHandle | null = null;

  // Rule 4: Provenance X-Ray strictly OFF by default
  document.body.dataset.provenanceView = 'off';
  document.body.dataset.provFilter = 'all';

  // Lock desktop viewport so canvas claims full height (>= 85% in Direct)
  mountEl.classList.add('is-locked-viewport');

  // -------------------------------------------------------------------------
  // Persistent App Shell DOM
  // -------------------------------------------------------------------------
  const appRoot = document.createElement('div');
  appRoot.className = 'comp-app is-locked-viewport';

  // --- Single Sticky Top Bar (<= 48px, 5 calm items) ---
  const header = document.createElement('header');
  header.className = 'comp-header';

  // 1. Brand H + Compositore (Popolazione generica)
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
  brandTitle.textContent = 'Compositore';

  const brandSub = document.createElement('span');
  brandSub.className = 'comp-brand-sub';
  brandSub.textContent = 'Popolazione generica';

  brandText.append(brandTitle, brandSub);
  brand.append(brandMark, brandText);

  // Header actions container (items 2..5)
  const actions = document.createElement('div');
  actions.className = 'comp-actions';

  // 2. Shared segmented switcher: [Tavolo Diretto | Regole & Campi | Grafo Flusso | Confronta 3]
  const versionGroup = document.createElement('div');
  versionGroup.className = 'comp-seg-group';
  versionGroup.setAttribute('role', 'group');
  versionGroup.setAttribute('aria-label', 'Versione interfaccia Compositore');
  versionGroup.dataset.prov = 'D1';
  versionGroup.dataset.provInline = 'true';
  versionGroup.dataset.provWhy =
    'Decisione aperta per Gio: 3 paradigmi UI paralleli sulla stessa scena (Tavolo Diretto, Regole & Campi, Grafo Flusso) + Confronta 3.';

  const versionTabBtns = new Map<ComposerVersionId, HTMLButtonElement>();
  for (const tab of VERSION_TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-seg-btn';
    btn.dataset.testid = `version-tab-${tab.id}`;
    btn.textContent = tab.label;
    btn.title = tab.title;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => switchVersion(tab.id));
    versionTabBtns.set(tab.id, btn);
    versionGroup.appendChild(btn);
  }

  // 3. [↩ | ↪] Undo / Redo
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
  undoBtn.dataset.provWhy =
    'Richiesto da Gio: cronologia condivisa Annulla (Ctrl/Cmd+Z) fino a 60 passi tra tutte le viste, con coalescenza su trascinamenti e cursori.';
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
  redoBtn.dataset.provWhy =
    'Richiesto da Gio: Ripeti (Ctrl/Cmd+Shift+Z o Ctrl+Y) sincronizzato tra Tavolo Diretto, Regole & Campi e Grafo Flusso.';
  redoBtn.textContent = '↪';
  redoBtn.title = 'Ripeti (Ctrl+Shift+Z)';
  redoBtn.setAttribute('aria-label', 'Ripeti (Ctrl+Shift+Z)');
  redoBtn.disabled = true;
  redoBtn.addEventListener('click', () => performRedo());

  historyGroup.append(undoBtn, redoBtn);

  // 4. Origine (Provenance X-Ray toggle — Rule 4 OFF by default)
  const provToggleBtn = document.createElement('button');
  provToggleBtn.type = 'button';
  provToggleBtn.className = 'comp-btn';
  provToggleBtn.dataset.testid = 'toggle-provenance-xray';
  provToggleBtn.textContent = 'Origine';
  provToggleBtn.title = 'Mostra o nasconde la mappa Origine a 7 colori (X-Ray)';
  provToggleBtn.setAttribute('aria-pressed', 'false');
  provToggleBtn.addEventListener('click', () => setProvenanceView(!provenanceView));

  // 5. Esporta ▾ popover
  const exportWrap = document.createElement('div');
  exportWrap.className = 'comp-popover-wrap';

  const exportMenuBtn = document.createElement('button');
  exportMenuBtn.type = 'button';
  exportMenuBtn.className = 'comp-btn';
  exportMenuBtn.dataset.testid = 'btn-export-menu';
  exportMenuBtn.textContent = 'Esporta ▾';
  exportMenuBtn.title = 'Esporta SVG (mm), copia JSON o naviga agli altri laboratori';
  exportMenuBtn.setAttribute('aria-haspopup', 'menu');
  exportMenuBtn.setAttribute('aria-expanded', 'false');

  const exportMenuEl = document.createElement('div');
  exportMenuEl.className = 'comp-menu';
  exportMenuEl.setAttribute('role', 'menu');
  exportMenuEl.setAttribute('aria-label', 'Esporta e navigazione');
  exportMenuEl.hidden = true;

  const exportSvgBtn = document.createElement('button');
  exportSvgBtn.type = 'button';
  exportSvgBtn.className = 'comp-menu-item';
  exportSvgBtn.dataset.testid = 'btn-export-svg';
  exportSvgBtn.setAttribute('role', 'menuitem');
  exportSvgBtn.dataset.prov = 'A3';
  exportSvgBtn.dataset.provInline = 'true';
  exportSvgBtn.dataset.provWhy =
    'Esportazione vettoriale SVG pulita in millimetri reali pronta per plotter e Illustrator.';
  const exportSvgLabel = document.createElement('span');
  exportSvgLabel.textContent = 'Esporta SVG (mm)';
  const exportSvgMeta = document.createElement('span');
  exportSvgMeta.className = 'spine-menu-item-meta';
  exportSvgMeta.textContent = '.svg';
  exportSvgBtn.append(exportSvgLabel, exportSvgMeta);

  const copyJsonBtn = document.createElement('button');
  copyJsonBtn.type = 'button';
  copyJsonBtn.className = 'comp-menu-item';
  copyJsonBtn.dataset.testid = 'btn-copy-json';
  copyJsonBtn.setAttribute('role', 'menuitem');
  const copyJsonLabel = document.createElement('span');
  copyJsonLabel.textContent = 'Copia JSON';
  const copyJsonMeta = document.createElement('span');
  copyJsonMeta.className = 'spine-menu-item-meta';
  copyJsonMeta.textContent = '{ }';
  copyJsonBtn.append(copyJsonLabel, copyJsonMeta);

  const exportSep = document.createElement('div');
  exportSep.className = 'comp-menu-sep';
  exportSep.setAttribute('role', 'separator');

  const makeNavItem = (label: string, href: string): HTMLAnchorElement => {
    const a = document.createElement('a');
    a.className = 'comp-menu-item';
    a.setAttribute('role', 'menuitem');
    a.href = href;
    const textSpan = document.createElement('span');
    textSpan.textContent = label;
    const arrowSpan = document.createElement('span');
    arrowSpan.className = 'spine-menu-item-meta';
    arrowSpan.textContent = '↗';
    a.append(textSpan, arrowSpan);
    a.addEventListener('click', () => setExportMenuOpen(false));
    return a;
  };

  const hubLink = makeNavItem('Hub', './index.html');
  const spineLabLink = makeNavItem('Spine Lab', './spine_lab.html');
  const trattoStudioLink = makeNavItem('Tratto Studio', './tratto_lab.html');

  exportMenuEl.append(
    exportSvgBtn,
    copyJsonBtn,
    exportSep,
    hubLink,
    spineLabLink,
    trattoStudioLink,
  );
  exportWrap.append(exportMenuBtn, exportMenuEl);

  actions.append(versionGroup, historyGroup, provToggleBtn, exportWrap);
  header.append(brand, actions);

  // --- Rule 4 Provenance X-Ray Bar (fixed bottom overlay => 0px layout shift!) ---
  const provBar = document.createElement('div');
  provBar.className = 'spine-prov-bar';
  provBar.dataset.testid = 'provenance-bar';
  provBar.setAttribute('aria-live', 'polite');
  // Fixed bottom docking ensures toggling Origine causes strictly 0px shift on top bar & canvas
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

  const provChipsWrap = document.createElement('div');
  provChipsWrap.className = 'spine-prov-chips';
  provChipsWrap.setAttribute('role', 'group');
  provChipsWrap.setAttribute('aria-label', 'Filtra categorie Origine');

  const provChipBtns = new Map<string, HTMLButtonElement>();

  const allChipBtn = document.createElement('button');
  allChipBtn.type = 'button';
  allChipBtn.className = 'spine-prov-chip';
  allChipBtn.textContent = 'Tutti (7)';
  allChipBtn.dataset.filter = 'all';
  allChipBtn.setAttribute('aria-pressed', 'true');
  allChipBtn.addEventListener('click', () => setProvFilter('all'));
  provChipBtns.set('all', allChipBtn);
  provChipsWrap.appendChild(allChipBtn);

  for (const pSpec of PROVENANCE_SPECTRUM) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'spine-prov-chip';
    chip.dataset.filter = pSpec.badge;
    chip.dataset.testid = `prov-chip-${pSpec.badge}`;
    chip.title = pSpec.description;
    chip.setAttribute('aria-pressed', 'false');

    const codeSpan = document.createElement('span');
    codeSpan.className = 'spine-prov-chip-code';
    codeSpan.style.background = pSpec.color;
    codeSpan.textContent = pSpec.badge;

    const lblSpan = document.createElement('span');
    lblSpan.textContent = pSpec.label;

    chip.append(codeSpan, lblSpan);
    chip.addEventListener('click', () => {
      setProvFilter(provFilter === pSpec.badge ? 'all' : pSpec.badge);
    });
    provChipBtns.set(pSpec.badge, chip);
    provChipsWrap.appendChild(chip);
  }

  const provReasonEl = document.createElement('div');
  provReasonEl.className = 'spine-prov-reason';
  provReasonEl.dataset.testid = 'provenance-readout';
  const defaultProvReason =
    'Passa il cursore su un controllo evidenziato per leggerne l’origine. Clicca un chip sopra per isolare una categoria.';
  provReasonEl.textContent = defaultProvReason;

  provBar.append(provChipsWrap, provReasonEl);

  // --- Main View Host ---
  const mainEl = document.createElement('main');
  mainEl.className = 'comp-main';

  appRoot.append(header, mainEl, provBar);
  mountEl.replaceChildren(appRoot);

  // -------------------------------------------------------------------------
  // State, History & View Sync Helpers
  // -------------------------------------------------------------------------

  function sanitizeSelection(): void {
    const sel = selection;
    if (sel.kind === 'zone') {
      if (!spec.zones.some((z) => z.id === sel.zoneId)) {
        selection = { kind: 'none' };
      }
    } else if (sel.kind === 'instance') {
      if (!solved.elements.some((e) => e.instanceId === sel.instanceId)) {
        selection = { kind: 'none' };
      }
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
    };
  }

  function syncUndoRedoButtons(): void {
    const canUndo = past.length > 0;
    const canRedo = future.length > 0;
    undoBtn.disabled = !canUndo;
    redoBtn.disabled = !canRedo;
    const uLabel = canUndo ? past[past.length - 1].label : null;
    const rLabel = canRedo ? future[future.length - 1].label : null;
    undoBtn.title = uLabel ? `Annulla: ${uLabel} (Ctrl+Z)` : 'Annulla (Ctrl+Z)';
    redoBtn.title = rLabel ? `Ripeti: ${rLabel} (Ctrl+Shift+Z)` : 'Ripeti (Ctrl+Shift+Z)';
  }

  function syncVersionTabs(): void {
    for (const [id, btn] of versionTabBtns) {
      const active = id === activeVersion;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function pushContext(): void {
    syncUndoRedoButtons();
    mountedVersion?.update(buildViewContext());
  }

  function pushHistoryEntry(entry: HistoryEntry): void {
    past.push(entry);
    while (past.length > MAX_HISTORY_STEPS) {
      past.shift();
    }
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
      if (cKey === null) {
        lastCoalesceKey = null;
      }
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
    while (future.length > MAX_HISTORY_STEPS) {
      future.shift();
    }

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
    while (past.length > MAX_HISTORY_STEPS) {
      past.shift();
    }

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
      label: `Preset: ${presetSpec.title}`,
    });

    activePresetKey = presetKey;
    spec = cloneScenePopulationSpec(presetSpec);
    selection = { kind: 'none' };
    solved = solveScenePopulation(spec);
    pushContext();
  }

  function rollSeed(): void {
    seedRollCounter += 1;
    const prevStr = String(spec.seed);
    const basePrefix = prevStr.replace(/-\d+$/, '').replace(/[^a-zA-Z0-9_-]/g, '');
    const prefix = basePrefix && basePrefix.length <= 12 && !/^\d+$/.test(basePrefix) ? basePrefix : 'seme';
    let candidate = `${prefix}-${Math.floor(100 + Math.random() * 8900)}`;
    if (candidate === prevStr) {
      candidate = `${prefix}-${100 + ((seedRollCounter * 97) % 8900)}`;
    }
    applySpecMutation(
      (prev) => ({ ...prev, seed: candidate }),
      { historyLabel: 'Nuovo seme' },
    );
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
        if (isOverrideEmpty(nextOv)) {
          delete nextOverrides[instanceId];
        } else {
          nextOverrides[instanceId] = nextOv;
        }
        return { ...prev, manualOverrides: nextOverrides };
      },
      { historyLabel: 'Blocca / sblocca elemento' },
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
      { historyLabel: 'Ripristina elemento' },
    );
  }

  // -------------------------------------------------------------------------
  // Export, Clipboard & Popovers
  // -------------------------------------------------------------------------

  function setExportMenuOpen(open: boolean): void {
    exportMenuOpen = open;
    exportMenuEl.hidden = !open;
    exportMenuBtn.classList.toggle('is-active', open);
    exportMenuBtn.setAttribute('aria-expanded', String(open));
  }

  function exportSvg(): void {
    const svgString = renderCompositionSvg(solved, {
      monochromeBlack: spec.monochromeBlack,
      includeBackground: true,
      includeMargins: overlays.margins,
    });
    const safeId = (spec.id || 'composizione').replace(/[^a-zA-Z0-9_-]/g, '-');
    downloadTextFile(`hand-compositore-${safeId}.svg`, svgString, 'image/svg+xml;charset=utf-8');
    setExportMenuOpen(false);
  }

  let copyFeedbackTimer: number | null = null;
  function copyJson(): void {
    const payload = {
      spec: cloneScenePopulationSpec(spec),
      telemetry: solved.telemetry,
    };
    setExportMenuOpen(false);
    void copyTextToClipboard(JSON.stringify(payload, null, 2)).then((ok) => {
      exportMenuBtn.textContent = ok ? 'Copiato ✓' : 'Errore copia';
      if (copyFeedbackTimer !== null) window.clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = window.setTimeout(() => {
        exportMenuBtn.textContent = 'Esporta ▾';
      }, 1800);
    });
  }

  // -------------------------------------------------------------------------
  // Provenance X-Ray Controls (Rule 4 — OFF by default)
  // -------------------------------------------------------------------------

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
    if (filter !== undefined) {
      setProvFilter(filter);
    } else if (!provenanceView) {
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
    if (hint) {
      mountedVersion.focusTarget?.(hint);
    }
  }

  function switchVersion(version: ComposerVersionId, hint?: ComposerFocusHint): void {
    setExportMenuOpen(false);
    if (version === activeVersion && mountedVersion) {
      if (hint) {
        mountedVersion.focusTarget?.(hint);
      }
      return;
    }

    // Defensive cleanup if switching mid-drag
    if (dragSession) {
      dragSession = null;
      isDragging = false;
    }
    resetCoalescing();

    // Cleanly destroy previous version
    mountedVersion?.destroy();
    mountedVersion = null;
    mainEl.replaceChildren();

    // Reset transient highlight unless hint requests a specific focus
    highlight = null;
    activeVersion = version;
    syncVersionTabs();
    mountActiveVersion(hint);
  }

  // -------------------------------------------------------------------------
  // Global Event Listeners (Popovers, Shortcuts, Provenance Readout)
  // -------------------------------------------------------------------------

  exportMenuBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setExportMenuOpen(!exportMenuOpen);
  });
  exportSvgBtn.addEventListener('click', () => exportSvg());
  copyJsonBtn.addEventListener('click', () => copyJson());

  document.addEventListener('pointerdown', (ev) => {
    if (!exportMenuOpen) return;
    const target = ev.target as Node | null;
    if (!target || !exportWrap.contains(target)) {
      setExportMenuOpen(false);
    }
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && exportMenuOpen) {
      setExportMenuOpen(false);
      exportMenuBtn.focus();
      return;
    }

    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    if (isEditableKeyboardTarget(ev.target)) return;

    const key = ev.key.toLowerCase();
    if (key === 'z' && !ev.shiftKey) {
      if (past.length > 0) {
        ev.preventDefault();
        performUndo();
      }
    } else if ((key === 'z' && ev.shiftKey) || key === 'y') {
      if (future.length > 0) {
        ev.preventDefault();
        performRedo();
      }
    }
  });

  appRoot.addEventListener('pointerover', (ev) => updateProvReadoutFromTarget(ev.target));
  appRoot.addEventListener('focusin', (ev) => updateProvReadoutFromTarget(ev.target));

  // -------------------------------------------------------------------------
  // Initial Mount & QA Hook (`window.__COMPOSER_LAB__`)
  // -------------------------------------------------------------------------

  setProvFilter('all');
  syncVersionTabs();
  syncUndoRedoButtons();
  mountActiveVersion();

  window.__COMPOSER_LAB__ = {
    setVersion(v: ComposerVersionId, hint?: ComposerFocusHint): void {
      if (!isValidVersionId(v)) return;
      switchVersion(v, hint);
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
