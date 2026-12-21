import type {
  CompositionScene,
  EnvelopeChannelId,
  EvaluatedStroke,
  FeatureProvenanceId,
  PaperConfig,
  PaperKind,
  PaperSheetTone,
  PenStrategyId,
  ProvenanceTag,
  Stroke,
  StrokeMetrology,
  StrokeRenderOverlays,
} from '../core/index';
import {
  DEFAULT_PNG_DPI,
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  PEN_STRATEGY_ORDER,
  PNG_DPI_CHOICES,
  buildScenePngFile,
  buildSceneSvgFile,
  buildStrokesWorkFile,
  downloadBytes,
  getPaperPhysicalProps,
  inkModeAfterManualChoice,
  inkModeAfterToneChange,
  resolveVisibleInkColor as resolveVisibleInkColorShared,
} from '../pen/index';
import type { SceneGuides } from '../pen/index';
import {
  PROVENANCE_MAP,
  PROVENANCE_SPECTRUM,
  getPaperToneProvenance,
  provAttrs,
} from './provenance';
import { createTrattoLabView, type TrattoLabController } from './views/trattoLab';
import type {
  EnvelopeDemoOptions,
  EnvelopeJunctionMetrologySummary,
} from './views/envelopeEditor';
import { createExperimentMatrixView } from './views/experimentMatrix';
import { createProposalsView } from './views/proposalsView';
import { createCalligraphyView } from './views/calligraphyView';
import {
  createCompositionView,
  type CompositionPresetOrChain,
  type CompositionViewController,
} from './views/compositionView';
import { createNotesView } from './views/notesView';

export type StudioTabId =
  | 'tratto-lab'
  | 'matrix'
  | 'proposals'
  | 'calligraphy'
  | 'composition'
  | 'notes';

export type PenGroupId =
  | 'real-hyper'
  | 'bic-gessi'
  | 'nibs'
  | 'dry-wet'
  | 'graphic';

export interface PenGroupDef {
  id: PenGroupId;
  label: string;
  shortLabel: string;
  pens: PenStrategyId[];
}

export const PEN_GROUPS: readonly PenGroupDef[] = [
  {
    id: 'real-hyper',
    label: 'Your 4 Real Pens + Hyper-Real',
    shortLabel: '4 Real + Hyper',
    pens: [
      's1-fineliner-308',
      's1-lumocolor-halo',
      's2-pocket-brush',
      's-pentel-hyperreal',
      's3-woody-dry',
      's3-woody-dry-side',
      's3-woody-wet',
    ],
  },
  {
    id: 'bic-gessi',
    label: 'Bic & Gessi Chalk',
    shortLabel: 'Bic & Gessi',
    pens: ['s-bic-ballpoint', 's-gesso-pastel', 's-gesso-conte'],
  },
  {
    id: 'nibs',
    label: 'Specialty & Calligraphy Nibs',
    shortLabel: 'Specialty & Nibs',
    pens: [
      's-sailor-fude',
      's-kakimori-brass',
      's-pilot-parallel',
      's-ruling-pen',
      's5-broad-nib',
      's5-pointed-flex',
      's5-architect-nib',
      's-dip-quill',
      's-bamboo-reed',
    ],
  },
  {
    id: 'dry-wet',
    label: 'Dry & Wet Physical Media',
    shortLabel: 'Dry & Wet Media',
    pens: [
      's4-quilted-exemplar',
      's-sumi-wick',
      's-graphite-pencil',
      's-charcoal-vine',
    ],
  },
  {
    id: 'graphic',
    label: 'Graphic & Experimental',
    shortLabel: 'Graphic & Exp',
    pens: [
      's5-skeletal-brush',
      's6-hybrid-grain',
      's-ink-hatch',
      's-stipple-pointillism',
      's-engraving-burin',
      's-sketchy-multipass',
      's-calligraphic-ribbon-3d',
    ],
  },
];

export const PAPER_KINDS: readonly PaperKind[] = [
  'cold-press',
  'laid',
  'sketch',
  'smooth',
  'raw-rice',
];

export const PAPER_TONE_ORDER: readonly PaperSheetTone[] = [
  'white',
  'cotton',
  'bristol',
  'kraft',
  'slate',
];

export const STUDIO_INK_SWATCHES: readonly { hex: string; name: string }[] = [
  { hex: '#141416', name: 'Carbon Ink' },
  { hex: '#1533A8', name: 'STABILO Ultramarine' },
  { hex: '#142868', name: 'Deep Indigo' },
  { hex: '#C95A3A', name: 'Sanguine Conté' },
  { hex: '#F4F0E6', name: 'Chalk Ivory' },
  { hex: '#2C3038', name: 'Graphite Slate' },
];

export interface StudioMetrologySummary {
  activeTab: StudioTabId;
  strokeCount: number;
  totalNodes: number;
  totalComputeMs: number;
  primaryMetrology?: StrokeMetrology;
  overlapCount?: number;
  envelopeContinuity?: {
    scope: 'single' | 'chain';
    channel: EnvelopeChannelId;
    mix: number;
    onLineOverlay: boolean;
    junctions: EnvelopeJunctionMetrologySummary[];
  };
}

export interface StudioViewController {
  onActivate(): void;
  onPaperChange(): void;
  onThemeChange(): void;
  getState(): Record<string, unknown>;
  getMetrologySummary(): Omit<StudioMetrologySummary, 'activeTab'>;
  setZoom?(zoom: number, panXMm?: number, panYMm?: number): void;
  getCamera?(): { zoom: number; panXMm: number; panYMm: number };
}

