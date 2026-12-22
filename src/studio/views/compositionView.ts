import type {
  CompositionScene,
  Continuity,
  EvaluatedStroke,
  PaperSheetTone,
  PenStrategyId,
  SocketFrame,
  Stroke,
  StrokeRenderOverlays,
  Vec2,
  WobbleConfig,
} from '../../core/index';
import {
  composeModuleChain,
  computeSpineBounds,
  createSocket,
  dividePureSpine,
} from '../../core/index';
import {
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  evaluateScene,
  renderSceneToCanvas,
} from '../../pen/index';
import {
  NESTED_CHAIN_DEFAULT_REPEAT_SCALE,
  PRESET_SCENE_CATALOG,
  PRESET_SCENE_IDS,
  type PresetSceneId,
  buildFioreCampana,
  buildFioreRadiale,
  buildPresetScene,
  composeMeadow,
  createGamboSModule,
  nestedChainModuleSizes,
} from '../../composition/index';
import type { StudioContext, StudioViewController } from '../app';
import {
  computeMacroPxPerMm,
  createCanvasCameraController,
  mountZoomToolbar,
} from '../camera';
import { applyProvAttrs, getPresetProvenance, provAttrs } from '../provenance';

export type CompositionPresetOrChain = PresetSceneId | 'nested-chain';

export interface CompositionViewController extends StudioViewController {
  setPreset(presetId: CompositionPresetOrChain): void;
}

const ORDERED_SCENE_OPTIONS: ReadonlyArray<{
  id: CompositionPresetOrChain;
  label: string;
  group: 'plates' | 'builders' | 'diagnostics';
}> = [
  { id: 'abstract-bw-study', label: 'Studio Astratto B&W · Connessioni (Default)', group: 'plates' },
  { id: 'herbarium-plate', label: 'Erbario · Papaver Plate (Showstopper)', group: 'plates' },
  { id: 'cursive-grows-flower', label: 'Fiore · Cursive Grows Into Flora (G2)', group: 'plates' },
  { id: 'gessi-on-slate', label: 'Gessi e Fiore · su ardesia (Dark Slate)', group: 'plates' },
  { id: 'meadow-composed', label: 'Composed Botanical Meadow (Solver)', group: 'builders' },
  { id: 'nested-chain', label: 'Nested Module Chain (Gambo_S → Gambo_S → Fiore)', group: 'builders' },
  { id: 'tratto-macro-sheet', label: 'Tratto Macro Inspection Sheet (12 Panels)', group: 'diagnostics' },
  { id: 'tratto-matrix', label: 'Atlante del Tratto (30 Engines)', group: 'diagnostics' },
  { id: 'continuity-stress', label: 'Continuity & Clamp Stress Lab', group: 'diagnostics' },
  { id: 'all-engines-showcase', label: 'All-Engines Studio Sampler', group: 'plates' },
  { id: 'calligraphy-flow', label: 'Calligraphy Flow · Segno B1', group: 'plates' },
];

function isPresetSceneId(id: string): id is PresetSceneId {
  return (PRESET_SCENE_IDS as readonly string[]).includes(id);
}

