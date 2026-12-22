import type {
  CompositionScene,
  CubicBezier,
  EvaluatedStroke,
  PenStrategyId,
  ProposalFamilyId,
  Stroke,
  StrokeMetrology,
  Vec2,
} from '../../core/index';
import {
  computeSpineBounds,
  createSocket,
  enforceChainContinuity,
  fitHobbySpline,
} from '../../core/index';
import {
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  PEN_STRATEGY_ORDER,
  analyzeEvaluatedStroke,
  evaluateScene,
  evaluateStrokeGeometry,
  renderSceneToCanvas,
} from '../../pen/index';
import { synthesizeCalligraphy } from '../../calligraphy/index';
import { buildGamboS, buildPresetScene } from '../../composition/index';
import type { PenGroupId, StudioContext, StudioViewController } from '../app';
import { applyProvAttrs, getPenProvenance, provAttrs } from '../provenance';

type AtlasGestureId = 's-loop' | 'hairpin' | 'callig-fio' | 'botanical-stem';

interface CardHandles {
  penId: PenStrategyId;
  cardEl: HTMLElement;
  canvas: HTMLCanvasElement;
  metricsEl: HTMLElement;
  cachedScene?: CompositionScene;
  cachedEvaluated?: EvaluatedStroke[];
}

const GESTURE_OPTIONS: ReadonlyArray<{ id: AtlasGestureId; label: string }> = [
  { id: 's-loop', label: 'S-Sweep + Loop' },
  { id: 'hairpin', label: 'Tight Hairpin' },
  { id: 'callig-fio', label: "Calligraphy 'fio'" },
  { id: 'botanical-stem', label: 'Botanical Stem' },
];

const PROPOSAL_FILTER_IDS: ReadonlyArray<ProposalFamilyId | 'all'> = [
  'all',
  'A',
  'B',
  'C',
  'D',
  'E',
];

function buildAtlasSpecimenScene(
  gesture: AtlasGestureId,
  penId: PenStrategyId,
  inkColor: string,
): CompositionScene {
  if (gesture === 'callig-fio') {
    return synthesizeCalligraphy('fio', {
      penId,
      inkColor,
      scale: 'M',
      continuity: 'G1',
      seed: `atlas-fio:${penId}`,
    });
  }

  if (gesture === 'botanical-stem') {
    const origin = createSocket({ x: 8, y: 6 }, { x: 0.72, y: 0.69 }, 'free', 'G2');
    const gambo = buildGamboS(
      origin,
      {
        lengthMm: 36,
        swayMm: 8,
        divisionCount: 2,
        includeLeaves: true,
        penId,
        inkColor,
        continuity: 'G2',
      },
      `atlas-stem:${penId}`,
    );
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of gambo.strokes) {
      const b = computeSpineBounds(s.spine);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    return {
      id: `atlas-stem-${penId}`,
      title: penId,
      subtitle: 'Botanical Stem',
      boundsMm: {
        x: minX - 3,
        y: minY - 3,
        width: Math.max(24, maxX - minX + 6),
        height: Math.max(16, maxY - minY + 6),
      },
      strokes: gambo.strokes,
    };
  }

  if (gesture === 'hairpin') {
    const pts: Vec2[] = [
      { x: 6, y: 20 },
      { x: 24, y: 23 },
      { x: 42, y: 19 },
      { x: 44, y: 8 },
      { x: 28, y: 6 },
      { x: 16, y: 13 },
      { x: 30, y: 16 },
    ];
    const spine = fitHobbySpline(pts, 1.04, 0.92);
    const stroke: Stroke = {
      id: `atlas-hp-${penId}`,
      spine,
      direction: 1,
      order: 0,
      seed: `atlas-hp:${penId}`,
      penId,
      inkColor,
    };
    return {
      id: `atlas-hp-${penId}`,
      title: penId,
      subtitle: 'Tight Hairpin',
      boundsMm: { x: 2, y: 2, width: 48, height: 25 },
      strokes: [stroke],
    };
  }

  // Default: S-Sweep + Loop
  const s0: CubicBezier = {
    p0: { x: 5, y: 8 },
    p1: { x: 11, y: 24 },
    p2: { x: 18, y: 22 },
    p3: { x: 22, y: 14 },
  };
  const s1Raw: CubicBezier = {
    p0: { x: 22, y: 14 },
    p1: { x: 26, y: 6 },
    p2: { x: 29, y: 6 },
    p3: { x: 32, y: 16 },
  };
  const s1 = enforceChainContinuity(s0, s1Raw, 'G2');
  const loop = fitHobbySpline(
    [
      { x: 40, y: 23 },
      { x: 49, y: 20 },
      { x: 48, y: 8 },
      { x: 41, y: 7 },
    ],
    1.05,
    0.9,
  );

  const strokes: Stroke[] = [
    {
      id: `atlas-s-${penId}`,
      spine: [s0, s1],
      direction: 1,
      order: 0,
      seed: `atlas-s:${penId}`,
      penId,
      inkColor,
      penUpBefore: true,
    },
    {
      id: `atlas-l-${penId}`,
      spine: loop,
      direction: 1,
      order: 1,
      seed: `atlas-l:${penId}`,
      penId,
      inkColor,
      penUpBefore: true,
    },
  ];
  return {
    id: `atlas-sloop-${penId}`,
    title: penId,
    subtitle: 'S-Sweep + Loop',
    boundsMm: { x: 2, y: 3, width: 51, height: 24 },
    strokes,
  };
}

