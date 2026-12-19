/**
 * Confronta 3 — Live Side-by-Side Comparison View (`src/compositore/vCompare.ts`)
 *
 * Displays the exact same live `ScenePopulationSpec` and `SolvedScenePopulation`
 * across all three Compositore UX paradigms simultaneously:
 * - Card A: Tavolo Diretto (pure drafting sheet, >= 85% canvas focus)
 * - Card B: Regole & Campi (active zones/mix/fields summary + Rule-3 1D sparklines)
 * - Card C: Grafo Flusso (solver/bounding-box lens + interactive 7-node status strip 1..7)
 */

import {
  listScenePopulationPresets,
  type ScenePopulationSpec,
  type SpatialFieldAxis,
  type SpatialFieldRule,
  type SpatialFieldTarget,
  type TypeMixMode,
} from '../core/scenePopulation';
import { compileSpineGraph, evalCompiledSpineGraph } from '../core/spineRules';
import { renderMiniCompositionSvg } from './canvasView';
import type {
  ComposerFlowStageId,
  ComposerVersionHandle,
  ComposerViewCallbacks,
  ComposerViewContext,
} from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ATTEMPT_COPY_ID = 'tre-specie-terreno';
const ATTEMPT_VARIATION_ID = 'variazione-tre-specie';
const COPY_PRESET_IDS = new Set<string>([
  'tre-specie-terreno',
  'gomitolo-elicoidale',
  'cespuglio-diagonale-baffi',
  'gradiente-anelli-corallo',
]);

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

interface AttemptBadgeMeta {
  kind: 'copy' | 'variation' | 'custom' | 'blank';
  label: string;
  title: string;
  color: string;
  borderColor: string;
  background: string;
}

function getAttemptBadgeMeta(
  presetKey: string | null,
  spec: ScenePopulationSpec,
  isBlankCanvas: boolean,
): AttemptBadgeMeta {
  if (isBlankCanvas) {
    const sheetShort = formatSheetShort(spec);
    return {
      kind: 'blank',
      label: `Foglio bianco · ${sheetShort}`,
      title: `Foglio bianco pronto (${sheetShort}, ${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)} mm)`,
      color: 'var(--comp-muted)',
      borderColor: 'var(--comp-border-strong)',
      background: 'var(--comp-bg)',
    };
  }
  if (presetKey === ATTEMPT_COPY_ID) {
    return {
      kind: 'copy',
      label: 'Tentativo 1 · Copia esatta',
      title: 'Tentativo 1 — Copia esatta del disegno 094415976 di Gio',
      color: 'var(--comp-blue)',
      borderColor: 'rgba(29, 78, 216, 0.35)',
      background: 'rgba(29, 78, 216, 0.08)',
    };
  }
  if (presetKey === ATTEMPT_VARIATION_ID) {
    return {
      kind: 'variation',
      label: 'Tentativo 2 · Variazione libera',
      title: 'Tentativo 2 — Stessi principi di 094415976, composizione e linee diverse',
      color: 'var(--comp-violet)',
      borderColor: 'rgba(124, 58, 237, 0.38)',
      background: 'rgba(124, 58, 237, 0.09)',
    };
  }
  if (presetKey !== null && COPY_PRESET_IDS.has(presetKey)) {
    return {
      kind: 'copy',
      label: 'Copia fedele · Tavola Gio',
      title: 'Copia fedele da una tavola disegnata da Gio',
      color: 'var(--comp-blue)',
      borderColor: 'rgba(29, 78, 216, 0.28)',
      background: 'rgba(29, 78, 216, 0.06)',
    };
  }
  if (presetKey !== null) {
    return {
      kind: 'variation',
      label: 'Variazione libera',
      title: 'Variazione libera basata sui principi disegnati da Gio',
      color: 'var(--comp-violet)',
      borderColor: 'rgba(124, 58, 237, 0.3)',
      background: 'rgba(124, 58, 237, 0.07)',
    };
  }
  return {
    kind: 'custom',
    label: 'Personalizzata',
    title: 'Composizione modificata rispetto al preset di partenza',
    color: 'var(--comp-text-secondary)',
    borderColor: 'var(--comp-border-strong)',
    background: 'var(--comp-bg)',
  };
}

const MIX_MODE_SHORT: Record<TypeMixMode, string> = {
  single: 'singola',
  'weighted-random': 'pesata',
  cycle: 'ciclo',
  'spatial-gradient': 'gradiente',
  'zone-assigned': 'per zona',
};

const FIELD_TARGET_SHORT: Record<SpatialFieldTarget, string> = {
  scale: 'Scala',
  reachMm: 'Slancio',
  leanDeg: 'Incl.°',
  aspectRatio: 'Prop.',
  loopCount: 'Loop',
  rigidity: 'Rigid.',
  density: 'Dens.',
};