export function createCompositionView(
  container: HTMLElement,
  ctx: StudioContext,
): CompositionViewController {
  let activePreset: CompositionPresetOrChain = 'abstract-bw-study';
  let enforceNonOverlap = true;
  let plantCount = 5;
  let divisionCount = 5;
  let wobbleAmpMm = 0.26;
  let primaryPen: PenStrategyId = 's1-fineliner-308';
  let accentPen: PenStrategyId = 's3-woody-wet';
  let overridePlatePens = false;
  let chainCount = 2;
  // Rule 7 (#50): repeated modules are 1:1 unless Gio explicitly sets another factor.
  let chainRepeatScale = NESTED_CHAIN_DEFAULT_REPEAT_SCALE;
  let chainFlowerKind: 'radiale' | 'campana' = 'campana';
  let continuity: Continuity = 'G2';
  let seed = 'erbario-01';

  const overlays: StrokeRenderOverlays = {
    headBounds: false,
    divisionDots: false,
    sockets: false,
    pureSpine: false,
    curvatureComb: false,
    metricLines: false,
  };

  let progress = 1;
  let playing = false;
  let playRaf: number | null = null;
  let playLastTs = 0;

  // Track automatic sheetTone & monochrome switching (e.g. gessi-on-slate -> slate) without fighting user
  let autoSwitchedFromTone: PaperSheetTone | null = null;
  let autoSwitchedFromMono: boolean | null = null;
  let suppressPaperCallback = false;

  let lastScene: CompositionScene | null = null;
  let lastEvaluated: EvaluatedStroke[] = [];

  const initialPresetProv = getPresetProvenance(activePreset);

  container.innerHTML = `
    <div class="workspace-grid">
      <aside class="control-rail">
        <div class="atelier-card" data-role="preset-select-card" ${provAttrs(initialPresetProv.id, initialPresetProv.reason)}>
          <div class="section-label">Composition Scene (10 Presets + Chain Builder)</div>
          <select class="atelier-select" data-testid="composition-preset-select" aria-label="Composition Scene Preset">
            <optgroup label="Editorial &amp; Botanical Plates">
              ${ORDERED_SCENE_OPTIONS.filter((o) => o.group === 'plates')
                .map(
                  (o) =>
                    `<option value="${o.id}"${o.id === activePreset ? ' selected' : ''}>${ctx.escapeHtml(o.label)}</option>`,
                )
                .join('')}
            </optgroup>
            <optgroup label="Interactive Parametric Builders">
              ${ORDERED_SCENE_OPTIONS.filter((o) => o.group === 'builders')
                .map(
                  (o) =>
                    `<option value="${o.id}"${o.id === activePreset ? ' selected' : ''}>${ctx.escapeHtml(o.label)}</option>`,
                )
                .join('')}
            </optgroup>
            <optgroup label="Diagnostic &amp; Atlas Plates">
              ${ORDERED_SCENE_OPTIONS.filter((o) => o.group === 'diagnostics')
                .map(
                  (o) =>
                    `<option value="${o.id}"${o.id === activePreset ? ' selected' : ''}>${ctx.escapeHtml(o.label)}</option>`,
                )
                .join('')}
            </optgroup>
          </select>
          <p class="card-subtitle" data-role="scene-desc" style="margin-top:8px;"></p>
        </div>

        <div class="atelier-card" style="display:flex;flex-direction:column;gap:11px;" ${provAttrs('user-inherited', 'Controlli composizione Alberi / Segno: solver anti-collisione corolle, punti divisione non distruttivi (dividePureSpine), wobble steli e continuità socket.')}>
          <div class="section-label" style="margin:0;">Botanical &amp; Spatial Solver Controls</div>

          <label class="check-pill" style="justify-content:space-between;width:100%;">
            <span>Non-Overlap Flower Head Solver</span>
            <input type="checkbox" checked data-testid="toggle-non-overlap" />
          </label>

          <div class="slider-row">
            <div class="slider-head">
              <span class="slider-label">Plant Count (Meadow)</span>
              <span class="slider-value" data-role="plant-count-val">${plantCount}</span>
            </div>
            <input type="range" min="3" max="10" step="1" value="${plantCount}" data-role="plant-count" />
          </div>

          <div class="slider-row">
            <div class="slider-head">
              <span class="slider-label">Decoupled Division Dots (<code>dividePureSpine</code>)</span>
              <span class="slider-value" data-role="div-count-val">${divisionCount}</span>
            </div>
            <input type="range" min="0" max="8" step="1" value="${divisionCount}" data-role="div-count" />
          </div>

          <div class="slider-row">
            <div class="slider-head">
              <span class="slider-label">Stem Wobble Amp</span>
              <span class="slider-value" data-role="wobble-val">${wobbleAmpMm.toFixed(2)} mm</span>
            </div>
            <input type="range" min="0" max="0.80" step="0.02" value="${wobbleAmpMm.toFixed(2)}" data-role="wobble-slider" />
          </div>

          <div data-role="chain-controls" style="display:none;flex-direction:column;gap:10px;padding-top:8px;border-top:1px solid var(--border);">
            <div class="slider-row">
              <div class="slider-head">
                <span class="slider-label">Nested <code>Gambo_S</code> Chain Count</span>
                <span class="slider-value" data-role="chain-count-val">${chainCount}</span>
              </div>
              <input type="range" min="1" max="4" step="1" value="${chainCount}" data-role="chain-count" />
            </div>

            <div class="slider-row" ${provAttrs('user-explicit', 'Gio (#50): ripetere un oggetto non lo rimpicciolisce. Ogni ripetizione parte in scala 1:1; un fattore diverso si sceglie solo da qui.')}>
              <div class="slider-head">
                <span class="slider-label">Scale per Repetition (1.00 = 1:1, no shrinking)</span>
                <span class="slider-value" data-role="chain-repeat-scale-val">${chainRepeatScale.toFixed(2)}×</span>
              </div>
              <input type="range" min="0.60" max="1.40" step="0.02" value="${chainRepeatScale.toFixed(2)}" data-role="chain-repeat-scale" />
            </div>

            <div>
              <div class="slider-head" style="margin-bottom:4px;">
                <span class="slider-label">Terminal Flower Head</span>
              </div>
              <div class="segmented" style="width:100%;" role="group" aria-label="Chain Flower Head Kind">
                <button type="button" class="segmented-btn is-active" style="flex:1;" data-flower-kind="campana">Fiore Campana</button>
                <button type="button" class="segmented-btn" style="flex:1;" data-flower-kind="radiale">Fiore Radiale</button>
              </div>
            </div>
          </div>

          <div>
            <div class="slider-head" style="margin-bottom:4px;">
              <span class="slider-label">Module Continuity</span>
            </div>
            <div class="segmented" style="width:100%;" role="group" aria-label="Module Continuity">
              ${(['G0', 'G1', 'C1', 'G2'] as const)
                .map(
                  (c) =>
                    `<button type="button" class="segmented-btn${c === continuity ? ' is-active' : ''}" style="flex:1;" data-comp-cont="${c}">${c}</button>`,
                )
                .join('')}
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:6px;">
            <input type="text" class="atelier-input" value="${seed}" data-role="comp-seed" aria-label="Composition Seed" />
            <button type="button" class="btn btn-sm" data-role="comp-seed-rand">Randomize</button>
          </div>
        </div>

        <div class="atelier-card" style="display:flex;flex-direction:column;gap:10px;" ${provAttrs('user-explicit', 'Scelta strumenti Primario e Accento (tutti i 30 motori) da abbinare a steli, lavature e composizioni.')}>
          <div class="section-label" style="margin:0;">Primary &amp; Accent Media</div>

          <div>
            <label class="slider-head" style="margin-bottom:4px;">
              <span class="slider-label">Primary Pen (Structure / Stems)</span>
            </label>
            <select class="atelier-select" data-role="comp-primary-pen" aria-label="Primary Composition Pen"></select>
          </div>

          <div>
            <label class="slider-head" style="margin-bottom:4px;">
              <span class="slider-label">Accent Pen (Washes / Petals)</span>
            </label>
            <select class="atelier-select" data-role="comp-accent-pen" aria-label="Accent Composition Pen"></select>
          </div>

          <label class="check-pill" style="justify-content:space-between;width:100%;" data-role="override-plate-wrap">
            <span>Override curated plate pens</span>
            <input type="checkbox" data-role="override-plate-pens" />
          </label>
        </div>

        <div class="atelier-card" ${provAttrs('agent-math-infra', 'Overlay diagnostici: sfere di collisione, division dots su spina pura, socket di continuità, pettine di curvatura e linee metriche.')}>
          <div class="section-label">Diagnostic Overlays</div>
          <div class="overlay-strip">
            <label class="check-pill"><input type="checkbox" data-comp-overlay="headBounds" />Head Bounds</label>
            <label class="check-pill"><input type="checkbox" data-comp-overlay="divisionDots" />Division Dots</label>
            <label class="check-pill"><input type="checkbox" data-comp-overlay="sockets" />Sockets</label>
            <label class="check-pill"><input type="checkbox" data-comp-overlay="pureSpine" />Pure Spine</label>
            <label class="check-pill"><input type="checkbox" data-comp-overlay="curvatureComb" />Curvature Comb</label>
            <label class="check-pill"><input type="checkbox" data-comp-overlay="metricLines" />Metric Lines</label>
          </div>
        </div>
      </aside>

      <div class="stage-column">
        <div class="atelier-card atelier-card-tight">
          <div class="stage-toolbar">
            <div>
              <strong data-role="comp-title" style="font-family:var(--font-serif);font-size:16px;">Studio Astratto B&amp;W · Connessioni</strong>
              <div class="card-subtitle" data-role="comp-subtitle"></div>
            </div>
            <div class="stage-toolbar-group" ${provAttrs('user-inherited', 'Esportazione composizione completa in SVG, PNG alla risoluzione scelta e Segno Stroke JSON.', true)}>
              <button type="button" class="btn btn-sm" data-testid="composition-export-svg">Export SVG</button>
              <button type="button" class="btn btn-sm btn-primary" data-testid="composition-export-png">Export PNG</button>
              <button type="button" class="btn btn-sm" data-testid="composition-export-json">Export Stroke JSON</button>
            </div>
          </div>
          <div class="stage-zoom-row" data-role="comp-zoom-host"></div>
        </div>

        <div class="canvas-frame">
          <div class="canvas-frame-header">
            <span class="canvas-frame-title" data-role="comp-canvas-title">Composition Sheet</span>
            <div class="chip-row" data-role="comp-badges"></div>
          </div>
          <div class="canvas-wrap" data-role="comp-canvas-wrap">
            <canvas data-testid="composition-canvas"></canvas>
          </div>
          <div class="canvas-frame-footer">
            <span data-role="comp-foot-l">—</span>
            <span data-role="comp-foot-r">—</span>
          </div>
        </div>

        <div class="atelier-card atelier-card-tight" ${provAttrs('agent-experimental', 'Riproduzione animata della tavola in ordine di tracciamento dei tratti.')}>
          <div class="playback-bar">
            <button type="button" class="btn btn-sm btn-teal" data-role="comp-play">Play</button>
            <button type="button" class="btn btn-sm" data-role="comp-replay">Replay</button>
            <input type="range" class="playback-slider" min="0" max="1" step="0.004" value="1" data-role="comp-scrubber" aria-label="Composition Playback Progress" />
            <span class="playback-readout" data-role="comp-progress-val">100%</span>
          </div>
        </div>
      </div>
    </div>
  `;

  const presetSelectCard = container.querySelector<HTMLElement>('[data-role="preset-select-card"]')!;
  const presetSelect = container.querySelector<HTMLSelectElement>('[data-testid="composition-preset-select"]')!;
  const sceneDescEl = container.querySelector<HTMLElement>('[data-role="scene-desc"]')!;
  const nonOverlapCb = container.querySelector<HTMLInputElement>('[data-testid="toggle-non-overlap"]')!;
  const plantCountInput = container.querySelector<HTMLInputElement>('[data-role="plant-count"]')!;
  const plantCountVal = container.querySelector<HTMLElement>('[data-role="plant-count-val"]')!;
  const divCountInput = container.querySelector<HTMLInputElement>('[data-role="div-count"]')!;
  const divCountVal = container.querySelector<HTMLElement>('[data-role="div-count-val"]')!;
  const wobbleSlider = container.querySelector<HTMLInputElement>('[data-role="wobble-slider"]')!;
  const wobbleVal = container.querySelector<HTMLElement>('[data-role="wobble-val"]')!;
  const chainControlsBox = container.querySelector<HTMLElement>('[data-role="chain-controls"]')!;
  const chainCountInput = container.querySelector<HTMLInputElement>('[data-role="chain-count"]')!;
  const chainCountVal = container.querySelector<HTMLElement>('[data-role="chain-count-val"]')!;
  const chainRepeatScaleInput = container.querySelector<HTMLInputElement>('[data-role="chain-repeat-scale"]')!;
  const chainRepeatScaleVal = container.querySelector<HTMLElement>('[data-role="chain-repeat-scale-val"]')!;
  const flowerKindBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-flower-kind]'));
  const contBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-comp-cont]'));
  const seedInput = container.querySelector<HTMLInputElement>('[data-role="comp-seed"]')!;
  const seedRandBtn = container.querySelector<HTMLButtonElement>('[data-role="comp-seed-rand"]')!;
  const primaryPenSelect = container.querySelector<HTMLSelectElement>('[data-role="comp-primary-pen"]')!;
  const accentPenSelect = container.querySelector<HTMLSelectElement>('[data-role="comp-accent-pen"]')!;
  const overridePlateCb = container.querySelector<HTMLInputElement>('[data-role="override-plate-pens"]')!;
  const overridePlateWrap = container.querySelector<HTMLElement>('[data-role="override-plate-wrap"]')!;
  const overlayCbs = Array.from(container.querySelectorAll<HTMLInputElement>('[data-comp-overlay]'));

  const zoomHost = container.querySelector<HTMLElement>('[data-role="comp-zoom-host"]')!;
  const compTitleEl = container.querySelector<HTMLElement>('[data-role="comp-title"]')!;
  const compSubEl = container.querySelector<HTMLElement>('[data-role="comp-subtitle"]')!;
  const compCanvasTitle = container.querySelector<HTMLElement>('[data-role="comp-canvas-title"]')!;
  const compBadgesEl = container.querySelector<HTMLElement>('[data-role="comp-badges"]')!;
  const compWrap = container.querySelector<HTMLElement>('[data-role="comp-canvas-wrap"]')!;
  const canvas = container.querySelector<HTMLCanvasElement>('[data-testid="composition-canvas"]')!;
  const compFootL = container.querySelector<HTMLElement>('[data-role="comp-foot-l"]')!;
  const compFootR = container.querySelector<HTMLElement>('[data-role="comp-foot-r"]')!;

  const playBtn = container.querySelector<HTMLButtonElement>('[data-role="comp-play"]')!;
  const replayBtn = container.querySelector<HTMLButtonElement>('[data-role="comp-replay"]')!;
  const scrubber = container.querySelector<HTMLInputElement>('[data-role="comp-scrubber"]')!;
  const progressVal = container.querySelector<HTMLElement>('[data-role="comp-progress-val"]')!;

  const exportSvgBtn = container.querySelector<HTMLButtonElement>('[data-testid="composition-export-svg"]')!;
  const exportPngBtn = container.querySelector<HTMLButtonElement>('[data-testid="composition-export-png"]')!;
  const exportJsonBtn = container.querySelector<HTMLButtonElement>('[data-testid="composition-export-json"]')!;

  let activeRasterPxPerMm = 14;
  const cameraCtrl = createCanvasCameraController({
    basePxPerMm: () => (activePreset === 'tratto-matrix' ? 8 : 14),
    getBoundsMm: () => lastScene?.boundsMm,
    onCameraChange: () => {
      renderCanvasOnly();
    },
    onMacroReEval: (targetPx) => {
      activeRasterPxPerMm = targetPx;
      evaluateAndRender();
    },
  });
  mountZoomToolbar(zoomHost, cameraCtrl);
  cameraCtrl.attachCanvas({
    canvas,
    getScene: () => lastScene,
    getPaddingMm: () => 6,
  });

  ctx.populatePenSelect(primaryPenSelect, primaryPen, 'all');
  ctx.populatePenSelect(accentPenSelect, accentPen, 'all');

  function syncOverlayCheckboxes(): void {
    for (const cb of overlayCbs) {
      const key = cb.dataset.compOverlay as keyof StrokeRenderOverlays;
      cb.checked = Boolean(overlays[key]);
    }
  }

  function buildNestedChainScene(): CompositionScene {
    const paper = ctx.getPaperConfig();
    const ink = ctx.resolveVisibleInkColor(
      primaryPen,
      PEN_PRESETS[primaryPen].defaultInkColor,
      paper.sheetTone,
    );
    const accentInk = ctx.resolveVisibleInkColor(
      accentPen,
      PEN_PRESETS[accentPen].defaultInkColor,
      paper.sheetTone,
    );

    const wobbleCfg: Partial<WobbleConfig> | undefined =
      wobbleAmpMm > 1e-4
        ? {
            normalAmpMm: wobbleAmpMm,
            normalFreq: 2.2,
            curvatureAmp: wobbleAmpMm * 0.14,
            curvatureFreq: 1.6,
            endpointWindowPower: 2,
          }
        : undefined;

    const origin = createSocket({ x: 40, y: 6 }, { x: 0.12, y: 0.99 }, 'free', continuity, 0);
    const modules = [];
    const moduleSizes = nestedChainModuleSizes(chainCount, chainRepeatScale);
    for (let i = 0; i < chainCount; i++) {
      modules.push(
        createGamboSModule(`Gambo_S_${i + 1}`, {
          lengthMm: moduleSizes[i].lengthMm,
          swayMm: moduleSizes[i].swayMm,
          divisionCount,
          includeLeaves: divisionCount > 0,
          penId: primaryPen,
          inkColor: ink,
          continuity,
          isBasalRoot: i === 0,
          includeBasalSheath: i === 0,
          wobble: wobbleCfg,
          idPrefix: `nested-gambo-${i}`,
        }),
      );
    }

    const chained = composeModuleChain(origin, modules, continuity, `${seed}:chain`);
    const allStrokes: Stroke[] = [...chained.strokes];
    const sockets: Array<SocketFrame & { label?: string }> = [...chained.sockets];

    // Also re-verify decoupled division dots strictly on pure stem spines via dividePureSpine
    const verifiedDots: Array<{ pos: Vec2; label?: string }> = [];
    let dotCounter = 1;
    for (const st of chained.strokes) {
      if (st.meta?.role === 'stem' && divisionCount > 0) {
        const stations = dividePureSpine(st.spine, divisionCount, 0.15, 0.16);
        for (const s of stations) {
          verifiedDots.push({ pos: { x: s.pos.x, y: s.pos.y }, label: `d${dotCounter++}` });
        }
      }
    }

    const headBuilt =
      chainFlowerKind === 'campana'
        ? buildFioreCampana(
            chained.finalExit,
            {
              radiusMm: 14,
              droopDeg: 18,
              penId: primaryPen,
              accentPenId: accentPen,
              inkColor: ink,
              accentColor: accentInk,
              wobble: wobbleCfg,
              idPrefix: 'nested-fiore-campana',
            },
            `${seed}:fiore`,
          )
        : buildFioreRadiale(
            chained.finalExit,
            {
              petalCount: 10,
              radiusMm: 14.5,
              layers: 2,
              petalShape: 'anemone',
              penId: primaryPen,
              accentPenId: accentPen,
              inkColor: ink,
              accentColor: accentInk,
              wobble: wobbleCfg,
              idPrefix: 'nested-fiore-radiale',
            },
            `${seed}:fiore`,
          );

    for (const st of headBuilt.strokes) {
      allStrokes.push({ ...st, order: allStrokes.length });
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const st of allStrokes) {
      const b = computeSpineBounds(st.spine);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    minX = Math.min(minX, headBuilt.center.x - headBuilt.radiusMm);
    minY = Math.min(minY, headBuilt.center.y - headBuilt.radiusMm);
    maxX = Math.max(maxX, headBuilt.center.x + headBuilt.radiusMm);
    maxY = Math.max(maxY, headBuilt.center.y + headBuilt.radiusMm);

    const chainLabel = Array.from({ length: chainCount }, () => 'Gambo_S').join(' → ');
    return {
      id: `nested-chain-${chainCount}-${chainFlowerKind}`,
      title: `Nested Module Chain (${chainLabel} → ${chainFlowerKind === 'campana' ? 'FioreCampana' : 'FioreRadiale'})`,
      subtitle: `${continuity} socket continuity · ${divisionCount} decoupled dividePureSpine dots per stem · ${PEN_PRESETS[primaryPen].shortLabel} + ${PEN_PRESETS[accentPen].shortLabel}`,
      boundsMm: {
        x: minX - 8,
        y: minY - 8,
        width: Math.max(50, maxX - minX + 16),
        height: Math.max(50, maxY - minY + 16),
      },
      strokes: allStrokes,
      sockets,
      divisionDots: verifiedDots,
      headBounds: [
        {
          center: headBuilt.center,
          radiusMm: headBuilt.radiusMm,
          label: chainFlowerKind === 'campana' ? 'Campana' : 'Radiale',
          collided: false,
        },
      ],
      metadata: {
        presetId: 'nested-chain',
        chainCount,
        chainRepeatScale,
        divisionCount,
        overlapCount: 0,
      },
    };
  }

  function buildActiveScene(): CompositionScene {
    const paper = ctx.getPaperConfig();
    if (activePreset === 'nested-chain') {
      return buildNestedChainScene();
    }

    if (activePreset === 'meadow-composed') {
      return composeMeadow({
        plantCount,
        widthMm: Math.max(150, plantCount * 30),
        minGapMm: 4,
        enforceNonOverlap,
        primaryPen,
        accentPen,
        inkColor: ctx.resolveVisibleInkColor(
          primaryPen,
          PEN_PRESETS[primaryPen].defaultInkColor,
          paper.sheetTone,
        ),
        accentColor: ctx.resolveVisibleInkColor(
          accentPen,
          PEN_PRESETS[accentPen].defaultInkColor,
          paper.sheetTone,
        ),
        divisionCount,
        wobbleAmpMm,
        continuity,
        seed,
      });
    }

    const useOverridePen =
      overridePlatePens ||
      activePreset === 'continuity-stress' ||
      activePreset === 'calligraphy-flow';

    return buildPresetScene(activePreset, {
      ...(useOverridePen ? { penId: primaryPen } : {}),
      seed,
      continuity,
      enforceNonOverlap,
      wobbleAmpMm,
    });
  }

  function applyRecommendedDefaultsForPreset(id: CompositionPresetOrChain): void {
    const isChain = id === 'nested-chain';
    const isMeadow = id === 'meadow-composed';
    chainControlsBox.style.display = isChain ? 'flex' : 'none';
    overridePlateWrap.style.display = isChain || isMeadow ? 'none' : 'flex';

    // Update provenance tag of scene selector card to match the active preset
    const presetProv = getPresetProvenance(id);
    applyProvAttrs(presetSelectCard, presetProv.id, presetProv.reason);
    if (ctx.isProvenanceViewActive()) {
      ctx.refreshProvenanceCounts();
    }

    // Update recommended overlays gently on preset switch
    const rec = isPresetSceneId(id)
      ? PRESET_SCENE_CATALOG[id].recommendedOverlays
      : { sockets: true, divisionDots: true, headBounds: true };

    overlays.headBounds = Boolean(rec?.headBounds);
    overlays.divisionDots = Boolean(rec?.divisionDots);
    overlays.sockets = Boolean(rec?.sockets);
    overlays.pureSpine = Boolean(rec?.pureSpine);
    overlays.curvatureComb = Boolean(rec?.curvatureComb);
    overlays.metricLines = Boolean(rec?.metricLines);
    syncOverlayCheckboxes();

    sceneDescEl.textContent = isPresetSceneId(id)
      ? PRESET_SCENE_CATALOG[id].description
      : 'Interactive modular graph chaining N Gambo_S segments via composeModuleChain with decoupled dividePureSpine leaf dots and a terminal Fiore head.';

    // Auto-apply scene's preferred sheetTone (e.g., gessi-on-slate -> 'slate') cleanly
    const currentTone = ctx.getPaperConfig().sheetTone;
    if (id === 'gessi-on-slate') {
      if (currentTone !== 'slate') {
        autoSwitchedFromTone = currentTone;
        autoSwitchedFromMono = ctx.isMonochromeBlack();
        suppressPaperCallback = true;
        ctx.setPaperSheetTone('slate');
        suppressPaperCallback = false;
      }
    } else if (autoSwitchedFromTone !== null && currentTone === 'slate') {
      const restoreTone = autoSwitchedFromTone;
      const restoreMono = autoSwitchedFromMono;
      autoSwitchedFromTone = null;
      autoSwitchedFromMono = null;
      suppressPaperCallback = true;
      ctx.setPaperSheetTone(restoreTone);
      if (restoreMono === true) {
        ctx.setMonochromeBlack(true, true);
      }
      suppressPaperCallback = false;
    } else if (id === 'abstract-bw-study' && currentTone === 'slate') {
      suppressPaperCallback = true;
      ctx.setPaperSheetTone('white');
      ctx.setMonochromeBlack(true, true);
      suppressPaperCallback = false;
    }
  }

  function renderCanvasOnly(): void {
    if (!lastScene) return;
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;

    const cssW = Math.max(300, compWrap.clientWidth || 820);
    const aspect =
      lastScene.boundsMm.width / Math.max(10, lastScene.boundsMm.height);
    const targetH = Math.round(cssW / Math.max(0.85, Math.min(2.1, aspect)));
    const cssH = Math.max(380, Math.min(580, targetH));

    const dpr = ctx.sizeCanvas(canvas, cssW, cssH);
    const c2d = canvas.getContext('2d');
    if (c2d) {
      renderSceneToCanvas(c2d, lastScene, lastEvaluated, {
        guides: ctx.getScreenGuides(),
        widthPx: cssW,
        heightPx: cssH,
        dpr,
        dark: isSlate,
        sheetTone: paper.sheetTone,
        paperConfig: paper,
        progress,
        overlays,
        paddingMm: 6,
        camera: cameraCtrl.getCamera(),
      });
    }
  }

  /** One evaluation for the screen and for the exported files (lista unica 56). */
  function evaluateForScreenAndFiles(
    scene: CompositionScene,
    rasterPxPerMm: number,
  ): EvaluatedStroke[] {
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    return evaluateScene(scene, undefined, undefined, {
      rasterPxPerMm,
      paperConfig: paper,
      monochromeBlack: ctx.isMonochromeBlack() && !isSlate,
    });
  }

  function evaluateAndRender(): void {
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    const mono = ctx.isMonochromeBlack() && !isSlate;
    lastScene = buildActiveScene();

    const basePx = activePreset === 'tratto-matrix' ? 8 : 14;
    activeRasterPxPerMm = computeMacroPxPerMm(
      cameraCtrl.getCamera().zoom,
      lastScene.boundsMm,
      basePx,
    );
    cameraCtrl.noteEvaluatedPxPerMm(activeRasterPxPerMm);

    lastEvaluated = evaluateForScreenAndFiles(lastScene, activeRasterPxPerMm);

    let totalNodes = 0;
    let totalMs = 0;
    for (const ev of lastEvaluated) {
      totalNodes += ev.stats.nodeCount;
      totalMs += ev.stats.computeMs;
    }

    const headBounds = lastScene.headBounds ?? [];
    const overlaps = headBounds.filter((h) => h.collided).length;

    compTitleEl.textContent = lastScene.title;
    compSubEl.textContent = lastScene.subtitle;
    compCanvasTitle.textContent = `${lastScene.id} · ${lastScene.boundsMm.width.toFixed(0)} × ${lastScene.boundsMm.height.toFixed(0)} mm`;

    const badges: string[] = [
      `<span class="badge badge-mono">${lastEvaluated.length} strokes</span>`,
      `<span class="badge badge-mono">${totalNodes} nodes</span>`,
      `<span class="badge badge-mono">${totalMs.toFixed(1)} ms</span>`,
    ];
    if (headBounds.length > 0) {
      badges.push(
        overlaps === 0
          ? `<span class="badge badge-teal">0 head overlaps (${headBounds.length} heads)</span>`
          : `<span class="badge badge-crimson">${overlaps} overlapping heads</span>`,
      );
    }
    if ((lastScene.divisionDots?.length ?? 0) > 0) {
      badges.push(
        `<span class="badge badge-accent">${lastScene.divisionDots!.length} pure-spine dots</span>`,
      );
    }
    compBadgesEl.innerHTML = badges.join('');

    compFootL.textContent = `Paper: ${paper.kind} (${paper.sheetTone}) · ${mono ? 'B&W #111214' : 'Instrument Colors'} · ${activeRasterPxPerMm} px/mm`;
    compFootR.textContent = `Seed: ${seed} · Continuity: ${continuity}`;

    renderCanvasOnly();
  }

  function setPreset(id: CompositionPresetOrChain): void {
    activePreset = id;
    presetSelect.value = id;
    cameraCtrl.setCamera(1, 0, 0, { silent: true });
    applyRecommendedDefaultsForPreset(id);
    evaluateAndRender();
  }

  function stopPlayback(): void {
    playing = false;
    if (playRaf !== null) {
      window.cancelAnimationFrame(playRaf);
      playRaf = null;
    }
    playBtn.textContent = 'Play';
  }

  function startPlayback(fromStart = false): void {
    if (fromStart || progress >= 0.995) progress = 0;
    playing = true;
    playBtn.textContent = 'Pause';
    playLastTs = performance.now();

    const step = (ts: number) => {
      if (!playing) return;
      const dt = Math.min(0.08, (ts - playLastTs) / 1000);
      playLastTs = ts;
      progress = Math.min(1, progress + dt * 0.22);
      scrubber.value = progress.toFixed(3);
      progressVal.textContent = `${Math.round(progress * 100)}%`;
      renderCanvasOnly();
      if (progress >= 1) {
        stopPlayback();
        return;
      }
      playRaf = window.requestAnimationFrame(step);
    };
    playRaf = window.requestAnimationFrame(step);
  }

  // Event Listeners
  presetSelect.addEventListener('change', () => {
    setPreset(presetSelect.value as CompositionPresetOrChain);
  });

  nonOverlapCb.addEventListener('change', () => {
    enforceNonOverlap = nonOverlapCb.checked;
    evaluateAndRender();
  });

  plantCountInput.addEventListener('input', () => {
    plantCount = parseInt(plantCountInput.value, 10);
    plantCountVal.textContent = String(plantCount);
    if (activePreset !== 'meadow-composed') {
      activePreset = 'meadow-composed';
      presetSelect.value = activePreset;
      applyRecommendedDefaultsForPreset(activePreset);
    }
    evaluateAndRender();
  });

  divCountInput.addEventListener('input', () => {
    divisionCount = parseInt(divCountInput.value, 10);
    divCountVal.textContent = String(divisionCount);
    evaluateAndRender();
  });

  wobbleSlider.addEventListener('input', () => {
    wobbleAmpMm = parseFloat(wobbleSlider.value);
    wobbleVal.textContent = `${wobbleAmpMm.toFixed(2)} mm`;
    evaluateAndRender();
  });

  chainCountInput.addEventListener('input', () => {
    chainCount = parseInt(chainCountInput.value, 10);
    chainCountVal.textContent = String(chainCount);
    evaluateAndRender();
  });

  chainRepeatScaleInput.addEventListener('input', () => {
    chainRepeatScale = parseFloat(chainRepeatScaleInput.value);
    chainRepeatScaleVal.textContent = `${chainRepeatScale.toFixed(2)}×`;
    evaluateAndRender();
  });

  for (const btn of flowerKindBtns) {
    btn.addEventListener('click', () => {
      chainFlowerKind = (btn.dataset.flowerKind as 'radiale' | 'campana') ?? 'campana';
      for (const b of flowerKindBtns) b.classList.toggle('is-active', b === btn);
      evaluateAndRender();
    });
  }

  for (const btn of contBtns) {
    btn.addEventListener('click', () => {
      continuity = (btn.dataset.compCont as Continuity) ?? 'G2';
      for (const b of contBtns) b.classList.toggle('is-active', b === btn);
      evaluateAndRender();
    });
  }

  seedInput.addEventListener('change', () => {
    seed = seedInput.value.trim() || 'erbario-01';
    evaluateAndRender();
  });

  seedRandBtn.addEventListener('click', () => {
    seed = `flora-${Math.floor(1000 + Math.random() * 9000)}`;
    seedInput.value = seed;
    evaluateAndRender();
  });

  primaryPenSelect.addEventListener('change', () => {
    primaryPen = primaryPenSelect.value as PenStrategyId;
    evaluateAndRender();
  });

  accentPenSelect.addEventListener('change', () => {
    accentPen = accentPenSelect.value as PenStrategyId;
    evaluateAndRender();
  });

  overridePlateCb.addEventListener('change', () => {
    overridePlatePens = overridePlateCb.checked;
    evaluateAndRender();
  });

  for (const cb of overlayCbs) {
    cb.addEventListener('change', () => {
      const key = cb.dataset.compOverlay as Exclude<
        keyof StrokeRenderOverlays,
        'paramEnvelope'
      >;
      overlays[key] = cb.checked;
      renderCanvasOnly();
    });
  }

  playBtn.addEventListener('click', () => {
    if (playing) stopPlayback();
    else startPlayback(false);
  });

  replayBtn.addEventListener('click', () => startPlayback(true));

  scrubber.addEventListener('input', () => {
    stopPlayback();
    progress = parseFloat(scrubber.value);
    progressVal.textContent = `${Math.round(progress * 100)}%`;
    renderCanvasOnly();
  });

  const exportOptions = (scene: CompositionScene) => ({
    name: `composition-${activePreset}`,
    evaluate: (rasterPxPerMm: number) => evaluateForScreenAndFiles(scene, rasterPxPerMm),
    overlays,
  });

  exportSvgBtn.addEventListener('click', () => {
    if (!lastScene) return;
    ctx.exportSceneSvg(lastScene, exportOptions(lastScene));
  });

  exportPngBtn.addEventListener('click', () => {
    if (!lastScene) return;
    ctx.exportScenePng(lastScene, exportOptions(lastScene));
  });

  exportJsonBtn.addEventListener('click', () => {
    if (!lastScene) return;
    ctx.exportStrokesJson(lastScene.strokes, `composition-${activePreset}`);
  });

  applyRecommendedDefaultsForPreset(activePreset);

  return {
    setPreset,
    setZoom: (zoom, panXMm, panYMm) => {
      cameraCtrl.setCamera(zoom, panXMm, panYMm, { immediateReEval: true });
    },
    getCamera: () => cameraCtrl.getCamera(),
    onActivate: () => {
      evaluateAndRender();
    },
    onPaperChange: () => {
      if (suppressPaperCallback) return;
      // User manually chose a paper tone; stop auto-reverting it
      autoSwitchedFromTone = null;
      autoSwitchedFromMono = null;
      evaluateAndRender();
    },
    onThemeChange: () => {
      renderCanvasOnly();
    },
    getState: () => {
      const cam = cameraCtrl.getCamera();
      return {
        activePreset,
        enforceNonOverlap,
        plantCount,
        divisionCount,
        wobbleAmpMm,
        primaryPen,
        accentPen,
        chainCount,
        chainRepeatScale,
        chainFlowerKind,
        continuity,
        seed,
        overlays: { ...overlays },
        progress,
        zoom: Number(cam.zoom.toFixed(2)),
        camera: {
          zoom: Number(cam.zoom.toFixed(2)),
          panXMm: Number(cam.panXMm.toFixed(2)),
          panYMm: Number(cam.panYMm.toFixed(2)),
        },
        rasterPxPerMm: activeRasterPxPerMm,
      };
    },
    getMetrologySummary: () => {
      let totalNodes = 0;
      let totalComputeMs = 0;
      for (const ev of lastEvaluated) {
        totalNodes += ev.stats.nodeCount;
        totalComputeMs += ev.stats.computeMs;
      }
      const overlapCount = (lastScene?.headBounds ?? []).filter((h) => h.collided).length;
      return {
        strokeCount: lastEvaluated.length,
        totalNodes,
        totalComputeMs,
        overlapCount,
      };
    },
  };
}