/**
 * What a view hands over when Gio exports: the name of the work and the very
 * function the view uses to evaluate its own screen. The shared export
 * (`src/pen/exportScene.ts`) does the rest, so file and screen cannot differ.
 */
export interface ExportSceneOptions {
  /** Name of the work; the files are `<name>.svg` and `<name>.png`. */
  name: string;
  evaluate: (rasterPxPerMm: number) => EvaluatedStroke[];
  /** Paper the view really shows (a view may differ from the global paper bar). */
  paperConfig?: PaperConfig;
  /** Study overlays, drawn in the PNG only when "Guides in files" is on. */
  overlays?: StrokeRenderOverlays;
  paddingMm?: number;
}

export interface StudioContext {
  penGroups: readonly PenGroupDef[];
  getPaperConfig(): PaperConfig;
  setPaperConfig(patch: Partial<PaperConfig>): void;
  setPaperSheetTone(tone: PaperSheetTone): void;
  isMonochromeBlack(): boolean;
  setMonochromeBlack(on: boolean, silent?: boolean): void;
  isProvenanceViewActive(): boolean;
  refreshProvenanceCounts(): void;
  isDarkTheme(): boolean;
  setTab(tab: StudioTabId): void;
  inspectPenInLab(penId: PenStrategyId): void;
  showToast(message: string): void;
  getPenGroup(penId: PenStrategyId): PenGroupDef;
  getPrimaryProvenance(penId: PenStrategyId): ProvenanceTag;
  populatePenSelect(
    select: HTMLSelectElement,
    selectedId: PenStrategyId,
    filterGroup?: PenGroupId | 'all',
  ): void;
  resolveVisibleInkColor(
    penId: PenStrategyId,
    rawColor: string,
    sheetTone: PaperSheetTone,
  ): string;
  sizeCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number): number;
  /** Frame and grid for the screen, as chosen in the paper bar. */
  getScreenGuides(): SceneGuides;
  exportSceneSvg(scene: CompositionScene, options: ExportSceneOptions): void;
  exportScenePng(scene: CompositionScene, options: ExportSceneOptions): void;
  /** Work file of the strokes, named `<name>.segno.json`. */
  exportStrokesJson(strokes: Stroke[], name: string): void;
  downloadText(content: string, filename: string, mimeType: string): void;
  escapeHtml(text: string): string;
}

export interface HandStudioApi {
  setTab(tab: StudioTabId): void;
  setPaperConfig(patch: Partial<PaperConfig>): void;
  setCompositionPreset(presetId: CompositionPresetOrChain): void;
  setProvenanceView(on: boolean, filter?: FeatureProvenanceId | 'all'): void;
  setMonochromeBlack(on: boolean): void;
  setEnvelopeDemo(opts: EnvelopeDemoOptions): void;
  setZoom(zoom: number, panXMm?: number, panYMm?: number): void;
  getState(): {
    activeTab: StudioTabId;
    theme: 'light' | 'dark';
    paperConfig: PaperConfig;
    monochromeBlack: boolean;
    provenanceView: { active: boolean; filter: FeatureProvenanceId | 'all' };
    zoom: number;
    camera: { zoom: number; panXMm: number; panYMm: number };
    engineCount: number;
    views: Record<StudioTabId, Record<string, unknown>>;
  };
  getMetrologySummary(): StudioMetrologySummary;
}

declare global {
  interface Window {
    __HAND_APP__?: HandStudioApi;
  }
}