const FIELD_AXIS_SHORT: Record<SpatialFieldAxis, string> = {
  x: 'X',
  y: 'Y',
  radial: 'Rad',
  'along-zone': 'Zona',
  index: '#',
};

interface MiniFlowStageMeta {
  id: ComposerFlowStageId;
  num: number;
  shortLabel: string;
  title: string;
  color: string;
}

const MINI_FLOW_STAGES: readonly MiniFlowStageMeta[] = [
  { id: 'zones', num: 1, shortLabel: 'Aree', title: '1 · Aree di partenza', color: '#047857' },
  { id: 'distribution', num: 2, shortLabel: 'Seme', title: '2 · Distribuzione & Seme', color: '#4338CA' },
  { id: 'archetypes', num: 3, shortLabel: 'Mix', title: '3 · Mix Tipologie', color: '#1D4ED8' },
  { id: 'fields', num: 4, shortLabel: 'Campi', title: '4 · Campi Spaziali (Rule-3)', color: '#7C3AED' },
  { id: 'rigidity', num: 5, shortLabel: 'Steli', title: '5 · Rigidezza & Connettori', color: '#0E7490' },
  { id: 'solver', num: 6, shortLabel: 'Box', title: '6 · Risolutore Bounding Box', color: '#BE123C' },
  { id: 'final', num: 7, shortLabel: 'Foglio', title: '7 · Foglio Finale', color: '#111214' },
];

function fmt(n: number): string {
  return Number.isFinite(n) ? (Math.round(n * 100) / 100).toString() : '0';
}

function formatShortSeed(seed: string | number): string {
  const s = String(seed).trim();
  if (!s) return '—';
  return s.length > 10 ? `${s.slice(0, 9)}…` : s;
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
      return 'Quadrato';
    case 'panoramico':
      return 'Panoramico';
    case 'custom':
      return `${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)} mm`;
  }
}

function createBlankPreviewCaption(sheetShort: string): HTMLSpanElement {
  const cap = document.createElement('span');
  cap.className = 'comp-compare-blank-caption';
  cap.dataset.testid = 'compare-blank-caption';
  cap.textContent = `Foglio bianco · ${sheetShort}`;
  cap.style.position = 'absolute';
  cap.style.pointerEvents = 'none';
  cap.style.padding = '4px 10px';
  cap.style.borderRadius = '999px';
  cap.style.border = '1px solid var(--comp-border)';
  cap.style.background = 'rgba(255, 255, 255, 0.92)';
  cap.style.color = 'var(--comp-muted)';
  cap.style.fontFamily = 'var(--spine-font-mono)';
  cap.style.fontSize = '12px';
  cap.style.fontWeight = '500';
  cap.style.whiteSpace = 'nowrap';
  return cap;
}

function countActiveArchetypes(spec: ScenePopulationSpec): number {
  if (spec.typeMix.mode === 'single') return 1;
  if (spec.typeMix.mode === 'zone-assigned') {
    const ids = new Set<string>();
    for (const z of spec.zones) {
      if (!z.enabled) continue;
      const list = z.assignedArchetypes?.length ? z.assignedArchetypes : spec.typeMix.entries;
      for (const entry of list) {
        if (entry.weight > 0) ids.add(entry.archetypeId);
      }
    }
    return Math.max(1, ids.size);
  }
  const active = spec.typeMix.entries.filter((e) => e.weight > 0);
  return Math.max(1, active.length);
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
  }
  return el;
}

