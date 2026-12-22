import type {
  CompositionScene,
  Continuity,
  EvaluatedStroke,
  PenStrategyId,
  StrokeRenderOverlays,
  VectorContour,
} from '../../core/index';
import {
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  evaluateScene,
  evaluateStrokeGeometry,
  evaluatedGlyphsToFontJson,
  renderSceneToCanvas,
} from '../../pen/index';
import {
  CALLIGRAPHY_SCALES,
  SEGNO_B1_METRICS,
  type CalligraphyScale,
  type SynthesizedGlyphToken,
  getTestFontGlyphSpines,
  synthesizeCalligraphy,
} from '../../calligraphy/index';
import {
  STUDIO_INK_SWATCHES,
  type StudioContext,
  type StudioViewController,
} from '../app';
import {
  computeMacroPxPerMm,
  createCanvasCameraController,
  mountZoomToolbar,
} from '../camera';
import { provAttrs } from '../provenance';

function isDarkNeutralHex(hex: string): boolean {
  const c = hex.trim();
  if (!c.startsWith('#') || c.length < 7) return false;
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  return Math.max(r, g, b) < 45 && Math.max(r, g, b) - Math.min(r, g, b) < 12;
}

const PHRASE_PRESETS: ReadonlyArray<{ label: string; text: string }> = [
  { label: 'Erbario (Default)', text: 'fiore · gambo · segno\ncamomilla e papavero' },
  { label: '.alta Triggers (bovwr)', text: 'bovino · ovale · fiore\nverbena e rosmarino' },
  { label: 'calt 4-Slot Cycle', text: 'papavero · anemone\naaaa eeee oooo' },
  { label: 'Botanical Title', text: 'Papaver rhoeas\nErbario · Studio' },
];