export function createExperimentMatrixView(
  container: HTMLElement,
  ctx: StudioContext,
): StudioViewController {
  let categoryFilter: PenGroupId | 'all' = 'all';
  let proposalFilter: ProposalFamilyId | 'all' = 'all';
  let gesture: AtlasGestureId = 's-loop';
  let lastPaperKey = '';
  let lastTotalNodes = 0;
  let lastTotalMs = 0;
  let lastVisibleCount = PEN_STRATEGY_ORDER.length;

  container.innerHTML = `
    <div class="atelier-card atlas-toolbar" ${provAttrs('agent-sota-expansion', 'Atlante comparativo dei 30 motori fisici e vettoriali valutati sullo stesso gesto e substrato carta.')}>
      <div class="atlas-toolbar-row">
        <div>
          <h2 class="card-title">30-Engine Tratto Atlas</h2>
          <p class="card-subtitle" data-role="atlas-summary">Live side-by-side wall of all 30 physical &amp; analytical stroke engines on current Global Paper (8 px/mm atlas budget).</p>
        </div>
        <div class="stage-toolbar-group" ${provAttrs('user-inherited', 'Esportazione dell’intero atlante 30 motori in PNG alla risoluzione scelta o SVG ibrido.', true)}>
          <button type="button" class="btn btn-sm btn-primary" data-testid="matrix-export-png">
            Export Full 30-Engine Atlas PNG
          </button>
          <button type="button" class="btn btn-sm" data-testid="matrix-export-svg">
            Export Full 30-Engine Atlas SVG
          </button>
        </div>
      </div>

      <div class="atlas-toolbar-row">
        <div class="chip-row" data-role="cat-chips" aria-label="Filter by Engine Category">
          <button type="button" class="chip is-active" data-cat="all">All (30)</button>
          ${ctx.penGroups
            .map(
              (g) =>
                `<button type="button" class="chip" data-cat="${g.id}">${ctx.escapeHtml(g.shortLabel)} (${g.pens.length})</button>`,
            )
            .join('')}
        </div>

        <div class="chip-row" data-role="prop-chips" aria-label="Filter by Proposal Family">
          ${PROPOSAL_FILTER_IDS.map(
            (id) =>
              `<button type="button" class="chip${id === 'all' ? ' is-active' : ''}" data-prop="${id}">${id === 'all' ? 'All Proposals' : `Proposal ${id}`}</button>`,
          ).join('')}
        </div>
      </div>

      <div class="atlas-toolbar-row">
        <div class="stage-toolbar-group">
          <span class="paper-bar-label">Specimen Gesture</span>
          <div class="segmented" role="group" aria-label="Atlas Specimen Gesture">
            ${GESTURE_OPTIONS.map(
              (g) =>
                `<button type="button" class="segmented-btn${g.id === gesture ? ' is-active' : ''}" data-gesture="${g.id}">${ctx.escapeHtml(g.label)}</button>`,
            ).join('')}
          </div>
        </div>
        <span class="badge badge-mono" data-role="atlas-perf-badge">30 engines ready</span>
      </div>
    </div>

    <div class="atlas-grid" data-testid="matrix-grid"></div>
  `;

  const gridEl = container.querySelector<HTMLElement>('[data-testid="matrix-grid"]')!;
  const catChips = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-cat]'));
  const propChips = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-prop]'));
  const gestureBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-gesture]'));
  const perfBadge = container.querySelector<HTMLElement>('[data-role="atlas-perf-badge"]')!;
  const exportPngBtn = container.querySelector<HTMLButtonElement>('[data-testid="matrix-export-png"]')!;
  const exportSvgBtn = container.querySelector<HTMLButtonElement>('[data-testid="matrix-export-svg"]')!;

  const cardHandles: CardHandles[] = [];

  // Build all 30 DOM cards once with exact provenance tagging
  for (const penId of PEN_STRATEGY_ORDER) {
    const preset = PEN_PRESETS[penId];
    const fam = preset.proposalFamily ?? 'D';
    const prov = ctx.getPrimaryProvenance(penId);
    const featureProv = getPenProvenance(penId);

    const cardEl = document.createElement('article');
    cardEl.className = 'atlas-card';
    cardEl.setAttribute('data-strategy-card', penId);
    applyProvAttrs(cardEl, featureProv.id, featureProv.reason);

    cardEl.innerHTML = `
      <div class="atlas-card-head">
        <div>
          <div class="atlas-card-name">${ctx.escapeHtml(preset.shortLabel)}</div>
          <div class="atlas-card-id">${ctx.escapeHtml(penId)}</div>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
          <span class="badge badge-accent">P-${fam}</span>
          <span class="badge">${preset.outputKind}</span>
        </div>
      </div>
      <div class="atlas-card-canvas-wrap">
        <canvas></canvas>
      </div>
      <div class="atlas-card-body">
        <div class="atlas-metrics" data-role="metrics">
          <span>W: —</span>
          <span>Cov: —</span>
          <span>Nodes: —</span>
          <span>Eval: —</span>
        </div>
        <div class="atlas-card-foot">
          <span class="badge badge-${prov}">${prov}</span>
          <button type="button" class="btn btn-sm btn-teal" data-inspect="${penId}">Inspect in Lab →</button>
        </div>
      </div>
    `;

    const inspectBtn = cardEl.querySelector<HTMLButtonElement>('[data-inspect]')!;
    inspectBtn.addEventListener('click', () => {
      ctx.inspectPenInLab(penId);
    });

    gridEl.appendChild(cardEl);
    cardHandles.push({
      penId,
      cardEl,
      canvas: cardEl.querySelector('canvas')!,
      metricsEl: cardEl.querySelector<HTMLElement>('[data-role="metrics"]')!,
    });
  }

  function matchesFilters(penId: PenStrategyId): boolean {
    const preset = PEN_PRESETS[penId];
    const fam = preset.proposalFamily ?? 'D';
    if (proposalFilter !== 'all' && fam !== proposalFilter) return false;
    if (categoryFilter !== 'all' && ctx.getPenGroup(penId).id !== categoryFilter) {
      return false;
    }
    return true;
  }

  function applyFilterVisibility(): void {
    let visible = 0;
    for (const h of cardHandles) {
      const show = matchesFilters(h.penId);
      h.cardEl.classList.toggle('is-hidden', !show);
      if (show) visible++;
    }
    lastVisibleCount = visible;
    if (ctx.isProvenanceViewActive()) {
      ctx.refreshProvenanceCounts();
    }
  }

  function invalidateCache(): void {
    lastPaperKey = '';
    for (const h of cardHandles) {
      h.cachedScene = undefined;
      h.cachedEvaluated = undefined;
    }
  }

  function renderAllVisibleCards(): void {
    applyFilterVisibility();
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    const mono = ctx.isMonochromeBlack() && !isSlate;
    const paperKey = `${paper.kind}|${paper.sheetTone}|${paper.scaleMm.toFixed(2)}|${paper.roughness.toFixed(2)}|${paper.absorbency.toFixed(2)}|${gesture}|${mono ? 'bw' : 'col'}`;
    if (paperKey !== lastPaperKey) {
      for (const h of cardHandles) {
        h.cachedScene = undefined;
        h.cachedEvaluated = undefined;
      }
      lastPaperKey = paperKey;
    }

    let totalNodes = 0;
    let totalMs = 0;

    for (const h of cardHandles) {
      if (h.cardEl.classList.contains('is-hidden')) continue;
      let scene = h.cachedScene;
      let evaluated = h.cachedEvaluated;

      if (!scene || !evaluated) {
        const preset = PEN_PRESETS[h.penId];
        const ink = ctx.resolveVisibleInkColor(
          h.penId,
          preset.defaultInkColor,
          paper.sheetTone,
        );
        scene = buildAtlasSpecimenScene(gesture, h.penId, ink);
        evaluated = scene.strokes.map((st) =>
          evaluateStrokeGeometry(st, undefined, {
            rasterPxPerMm: 8,
            paperConfig: paper,
            monochromeBlack: mono,
          }),
        );
        h.cachedScene = scene;
        h.cachedEvaluated = evaluated;
      }

      let sumW = 0;
      let sumCov = 0;
      let nodes = 0;
      let ms = 0;
      let counted = 0;
      for (const ev of evaluated) {
        const m: StrokeMetrology = analyzeEvaluatedStroke(ev);
        sumW += m.meanWidthMm;
        sumCov += m.coverageFraction;
        nodes += m.nodeCount;
        ms += m.computeMs;
        counted++;
      }

      const meanW = counted > 0 ? sumW / counted : 0;
      const meanCov = counted > 0 ? sumCov / counted : 0;
      totalNodes += nodes;
      totalMs += ms;

      const cssW = Math.max(220, h.canvas.parentElement?.clientWidth || 264);
      const cssH = 128;
      const dpr = ctx.sizeCanvas(h.canvas, cssW, cssH);
      const c2d = h.canvas.getContext('2d');
      if (c2d) {
        renderSceneToCanvas(c2d, scene, evaluated, {
          guides: ctx.getScreenGuides(),
          widthPx: cssW,
          heightPx: cssH,
          dpr,
          dark: isSlate,
          sheetTone: paper.sheetTone,
          paperConfig: paper,
          paddingMm: 3,
        });
      }

      h.metricsEl.innerHTML = `
        <span>W: ${meanW.toFixed(2)} mm</span>
        <span>Cov: ${(meanCov * 100).toFixed(0)}%</span>
        <span>Nodes: ${nodes}</span>
        <span>Eval: ${ms.toFixed(1)} ms</span>
      `;
    }

    lastTotalNodes = totalNodes;
    lastTotalMs = totalMs;
    perfBadge.textContent = `${lastVisibleCount} / 30 shown · ${totalMs.toFixed(0)} ms total`;
  }

  for (const chip of catChips) {
    chip.addEventListener('click', () => {
      categoryFilter = (chip.dataset.cat as PenGroupId | 'all') ?? 'all';
      for (const c of catChips) c.classList.toggle('is-active', c === chip);
      renderAllVisibleCards();
    });
  }

  for (const chip of propChips) {
    chip.addEventListener('click', () => {
      proposalFilter = (chip.dataset.prop as ProposalFamilyId | 'all') ?? 'all';
      for (const c of propChips) c.classList.toggle('is-active', c === chip);
      renderAllVisibleCards();
    });
  }

  for (const btn of gestureBtns) {
    btn.addEventListener('click', () => {
      gesture = (btn.dataset.gesture as AtlasGestureId) ?? 's-loop';
      for (const b of gestureBtns) b.classList.toggle('is-active', b === btn);
      invalidateCache();
      renderAllVisibleCards();
    });
  }

  // The atlas is exported with the same evaluation for both files; its 30 cells are
  // dense, so the raster budget stays at the atlas density whatever the file asks.
  const atlasExportOptions = (atlasScene: CompositionScene) => ({
    name: 'inamorom-30-engine-atlas',
    evaluate: (rasterPxPerMm: number) => {
      const paper = ctx.getPaperConfig();
      const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
      return evaluateScene(atlasScene, undefined, undefined, {
        rasterPxPerMm: Math.min(rasterPxPerMm, 12),
        paperConfig: paper,
        monochromeBlack: ctx.isMonochromeBlack() && !isSlate,
      });
    },
    paddingMm: 8,
  });

  exportPngBtn.addEventListener('click', () => {
    const atlasScene = buildPresetScene('tratto-matrix');
    ctx.exportScenePng(atlasScene, atlasExportOptions(atlasScene));
  });

  exportSvgBtn.addEventListener('click', () => {
    const atlasScene = buildPresetScene('tratto-matrix');
    ctx.exportSceneSvg(atlasScene, atlasExportOptions(atlasScene));
  });

  return {
    onActivate: () => {
      renderAllVisibleCards();
    },
    onPaperChange: () => {
      invalidateCache();
      renderAllVisibleCards();
    },
    onThemeChange: () => {
      // Paper sheet remains authentic; no change needed unless dirty
    },
    getState: () => ({
      categoryFilter,
      proposalFilter,
      gesture,
      visibleCount: lastVisibleCount,
      totalEngines: PEN_STRATEGY_ORDER.length,
    }),
    getMetrologySummary: () => ({
      strokeCount: lastVisibleCount * (gesture === 's-loop' ? 2 : 1),
      totalNodes: lastTotalNodes,
      totalComputeMs: lastTotalMs,
    }),
  };
}