function buildFieldSparklineSvg(field: SpatialFieldRule): SVGSVGElement {
  const W = 96;
  const H = 24;
  const padX = 4;
  const padY = 4;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const svg = svgEl('svg', {
    width: W,
    height: H,
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': `Curva campo ${field.label}`,
  });
  svg.style.flexShrink = '0';
  svg.style.display = 'block';

  // Subtle drafting background frame
  svg.appendChild(
    svgEl('rect', {
      x: 0.5,
      y: 0.5,
      width: W - 1,
      height: H - 1,
      rx: 4,
      fill: '#F7F7F5',
      stroke: '#E4E4E0',
      'stroke-width': 1,
    }),
  );

  // Midline guide
  svg.appendChild(
    svgEl('line', {
      x1: padX,
      y1: H / 2,
      x2: W - padX,
      y2: H / 2,
      stroke: '#E4E4E0',
      'stroke-width': 0.8,
      'stroke-dasharray': '2 2',
    }),
  );

  const compiled = compileSpineGraph(field.knots);
  const sampleCount = 28;
  const samples: Array<{ u: number; v: number }> = [];
  let minSample = Infinity;
  let maxSample = -Infinity;

  for (let i = 0; i < sampleCount; i++) {
    const u = i / (sampleCount - 1);
    const v = evalCompiledSpineGraph(compiled, u).value;
    samples.push({ u, v });
    if (v < minSample) minSample = v;
    if (v > maxSample) maxSample = v;
  }

  let lo = Math.min(field.valueMin, field.valueMax);
  let hi = Math.max(field.valueMin, field.valueMax);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi - lo < 1e-4) {
    lo = Math.min(minSample, maxSample) - 0.5;
    hi = Math.max(minSample, maxSample) + 0.5;
  }
  const span = Math.max(1e-4, hi - lo);
  const mapX = (u: number) => padX + Math.max(0, Math.min(1, u)) * innerW;
  const mapY = (v: number) => {
    const t = Math.max(0, Math.min(1, (v - lo) / span));
    return H - padY - t * innerH;
  };

  const lineCmds: string[] = [];
  for (let i = 0; i < samples.length; i++) {
    const x = mapX(samples[i].u);
    const y = mapY(samples[i].v);
    lineCmds.push(`${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`);
  }
  const linePath = lineCmds.join(' ');
  const areaPath = `${linePath} L ${fmt(mapX(1))} ${fmt(H - padY)} L ${fmt(mapX(0))} ${fmt(H - padY)} Z`;

  svg.appendChild(
    svgEl('path', {
      d: areaPath,
      fill: 'rgba(124, 58, 237, 0.12)',
      stroke: 'none',
    }),
  );

  svg.appendChild(
    svgEl('path', {
      d: linePath,
      fill: 'none',
      stroke: '#7C3AED',
      'stroke-width': 1.6,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );

  // Knot dots along curve
  for (const knot of field.knots) {
    svg.appendChild(
      svgEl('circle', {
        cx: fmt(mapX(knot.u)),
        cy: fmt(mapY(knot.v)),
        r: 1.9,
        fill: '#FFFFFF',
        stroke: '#7C3AED',
        'stroke-width': 1.2,
      }),
    );
  }

  return svg;
}

function formatCompactRange(field: SpatialFieldRule): string {
  const digits = Math.abs(field.valueMax - field.valueMin) <= 4 ? 1 : 0;
  const unit = field.unit || '';
  return `${field.valueMin.toFixed(digits)}–${field.valueMax.toFixed(digits)}${unit}`;
}

export function mountCompareVersion(
  container: HTMLElement,
  initialCtx: ComposerViewContext,
  callbacks: ComposerViewCallbacks,
): ComposerVersionHandle {
  let ctx = initialCtx;
  const presets = listScenePopulationPresets();

  const root = document.createElement('div');
  root.className = 'comp-compare-view';
  root.dataset.testid = 'compare-view';

  // -------------------------------------------------------------------------
  // 1. Top Shared Telemetry & Controls Strip
  // -------------------------------------------------------------------------
  const topBar = document.createElement('div');
  topBar.className = 'comp-compare-bar';

  const leftControls = document.createElement('div');
  leftControls.className = 'comp-context-left';

  const presetWrap = document.createElement('div');
  presetWrap.className = 'comp-pill-wrap';
  presetWrap.dataset.prov = 'U2';
  presetWrap.dataset.provWhy =
    'Preset condivisi (copie fedeli e variazioni libere) derivati dalle tavole di Gio (#95) e dalla grammatica a socket: aggiornano tutte e 3 le viste istantaneamente.';
  presetWrap.dataset.provInline = 'true';
  presetWrap.setAttribute('role', 'group');
  presetWrap.setAttribute('aria-label', 'Composizioni predefinite');

  const presetBtns = new Map<string, HTMLButtonElement>();
  for (const preset of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comp-chip-btn';
    btn.textContent = PRESET_SHORT_LABELS[preset.id] ?? preset.title;
    const hint = PRESET_ATTEMPT_HINTS[preset.id];
    btn.title = hint ? `${preset.title} · ${hint}` : preset.title;
    btn.dataset.presetId = preset.id;
    btn.dataset.testid = `preset-pill-${preset.id}`;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => callbacks.onSelectPreset(preset.id));
    presetBtns.set(preset.id, btn);
    presetWrap.appendChild(btn);
  }

  const toggleAttemptBtn = document.createElement('button');
  toggleAttemptBtn.type = 'button';
  toggleAttemptBtn.className = 'comp-btn';
  toggleAttemptBtn.style.fontWeight = '600';
  toggleAttemptBtn.style.borderColor = 'var(--comp-border-strong)';
  toggleAttemptBtn.dataset.testid = 'btn-toggle-attempt';
  toggleAttemptBtn.dataset.prov = 'U2';
  toggleAttemptBtn.dataset.provWhy =
    'Passa in un clic tra Tentativo 1 (Copia esatta di 094415976) e Tentativo 2 (Variazione libera con gli stessi principi).';
  toggleAttemptBtn.dataset.provInline = 'true';
  toggleAttemptBtn.textContent = 'Confronta Copia ↔ Variazione';
  toggleAttemptBtn.title =
    'Passa in un clic tra Tentativo 1 (Copia esatta) e Tentativo 2 (Variazione libera)';
  toggleAttemptBtn.setAttribute('aria-pressed', 'false');
  toggleAttemptBtn.addEventListener('click', () => {
    const nextId =
      ctx.activePresetKey === ATTEMPT_COPY_ID ? ATTEMPT_VARIATION_ID : ATTEMPT_COPY_ID;
    callbacks.onSelectPreset(nextId);
  });

  const attemptBadgeEl = document.createElement('span');
  attemptBadgeEl.className = 'comp-status-pill';
  attemptBadgeEl.dataset.testid = 'attempt-status-badge';
  attemptBadgeEl.dataset.prov = 'U2';
  attemptBadgeEl.dataset.provWhy =
    'Indica se la composizione attiva è il Tentativo 1 (Copia esatta), il Tentativo 2 (Variazione libera) o una variante personalizzata.';
  attemptBadgeEl.dataset.provInline = 'true';
  attemptBadgeEl.style.cursor = 'default';
  const attemptDotEl = document.createElement('span');
  attemptDotEl.className = 'comp-status-dot';
  attemptDotEl.setAttribute('aria-hidden', 'true');
  const attemptTextEl = document.createElement('span');
  attemptBadgeEl.append(attemptDotEl, attemptTextEl);

  const seedBtn = document.createElement('button');
  seedBtn.type = 'button';
  seedBtn.className = 'comp-btn';
  seedBtn.dataset.testid = 'btn-roll-seed';
  seedBtn.dataset.prov = 'A1';
  seedBtn.dataset.provWhy = 'Genera un nuovo seme deterministico applicato simultaneamente a tutte e 3 le anteprime.';
  seedBtn.dataset.provInline = 'true';
  seedBtn.textContent = '🎲 Seme';
  seedBtn.addEventListener('click', () => callbacks.onRollSeed());

  leftControls.append(presetWrap, toggleAttemptBtn, attemptBadgeEl, seedBtn);

  const telemetryBox = document.createElement('div');
  telemetryBox.className = 'comp-compare-telemetry';
  telemetryBox.dataset.testid = 'compare-telemetry';
  telemetryBox.dataset.prov = 'A2';
  telemetryBox.dataset.provWhy =
    'Telemetria live del risolutore spaziale: numero elementi, conflitti rigidi, incroci morbidi permessi e tempo di calcolo in millisecondi.';
  telemetryBox.dataset.provInline = 'true';

  const elemStatEl = document.createElement('span');
  const rigidBadgeEl = document.createElement('span');
  rigidBadgeEl.className = 'comp-status-pill is-ok';
  rigidBadgeEl.dataset.testid = 'solver-status-badge';
  rigidBadgeEl.style.cursor = 'default';
  const rigidDotEl = document.createElement('span');
  rigidDotEl.className = 'comp-status-dot';
  rigidDotEl.setAttribute('aria-hidden', 'true');
  const rigidTextEl = document.createElement('span');
  rigidBadgeEl.append(rigidDotEl, rigidTextEl);

  const softStatEl = document.createElement('span');
  const msStatEl = document.createElement('span');

  telemetryBox.append(elemStatEl, rigidBadgeEl, softStatEl, msStatEl);
  topBar.append(leftControls, telemetryBox);

  // -------------------------------------------------------------------------
  // 2. 3-Column Live Interactive Comparison Grid
  // -------------------------------------------------------------------------
  const grid = document.createElement('div');
  grid.className = 'comp-compare-grid';

  // --- Card A: Tavolo Diretto ---
  const cardA = document.createElement('article');
  cardA.className = 'comp-compare-card';
  cardA.dataset.testid = 'compare-card-direct';
  cardA.dataset.prov = 'D1';
  cardA.dataset.provWhy =
    'Versione A (Tavolo Diretto): foglio pulito a piena pagina senza pannelli fissi, trascinamento diretto di aree e corpi rigidi.';

  const headA = document.createElement('div');
  headA.className = 'comp-compare-head';
  const titleA = document.createElement('h2');
  titleA.className = 'comp-compare-title';
  titleA.textContent = 'A · Tavolo Diretto';
  const tagA = document.createElement('span');
  tagA.className = 'comp-accordion-badge';
  tagA.textContent = 'Foglio ≥ 85%';
  headA.append(titleA, tagA);

  const subA = document.createElement('p');
  subA.className = 'comp-compare-sub';
  subA.textContent = 'Foglio pulito al 85%+, trascina zone e teste rigide direttamente.';

  const previewA = document.createElement('div');
  previewA.className = 'comp-compare-preview';
  previewA.title = 'Clicca per aprire Tavolo Diretto';
  previewA.style.position = 'relative';
  previewA.style.cursor = 'pointer';
  previewA.addEventListener('click', () => callbacks.onSwitchVersion('direct'));

  const metaA = document.createElement('div');
  metaA.className = 'comp-compare-meta';
  const metaALine = document.createElement('div');
  metaA.appendChild(metaALine);

  const openABtn = document.createElement('button');
  openABtn.type = 'button';
  openABtn.className = 'comp-btn';
  openABtn.dataset.testid = 'compare-open-direct';
  openABtn.textContent = 'Apri Tavolo Diretto →';
  openABtn.style.marginTop = 'auto';
  openABtn.style.alignSelf = 'flex-start';
  openABtn.addEventListener('click', () => callbacks.onSwitchVersion('direct'));

  cardA.append(headA, subA, previewA, metaA, openABtn);

  // --- Card B: Regole & Campi ---
  const cardB = document.createElement('article');
  cardB.className = 'comp-compare-card';
  cardB.dataset.testid = 'compare-card-rules';
  cardB.dataset.prov = 'A1';
  cardB.dataset.provWhy =
    'Versione B (Regole & Campi): 5 card a fisarmonica (1 aperta per volta) con editor grafico 1D Rule-3 per modulazione spaziale.';

  const headB = document.createElement('div');
  headB.className = 'comp-compare-head';
  const titleB = document.createElement('h2');
  titleB.className = 'comp-compare-title';
  titleB.textContent = 'B · Regole & Campi';
  const tagB = document.createElement('span');
  tagB.className = 'comp-accordion-badge';
  tagB.textContent = '5 regole + Rule-3';
  headB.append(titleB, tagB);

  const subB = document.createElement('p');
  subB.className = 'comp-compare-sub';
  subB.textContent = 'Pila ordinata di regole per aree di partenza, mix tipologie e grafici spaziali 1D.';

  const previewB = document.createElement('div');
  previewB.className = 'comp-compare-preview';
  previewB.title = 'Clicca per aprire Regole & Campi';
  previewB.style.position = 'relative';
  previewB.style.cursor = 'pointer';
  previewB.addEventListener('click', () => callbacks.onSwitchVersion('rules'));

  const metaB = document.createElement('div');
  metaB.className = 'comp-compare-meta';
  const metaBSummary = document.createElement('div');
  const sparklineList = document.createElement('div');
  sparklineList.className = 'comp-sparkline-list';
  sparklineList.dataset.testid = 'compare-field-sparklines';
  metaB.append(metaBSummary, sparklineList);

  const openBBtn = document.createElement('button');
  openBBtn.type = 'button';
  openBBtn.className = 'comp-btn';
  openBBtn.dataset.testid = 'compare-open-rules';
  openBBtn.textContent = 'Apri Regole & Campi →';
  openBBtn.style.marginTop = 'auto';
  openBBtn.style.alignSelf = 'flex-start';
  openBBtn.addEventListener('click', () => callbacks.onSwitchVersion('rules'));

  cardB.append(headB, subB, previewB, metaB, openBBtn);

  // --- Card C: Grafo Flusso ---
  const cardC = document.createElement('article');
  cardC.className = 'comp-compare-card';
  cardC.dataset.testid = 'compare-card-flow';
  cardC.dataset.prov = 'A2';
  cardC.dataset.provWhy =
    'Versione C (Grafo Flusso): pipeline visuale a 7 nodi causa→effetto con isolamento spotlight dei volumi di rispetto sul foglio.';

  const headC = document.createElement('div');
  headC.className = 'comp-compare-head';
  const titleC = document.createElement('h2');
  titleC.className = 'comp-compare-title';
  titleC.textContent = 'C · Grafo Flusso';
  const tagC = document.createElement('span');
  tagC.className = 'comp-accordion-badge';
  tagC.textContent = '7 nodi · Spotlight';
  headC.append(titleC, tagC);

  const subC = document.createElement('p');
  subC.className = 'comp-compare-sub';
  subC.textContent = 'Pipeline lineare 1→7 con lente Bounding Box e cassetto mirato per stadio.';

  const previewC = document.createElement('div');
  previewC.className = 'comp-compare-preview';
  previewC.title = 'Clicca per aprire Grafo Flusso';
  previewC.style.position = 'relative';
  previewC.style.cursor = 'pointer';
  previewC.addEventListener('click', () => callbacks.onSwitchVersion('flow'));

  const metaC = document.createElement('div');
  metaC.className = 'comp-compare-meta';

  const miniFlowRow = document.createElement('div');
  miniFlowRow.className = 'comp-mini-flow';
  miniFlowRow.dataset.testid = 'compare-mini-flow';
  miniFlowRow.setAttribute('aria-label', 'Stato 7 nodi della pipeline');

  const miniFlowPills = new Map<
    ComposerFlowStageId,
    { btn: HTMLButtonElement; dot: HTMLSpanElement; label: HTMLSpanElement }
  >();

  for (const stage of MINI_FLOW_STAGES) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'comp-mini-flow-pill';
    pill.dataset.stageId = stage.id;
    pill.title = `${stage.title} — Clicca per aprire questo stadio`;
    pill.style.display = 'inline-flex';
    pill.style.alignItems = 'center';
    pill.style.gap = '4px';
    pill.style.cursor = 'pointer';
    pill.style.color = '#111214';

    const dot = document.createElement('span');
    dot.style.width = '7px';
    dot.style.height = '7px';
    dot.style.borderRadius = '50%';
    dot.style.background = stage.color;
    dot.style.flexShrink = '0';

    const lbl = document.createElement('span');
    lbl.textContent = `${stage.num}`;

    pill.append(dot, lbl);
    pill.addEventListener('click', () => {
      callbacks.onSwitchVersion('flow', { flowStage: stage.id });
    });

    miniFlowPills.set(stage.id, { btn: pill, dot, label: lbl });
    miniFlowRow.appendChild(pill);
  }

  const metaCSummary = document.createElement('div');
  metaC.append(miniFlowRow, metaCSummary);

  const openCBtn = document.createElement('button');
  openCBtn.type = 'button';
  openCBtn.className = 'comp-btn';
  openCBtn.dataset.testid = 'compare-open-flow';
  openCBtn.textContent = 'Apri Grafo Flusso →';
  openCBtn.style.marginTop = 'auto';
  openCBtn.style.alignSelf = 'flex-start';
  openCBtn.addEventListener('click', () => callbacks.onSwitchVersion('flow'));

  cardC.append(headC, subC, previewC, metaC, openCBtn);

  grid.append(cardA, cardB, cardC);
  root.append(topBar, grid);
  container.appendChild(root);

  // -------------------------------------------------------------------------
  // 3. Synchronize All Cards & Live Telemetry
  // -------------------------------------------------------------------------
  function syncUI(): void {
    const { spec, solved } = ctx;
    const tel = solved.telemetry;
    const isBlankCanvas = spec.zones.length === 0 && solved.elements.length === 0;
    const sheetShort = formatSheetShort(spec);
    const blankCaption = `Foglio bianco · ${sheetShort}`;

    // Preset pills
    for (const [id, btn] of presetBtns) {
      const active = ctx.activePresetKey === id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // Attempt badge & 1-click Copia ↔ Variazione toggle pill
    const attemptMeta = getAttemptBadgeMeta(ctx.activePresetKey, spec, isBlankCanvas);
    attemptBadgeEl.dataset.attemptKind = attemptMeta.kind;
    attemptBadgeEl.style.color = attemptMeta.color;
    attemptBadgeEl.style.borderColor = attemptMeta.borderColor;
    attemptBadgeEl.style.background = attemptMeta.background;
    attemptBadgeEl.title = attemptMeta.title;
    attemptTextEl.textContent = attemptMeta.label;

    const isVariationAttempt = ctx.activePresetKey === ATTEMPT_VARIATION_ID;
    toggleAttemptBtn.setAttribute('aria-pressed', isVariationAttempt ? 'true' : 'false');
    toggleAttemptBtn.title =
      ctx.activePresetKey === ATTEMPT_COPY_ID
        ? 'Passa a Tentativo 2 — Variazione libera (stessi principi, composizione e linee diverse)'
        : 'Passa a Tentativo 1 — Copia esatta di 094415976';

    // Seed button
    seedBtn.textContent = `🎲 Seme · ${formatShortSeed(spec.seed)}`;
    seedBtn.title = `Seme attuale: ${String(spec.seed)} — Clicca per rigenerare`;

    // Shared telemetry strip
    const touchWord = tel.rigidPairOverlaps === 1 ? 'tocco' : 'tocchi';
    const confWord = tel.budgetExceededPairs === 1 ? 'conflitto' : 'conflitti';
    rigidBadgeEl.classList.remove('is-ok', 'is-warn', 'is-error');
    if (isBlankCanvas) {
      elemStatEl.textContent = blankCaption;
      rigidTextEl.textContent = 'Pronto';
      rigidBadgeEl.title = `${blankCaption} (${Math.round(spec.sheet.widthMm)}×${Math.round(spec.sheet.heightMm)} mm)`;
      rigidBadgeEl.classList.add('is-ok');
      softStatEl.hidden = true;
      msStatEl.hidden = true;
    } else {
      elemStatEl.textContent = `${tel.elementCount} elem.`;
      rigidTextEl.textContent =
        tel.budgetExceededPairs > 0
          ? `${tel.budgetExceededPairs} ${confWord}`
          : tel.rigidPairOverlaps > 0
            ? `${tel.rigidPairOverlaps} ${touchWord} ok`
            : '0 conflitti';
      rigidBadgeEl.title = `Conflitti fuori budget: ${tel.budgetExceededPairs} · Tocchi rigidi totali: ${tel.rigidPairOverlaps} · Fuori margine: ${tel.outOfMarginCount}`;
      if (tel.budgetExceededPairs > 0) {
        rigidBadgeEl.classList.add('is-error');
      } else if (tel.outOfMarginCount > 0 || spec.solver.iterations === 0) {
        rigidBadgeEl.classList.add('is-warn');
      } else {
        rigidBadgeEl.classList.add('is-ok');
      }
      const crossWord = tel.softCrossingCount === 1 ? 'incrocio morbido' : 'incroci morbidi';
      softStatEl.hidden = false;
      softStatEl.textContent = `${tel.softCrossingCount} ${crossWord}`;
      msStatEl.hidden = false;
      msStatEl.textContent = `${tel.solverMs.toFixed(1)} ms`;
    }
    rigidBadgeEl.dataset.rigidOverlaps = String(tel.rigidPairOverlaps);
    rigidBadgeEl.dataset.budgetExceeded = String(tel.budgetExceededPairs);
    rigidBadgeEl.dataset.softCrossings = String(tel.softCrossingCount);

    // Shared counts
    const enabledZones = spec.zones.filter((z) => z.enabled);
    const activeFields = spec.spatialFields.filter((f) => f.enabled);
    const activeTypes = countActiveArchetypes(spec);
    const lockedCount = solved.elements.filter((e) => e.locked).length;
    const overriddenCount = solved.elements.filter((e) => e.hasManualOverride).length;

    // Card A: Pure final sheet
    previewA.innerHTML = renderMiniCompositionSvg(solved, {
      lens: 'final',
      monochromeBlack: spec.monochromeBlack,
    });
    if (isBlankCanvas) {
      previewA.appendChild(createBlankPreviewCaption(sheetShort));
    }
    const zoneWord = enabledZones.length === 1 ? 'area' : 'aree';
    metaALine.textContent = isBlankCanvas
      ? blankCaption
      : `${sheetShort} · ${enabledZones.length} ${zoneWord} · ${overriddenCount} manuali · ${lockedCount} blocc.`;

    // Card B: Mini live sheet + active zones/mix/fields summary + 1D field sparklines
    previewB.innerHTML = renderMiniCompositionSvg(solved, {
      lens: activeFields.length > 0 ? 'fields' : 'zones',
      monochromeBlack: spec.monochromeBlack,
    });
    if (isBlankCanvas) {
      previewB.appendChild(createBlankPreviewCaption(sheetShort));
    }
    const mixLabel = MIX_MODE_SHORT[spec.typeMix.mode] ?? spec.typeMix.mode;
    const fieldWord = activeFields.length === 1 ? 'campo 1D' : 'campi 1D';
    metaBSummary.textContent = isBlankCanvas
      ? blankCaption
      : `${enabledZones.length} ${zoneWord} · mix ${mixLabel} (${activeTypes} tipi) · ${activeFields.length} ${fieldWord}`;

    sparklineList.replaceChildren();
    if (activeFields.length === 0) {
      const emptyNote = document.createElement('div');
      emptyNote.className = 'comp-compare-sub';
      emptyNote.textContent = isBlankCanvas
        ? 'Foglio pronto — apri per aggiungere aree o curve Rule-3.'
        : 'Nessun campo 1D attivo — apri per creare una curva Rule-3.';
      sparklineList.appendChild(emptyNote);
    } else {
      const visibleFields = activeFields.slice(0, 2);
      for (const field of visibleFields) {
        const row = document.createElement('div');
        row.className = 'comp-sparkline-row';
        row.style.minWidth = '0';

        const nameSpan = document.createElement('span');
        nameSpan.textContent = `${FIELD_TARGET_SHORT[field.target]} (${FIELD_AXIS_SHORT[field.axis]})`;
        nameSpan.style.whiteSpace = 'nowrap';

        const sparkSvg = buildFieldSparklineSvg(field);

        const rangeSpan = document.createElement('span');
        rangeSpan.textContent = formatCompactRange(field);
        rangeSpan.style.color = 'var(--comp-muted)';
        rangeSpan.style.whiteSpace = 'nowrap';

        row.append(nameSpan, sparkSvg, rangeSpan);
        sparklineList.appendChild(row);
      }
      if (activeFields.length > 2) {
        const moreEl = document.createElement('div');
        moreEl.className = 'comp-compare-sub';
        moreEl.textContent = `+${activeFields.length - 2} altri campi attivi`;
        sparklineList.appendChild(moreEl);
      }
    }

    // Card C: Solver / bounding-box lens + 7-node colored status strip
    previewC.innerHTML = renderMiniCompositionSvg(solved, {
      lens: 'solver',
      monochromeBlack: spec.monochromeBlack,
    });
    if (isBlankCanvas) {
      previewC.appendChild(createBlankPreviewCaption(sheetShort));
    }

    const solverBypassed = spec.solver.iterations === 0;
    const stageTooltips: Record<ComposerFlowStageId, string> = {
      zones: isBlankCanvas
        ? '1 · Aree di partenza: nessuna area (foglio bianco)'
        : `1 · Aree di partenza: ${enabledZones.length} ${zoneWord}`,
      distribution: isBlankCanvas
        ? `2 · Distribuzione & Seme: ${spec.seed} (foglio bianco)`
        : `2 · Distribuzione & Seme: ${spec.seed} (${tel.elementCount} elem.)`,
      archetypes: `3 · Mix Tipologie: ${activeTypes} tipi (${mixLabel})`,
      fields: `4 · Campi Spaziali: ${activeFields.length} attivi`,
      rigidity: `5 · Rigidezza & Connettori: elasticità ${Math.round(spec.solver.stemElasticity * 100)}%`,
      solver: solverBypassed
        ? '6 · Risolutore Box: saltato (0 iterazioni)'
        : tel.budgetExceededPairs > 0
          ? `6 · Risolutore Box: ${tel.budgetExceededPairs} ${confWord} · ${tel.iterationsRun} iter.`
          : tel.rigidPairOverlaps > 0
            ? `6 · Risolutore Box: 0 conflitti (${tel.rigidPairOverlaps} ${touchWord} ok) · ${tel.iterationsRun} iter.`
            : `6 · Risolutore Box: 0 conflitti · ${tel.iterationsRun} iter.`,
      final: isBlankCanvas
        ? `7 · Foglio Finale: ${blankCaption}`
        : `7 · Foglio Finale: ${sheetShort} · ${tel.elementCount} elem.`,
    };

    for (const stage of MINI_FLOW_STAGES) {
      const entry = miniFlowPills.get(stage.id);
      if (!entry) continue;
      entry.btn.title = `${stageTooltips[stage.id]} — Clicca per aprire`;
      if (stage.id === 'solver') {
        const color = solverBypassed
          ? '#B45309'
          : tel.budgetExceededPairs > 0
            ? '#BE123C'
            : '#047857';
        entry.dot.style.background = color;
        entry.btn.style.borderStyle = solverBypassed ? 'dashed' : 'solid';
        entry.btn.style.borderColor = solverBypassed
          ? 'rgba(180, 83, 9, 0.55)'
          : tel.budgetExceededPairs > 0
            ? 'rgba(190, 18, 60, 0.5)'
            : 'var(--comp-border)';
        entry.label.textContent = solverBypassed ? '6 off' : '6';
      } else {
        entry.dot.style.background = stage.color;
        entry.btn.style.borderStyle = 'solid';
        entry.btn.style.borderColor = 'var(--comp-border)';
        entry.label.textContent = `${stage.num}`;
      }
    }

    const solverSummary = isBlankCanvas
      ? blankCaption
      : solverBypassed
        ? 'Risolutore saltato (0 iter.)'
        : `Risolutore: ${tel.iterationsRun}/${spec.solver.iterations} iter. · Elasticità ${Math.round(spec.solver.stemElasticity * 100)}%`;
    metaCSummary.textContent = solverSummary;
  }

  syncUI();

  return {
    id: 'compare',
    update(nextCtx: ComposerViewContext): void {
      ctx = nextCtx;
      syncUI();
    },
    destroy(): void {
      root.remove();
    },
  };
}
