import type {
  CompositionScene,
  CubicBezier,
  EngineProposal,
  PenStrategyId,
  ProposalFamilyId,
  Stroke,
  Vec2,
} from '../../core/index';
import {
  computeSpineBounds,
  createSocket,
  enforceChainContinuity,
  fitHobbySpline,
} from '../../core/index';
import {
  ENGINE_PROPOSALS,
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  analyzeEvaluatedStroke,
  evaluateScene,
  renderSceneToCanvas,
} from '../../pen/index';
import { synthesizeCalligraphy } from '../../calligraphy/index';
import { buildGamboS } from '../../composition/index';
import type { StudioContext, StudioViewController } from '../app';
import {
  computeMacroPxPerMm,
  createCanvasCameraController,
  mountZoomToolbar,
} from '../camera';
import { getProposalProvenance, provAttrs } from '../provenance';

type ComparisonMotifId = 'botanical-s' | 'spiral-coil' | 'cursive-fio' | 'gesso-wash';

const MOTIF_OPTIONS: ReadonlyArray<{ id: ComparisonMotifId; label: string }> = [
  { id: 'botanical-s', label: 'Botanical S-Curve' },
  { id: 'spiral-coil', label: 'Tight Spiral Coil' },
  { id: 'cursive-fio', label: "Cursive 'fio'" },
  { id: 'gesso-wash', label: 'Gesso Wash' },
];

function provenanceLabel(p: EngineProposal['provenance']): string {
  if (p === 'yours') return 'YOURS';
  if (p === 'opinion') return 'OPINION?';
  return 'PROPOSED';
}

function compatBadgeClass(val: string): string {
  if (
    val === 'native' ||
    val === 'direct' ||
    val === 'native-curves' ||
    val === 'standard-otf' ||
    val === 'scan-exact'
  ) {
    return 'badge badge-teal';
  }
  if (
    val === 'hybrid' ||
    val === 'partial' ||
    val === 'high-procedural' ||
    val === 'high-node-or-color' ||
    val === 'json-bridge'
  ) {
    return 'badge badge-accent';
  }
  if (val === 'no') {
    return 'badge badge-crimson';
  }
  return 'badge badge-amber';
}

function buildComparisonMotifScene(
  motif: ComparisonMotifId,
  penId: PenStrategyId,
  inkColor: string,
): CompositionScene {
  if (motif === 'cursive-fio') {
    return synthesizeCalligraphy('fio', {
      penId,
      inkColor,
      scale: 'M',
      continuity: 'G2',
      seed: `proposals-fio:${penId}`,
    });
  }

  if (motif === 'spiral-coil') {
    const pts: Vec2[] = [];
    const cx = 36;
    const cy = 22;
    const steps = 16;
    for (let k = 0; k <= steps; k++) {
      const frac = k / steps;
      const theta = frac * Math.PI * 3.6;
      const r = 17 * (1 - frac * 0.82);
      pts.push({ x: cx + Math.cos(theta) * r, y: cy + Math.sin(theta) * r });
    }
    const stroke: Stroke = {
      id: `prop-spiral-${penId}`,
      spine: fitHobbySpline(pts, 1.02, 0.92),
      direction: 1,
      order: 0,
      seed: `prop-spiral:${penId}`,
      penId,
      inkColor,
    };
    return {
      id: `prop-spiral-${penId}`,
      title: 'Tight Spiral Coil',
      subtitle: penId,
      boundsMm: { x: 10, y: 2, width: 52, height: 40 },
      strokes: [stroke],
    };
  }

  if (motif === 'gesso-wash') {
    const sweep1: CubicBezier[] = [
      {
        p0: { x: 8, y: 14 },
        p1: { x: 24, y: 28 },
        p2: { x: 46, y: 25 },
        p3: { x: 64, y: 16 },
      },
    ];
    const sweep2: CubicBezier[] = [
      {
        p0: { x: 12, y: 29 },
        p1: { x: 28, y: 37 },
        p2: { x: 44, y: 31 },
        p3: { x: 60, y: 34 },
      },
    ];
    return {
      id: `prop-wash-${penId}`,
      title: 'Gesso Wash',
      subtitle: penId,
      boundsMm: { x: 2, y: 5, width: 68, height: 38 },
      strokes: [
        {
          id: `prop-wash-1-${penId}`,
          spine: sweep1,
          direction: 1,
          order: 0,
          seed: `prop-wash-1:${penId}`,
          penId,
          inkColor,
          penUpBefore: true,
        },
        {
          id: `prop-wash-2-${penId}`,
          spine: sweep2,
          direction: 1,
          order: 1,
          seed: `prop-wash-2:${penId}`,
          penId,
          inkColor,
          penUpBefore: true,
        },
      ],
    };
  }

  // Botanical S-Curve
  const origin = createSocket({ x: 10, y: 8 }, { x: 0.72, y: 0.69 }, 'free', 'G2');
  const gambo = buildGamboS(
    origin,
    {
      lengthMm: 46,
      swayMm: 10,
      divisionCount: 3,
      includeLeaves: true,
      penId,
      inkColor,
      continuity: 'G2',
    },
    `prop-botanical:${penId}`,
  );
  // Add an expressive curved accent sweep using enforceChainContinuity
  const a0: CubicBezier = {
    p0: { x: 14, y: 36 },
    p1: { x: 22, y: 42 },
    p2: { x: 30, y: 39 },
    p3: { x: 34, y: 32 },
  };
  const a1 = enforceChainContinuity(a0, {
    p0: { x: 34, y: 32 },
    p1: { x: 38, y: 25 },
    p2: { x: 42, y: 25 },
    p3: { x: 47, y: 32 },
  }, 'G2');
  const allStrokes: Stroke[] = [
    ...gambo.strokes,
    {
      id: `prop-bot-flourish-${penId}`,
      spine: [a0, a1],
      direction: 1,
      order: gambo.strokes.length,
      seed: `prop-bot-flourish:${penId}`,
      penId,
      inkColor,
      penUpBefore: true,
    },
  ];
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
  return {
    id: `prop-botanical-${penId}`,
    title: 'Botanical S-Curve',
    subtitle: penId,
    boundsMm: {
      x: minX - 4,
      y: minY - 4,
      width: Math.max(36, maxX - minX + 8),
      height: Math.max(26, maxY - minY + 8),
    },
    strokes: allStrokes,
  };
}