const PEN_TO_GROUP = new Map<PenStrategyId, PenGroupDef>();
for (const group of PEN_GROUPS) {
  for (const penId of group.pens) {
    PEN_TO_GROUP.set(penId, group);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getPenGroup(penId: PenStrategyId): PenGroupDef {
  return PEN_TO_GROUP.get(penId) ?? PEN_GROUPS[0];
}

function getPrimaryProvenance(penId: PenStrategyId): ProvenanceTag {
  const prov = PEN_PRESETS[penId]?.provenance ?? {};
  const vals = Object.values(prov);
  if (vals.includes('measured')) return 'measured';
  if (vals.includes('manufacturer')) return 'manufacturer';
  return 'hypothesis';
}

function populatePenSelect(
  select: HTMLSelectElement,
  selectedId: PenStrategyId,
  filterGroup: PenGroupId | 'all' = 'all',
): void {
  select.innerHTML = '';
  const groupsToShow =
    filterGroup === 'all'
      ? PEN_GROUPS
      : PEN_GROUPS.filter((g) => g.id === filterGroup);

  let foundSelected = false;
  for (const group of groupsToShow) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = `${group.label} (${group.pens.length})`;
    for (const penId of group.pens) {
      const preset = PEN_PRESETS[penId];
      if (!preset) continue;
      const opt = document.createElement('option');
      opt.value = penId;
      const fam = preset.proposalFamily ?? 'D';
      opt.textContent = `${preset.shortLabel} — ${preset.label} [${fam} · ${preset.outputKind}]`;
      if (penId === selectedId) {
        opt.selected = true;
        foundSelected = true;
      }
      optgroup.appendChild(opt);
    }
    select.appendChild(optgroup);
  }

  // The filter only filters: the pen in use stays in use, and stays visible in the
  // list even when it belongs to another group (lista unica 51 / W25).
  if (!foundSelected) {
    const preset = PEN_PRESETS[selectedId];
    if (preset) {
      const opt = document.createElement('option');
      opt.value = selectedId;
      opt.textContent = `${preset.shortLabel} — in use (outside this filter)`;
      opt.selected = true;
      select.insertBefore(opt, select.firstChild);
    } else if (select.options.length > 0) {
      select.options[0].selected = true;
    }
  }
}

function sizeCanvas(canvas: HTMLCanvasElement, cssW: number, cssH: number): number {
  const w = Math.max(1, Math.round(cssW));
  const h = Math.max(1, Math.round(cssH));
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  return dpr;
}

function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

function downloadText(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  triggerDownloadBlob(blob, filename);
}

const TAB_DEFS: ReadonlyArray<{
  id: StudioTabId;
  label: string;
  prov: FeatureProvenanceId;
  provReason: string;
}> = [
  {
    id: 'tratto-lab',
    label: 'Tratto Lab',
    prov: 'user-explicit',
    provReason: 'Laboratorio interattivo richiesto da Gio per testare penne reali, Gessi parametrici, A/B compare e Apple Pencil.',
  },
  {
    id: 'matrix',
    label: '30-Engine Atlas',
    prov: 'agent-sota-expansion',
    provReason: 'Parete comparativa SOTA per valutare tutti i 30 motori fisici e vettoriali sullo stesso gesto.',
  },
  {
    id: 'proposals',
    label: 'Proposals (A–E)',
    prov: 'needs-your-decision',
    provReason: 'Confronto architetturale A–E con decisioni aperte (Proposal B vs D vs E) in attesa del tuo parere.',
  },
  {
    id: 'calligraphy',
    label: 'Calligraphy',
    prov: 'user-inherited',
    provReason: 'Sintesi corsiva Segno B1 recuperata dai tuoi documenti Drive (.alta b/o/v/w/r, rotazione calt 4-slot, UPM 1000).',
  },
  {
    id: 'composition',
    label: 'Compositions',
    prov: 'user-inherited',
    provReason: 'Composizioni integrate: Studio Astratto B&W, Gessi su ardesia e sistema botanico modulare Alberi / Gambo_S.',
  },
  {
    id: 'notes',
    label: 'Notes & Calibration',
    prov: 'parametric-hypothesis',
    provReason: 'Catalogo parametri e guida calibrazione Fase 0 per sostituire le ipotesi con scansioni reali a 600 DPI.',
  },
];

export function mountStudioApp(root: HTMLElement): HandStudioApi {
  let activeTab: StudioTabId = 'tratto-lab';
  let darkTheme = false;
  let monochromeBlack = true;
  // True while a dark sheet, not Gio, is keeping black-on-white off (lista unica 164).
  let monoSuspendedByDarkPaper = false;
  // Drafting guides: on screen by default, never in files unless asked (lista unica 55).
  let guidesOnScreen = true;
  let guidesInFiles = false;
  let exportDpi: number = DEFAULT_PNG_DPI;
  let provenanceViewActive = false;
  let provenanceFilter: FeatureProvenanceId | 'all' = 'all';

  const initialPaperProps = getPaperPhysicalProps('cold-press');
  let paperConfig: PaperConfig = {
    kind: 'cold-press',
    scaleMm: initialPaperProps.defaultScaleMm,
    roughness: initialPaperProps.roughness,
    absorbency: initialPaperProps.absorbency,
    sheetTone: 'white',
  };

  // Ensure clean default body attributes before mounting
  document.body.setAttribute('data-provenance-view', 'off');
  document.body.setAttribute('data-prov-filter', 'all');

  root.innerHTML = `
    <div class="studio-shell">
      <header class="studio-header">
        <div class="studio-brand">
          <div class="studio-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M4 20 C6.5 11.5 11.5 6.5 20 4 C17.5 12.5 12.5 17.5 4 20 Z" fill="currentColor"/>
              <circle cx="12" cy="12" r="2.1" fill="#1533A8"/>
            </svg>
          </div>
          <div class="studio-brand-text">
            <div class="studio-brand-title">inamorom / hand · Tratto &amp; Composition Atelier</div>
            <div class="studio-brand-sub">${PEN_STRATEGY_ORDER.length} parametric engines · Segno B1 · 100% offline studio</div>
          </div>
        </div>

        <nav class="studio-tabs" role="tablist" aria-label="Atelier Studio Sections">
          ${TAB_DEFS.map(
            (t) =>
              `<button type="button" class="studio-tab${t.id === activeTab ? ' is-active' : ''}" role="tab" aria-selected="${t.id === activeTab ? 'true' : 'false'}" data-tab="${t.id}" ${provAttrs(t.prov, t.provReason, true)}>${escapeHtml(t.label)}</button>`,
          ).join('')}
        </nav>

        <div class="studio-header-actions">
          <button
            type="button"
            class="btn btn-sm btn-prov-toggle"
            data-testid="toggle-provenance-xray"
            aria-pressed="false"
            title="Attiva/Disattiva Vista Provenienza 7-Colori (X-Ray)"
          >
            <span class="prov-toggle-dots" aria-hidden="true">
              <span style="background:#1D4ED8"></span>
              <span style="background:#047857"></span>
              <span style="background:#B45309"></span>
              <span style="background:#BE123C"></span>
            </span>
            <span data-role="prov-toggle-label">Provenance View</span>
          </button>
          <button type="button" class="btn btn-sm" data-testid="toggle-theme" aria-pressed="false" title="Toggle Atelier Light/Dark UI Chrome">
            <span data-role="theme-label">Dark Chrome</span>
          </button>
        </div>
      </header>

      <section class="paper-bar" aria-label="Global Parametric Paper Substrate">
        <div class="paper-bar-group">
          <span class="paper-bar-label">Paper</span>
          <div class="paper-kind-wrap" ${provAttrs('agent-math-infra', '5 substrati carta parametrici (height-field toroidali 512×512 in coordinate mondo) condivisi tra tutti i tratti.', true)}>
            <select class="atelier-select paper-bar-select" data-testid="global-paper-kind" aria-label="Paper Substrate Kind">
              ${PAPER_KINDS.map((k) => {
                const props = getPaperPhysicalProps(k);
                return `<option value="${k}"${k === paperConfig.kind ? ' selected' : ''}>${escapeHtml(props.label)}</option>`;
              }).join('')}
            </select>
          </div>

          <div class="paper-tone-swatches" role="group" aria-label="Paper Sheet Tone">
            ${PAPER_TONE_ORDER.map((tone) => {
              const spec = PAPER_SHEET_TONES[tone];
              const toneProv = getPaperToneProvenance(tone);
              const shortToneLabels: Record<PaperSheetTone, string> = {
                white: 'White',
                cotton: 'Cotton',
                bristol: 'Bristol',
                kraft: 'Kraft',
                slate: 'Slate',
              };
              const shortToneLabel = shortToneLabels[tone];
              return `<button type="button" class="paper-tone-btn${tone === paperConfig.sheetTone ? ' is-active' : ''}" data-testid="global-paper-tone-${tone}" data-sheet-tone="${tone}" aria-pressed="${tone === paperConfig.sheetTone ? 'true' : 'false'}" title="${escapeHtml(spec.name)} (${spec.hex})" ${provAttrs(toneProv.id, toneProv.reason, true)}>
                <span class="paper-tone-dot" style="background:${spec.hex};"></span>
                <span>${escapeHtml(shortToneLabel)}</span>
              </button>`;
            }).join('')}
          </div>

          <button
            type="button"
            class="btn btn-sm btn-toggle is-active mono-toggle-btn"
            data-testid="toggle-monochrome"
            aria-pressed="true"
            title="Alterna Nero su Bianco (#111214) e Colori originali degli strumenti"
            ${provAttrs('user-explicit', 'Richiesto da Gio: default Nero su Bianco (#111214 su #FFFFFF) per studiare la pura fisica del tratto su carta bianca.', true)}
          >
            <span class="mono-swatch-dot" aria-hidden="true"></span>
            <span data-role="monochrome-label">Black on White</span>
          </button>
        </div>

        <div class="paper-bar-group" ${provAttrs('parametric-hypothesis', 'Parametri grana carta (Tooth, Roughness, Absorbency): ipotesi parametriche regolabili in attesa delle scansioni Fase 0.', true)}>
          <label class="paper-slider-inline">
            <span>Tooth</span>
            <input type="range" min="0.60" max="2.80" step="0.05" value="${paperConfig.scaleMm.toFixed(2)}" data-testid="global-paper-scale" />
            <span class="paper-slider-val" data-role="paper-scale-val">${paperConfig.scaleMm.toFixed(2)} mm</span>
          </label>
          <label class="paper-slider-inline">
            <span>Roughness</span>
            <input type="range" min="0.05" max="1.40" step="0.02" value="${paperConfig.roughness.toFixed(2)}" data-testid="global-paper-roughness" />
            <span class="paper-slider-val" data-role="paper-roughness-val">${paperConfig.roughness.toFixed(2)}</span>
          </label>
          <label class="paper-slider-inline">
            <span>Absorbency</span>
            <input type="range" min="0.10" max="1.40" step="0.02" value="${paperConfig.absorbency.toFixed(2)}" data-testid="global-paper-absorbency" />
            <span class="paper-slider-val" data-role="paper-absorbency-val">${paperConfig.absorbency.toFixed(2)}</span>
          </label>
        </div>

        <div class="paper-bar-group" ${provAttrs('agent-math-infra', 'Riparazione del guasto 55 della lista dei problemi (riparazioni approvate da Gio il 22/12): griglia e cornice sono guide dello schermo, nei file entrano solo se lo chiedi. La risoluzione del PNG è scritta nel file.', true)}>
          <span class="paper-bar-label">Guides</span>
          <label class="paper-check-inline" title="Cornice del foglio e griglia da 10 mm sullo schermo">
            <input type="checkbox" data-testid="toggle-guides-screen" checked />
            <span>On screen</span>
          </label>
          <label class="paper-check-inline" title="Cornice, griglia e guide di studio anche nei file PNG esportati">
            <input type="checkbox" data-testid="toggle-guides-files" />
            <span>In files</span>
          </label>
          <label class="paper-check-inline" title="Risoluzione del PNG esportato, scritta nel file">
            <span>PNG</span>
            <select class="atelier-select paper-dpi-select" data-testid="export-png-dpi" aria-label="PNG export resolution">
              ${PNG_DPI_CHOICES.map(
                (dpi) => `<option value="${dpi}"${dpi === exportDpi ? ' selected' : ''}>${dpi} dpi</option>`,
              ).join('')}
            </select>
          </label>
        </div>
      </section>

      <section class="provenance-bar" data-testid="provenance-bar" aria-label="Provenance X-Ray Spectrum Bar">
        <div class="provenance-bar-chips" role="group" aria-label="Filter Provenance Categories">
          <button type="button" class="prov-chip prov-chip-reset is-active" data-prov-chip="all" aria-pressed="true">
            <span>All 7 (Reset)</span>
            <span class="prov-chip-count" data-prov-count="all">0</span>
          </button>
          ${PROVENANCE_SPECTRUM.map(
            (spec) => `
              <button
                type="button"
                class="prov-chip"
                data-prov-chip="${spec.id}"
                aria-pressed="false"
                style="--chip-c:${spec.color};"
                title="${escapeHtml(spec.label)} — ${escapeHtml(spec.description)}"
              >
                <span class="prov-chip-badge" style="background:${spec.color};">${spec.badge}</span>
                <span>${escapeHtml(spec.label)}</span>
                <span class="prov-chip-count" data-prov-count="${spec.id}">0</span>
              </button>
            `,
          ).join('')}
        </div>
        <div class="provenance-inspector" data-role="prov-inspector" aria-live="polite">
          <span class="prov-inspector-tag">X-Ray Inspector</span>
          <span class="prov-inspector-text">Passa il cursore su qualsiasi blocco, carta o strumento evidenziato per leggere l’origine esatta.</span>
        </div>
      </section>

      <main class="studio-main">
        ${TAB_DEFS.map(
          (t) =>
            `<section class="studio-panel${t.id === activeTab ? ' is-active' : ''}" data-panel="${t.id}" id="panel-${t.id}" role="tabpanel"></section>`,
        ).join('')}
      </main>

      <div class="studio-toast" role="status" aria-live="polite" data-role="toast"></div>
    </div>
  `;

  const tabButtons = Array.from(
    root.querySelectorAll<HTMLButtonElement>('[data-tab]'),
  );
  const panels = new Map<StudioTabId, HTMLElement>();
  for (const t of TAB_DEFS) {
    const el = root.querySelector<HTMLElement>(`[data-panel="${t.id}"]`);
    if (el) panels.set(t.id, el);
  }

  const provToggleBtn = root.querySelector<HTMLButtonElement>(
    '[data-testid="toggle-provenance-xray"]',
  )!;
  const provToggleLabel = provToggleBtn.querySelector<HTMLElement>(
    '[data-role="prov-toggle-label"]',
  )!;
  const provChips = Array.from(
    root.querySelectorAll<HTMLButtonElement>('[data-prov-chip]'),
  );
  const provInspectorEl = root.querySelector<HTMLElement>(
    '[data-role="prov-inspector"]',
  )!;

  const themeBtn = root.querySelector<HTMLButtonElement>('[data-testid="toggle-theme"]')!;
  const themeLabel = themeBtn.querySelector<HTMLElement>('[data-role="theme-label"]')!;
  const monoBtn = root.querySelector<HTMLButtonElement>('[data-testid="toggle-monochrome"]')!;
  const monoLabel = monoBtn.querySelector<HTMLElement>('[data-role="monochrome-label"]')!;
  const paperKindSelect = root.querySelector<HTMLSelectElement>(
    '[data-testid="global-paper-kind"]',
  )!;
  const paperToneBtns = Array.from(
    root.querySelectorAll<HTMLButtonElement>('[data-sheet-tone]'),
  );
  const paperScaleInput = root.querySelector<HTMLInputElement>(
    '[data-testid="global-paper-scale"]',
  )!;
  const paperScaleVal = root.querySelector<HTMLElement>('[data-role="paper-scale-val"]')!;
  const paperRoughInput = root.querySelector<HTMLInputElement>(
    '[data-testid="global-paper-roughness"]',
  )!;
  const paperRoughVal = root.querySelector<HTMLElement>(
    '[data-role="paper-roughness-val"]',
  )!;
  const paperAbsorbInput = root.querySelector<HTMLInputElement>(
    '[data-testid="global-paper-absorbency"]',
  )!;
  const paperAbsorbVal = root.querySelector<HTMLElement>(
    '[data-role="paper-absorbency-val"]',
  )!;
  const guidesScreenInput = root.querySelector<HTMLInputElement>(
    '[data-testid="toggle-guides-screen"]',
  )!;
  const guidesFilesInput = root.querySelector<HTMLInputElement>(
    '[data-testid="toggle-guides-files"]',
  )!;
  const exportDpiSelect = root.querySelector<HTMLSelectElement>(
    '[data-testid="export-png-dpi"]',
  )!;
  const toastEl = root.querySelector<HTMLElement>('[data-role="toast"]')!;

  let toastTimer: number | null = null;
  function showToast(message: string): void {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      toastTimer = null;
    }, 2800);
  }

  function syncMonochromeUi(): void {
    monoBtn.classList.toggle('is-active', monochromeBlack);
    monoBtn.setAttribute('aria-pressed', monochromeBlack ? 'true' : 'false');
    monoLabel.textContent = monochromeBlack ? 'Black on White' : 'Instrument Colors';
  }

  function syncPaperBarUi(): void {
    paperKindSelect.value = paperConfig.kind;
    paperScaleInput.value = paperConfig.scaleMm.toFixed(2);
    paperScaleVal.textContent = `${paperConfig.scaleMm.toFixed(2)} mm`;
    paperRoughInput.value = paperConfig.roughness.toFixed(2);
    paperRoughVal.textContent = paperConfig.roughness.toFixed(2);
    paperAbsorbInput.value = paperConfig.absorbency.toFixed(2);
    paperAbsorbVal.textContent = paperConfig.absorbency.toFixed(2);

    for (const btn of paperToneBtns) {
      const tone = btn.dataset.sheetTone as PaperSheetTone;
      const active = tone === paperConfig.sheetTone;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    syncMonochromeUi();
  }

  function refreshProvenanceCounts(): void {
    const counts: Record<FeatureProvenanceId, number> = {
      'user-explicit': 0,
      'user-inherited': 0,
      'agent-sota-expansion': 0,
      'agent-math-infra': 0,
      'agent-experimental': 0,
      'parametric-hypothesis': 0,
      'needs-your-decision': 0,
    };

    const scopes: Array<Element | null> = [
      root.querySelector('.studio-header'),
      root.querySelector('.paper-bar'),
      panels.get(activeTab) ?? null,
    ];
    let total = 0;
    for (const scope of scopes) {
      if (!scope) continue;
      const tagged = scope.querySelectorAll<HTMLElement>('[data-prov]');
      for (const el of tagged) {
        if (el.classList.contains('is-hidden')) continue;
        if (el.style.display === 'none') continue;
        const id = el.dataset.prov as FeatureProvenanceId | undefined;
        if (id && id in counts) {
          counts[id]++;
          total++;
        }
      }
    }

    const allCountEl = root.querySelector<HTMLElement>('[data-prov-count="all"]');
    if (allCountEl) allCountEl.textContent = String(total);
    for (const spec of PROVENANCE_SPECTRUM) {
      const el = root.querySelector<HTMLElement>(`[data-prov-count="${spec.id}"]`);
      if (el) el.textContent = String(counts[spec.id]);
    }
  }

  function setProvenanceInspector(target: HTMLElement | null): void {
    if (!target) {
      provInspectorEl.innerHTML = `
        <span class="prov-inspector-tag">X-Ray Inspector</span>
        <span class="prov-inspector-text">Passa il cursore su qualsiasi blocco, carta o strumento evidenziato per leggere l’origine esatta.</span>
      `;
      return;
    }
    const id = target.dataset.prov as FeatureProvenanceId | undefined;
    if (!id || !PROVENANCE_MAP[id]) return;
    const spec = PROVENANCE_MAP[id];
    const reason = target.dataset.provReason || spec.description;
    provInspectorEl.innerHTML = `
      <span class="prov-chip-badge" style="background:${spec.color};">${spec.badge}</span>
      <strong style="color:${spec.color};white-space:nowrap;">${escapeHtml(spec.label)} (${escapeHtml(spec.short)})</strong>
      <span class="prov-inspector-text">${escapeHtml(reason)}</span>
    `;
  }

  function setProvenanceView(
    on: boolean,
    filter?: FeatureProvenanceId | 'all',
  ): void {
    provenanceViewActive = Boolean(on);
    if (filter !== undefined) {
      provenanceFilter = filter;
    } else if (!provenanceViewActive) {
      provenanceFilter = 'all';
    }

    document.body.setAttribute(
      'data-provenance-view',
      provenanceViewActive ? 'on' : 'off',
    );
    document.body.setAttribute('data-prov-filter', provenanceFilter);

    provToggleBtn.classList.toggle('is-active', provenanceViewActive);
    provToggleBtn.setAttribute(
      'aria-pressed',
      provenanceViewActive ? 'true' : 'false',
    );
    provToggleLabel.textContent = provenanceViewActive
      ? 'Provenance View: ON'
      : 'Provenance View';

    for (const chip of provChips) {
      const chipId = chip.dataset.provChip ?? 'all';
      const isMatch = chipId === provenanceFilter;
      chip.classList.toggle('is-active', isMatch);
      chip.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    }

    if (provenanceViewActive) {
      refreshProvenanceCounts();
    }
  }

  function resolveVisibleInkColor(
    penId: PenStrategyId,
    rawColor: string,
    sheetTone: PaperSheetTone,
  ): string {
    return resolveVisibleInkColorShared(penId, rawColor, sheetTone, monochromeBlack);
  }

  const views = new Map<StudioTabId, StudioViewController>();
  let trattoLabCtrl: TrattoLabController | null = null;
  let compositionCtrl: CompositionViewController | null = null;

  function notifyPaperChange(): void {
    syncPaperBarUi();
    const activeView = views.get(activeTab);
    if (activeView) {
      activeView.onPaperChange();
    }
    if (provenanceViewActive) {
      refreshProvenanceCounts();
    }
  }

  function setMonochromeBlack(on: boolean, silent = false): void {
    const nextOn = Boolean(on);
    let switchedTone = false;
    if (nextOn && paperConfig.sheetTone === 'slate') {
      paperConfig = { ...paperConfig, sheetTone: 'white' };
      switchedTone = true;
    }
    ({ monochromeBlack, suspendedByDarkPaper: monoSuspendedByDarkPaper } =
      inkModeAfterManualChoice(nextOn));
    notifyPaperChange();
    if (!silent) {
      if (switchedTone) {
        showToast('Switched to Pure White paper for Black on White mode');
      } else {
        showToast(
          monochromeBlack
            ? 'Black on White mode active (#111214)'
            : 'Instrument Colors mode active',
        );
      }
    }
  }

  function setPaperConfig(patch: Partial<PaperConfig>): void {
    const next: PaperConfig = { ...paperConfig };
    if (patch.kind !== undefined) {
      next.kind = patch.kind;
      const props = getPaperPhysicalProps(patch.kind);
      if (patch.scaleMm === undefined) next.scaleMm = props.defaultScaleMm;
      if (patch.roughness === undefined) next.roughness = props.roughness;
      if (patch.absorbency === undefined) next.absorbency = props.absorbency;
    }
    if (patch.scaleMm !== undefined && Number.isFinite(patch.scaleMm)) {
      next.scaleMm = Math.max(0.4, Math.min(3.5, patch.scaleMm));
    }
    if (patch.roughness !== undefined && Number.isFinite(patch.roughness)) {
      next.roughness = Math.max(0.05, Math.min(1.5, patch.roughness));
    }
    if (patch.absorbency !== undefined && Number.isFinite(patch.absorbency)) {
      next.absorbency = Math.max(0.05, Math.min(1.5, patch.absorbency));
    }
    const wasMonochrome = monochromeBlack;
    if (patch.sheetTone !== undefined) {
      next.sheetTone = patch.sheetTone;
      ({ monochromeBlack, suspendedByDarkPaper: monoSuspendedByDarkPaper } =
        inkModeAfterToneChange(
          { monochromeBlack, suspendedByDarkPaper: monoSuspendedByDarkPaper },
          patch.sheetTone,
        ));
    }
    paperConfig = next;
    notifyPaperChange();
    if (wasMonochrome && !monochromeBlack) {
      showToast('Switched to Instrument Colors for Slate paper');
    } else if (!wasMonochrome && monochromeBlack) {
      showToast('Black on White is back on light paper');
    }
  }

  function setTab(tab: StudioTabId): void {
    if (!panels.has(tab)) return;
    activeTab = tab;
    for (const btn of tabButtons) {
      const isMatch = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    }
    for (const [id, panel] of panels.entries()) {
      panel.classList.toggle('is-active', id === tab);
    }
    const ctrl = views.get(tab);
    if (ctrl) {
      ctrl.onActivate();
    }
    if (provenanceViewActive) {
      refreshProvenanceCounts();
    }
  }

  function applyTheme(nextDark: boolean): void {
    darkTheme = nextDark;
    document.body.setAttribute('data-theme', darkTheme ? 'dark' : 'light');
    themeBtn.setAttribute('aria-pressed', darkTheme ? 'true' : 'false');
    themeLabel.textContent = darkTheme ? 'Light Chrome' : 'Dark Chrome';
    const ctrl = views.get(activeTab);
    if (ctrl) ctrl.onThemeChange();
  }

  function toExportRequest(scene: CompositionScene, options: ExportSceneOptions) {
    const paper = options.paperConfig ?? paperConfig;
    return {
      name: options.name,
      scene,
      evaluate: options.evaluate,
      sheetTone: paper.sheetTone,
      paperConfig: paper,
      guides: guidesInFiles,
      overlays: options.overlays,
      dpi: exportDpi,
      paddingMm: options.paddingMm ?? 6,
    };
  }

  const ctx: StudioContext = {
    penGroups: PEN_GROUPS,
    getPaperConfig: () => ({ ...paperConfig }),
    setPaperConfig,
    setPaperSheetTone: (tone) => setPaperConfig({ sheetTone: tone }),
    isMonochromeBlack: () => monochromeBlack,
    setMonochromeBlack,
    isProvenanceViewActive: () => provenanceViewActive,
    refreshProvenanceCounts,
    isDarkTheme: () => darkTheme,
    setTab,
    inspectPenInLab: (penId) => {
      if (trattoLabCtrl) {
        trattoLabCtrl.selectPen(penId);
      }
      setTab('tratto-lab');
      const label = PEN_PRESETS[penId]?.shortLabel ?? penId;
      showToast(`Inspecting ${label} in Tratto Lab`);
    },
    showToast,
    getPenGroup,
    getPrimaryProvenance,
    populatePenSelect,
    resolveVisibleInkColor,
    sizeCanvas,
    getScreenGuides: () => ({ frame: guidesOnScreen, grid: guidesOnScreen }),
    exportSceneSvg: (scene, options) => {
      void buildSceneSvgFile(toExportRequest(scene, options))
        .then((file) => {
          downloadBytes(file.text, file.filename, 'image/svg+xml;charset=utf-8');
          const kb = Math.max(1, Math.round(file.text.length / 1024));
          showToast(`Exported ${file.filename} (${kb} KB)`);
        })
        .catch(() => showToast('Could not build the SVG file'));
    },
    exportScenePng: (scene, options) => {
      void buildScenePngFile(toExportRequest(scene, options))
        .then((file) => {
          downloadBytes(file.bytes, file.filename, 'image/png');
          const { widthPx, heightPx, dpi, reducedFromDpi } = file.plan;
          showToast(
            reducedFromDpi !== undefined
              ? `Exported ${file.filename} (${widthPx}×${heightPx}px at ${Math.round(dpi)} dpi: ${reducedFromDpi} dpi was too large for this sheet)`
              : `Exported ${file.filename} (${widthPx}×${heightPx}px, ${Math.round(dpi)} dpi)`,
          );
        })
        .catch(() => showToast('Could not build the PNG file'));
    },
    exportStrokesJson: (strokes, name) => {
      const file = buildStrokesWorkFile(name, strokes);
      downloadText(file.text, file.filename, 'application/json;charset=utf-8');
      showToast(`Exported ${strokes.length} Segno strokes (${file.filename})`);
    },
    downloadText,
    escapeHtml,
  };

  // Mount all 6 views into their respective panels
  trattoLabCtrl = createTrattoLabView(panels.get('tratto-lab')!, ctx);
  views.set('tratto-lab', trattoLabCtrl);
  views.set('matrix', createExperimentMatrixView(panels.get('matrix')!, ctx));
  views.set('proposals', createProposalsView(panels.get('proposals')!, ctx));
  views.set('calligraphy', createCalligraphyView(panels.get('calligraphy')!, ctx));
  compositionCtrl = createCompositionView(panels.get('composition')!, ctx);
  views.set('composition', compositionCtrl);
  views.set('notes', createNotesView(panels.get('notes')!, ctx));

  // Header, Paper Bar & Provenance Listeners
  for (const btn of tabButtons) {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab as StudioTabId | undefined;
      if (target) setTab(target);
    });
  }

  provToggleBtn.addEventListener('click', () => {
    setProvenanceView(!provenanceViewActive);
  });

  for (const chip of provChips) {
    chip.addEventListener('click', () => {
      const id = (chip.dataset.provChip as FeatureProvenanceId | 'all') ?? 'all';
      if (id === 'all') {
        setProvenanceView(true, 'all');
      } else {
        setProvenanceView(true, provenanceFilter === id ? 'all' : id);
      }
    });
  }

  // Live hover/focus rationale inspector when Provenance X-Ray View is ON
  const handleInspectEvent = (evt: Event) => {
    if (!provenanceViewActive) return;
    const rawTarget = evt.target;
    if (!(rawTarget instanceof Element)) return;
    const provEl = rawTarget.closest<HTMLElement>('[data-prov]');
    if (provEl) {
      setProvenanceInspector(provEl);
    }
  };
  root.addEventListener('pointerover', handleInspectEvent);
  root.addEventListener('focusin', handleInspectEvent);

  themeBtn.addEventListener('click', () => {
    applyTheme(!darkTheme);
  });

  monoBtn.addEventListener('click', () => {
    setMonochromeBlack(!monochromeBlack);
  });

  paperKindSelect.addEventListener('change', () => {
    setPaperConfig({ kind: paperKindSelect.value as PaperKind });
  });

  for (const btn of paperToneBtns) {
    btn.addEventListener('click', () => {
      const tone = btn.dataset.sheetTone as PaperSheetTone;
      setPaperConfig({ sheetTone: tone });
    });
  }

  paperScaleInput.addEventListener('input', () => {
    setPaperConfig({ scaleMm: parseFloat(paperScaleInput.value) });
  });

  paperRoughInput.addEventListener('input', () => {
    setPaperConfig({ roughness: parseFloat(paperRoughInput.value) });
  });

  paperAbsorbInput.addEventListener('input', () => {
    setPaperConfig({ absorbency: parseFloat(paperAbsorbInput.value) });
  });

  guidesScreenInput.addEventListener('change', () => {
    guidesOnScreen = guidesScreenInput.checked;
    notifyPaperChange();
  });

  guidesFilesInput.addEventListener('change', () => {
    guidesInFiles = guidesFilesInput.checked;
  });

  exportDpiSelect.addEventListener('change', () => {
    const dpi = parseFloat(exportDpiSelect.value);
    if (Number.isFinite(dpi) && dpi > 0) exportDpi = dpi;
  });

  // Resize listener refreshes active canvas view cleanly
  let resizeRaf: number | null = null;
  window.addEventListener('resize', () => {
    if (resizeRaf !== null) window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(() => {
      resizeRaf = null;
      views.get(activeTab)?.onActivate();
    });
  });

  // Activate initial tab
  views.get(activeTab)?.onActivate();

  const api: HandStudioApi = {
    setTab,
    setPaperConfig,
    setCompositionPreset: (presetId) => {
      if (compositionCtrl) {
        compositionCtrl.setPreset(presetId);
      }
      setTab('composition');
    },
    setProvenanceView,
    setMonochromeBlack: (on) => setMonochromeBlack(on, true),
    setEnvelopeDemo: (opts) => {
      if (activeTab !== 'tratto-lab') {
        setTab('tratto-lab');
      }
      if (trattoLabCtrl) {
        trattoLabCtrl.setEnvelopeDemo(opts);
      }
    },
    setZoom: (zoom, panXMm, panYMm) => {
      views.get(activeTab)?.setZoom?.(zoom, panXMm, panYMm);
    },
    getState: () => {
      const viewStates = {} as Record<StudioTabId, Record<string, unknown>>;
      for (const t of TAB_DEFS) {
        viewStates[t.id] = views.get(t.id)?.getState() ?? {};
      }
      const activeCam = views.get(activeTab)?.getCamera?.() ?? {
        zoom: 1,
        panXMm: 0,
        panYMm: 0,
      };
      return {
        activeTab,
        theme: darkTheme ? 'dark' : 'light',
        paperConfig: { ...paperConfig },
        monochromeBlack,
        provenanceView: {
          active: provenanceViewActive,
          filter: provenanceFilter,
        },
        zoom: Number(activeCam.zoom.toFixed(2)),
        camera: {
          zoom: Number(activeCam.zoom.toFixed(2)),
          panXMm: Number(activeCam.panXMm.toFixed(2)),
          panYMm: Number(activeCam.panYMm.toFixed(2)),
        },
        engineCount: PEN_STRATEGY_ORDER.length,
        views: viewStates,
      };
    },
    getMetrologySummary: () => {
      const activeSummary = views.get(activeTab)?.getMetrologySummary() ?? {
        strokeCount: 0,
        totalNodes: 0,
        totalComputeMs: 0,
      };
      return {
        activeTab,
        ...activeSummary,
      };
    },
  };

  window.__HAND_APP__ = api;
  return api;
}