export function createCalligraphyView(
  container: HTMLElement,
  ctx: StudioContext,
): StudioViewController {
  let text = 'fiore · gambo · segno\ncamomilla e papavero';
  let penId: PenStrategyId = 's5-pointed-flex';
  let inkColor = PEN_PRESETS[penId].defaultInkColor;
  let scale: CalligraphyScale = 'M';
  let continuity: Continuity = 'G1';
  let slantDeg: number = SEGNO_B1_METRICS.defaultSlantDeg;
  let variantRotation = true;
  let seed = 'segno-b1';

  const overlays: StrokeRenderOverlays = {
    metricLines: true,
    sockets: false,
    pureSpine: false,
  };

  let progress = 1;
  let playing = false;
  let playRaf: number | null = null;
  let playLastTs = 0;

  let lastScene: CompositionScene | null = null;
  let lastEvaluated: EvaluatedStroke[] = [];

  container.innerHTML = `
    <div class="workspace-grid">
      <aside class="control-rail">
        <div class="atelier-card" ${provAttrs('user-inherited', 'Testo corsivo italiano con giunzioni continue Segno B1 recuperato dai documenti Drive di Gio.')}>
          <div class="section-label">Segno B1 Script Text</div>
          <textarea
            class="atelier-textarea"
            rows="3"
            data-testid="calligraphy-text"
            aria-label="Calligraphy Passage Text"
          >${ctx.escapeHtml(text)}</textarea>

          <div class="chip-row" style="margin-top:8px;">
            ${PHRASE_PRESETS.map(
              (p, i) =>
                `<button type="button" class="chip" data-phrase="${i}">${ctx.escapeHtml(p.label)}</button>`,
            ).join('')}
          </div>
        </div>

        <div class="atelier-card" ${provAttrs('user-explicit', 'Qualsiasi dei 30 motori (inclusi 308, Pentel, woody, Bic e Gessi) applicabile direttamente alla spina calligrafica.')}>
          <div class="section-label">Writing Instrument (All 30 Engines)</div>
          <select class="atelier-select" data-testid="calligraphy-pen-select" aria-label="Calligraphy Pen"></select>

          <div style="margin-top:10px;">
            <div class="slider-head" style="margin-bottom:6px;">
              <span class="slider-label">Ink Swatch</span>
              <span class="slider-value" data-role="cal-ink-hex">${inkColor}</span>
            </div>
            <div class="ink-palette-row">
              ${STUDIO_INK_SWATCHES.map(
                (sw) =>
                  `<button type="button" class="ink-swatch" data-cal-ink="${sw.hex}" style="background:${sw.hex};" title="${ctx.escapeHtml(sw.name)}"></button>`,
              ).join('')}
              <input type="color" class="color-input-mini" data-role="cal-ink-picker" value="${inkColor}" aria-label="Custom Calligraphy Ink" />
            </div>
          </div>
        </div>

        <div class="atelier-card" style="display:flex;flex-direction:column;gap:12px;" ${provAttrs('user-inherited', 'Regole Segno B1: scale S/M/L (UPM 1000), continuità socket G0–G2, inclinazione e rotazione OpenType calt a 4 varianti.')}>
          <div>
            <div class="section-label">B1 Scale (UPM = ${SEGNO_B1_METRICS.UPM})</div>
            <div class="segmented" style="width:100%;" role="group" aria-label="Calligraphy Scale">
              ${(['S', 'M', 'L'] as const)
                .map(
                  (sc) =>
                    `<button type="button" class="segmented-btn${sc === scale ? ' is-active' : ''}" style="flex:1;" data-scale="${sc}">${sc} · ${CALLIGRAPHY_SCALES[sc].xMm} mm</button>`,
                )
                .join('')}
            </div>
          </div>

          <div>
            <div class="section-label">Socket Join Continuity</div>
            <div class="segmented" style="width:100%;" role="group" aria-label="Socket Join Continuity">
              ${(['G0', 'G1', 'C1', 'G2'] as const)
                .map(
                  (c) =>
                    `<button type="button" class="segmented-btn${c === continuity ? ' is-active' : ''}" style="flex:1;" data-cont="${c}">${c}</button>`,
                )
                .join('')}
            </div>
          </div>

          <div class="slider-row">
            <div class="slider-head">
              <span class="slider-label">Italic Slant Angle</span>
              <span class="slider-value" data-role="slant-val">${slantDeg.toFixed(1)}°</span>
            </div>
            <input type="range" min="-5" max="24" step="0.5" value="${slantDeg}" data-role="slant-slider" />
          </div>

          <label class="check-pill" style="justify-content:space-between;width:100%;">
            <span>OpenType <code>calt</code> 4-Slot Variant Rotation</span>
            <input type="checkbox" checked data-testid="calligraphy-calt-toggle" />
          </label>
        </div>

        <div class="atelier-card" ${provAttrs('agent-math-infra', 'Overlay diagnostici su griglia metrica B1, socket .alta/.bassa e spina analitica pura.')}>
          <div class="section-label">Metric &amp; Socket Overlays</div>
          <div class="overlay-strip">
            <label class="check-pill"><input type="checkbox" checked data-cal-overlay="metricLines" />B1 Metric Lines</label>
            <label class="check-pill"><input type="checkbox" data-cal-overlay="sockets" />Sockets (.alta / .bassa)</label>
            <label class="check-pill"><input type="checkbox" data-cal-overlay="pureSpine" />Pure Spine</label>
          </div>
        </div>
      </aside>

      <div class="stage-column">
        <div class="atelier-card atelier-card-tight">
          <div class="stage-toolbar">
            <div>
              <strong data-role="cal-title" style="font-family:var(--font-serif);font-size:15px;">Calligraphy Flow · Segno B1</strong>
              <span class="card-subtitle" data-role="cal-subtitle" style="margin-left:8px;"></span>
            </div>

            <div class="stage-toolbar-group" ${provAttrs('user-inherited', 'Esportazione Segno B1: SVG, PNG alla risoluzione scelta, Stroke JSON e i contorni di 8 glifi di prova (non è un font: serve lo script tools/font per farne un .otf).', true)}>
              <button type="button" class="btn btn-sm" data-testid="calligraphy-export-svg">Export SVG</button>
              <button type="button" class="btn btn-sm btn-primary" data-testid="calligraphy-export-png">Export PNG</button>
              <button type="button" class="btn btn-sm" data-testid="calligraphy-export-json">Stroke JSON</button>
              <button type="button" class="btn btn-sm btn-teal" data-testid="calligraphy-export-font-json" title="Contorni degli 8 glifi di prova B1, sempre gli stessi qualunque testo sia scritto. Non è un font: serve lo script tools/font/build_test_font.py per farne un .otf.">8 Test Glyph Outlines (JSON, not a font)</button>
            </div>
          </div>
          <div class="stage-zoom-row" data-role="cal-zoom-host"></div>
        </div>

        <div class="canvas-frame">
          <div class="canvas-frame-header">
            <span class="canvas-frame-title" data-role="cal-canvas-title">Segno B1 Connected Cursive Sheet</span>
            <span class="badge badge-mono" data-role="cal-perf">—</span>
          </div>
          <div class="canvas-wrap" data-role="cal-canvas-wrap">
            <canvas data-testid="calligraphy-canvas"></canvas>
          </div>
          <div class="missing-glyph-notice" data-testid="calligraphy-missing-glyphs" role="status" hidden></div>
          <div class="canvas-frame-footer">
            <span>Grid: asc 700 · cap 620 · x/alta 400 · bassa 100 · base 0 · desc -300</span>
            <span data-role="cal-foot-r">—</span>
          </div>
        </div>

        <div class="atelier-card atelier-card-tight" ${provAttrs('agent-experimental', 'Riproduzione animata della sequenza di scrittura con stacchi penna sui punti i/j e tagli t/f.')}>
          <div class="playback-bar">
            <button type="button" class="btn btn-sm btn-teal" data-role="cal-play">Play</button>
            <button type="button" class="btn btn-sm" data-role="cal-replay">Replay</button>
            <input type="range" class="playback-slider" min="0" max="1" step="0.004" value="1" data-role="cal-scrubber" aria-label="Calligraphy Playback Progress" />
            <span class="playback-readout" data-role="cal-progress-val">100%</span>
          </div>
        </div>

        <div class="atelier-card" data-testid="calligraphy-tokens" ${provAttrs('user-inherited', 'Ispettore token contestuali Segno B1: verifica gli ingressi .alta dopo b/o/v/w/r e i 4 slot calt.')}>
          <div class="card-header">
            <div>
              <h3 class="card-title">Token &amp; Contextual Join Inspector</h3>
              <p class="card-subtitle">Highlights <code>.alta</code> high-entry triggers after <code>b / o / v / w / r</code> and 4-slot <code>calt</code> variant indices.</p>
            </div>
            <div class="chip-row" data-role="token-stats"></div>
          </div>
          <div class="token-grid" data-role="token-grid"></div>
        </div>
      </div>
    </div>
  `;

  const textarea = container.querySelector<HTMLTextAreaElement>('[data-testid="calligraphy-text"]')!;
  const penSelect = container.querySelector<HTMLSelectElement>('[data-testid="calligraphy-pen-select"]')!;
  const inkHexEl = container.querySelector<HTMLElement>('[data-role="cal-ink-hex"]')!;
  const inkPicker = container.querySelector<HTMLInputElement>('[data-role="cal-ink-picker"]')!;
  const inkSwatches = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-cal-ink]'));
  const scaleBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-scale]'));
  const contBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-cont]'));
  const slantSlider = container.querySelector<HTMLInputElement>('[data-role="slant-slider"]')!;
  const slantVal = container.querySelector<HTMLElement>('[data-role="slant-val"]')!;
  const caltToggle = container.querySelector<HTMLInputElement>('[data-testid="calligraphy-calt-toggle"]')!;
  const overlayCbs = Array.from(container.querySelectorAll<HTMLInputElement>('[data-cal-overlay]'));

  const zoomHost = container.querySelector<HTMLElement>('[data-role="cal-zoom-host"]')!;
  const canvasWrap = container.querySelector<HTMLElement>('[data-role="cal-canvas-wrap"]')!;
  const canvas = container.querySelector<HTMLCanvasElement>('[data-testid="calligraphy-canvas"]')!;
  const calSubtitle = container.querySelector<HTMLElement>('[data-role="cal-subtitle"]')!;
  const calPerf = container.querySelector<HTMLElement>('[data-role="cal-perf"]')!;
  const calFootR = container.querySelector<HTMLElement>('[data-role="cal-foot-r"]')!;
  const missingNotice = container.querySelector<HTMLElement>(
    '[data-testid="calligraphy-missing-glyphs"]',
  )!;

  const playBtn = container.querySelector<HTMLButtonElement>('[data-role="cal-play"]')!;
  const replayBtn = container.querySelector<HTMLButtonElement>('[data-role="cal-replay"]')!;
  const scrubber = container.querySelector<HTMLInputElement>('[data-role="cal-scrubber"]')!;
  const progressVal = container.querySelector<HTMLElement>('[data-role="cal-progress-val"]')!;

  const tokenStatsEl = container.querySelector<HTMLElement>('[data-role="token-stats"]')!;
  const tokenGridEl = container.querySelector<HTMLElement>('[data-role="token-grid"]')!;

  const exportSvgBtn = container.querySelector<HTMLButtonElement>('[data-testid="calligraphy-export-svg"]')!;
  const exportPngBtn = container.querySelector<HTMLButtonElement>('[data-testid="calligraphy-export-png"]')!;
  const exportJsonBtn = container.querySelector<HTMLButtonElement>('[data-testid="calligraphy-export-json"]')!;
  const exportFontJsonBtn = container.querySelector<HTMLButtonElement>('[data-testid="calligraphy-export-font-json"]')!;

  let activeRasterPxPerMm = 14;
  const cameraCtrl = createCanvasCameraController({
    basePxPerMm: () => 14,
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

  ctx.populatePenSelect(penSelect, penId, 'all');

  function syncInkUi(): void {
    inkHexEl.textContent = ctx.isMonochromeBlack()
      ? '#111214 (B&W)'
      : inkColor.toUpperCase();
    if (/^#[0-9a-fA-F]{6}$/.test(inkColor)) inkPicker.value = inkColor;
    for (const sw of inkSwatches) {
      sw.classList.toggle(
        'is-active',
        (sw.dataset.calInk ?? '').toLowerCase() === inkColor.toLowerCase(),
      );
    }
  }

  function renderCanvasOnly(): void {
    if (!lastScene) return;
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;

    const cssW = Math.max(280, canvasWrap.clientWidth || 780);
    const cssH = Math.max(340, Math.min(500, Math.round(cssW * 0.54)));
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

  function renderTokens(scene: CompositionScene): void {
    const tokens = (scene.metadata?.tokens as SynthesizedGlyphToken[] | undefined) ?? [];
    const altaCount = tokens.filter((t) => t.highEntry).length;
    const uniqueVariants = new Set(tokens.map((t) => t.variantIndex)).size;

    tokenStatsEl.innerHTML = `
      <span class="badge">${tokens.length} glyphs</span>
      <span class="badge badge-alta">${altaCount} .alta joins</span>
      <span class="badge badge-teal">${uniqueVariants} calt slots active</span>
      <span class="badge badge-mono">${scene.strokes.length} strokes</span>
    `;

    tokenGridEl.innerHTML = tokens
      .map((tok) => {
        const isAlta = tok.highEntry;
        const exitNote = tok.highExit ? '→alta' : '→bassa';
        return `
          <div class="token-chip${isAlta ? ' is-alta' : ''}" title="${ctx.escapeHtml(tok.glyphName)} (line ${tok.lineIndex + 1}, word ${tok.wordIndex + 1})">
            <span class="token-char">${ctx.escapeHtml(tok.char)}</span>
            <span>${ctx.escapeHtml(tok.glyphName)}</span>
            <span class="badge badge-mono">v${tok.variantIndex}</span>
            ${isAlta ? '<span class="badge badge-alta">.alta</span>' : ''}
            <span style="color:var(--text-muted);">${exitNote}</span>
          </div>
        `;
      })
      .join('');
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
    const visibleInk = ctx.resolveVisibleInkColor(penId, inkColor, paper.sheetTone);

    lastScene = synthesizeCalligraphy(text, {
      penId,
      inkColor: visibleInk,
      scale,
      continuity,
      slantDeg,
      variantRotation,
      seed,
    });

    activeRasterPxPerMm = computeMacroPxPerMm(
      cameraCtrl.getCamera().zoom,
      lastScene.boundsMm,
      14,
    );
    cameraCtrl.noteEvaluatedPxPerMm(activeRasterPxPerMm);

    lastEvaluated = evaluateForScreenAndFiles(lastScene, activeRasterPxPerMm);

    let totalNodes = 0;
    let totalMs = 0;
    for (const ev of lastEvaluated) {
      totalNodes += ev.stats.nodeCount;
      totalMs += ev.stats.computeMs;
    }

    const preset = PEN_PRESETS[penId];
    calSubtitle.textContent = `${preset.shortLabel} · ${CALLIGRAPHY_SCALES[scale].label} · ${continuity} · ${slantDeg.toFixed(1)}°`;
    calPerf.textContent = `${lastEvaluated.length} strokes · ${totalNodes} nodes · ${totalMs.toFixed(1)} ms`;
    calFootR.textContent = `${lastScene.boundsMm.width.toFixed(1)} × ${lastScene.boundsMm.height.toFixed(1)} mm · ${activeRasterPxPerMm} px/mm`;

    // Say plainly which characters have no shape yet: they are drawn as a crossed box.
    const missing = Array.isArray(lastScene.metadata?.missingChars)
      ? (lastScene.metadata.missingChars as string[])
      : [];
    missingNotice.hidden = missing.length === 0;
    missingNotice.textContent =
      missing.length === 0
        ? ''
        : `No shape yet for: ${missing.join('  ')}  — drawn as a crossed box, not as a letter.`;

    syncInkUi();
    renderCanvasOnly();
    renderTokens(lastScene);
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
      progress = Math.min(1, progress + dt * 0.25);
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
  textarea.addEventListener('input', () => {
    text = textarea.value;
    evaluateAndRender();
  });

  for (const btn of Array.from(container.querySelectorAll<HTMLButtonElement>('[data-phrase]'))) {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.phrase);
      const item = PHRASE_PRESETS[idx];
      if (!item) return;
      text = item.text;
      textarea.value = text;
      evaluateAndRender();
    });
  }

  penSelect.addEventListener('change', () => {
    penId = penSelect.value as PenStrategyId;
    inkColor = PEN_PRESETS[penId].defaultInkColor;
    syncInkUi();
    evaluateAndRender();
  });

  for (const sw of inkSwatches) {
    sw.addEventListener('click', () => {
      inkColor = sw.dataset.calInk ?? '#141416';
      if (ctx.isMonochromeBlack() && !isDarkNeutralHex(inkColor)) {
        ctx.setMonochromeBlack(false, true);
        ctx.showToast('Switched to Instrument Colors');
      }
      syncInkUi();
      evaluateAndRender();
    });
  }

  inkPicker.addEventListener('input', () => {
    inkColor = inkPicker.value;
    if (ctx.isMonochromeBlack() && !isDarkNeutralHex(inkColor)) {
      ctx.setMonochromeBlack(false, true);
    }
    syncInkUi();
    evaluateAndRender();
  });

  for (const btn of scaleBtns) {
    btn.addEventListener('click', () => {
      scale = (btn.dataset.scale as CalligraphyScale) ?? 'M';
      for (const b of scaleBtns) b.classList.toggle('is-active', b === btn);
      evaluateAndRender();
    });
  }

  for (const btn of contBtns) {
    btn.addEventListener('click', () => {
      continuity = (btn.dataset.cont as Continuity) ?? 'G1';
      for (const b of contBtns) b.classList.toggle('is-active', b === btn);
      evaluateAndRender();
    });
  }

  slantSlider.addEventListener('input', () => {
    slantDeg = parseFloat(slantSlider.value);
    slantVal.textContent = `${slantDeg.toFixed(1)}°`;
    evaluateAndRender();
  });

  caltToggle.addEventListener('change', () => {
    variantRotation = caltToggle.checked;
    evaluateAndRender();
  });

  for (const cb of overlayCbs) {
    cb.addEventListener('change', () => {
      const key = cb.dataset.calOverlay as Exclude<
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
    name: `calligraphy-${penId}`,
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
    ctx.exportStrokesJson(lastScene.strokes, `calligraphy-${penId}`);
  });

  exportFontJsonBtn.addEventListener('click', () => {
    const preset = PEN_PRESETS[penId];
    const vectorPen: PenStrategyId =
      preset.outputKind === 'raster' ? 's5-broad-nib' : penId;
    const bundle = getTestFontGlyphSpines(vectorPen, scale);
    const paper = ctx.getPaperConfig();

    const evaluatedMap: Record<
      string,
      { advanceWidth: number; unicode?: number; contours: VectorContour[] }
    > = {};

    for (const [name, entry] of Object.entries(bundle.glyphs)) {
      const contours: VectorContour[] = [];
      for (const st of entry.strokes) {
        const ev = evaluateStrokeGeometry(st, undefined, {
          rasterPxPerMm: 10,
          paperConfig: paper,
          monochromeBlack: true,
        });
        contours.push(...ev.contours);
      }
      evaluatedMap[name] = {
        advanceWidth: entry.advanceWidthU,
        unicode: entry.unicode,
        contours,
      };
    }

    const fontJson = evaluatedGlyphsToFontJson(evaluatedMap, bundle.mmToUnits);
    ctx.downloadText(
      fontJson,
      `segno-b1-8-test-glyph-outlines-${vectorPen}-${scale}.json`,
      'application/json;charset=utf-8',
    );
    ctx.showToast(
      vectorPen === penId
        ? `Exported the outlines of the ${Object.keys(evaluatedMap).length} test glyphs (JSON for tools/font, not a font)`
        : `Exported the outlines of the test glyphs with the vector pen ${PEN_PRESETS[vectorPen].shortLabel} (JSON for tools/font, not a font)`,
    );
  });

  syncInkUi();

  return {
    setZoom: (zoom, panXMm, panYMm) => {
      cameraCtrl.setCamera(zoom, panXMm, panYMm, { immediateReEval: true });
    },
    getCamera: () => cameraCtrl.getCamera(),
    onActivate: () => {
      evaluateAndRender();
    },
    onPaperChange: () => {
      evaluateAndRender();
    },
    onThemeChange: () => {
      renderCanvasOnly();
    },
    getState: () => {
      const cam = cameraCtrl.getCamera();
      return {
        text,
        penId,
        inkColor,
        scale,
        continuity,
        slantDeg,
        variantRotation,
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
      return {
        strokeCount: lastEvaluated.length,
        totalNodes,
        totalComputeMs,
      };
    },
  };
}