export function createProposalsView(
  container: HTMLElement,
  ctx: StudioContext,
): StudioViewController {
  let activeMotif: ComparisonMotifId = 'botanical-s';
  let proposalBPen: PenStrategyId = 's3-woody-dry';
  let proposalDPen: PenStrategyId = 's2-pocket-brush';

  let totalNodes = 0;
  let totalComputeMs = 0;
  let totalStrokes = 0;

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div class="atelier-card">
        <div class="card-header" style="margin-bottom:4px;">
          <div>
            <h2 class="card-title">SOTA Pen-Engine Architecture Proposals (A–E)</h2>
            <p class="card-subtitle">Concrete architectural tradeoffs mapped directly to the 30 live engines in <code>inamorom/hand</code> — with explicit provenance tags.</p>
          </div>
          <div class="chip-row">
            <span class="badge badge-yours">YOURS · Agreed Spec</span>
            <span class="badge badge-proposed">PROPOSED · SOTA Engineering</span>
            <span class="badge badge-opinion">OPINION? · Strategic Choice</span>
          </div>
        </div>
      </div>

      <div class="proposals-cards-grid">
        ${ENGINE_PROPOSALS.map((p) => {
          const provText = provenanceLabel(p.provenance);
          const featureProv = getProposalProvenance(p.id);
          return `
            <article class="proposal-card${p.recommended ? ' is-recommended' : ''}" data-testid="proposal-card-${p.id}" ${provAttrs(featureProv.id, featureProv.reason)}>
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span class="badge badge-accent">Proposal ${p.id}</span>
                  <span class="badge badge-${p.provenance}">${provText}</span>
                  ${p.recommended ? '<span class="badge badge-teal">Recommended</span>' : ''}
                </div>
              </div>

              <div>
                <h3 class="card-title" style="font-size:17px;">${ctx.escapeHtml(p.name)}</h3>
                <p class="card-subtitle" style="margin-top:3px;color:var(--accent);font-weight:500;">${ctx.escapeHtml(p.tagline)}</p>
              </div>

              <p style="margin:0;font-size:13px;color:var(--text-secondary);">${ctx.escapeHtml(p.summary)}</p>

              <div>
                <div class="section-label" style="margin-bottom:4px;">Strengths</div>
                <ul class="proposal-list">
                  ${p.strengths.map((s) => `<li>${ctx.escapeHtml(s)}</li>`).join('')}
                </ul>
              </div>

              <div>
                <div class="section-label" style="margin-bottom:4px;">Tradeoffs</div>
                <ul class="proposal-list">
                  ${p.tradeoffs.map((t) => `<li>${ctx.escapeHtml(t)}</li>`).join('')}
                </ul>
              </div>

              <div>
                <div class="section-label" style="margin-bottom:6px;">Representative Live Engines</div>
                <div class="chip-row">
                  ${p.representativePens
                    .map((penId) => {
                      const preset = PEN_PRESETS[penId];
                      return `<button type="button" class="chip" data-inspect-pen="${penId}">${ctx.escapeHtml(preset?.shortLabel ?? penId)} →</button>`;
                    })
                    .join('')}
                </div>
              </div>

              <div class="proposal-when">
                <strong>When to choose:</strong> ${ctx.escapeHtml(p.whenToChoose)}
              </div>
            </article>
          `;
        }).join('')}
      </div>

      <div class="atelier-card" ${provAttrs('needs-your-decision', 'Matrice compatibilità SVG / Plotter / Rhino 9 / OpenType .otf / Realismo: base decisionale per la tua scelta architetturale.')}>
        <div class="card-header">
          <div>
            <h3 class="card-title">Output &amp; Workflow Compatibility Matrix</h3>
            <p class="card-subtitle">Comparing vector exportability, physical plotters, Rhino 9 / Grasshopper, OpenType <code>.otf</code> fonts, and tactile realism across Proposals A–E.</p>
          </div>
        </div>
        <div class="table-scroll">
          <table class="atelier-table">
            <thead>
              <tr>
                <th>Proposal</th>
                <th>Provenance</th>
                <th>SVG Vector</th>
                <th>Pen Plotter</th>
                <th>Rhino 9 / GH</th>
                <th>OpenType .otf</th>
                <th>Tactile Realism</th>
              </tr>
            </thead>
            <tbody>
              ${ENGINE_PROPOSALS.map(
                (p) => `
                  <tr>
                    <td><strong>${p.id} · ${ctx.escapeHtml(p.name)}</strong>${p.recommended ? ' <span class="badge badge-teal">Rec</span>' : ''}</td>
                    <td><span class="badge badge-${p.provenance}">${provenanceLabel(p.provenance)}</span></td>
                    <td><span class="${compatBadgeClass(p.compatibility.svgVector)}">${ctx.escapeHtml(p.compatibility.svgVector)}</span></td>
                    <td><span class="${compatBadgeClass(p.compatibility.penPlotter)}">${ctx.escapeHtml(p.compatibility.penPlotter)}</span></td>
                    <td><span class="${compatBadgeClass(p.compatibility.rhinoGrasshopper)}">${ctx.escapeHtml(p.compatibility.rhinoGrasshopper)}</span></td>
                    <td><span class="${compatBadgeClass(p.compatibility.openTypeFont)}">${ctx.escapeHtml(p.compatibility.openTypeFont)}</span></td>
                    <td><span class="${compatBadgeClass(p.compatibility.tactileRealism)}">${ctx.escapeHtml(p.compatibility.tactileRealism)}</span></td>
                  </tr>
                `,
              ).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="atelier-card" data-testid="proposals-comparison-stage" ${provAttrs('agent-sota-expansion', 'Confronto sincronizzato live A vs B vs C vs D sulla stessa spina Segno e sulla stessa carta parametrica.')}>
        <div class="card-header">
          <div>
            <h3 class="card-title">Live Synchronized 4-Pane Architecture Comparison</h3>
            <p class="card-subtitle">Identical Segno spine evaluated simultaneously across Proposals A, B, C, and D on current Global Paper (14 px/mm).</p>
          </div>

          <div class="stage-toolbar-group">
            <div class="segmented" role="group" aria-label="Comparison Motif">
              ${MOTIF_OPTIONS.map(
                (m) =>
                  `<button type="button" class="segmented-btn${m.id === activeMotif ? ' is-active' : ''}" data-motif="${m.id}">${ctx.escapeHtml(m.label)}</button>`,
              ).join('')}
            </div>

            <select class="atelier-select" style="width:auto;" data-role="prop-b-select" aria-label="Proposal B Engine">
              <option value="s3-woody-dry" selected>B: STABILO woody Dry</option>
              <option value="s-pentel-hyperreal">B: Pentel 36-Hair Hyper-Real</option>
              <option value="s-gesso-pastel">B: Gesso Soft Chalk Pastel</option>
              <option value="s3-woody-wet">B: STABILO woody Wet Wash</option>
            </select>

            <select class="atelier-select" style="width:auto;" data-role="prop-d-select" aria-label="Proposal D Engine">
              <option value="s2-pocket-brush" selected>D: Pentel Pocket Brush</option>
              <option value="s6-hybrid-grain">D: Hybrid Vector Grain</option>
              <option value="s1-lumocolor-halo">D: Lumocolor Halo</option>
            </select>
          </div>
        </div>
        <div class="stage-zoom-row" data-role="proposals-zoom-host" style="margin-bottom:10px;"></div>

        <div class="comparison-stage-grid">
          ${(['A', 'B', 'C', 'D'] as const)
            .map(
              (fam) => `
                <div class="canvas-frame" data-pane="${fam}">
                  <div class="canvas-frame-header">
                    <span class="canvas-frame-title" data-pane-title="${fam}">Proposal ${fam}</span>
                    <button type="button" class="btn btn-sm btn-teal" data-pane-inspect="${fam}">Inspect →</button>
                  </div>
                  <div class="canvas-wrap" data-pane-wrap="${fam}">
                    <canvas data-testid="proposals-canvas-${fam}"></canvas>
                  </div>
                  <div class="canvas-frame-footer">
                    <span data-pane-stat-l="${fam}">—</span>
                    <span data-pane-stat-r="${fam}">—</span>
                  </div>
                </div>
              `,
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  const motifBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-motif]'));
  const propBSelect = container.querySelector<HTMLSelectElement>('[data-role="prop-b-select"]')!;
  const propDSelect = container.querySelector<HTMLSelectElement>('[data-role="prop-d-select"]')!;
  const zoomHost = container.querySelector<HTMLElement>('[data-role="proposals-zoom-host"]')!;

  const paneEngines = (): Record<'A' | 'B' | 'C' | 'D', PenStrategyId> => ({
    A: 's5-pointed-flex',
    B: proposalBPen,
    C: 's4-quilted-exemplar',
    D: proposalDPen,
  });

  type PaneKey = 'A' | 'B' | 'C' | 'D';
  const paneCache: Partial<
    Record<
      PaneKey,
      {
        scene: CompositionScene;
        evaluated: ReturnType<typeof evaluateScene>;
      }
    >
  > = {};
  let activeRasterPxPerMm = 14;

  const cameraCtrl = createCanvasCameraController({
    basePxPerMm: () => 14,
    getBoundsMm: () => paneCache.A?.scene.boundsMm,
    onCameraChange: () => {
      renderPanesOnly();
    },
    onMacroReEval: (targetPx) => {
      activeRasterPxPerMm = targetPx;
      renderComparisonStage();
    },
  });
  mountZoomToolbar(zoomHost, cameraCtrl);

  for (const fam of ['A', 'B', 'C', 'D'] as const) {
    const c = container.querySelector<HTMLCanvasElement>(`[data-testid="proposals-canvas-${fam}"]`)!;
    cameraCtrl.attachCanvas({
      canvas: c,
      getScene: () => paneCache[fam]?.scene ?? null,
      getPaddingMm: () => 5,
    });
  }

  function renderPanesOnly(): void {
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    const cam = cameraCtrl.getCamera();

    for (const fam of ['A', 'B', 'C', 'D'] as const) {
      const cached = paneCache[fam];
      if (!cached) continue;
      const wrap = container.querySelector<HTMLElement>(`[data-pane-wrap="${fam}"]`)!;
      const canvas = container.querySelector<HTMLCanvasElement>(`[data-testid="proposals-canvas-${fam}"]`)!;
      const cssW = Math.max(260, wrap.clientWidth || 440);
      const cssH = 220;
      const dpr = ctx.sizeCanvas(canvas, cssW, cssH);
      const c2d = canvas.getContext('2d');
      if (c2d) {
        renderSceneToCanvas(c2d, cached.scene, cached.evaluated, {
          guides: ctx.getScreenGuides(),
          widthPx: cssW,
          heightPx: cssH,
          dpr,
          dark: isSlate,
          sheetTone: paper.sheetTone,
          paperConfig: paper,
          paddingMm: 5,
          camera: cam,
        });
      }
    }
  }

  function renderComparisonStage(): void {
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    const mono = ctx.isMonochromeBlack() && !isSlate;
    const mapping = paneEngines();

    let sumNodes = 0;
    let sumMs = 0;
    let sumStrokes = 0;

    for (const fam of ['A', 'B', 'C', 'D'] as const) {
      const penId = mapping[fam];
      const preset = PEN_PRESETS[penId];
      const ink = ctx.resolveVisibleInkColor(
        penId,
        preset.defaultInkColor,
        paper.sheetTone,
      );
      const scene = buildComparisonMotifScene(activeMotif, penId, ink);
      if (fam === 'A') {
        activeRasterPxPerMm = computeMacroPxPerMm(
          cameraCtrl.getCamera().zoom,
          scene.boundsMm,
          14,
        );
        cameraCtrl.noteEvaluatedPxPerMm(activeRasterPxPerMm);
      }
      const evaluated = evaluateScene(scene, penId, undefined, {
        rasterPxPerMm: activeRasterPxPerMm,
        paperConfig: paper,
        monochromeBlack: mono,
      });
      paneCache[fam] = { scene, evaluated };

      let nodes = 0;
      let ms = 0;
      let covSum = 0;
      let wSum = 0;
      for (const ev of evaluated) {
        const m = analyzeEvaluatedStroke(ev);
        nodes += m.nodeCount;
        ms += m.computeMs;
        covSum += m.coverageFraction;
        wSum += m.meanWidthMm;
      }
      const n = Math.max(1, evaluated.length);
      const avgCov = covSum / n;
      const avgW = wSum / n;

      sumNodes += nodes;
      sumMs += ms;
      sumStrokes += evaluated.length;

      const titleEl = container.querySelector<HTMLElement>(`[data-pane-title="${fam}"]`)!;
      const statL = container.querySelector<HTMLElement>(`[data-pane-stat-l="${fam}"]`)!;
      const statR = container.querySelector<HTMLElement>(`[data-pane-stat-r="${fam}"]`)!;

      titleEl.textContent = `Proposal ${fam} · ${preset.shortLabel} (${preset.outputKind})`;
      statL.textContent = `${ms.toFixed(1)} ms · ${nodes} nodes · ${activeRasterPxPerMm} px/mm`;
      statR.textContent = `Cov ${(avgCov * 100).toFixed(1)}% · Mean W ${avgW.toFixed(2)} mm`;
    }

    renderPanesOnly();

    totalNodes = sumNodes;
    totalComputeMs = sumMs;
    totalStrokes = sumStrokes;
  }

  for (const btn of Array.from(container.querySelectorAll<HTMLButtonElement>('[data-inspect-pen]'))) {
    btn.addEventListener('click', () => {
      const penId = btn.dataset.inspectPen as PenStrategyId;
      if (penId) ctx.inspectPenInLab(penId);
    });
  }

  for (const btn of Array.from(container.querySelectorAll<HTMLButtonElement>('[data-pane-inspect]'))) {
    btn.addEventListener('click', () => {
      const fam = btn.dataset.paneInspect as 'A' | 'B' | 'C' | 'D';
      const penId = paneEngines()[fam];
      if (penId) ctx.inspectPenInLab(penId);
    });
  }

  for (const btn of motifBtns) {
    btn.addEventListener('click', () => {
      activeMotif = (btn.dataset.motif as ComparisonMotifId) ?? 'botanical-s';
      for (const b of motifBtns) b.classList.toggle('is-active', b === btn);
      if (activeMotif === 'gesso-wash' && proposalBPen !== 's-gesso-pastel') {
        proposalBPen = 's-gesso-pastel';
        propBSelect.value = proposalBPen;
      }
      renderComparisonStage();
    });
  }

  propBSelect.addEventListener('change', () => {
    proposalBPen = propBSelect.value as PenStrategyId;
    renderComparisonStage();
  });

  propDSelect.addEventListener('change', () => {
    proposalDPen = propDSelect.value as PenStrategyId;
    renderComparisonStage();
  });

  return {
    setZoom: (zoom, panXMm, panYMm) => {
      cameraCtrl.setCamera(zoom, panXMm, panYMm, { immediateReEval: true });
    },
    getCamera: () => cameraCtrl.getCamera(),
    onActivate: () => {
      renderComparisonStage();
    },
    onPaperChange: () => {
      renderComparisonStage();
    },
    onThemeChange: () => {
      renderPanesOnly();
    },
    getState: () => {
      const cam = cameraCtrl.getCamera();
      return {
        proposalCount: ENGINE_PROPOSALS.length,
        activeMotif,
        paneEngines: paneEngines(),
        proposals: ENGINE_PROPOSALS.map((p) => p.id as ProposalFamilyId),
        zoom: Number(cam.zoom.toFixed(2)),
        camera: {
          zoom: Number(cam.zoom.toFixed(2)),
          panXMm: Number(cam.panXMm.toFixed(2)),
          panYMm: Number(cam.panYMm.toFixed(2)),
        },
        rasterPxPerMm: activeRasterPxPerMm,
      };
    },
    getMetrologySummary: () => ({
      strokeCount: totalStrokes,
      totalNodes,
      totalComputeMs,
    }),
  };
}
