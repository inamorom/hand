import type {
  CompositionScene,
  CubicBezier,
  EvaluatedStroke,
  PenParams,
  PenStrategyId,
  Stroke,
  StrokeMetrology,
  StrokeRenderOverlays,
  Vec2,
  WobbleConfig,
} from '../../core/index';
import {
  computeSpineBounds,
  createSocket,
  enforceChainContinuity,
  fitHobbySpline,
  fitSmoothCubics,
  sampleSpineByArcLength,
} from '../../core/index';
import {
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  analyzeEvaluatedStroke,
  computeSceneProjection,
  evaluateStrokeGeometry,
  getEngineProposal,
  getPenParams,
  renderSceneToCanvas,
} from '../../pen/index';
import { buildGamboS } from '../../composition/index';
import {
  STUDIO_INK_SWATCHES,
  type PenGroupId,
  type StudioContext,
  type StudioViewController,
} from '../app';
import {
  computeMacroPxPerMm,
  createCanvasCameraController,
  mountZoomToolbar,
} from '../camera';
import { applyProvAttrs, getPenProvenance, provAttrs } from '../provenance';
import {
  createEnvelopeEditor,
  type EnvelopeDemoOptions,
  type EnvelopeSegmentDescriptor,
} from './envelopeEditor';

export interface TrattoLabController extends StudioViewController {
  selectPen(penId: PenStrategyId): void;
  setEnvelopeDemo(opts: EnvelopeDemoOptions): void;
}

type SpinePresetId = 's-sweep' | 'hairpin-coil' | 'cusp-v' | 'cursive-a' | 'gambo-s';
type SplineFitMode = 'hobby' | 'catmull';

interface RecordedPointerSample {
  x: number;
  y: number;
  pressure: number;
  tiltX: number;
  tiltY: number;
  pointerType: string;
  t: number;
}

interface SliderDef {
  key: keyof PenParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  percent?: boolean;
  integer?: boolean;
}

const WIDTH_DYNAMICS_SLIDERS: readonly SliderDef[] = [
  { key: 'baseWidthMm', label: 'Base Width', min: 0.15, max: 11.0, step: 0.05, unit: 'mm' },
  { key: 'minWidthMm', label: 'Min Width', min: 0.08, max: 6.5, step: 0.02, unit: 'mm' },
  { key: 'maxWidthMm', label: 'Max Width', min: 0.25, max: 12.5, step: 0.05, unit: 'mm' },
  { key: 'pressureSensitivity', label: 'Pressure Sensitivity', min: 0, max: 1.0, step: 0.02 },
  { key: 'speedThinning', label: 'Speed Thinning', min: 0, max: 0.9, step: 0.02 },
  { key: 'edgeRoughnessMm', label: 'Edge Roughness', min: 0, max: 0.35, step: 0.005, unit: 'mm' },
  { key: 'dwellPoolFactor', label: 'Dwell Pool Factor', min: 0, max: 0.85, step: 0.02 },
];

const MATERIAL_SLIDERS: readonly SliderDef[] = [
  { key: 'waxTiltRatio', label: 'Woody Tilt (3–10 mm)', min: 0, max: 1.0, step: 0.02, percent: true },
  { key: 'waxSmearAmount', label: 'Rudolf Wax Smear', min: 0, max: 1.0, step: 0.02, percent: true },
  { key: 'wetWaterAmount', label: 'Wet Water (Dry ↔ Wash)', min: 0, max: 1.0, step: 0.02, percent: true },
  { key: 'bristleCount', label: 'Bristle Count', min: 1, max: 48, step: 1, integer: true },
  { key: 'bristleLagMm', label: 'Bristle Tip Lag', min: 0, max: 2.5, step: 0.05, unit: 'mm' },
  { key: 'dryBrushThreshold', label: 'Dry-Brush Breakaway', min: 0, max: 1.0, step: 0.02 },
  { key: 'chalkOpacity', label: 'Chalk Opacity', min: 0.15, max: 1.0, step: 0.02, percent: true },
  { key: 'dustScatterMm', label: 'Dust Scatter Radius', min: 0, max: 3.0, step: 0.05, unit: 'mm' },
  { key: 'smudgeAmount', label: 'Stump Smudge', min: 0, max: 1.0, step: 0.02, percent: true },
  { key: 'globIntensity', label: 'Ballpoint Turn Globs', min: 0, max: 1.0, step: 0.02 },
  { key: 'skipProbability', label: 'Starvation Skip Prob', min: 0, max: 0.8, step: 0.02, percent: true },
  { key: 'quiltPatchMm', label: 'Quilt Patch Length', min: 3.0, max: 20.0, step: 0.5, unit: 'mm' },
  { key: 'wickDistanceMm', label: 'Sumi Wick Distance', min: 0.2, max: 6.0, step: 0.1, unit: 'mm' },
  { key: 'fiberAnisotropy', label: 'Fiber Anisotropy', min: 0, max: 1.0, step: 0.02 },
  { key: 'fudeBendDeg', label: 'Fude Nib Bend', min: 20, max: 75, step: 1, unit: '°', integer: true },
  { key: 'inkReservoirMm', label: 'Brass Ink Reservoir', min: 12, max: 120, step: 2, unit: 'mm', integer: true },
  { key: 'nibAngleDeg', label: 'Chisel Nib Angle', min: 0, max: 85, step: 1, unit: '°', integer: true },
  { key: 'flexSpread', label: 'Pointed Flex Spread', min: 0, max: 1.8, step: 0.05 },
  { key: 'splitSlitRatio', label: 'Reed Split Slit Ratio', min: 0, max: 0.35, step: 0.01 },
  { key: 'stippleDensity', label: 'Stipple Density', min: 0.2, max: 2.4, step: 0.05 },
  { key: 'burinLineCount', label: 'Burin Groove Count', min: 2, max: 10, step: 1, integer: true },
  { key: 'twistRate', label: '3D Ribbon Twist Rate', min: 0.5, max: 6.0, step: 0.1 },
  { key: 'spatterDensity', label: 'Ruling Spatter Density', min: 0, max: 1.6, step: 0.05 },
];

const RELEVANT_MATERIAL_KEYS: Partial<Record<PenStrategyId, ReadonlyArray<keyof PenParams>>> = {
  's1-fineliner-308': [],
  's1-lumocolor-halo': [],
  's2-pocket-brush': ['bristleCount', 'bristleLagMm', 'dryBrushThreshold'],
  's-pentel-hyperreal': ['bristleCount', 'bristleLagMm', 'dryBrushThreshold'],
  's3-woody-dry': ['waxTiltRatio', 'waxSmearAmount'],
  's3-woody-dry-side': ['waxTiltRatio', 'waxSmearAmount'],
  's3-woody-wet': ['wetWaterAmount', 'waxSmearAmount'],
  's-bic-ballpoint': ['globIntensity', 'skipProbability'],
  's-gesso-pastel': ['chalkOpacity', 'dustScatterMm', 'smudgeAmount'],
  's-gesso-conte': ['chalkOpacity', 'dustScatterMm', 'smudgeAmount', 'nibAngleDeg'],
  's4-quilted-exemplar': ['quiltPatchMm'],
  's-sumi-wick': ['wickDistanceMm', 'fiberAnisotropy', 'wetWaterAmount'],
  's-sailor-fude': ['fudeBendDeg', 'nibAngleDeg'],
  's-kakimori-brass': ['inkReservoirMm'],
  's-pilot-parallel': ['nibAngleDeg'],
  's-ruling-pen': ['nibAngleDeg', 'spatterDensity'],
  's5-broad-nib': ['nibAngleDeg'],
  's5-pointed-flex': ['flexSpread'],
  's5-architect-nib': ['nibAngleDeg'],
  's-dip-quill': ['flexSpread', 'skipProbability'],
  's-bamboo-reed': ['nibAngleDeg', 'splitSlitRatio'],
  's-graphite-pencil': [],
  's-charcoal-vine': ['dustScatterMm', 'smudgeAmount'],
  's5-skeletal-brush': [],
  's6-hybrid-grain': [],
  's-ink-hatch': [],
  's-stipple-pointillism': ['stippleDensity'],
  's-engraving-burin': ['burinLineCount'],
  's-sketchy-multipass': [],
  's-calligraphic-ribbon-3d': ['twistRate'],
};

const SPINE_PRESET_LABELS: ReadonlyArray<{ id: SpinePresetId; label: string }> = [
  { id: 's-sweep', label: 'S-Sweep + Flick' },
  { id: 'hairpin-coil', label: 'Tight Hairpin Coil' },
  { id: 'cusp-v', label: 'Sharp Cusp V' },
  { id: 'cursive-a', label: "Cursive 'a' Bowl" },
  { id: 'gambo-s', label: 'Botanical Gambo_S' },
];

function isChalkCharacterPen(penId: PenStrategyId): boolean {
  return (
    penId === 's-gesso-pastel' ||
    penId === 's-gesso-conte' ||
    penId === 's-charcoal-vine'
  );
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function pointerTiltToElevationRad(tiltXDeg: number, tiltYDeg: number): number {
  const tx = (clamp(tiltXDeg || 0, -84, 84) * Math.PI) / 180;
  const ty = (clamp(tiltYDeg || 0, -84, 84) * Math.PI) / 180;
  const tanSq = Math.tan(tx) ** 2 + Math.tan(ty) ** 2;
  return clamp(Math.atan(1 / Math.sqrt(Math.max(1e-6, tanSq))), 0.16, Math.PI * 0.49);
}

function isDarkHex(hex: string): boolean {
  const c = hex.trim();
  if (!c.startsWith('#') || c.length < 7) return false;
  const r = parseInt(c.slice(1, 3), 16);
  const g = parseInt(c.slice(3, 5), 16);
  const b = parseInt(c.slice(5, 7), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return maxC < 45 && maxC - minC < 12;
}

function buildSpinePreset(id: SpinePresetId): CubicBezier[] {
  switch (id) {
    case 'hairpin-coil': {
      const pts: Vec2[] = [];
      const cx = 42;
      const cy = 24;
      const steps = 18;
      for (let k = 0; k <= steps; k++) {
        const frac = k / steps;
        const theta = frac * Math.PI * 3.85;
        const r = 19.5 * (1 - frac * 0.84);
        pts.push({ x: cx + Math.cos(theta) * r, y: cy + Math.sin(theta) * r });
      }
      return fitHobbySpline(pts, 1.02, 0.95);
    }
    case 'cusp-v': {
      const leg1: CubicBezier = {
        p0: { x: 10, y: 38 },
        p1: { x: 20, y: 27 },
        p2: { x: 31, y: 15 },
        p3: { x: 40, y: 7 },
      };
      const leg2: CubicBezier = {
        p0: { x: 40, y: 7 },
        p1: { x: 47, y: 18 },
        p2: { x: 58, y: 33 },
        p3: { x: 74, y: 40 },
      };
      return [leg1, leg2];
    }
    case 'cursive-a': {
      const pts: Vec2[] = [
        { x: 52, y: 32 },
        { x: 38, y: 39 },
        { x: 22, y: 31 },
        { x: 21, y: 14 },
        { x: 36, y: 8 },
        { x: 51, y: 21 },
        { x: 54, y: 35 },
        { x: 48, y: 16 },
        { x: 58, y: 9 },
        { x: 73, y: 18 },
      ];
      return fitHobbySpline(pts, 1.06, 0.9);
    }
    case 'gambo-s': {
      const origin = createSocket({ x: 38, y: 4 }, { x: 0.14, y: 0.99 }, 'free', 'G2');
      const built = buildGamboS(
        origin,
        { lengthMm: 44, swayMm: 12, divisionCount: 0, includeLeaves: false, continuity: 'G2' },
        'tratto-lab-gambo',
      );
      return built.spine;
    }
    case 's-sweep':
    default: {
      const s0: CubicBezier = {
        p0: { x: 8, y: 14 },
        p1: { x: 20, y: 41 },
        p2: { x: 34, y: 39 },
        p3: { x: 44, y: 23 },
      };
      const s1Raw: CubicBezier = {
        p0: { x: 44, y: 23 },
        p1: { x: 54, y: 7 },
        p2: { x: 64, y: 9 },
        p3: { x: 76, y: 31 },
      };
      const s1 = enforceChainContinuity(s0, s1Raw, 'G2');
      return [s0, s1];
    }
  }
}

function buildThreeSegmentChainSpines(): [CubicBezier[], CubicBezier[], CubicBezier[]] {
  // Sculptural 3-segment continuous G2 abstract spine chain:
  // Seg 1 (~42 mm) -> J1 -> Seg 2 (~22 mm) -> J2 -> Seg 3 (~32 mm)
  const seg0: CubicBezier = {
    p0: { x: 6, y: 15 },
    p1: { x: 14, y: 40 },
    p2: { x: 27, y: 41 },
    p3: { x: 37, y: 31 },
  };
  const seg1Raw: CubicBezier = {
    p0: { x: 37, y: 31 },
    p1: { x: 43, y: 24 },
    p2: { x: 47, y: 15 },
    p3: { x: 54, y: 15 },
  };
  const seg1 = enforceChainContinuity(seg0, seg1Raw, 'G2');
  const seg2Raw: CubicBezier = {
    p0: { x: seg1.p3.x, y: seg1.p3.y },
    p1: { x: 63, y: 15 },
    p2: { x: 72, y: 21 },
    p3: { x: 80, y: 33 },
  };
  const seg2 = enforceChainContinuity(seg1, seg2Raw, 'G2');
  return [[seg0], [seg1], [seg2]];
}

function aggregateChainMetrology(evals: EvaluatedStroke[]): StrokeMetrology | null {
  if (evals.length === 0) return null;
  if (evals.length === 1) return analyzeEvaluatedStroke(evals[0]);

  const parts = evals.map((ev) => analyzeEvaluatedStroke(ev));
  let lengthMm = 0;
  let weightedMean = 0;
  let weightedVar = 0;
  let weightedLer = 0;
  let weightedCov = 0;
  let minWidthMm = Infinity;
  let maxWidthMm = 0;
  let foldClampCount = 0;
  let nodeCount = 0;
  let contourCount = 0;
  let holeCount = 0;
  let computeMs = 0;

  for (const m of parts) {
    const w = Math.max(0.1, m.lengthMm);
    lengthMm += m.lengthMm;
    weightedMean += m.meanWidthMm * w;
    weightedLer += m.edgeRoughnessRmsMm * w;
    weightedCov += m.coverageFraction * w;
    if (m.minWidthMm < minWidthMm) minWidthMm = m.minWidthMm;
    if (m.maxWidthMm > maxWidthMm) maxWidthMm = m.maxWidthMm;
    foldClampCount += m.foldClampCount;
    nodeCount += m.nodeCount;
    contourCount += m.contourCount;
    holeCount += m.holeCount;
    computeMs += m.computeMs;
  }

  const denom = Math.max(0.1, lengthMm);
  const meanWidthMm = weightedMean / denom;
  for (const m of parts) {
    const w = Math.max(0.1, m.lengthMm);
    const diff = m.meanWidthMm - meanWidthMm;
    weightedVar += (m.stdWidthMm * m.stdWidthMm + diff * diff) * w;
  }

  return {
    lengthMm,
    meanWidthMm,
    stdWidthMm: Math.sqrt(Math.max(0, weightedVar / denom)),
    minWidthMm: Number.isFinite(minWidthMm) ? minWidthMm : 0,
    maxWidthMm,
    edgeRoughnessRmsMm: weightedLer / denom,
    coverageFraction: weightedCov / denom,
    foldClampCount,
    nodeCount,
    contourCount,
    holeCount,
    computeMs,
  };
}

function formatSliderVal(def: SliderDef, value: number): string {
  if (def.percent) return `${Math.round(value * 100)}%`;
  if (def.integer) return `${Math.round(value)}${def.unit ? ` ${def.unit}` : ''}`;
  const digits = def.step < 0.01 ? 3 : def.step < 0.1 ? 2 : 1;
  return `${value.toFixed(digits)}${def.unit ? ` ${def.unit}` : ''}`;
}

function formatChalkCharacter(pct: number): string {
  const rounded = Math.round(pct);
  const mood =
    rounded < 28
      ? 'Dry / Powdery'
      : rounded < 72
        ? 'Velvet Chalk'
        : 'Creamy / Pastoso';
  return `${rounded}% · ${mood}`;
}

export function createTrattoLabView(
  container: HTMLElement,
  ctx: StudioContext,
): TrattoLabController {
  let primaryPen: PenStrategyId = 's-pentel-hyperreal';
  let comparePen: PenStrategyId = 's3-woody-dry';
  let abCompare = false;
  let filterGroup: PenGroupId | 'all' = 'all';
  let spinePreset: SpinePresetId = 's-sweep';
  let freehandMode = false;
  let splineFitMode: SplineFitMode = 'hobby';
  let customFreehandPoints: Vec2[] = [];
  let customSpine: CubicBezier[] | null = null;
  let recordedPressures: number[] | undefined;
  let recordedTilts: number[] | undefined;
  let stylusStatusText = 'Desktop Pointer · Plamondon';
  let stylusActivePen = false;
  let showAllMaterialSliders = false;

  let primaryInkColor = PEN_PRESETS[primaryPen].defaultInkColor;
  let secondaryInkColor = PEN_PRESETS[primaryPen].secondaryInkColor ?? '#1533A8';
  let paramOverrides: Partial<PenParams> = {};
  let wobble: Partial<WobbleConfig> = {
    normalAmpMm: 0,
    normalFreq: 2.2,
    curvatureAmp: 0,
    curvatureFreq: 1.6,
    jagAmpMm: 0,
    jagDensity: 1.8,
    endpointWindowPower: 2,
  };
  let seed = 'tratto-01';

  const overlays: StrokeRenderOverlays = {
    pureSpine: false,
    curvatureComb: false,
    kinematicsHeatmap: false,
    normals: false,
    foldClamps: false,
  };

  let progress = 1;
  let playing = false;
  let playRaf: number | null = null;
  let playLastTs = 0;

  let lastSceneA: CompositionScene | null = null;
  let lastEvalsA: EvaluatedStroke[] = [];
  let lastMetrologyA: StrokeMetrology | null = null;
  let lastSceneB: CompositionScene | null = null;
  let lastEvalsB: EvaluatedStroke[] = [];
  let lastMetrologyB: StrokeMetrology | null = null;

  let isDrawing = false;
  let liveRecordedSamples: RecordedPointerSample[] = [];

  const initialPenProv = getPenProvenance(primaryPen);

  container.innerHTML = `
    <div class="workspace-grid">
      <aside class="control-rail">
        <div class="atelier-card" data-role="engine-select-card" ${provAttrs(initialPenProv.id, initialPenProv.reason)}>
          <div class="section-label">Engine Selection (30 Instruments)</div>
          <div class="chip-row" data-role="group-chips" style="margin-bottom:8px;">
            <button type="button" class="chip is-active" data-group="all">All (30)</button>
            ${ctx.penGroups
              .map(
                (g) =>
                  `<button type="button" class="chip" data-group="${g.id}">${ctx.escapeHtml(g.shortLabel)} (${g.pens.length})</button>`,
              )
              .join('')}
          </div>
          <label class="slider-head" style="margin-bottom:4px;">
            <span class="slider-label">Primary Pen (Canvas A)</span>
            <span class="badge badge-accent" data-role="pen-family-badge">Proposal B</span>
          </label>
          <select class="atelier-select" data-testid="tratto-pen-select" aria-label="Primary Pen Engine"></select>
          <p class="card-subtitle" data-role="pen-description" style="margin-top:8px;"></p>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-toggle" data-testid="toggle-ab-compare" aria-pressed="false">
              A/B Split Compare
            </button>
            <button type="button" class="btn btn-sm" data-role="reset-preset">Reset Preset</button>
          </div>

          <div data-role="compare-pen-box" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">
            <label class="slider-head" style="margin-bottom:4px;">
              <span class="slider-label">Compare Pen (Canvas B)</span>
              <span class="badge" data-role="pen-b-kind-badge">raster</span>
            </label>
            <select class="atelier-select" data-testid="tratto-pen-b-select" aria-label="Compare Pen Engine"></select>
          </div>
        </div>

        <div class="atelier-card" ${provAttrs('user-explicit', 'Gesti di prova + Freehand Draw con supporto passivo Apple Pencil 2 & USB-C via PointerEvent (zero install, touch-action: none).')}>
          <div class="section-label">Spine Gesture &amp; Freehand / Apple Pencil</div>
          <div class="chip-row" data-role="spine-chips" style="margin-bottom:10px;">
            ${SPINE_PRESET_LABELS.map(
              (sp) =>
                `<button type="button" class="chip${sp.id === spinePreset ? ' is-active' : ''}" data-spine="${sp.id}">${ctx.escapeHtml(sp.label)}</button>`,
            ).join('')}
          </div>

          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-toggle" data-testid="tratto-freehand-toggle" aria-pressed="false">
              Freehand Draw
            </button>
            <div class="segmented" data-testid="tratto-spline-mode" role="group" aria-label="Spline Fit Mode">
              <button type="button" class="segmented-btn is-active" data-fit="hobby">Hobby 1986</button>
              <button type="button" class="segmented-btn" data-fit="catmull">Catmull-Rom</button>
            </div>
          </div>

          <div style="display:flex;align-items:center;gap:6px;margin-top:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" data-role="clear-freehand">Clear Canvas</button>
            <button type="button" class="btn btn-sm" data-role="restore-preset">Restore Preset</button>
            <span class="badge stylus-pill" data-testid="stylus-status-pill">${ctx.escapeHtml(stylusStatusText)}</span>
          </div>
          <p class="card-subtitle" data-role="freehand-hint" style="margin-top:6px;"></p>
        </div>

        <details class="control-group" open ${provAttrs('parametric-hypothesis', 'Larghezza e dinamica (min/base/max, pressione, velocità, dwell): ipotesi parametriche da tarare sulle scansioni reali Fase 0.')}>
          <summary>Ink Palette &amp; Width Dynamics</summary>
          <div class="control-group-body">
            <div>
              <div class="slider-head" style="margin-bottom:6px;">
                <span class="slider-label">Primary Ink</span>
                <span class="slider-value" data-role="ink-hex">${primaryInkColor}</span>
              </div>
              <div class="ink-palette-row" data-role="ink-swatches">
                ${STUDIO_INK_SWATCHES.map(
                  (sw) =>
                    `<button type="button" class="ink-swatch" data-ink="${sw.hex}" style="background:${sw.hex};" title="${ctx.escapeHtml(sw.name)} (${sw.hex})"></button>`,
                ).join('')}
                <input type="color" class="color-input-mini" data-role="ink-picker" value="${primaryInkColor}" aria-label="Custom Primary Ink Color" />
              </div>
            </div>

            <div data-role="secondary-ink-row">
              <div class="slider-head" style="margin-bottom:6px;">
                <span class="slider-label">Secondary Ink (Parallel / 3D)</span>
                <span class="slider-value" data-role="secondary-ink-hex">${secondaryInkColor}</span>
              </div>
              <div class="ink-palette-row">
                ${STUDIO_INK_SWATCHES.map(
                  (sw) =>
                    `<button type="button" class="ink-swatch" data-secondary-ink="${sw.hex}" style="background:${sw.hex};" title="Secondary ${ctx.escapeHtml(sw.name)}"></button>`,
                ).join('')}
                <input type="color" class="color-input-mini" data-role="secondary-ink-picker" value="${secondaryInkColor}" aria-label="Custom Secondary Ink Color" />
              </div>
            </div>

            <div data-role="width-sliders" style="display:flex;flex-direction:column;gap:9px;"></div>
          </div>
        </details>

        <details class="control-group" open ${provAttrs('agent-math-infra', 'Parametri fisici dei 30 motori: smearing Rudolf, setole elastiche, acqua Kubelka-Munk, polvere/sfumatura Gessi e capillarità Sumi.')}>
          <summary>Material &amp; Strategy Physics</summary>
          <div class="control-group-body">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <span class="card-subtitle" style="margin:0;">Highlighted controls drive this engine directly.</span>
              <button type="button" class="btn btn-sm" data-role="toggle-all-material">All 23</button>
            </div>

            <div
              class="slider-row is-relevant chalk-macro-box"
              data-role="chalk-character-wrap"
              style="display:none;"
              ${provAttrs('user-explicit', 'Richiesto da Gio: controllo macro parametrico Gessi Secco/Polveroso ↔ Cremoso/Pastoso sincronizzato con opacità, polvere e sfumatura.')}
            >
              <div class="slider-head">
                <span class="slider-label">Chalk Dry ↔ Creamy</span>
                <span class="slider-value" data-role="chalk-character-val">50% · Velvet Chalk</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value="50"
                data-testid="chalk-character-slider"
                aria-label="Chalk Dry to Creamy Balance"
              />
              <div class="chalk-macro-ends">
                <span>0% Dry / Powdery</span>
                <span>100% Creamy / Smudged</span>
              </div>
            </div>

            <div data-role="material-sliders" style="display:flex;flex-direction:column;gap:8px;"></div>
          </div>
        </details>

        <details class="control-group" ${provAttrs('agent-math-infra', 'Wobble procedurale ancorato agli estremi (endpoint-pinned) con curvatura integrata e seed deterministico.')}>
          <summary>Curve Perturbation (Wobble &amp; Seed)</summary>
          <div class="control-group-body">
            <div class="slider-row">
              <div class="slider-head">
                <span class="slider-label">Normal Amp</span>
                <span class="slider-value" data-role="wobble-normal-val">0.00 mm</span>
              </div>
              <input type="range" min="0" max="1.5" step="0.02" value="0" data-role="wobble-normal" />
            </div>
            <div class="slider-row">
              <div class="slider-head">
                <span class="slider-label">Curvature Amp</span>
                <span class="slider-value" data-role="wobble-curv-val">0.00</span>
              </div>
              <input type="range" min="0" max="0.4" step="0.01" value="0" data-role="wobble-curv" />
            </div>
            <div class="slider-row">
              <div class="slider-head">
                <span class="slider-label">Jag Amp</span>
                <span class="slider-value" data-role="wobble-jag-val">0.00 mm</span>
              </div>
              <input type="range" min="0" max="0.4" step="0.01" value="0" data-role="wobble-jag" />
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <input type="text" class="atelier-input" value="${seed}" data-role="seed-input" aria-label="Deterministic Seed" />
              <button type="button" class="btn btn-sm" data-role="seed-random">Randomize</button>
            </div>
          </div>
        </details>
      </aside>

      <div class="stage-column">
        <div class="atelier-callout" data-role="chalk-tip" style="display:none;">
          <span>Opaque ivory Gesso / Conté chalk shines with luminous tooth contrast on Drafting Slate (#1F242E).</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-primary" data-role="switch-slate-btn">Switch Paper to Slate</button>
            <button type="button" class="btn btn-sm" data-role="use-ultra-chalk-btn">Use Ultramarine Chalk</button>
          </div>
        </div>

        <div class="atelier-card atelier-card-tight">
          <div class="stage-toolbar">
            <div class="overlay-strip" role="group" aria-label="Microscope Overlays" ${provAttrs('agent-math-infra', 'Overlay microscopio matematico: spina pura, pettine di curvatura, heatmap velocità Plamondon, normali e fold clamps.', true)}>
              <label class="check-pill"><input type="checkbox" data-overlay="pureSpine" />Pure Spine</label>
              <label class="check-pill"><input type="checkbox" data-overlay="curvatureComb" />Curvature Comb</label>
              <label class="check-pill"><input type="checkbox" data-overlay="kinematicsHeatmap" />Kinematics Heatmap</label>
              <label class="check-pill"><input type="checkbox" data-overlay="normals" />Normals</label>
              <label class="check-pill"><input type="checkbox" data-overlay="foldClamps" />Fold Clamps</label>
            </div>

            <div class="stage-toolbar-group" ${provAttrs('user-inherited', 'Pipeline esportazione Nucleo + Uscite: SVG vettoriale/ibrido, PNG 2x e Segno Stroke JSON.', true)}>
              <button type="button" class="btn btn-sm" data-testid="tratto-export-svg">Export SVG</button>
              <button type="button" class="btn btn-sm btn-primary" data-testid="tratto-export-png">Export PNG 2x</button>
              <button type="button" class="btn btn-sm" data-testid="tratto-export-json">Export Stroke JSON</button>
            </div>
          </div>
          <div class="stage-zoom-row" data-role="tratto-zoom-host"></div>
        </div>

        <div class="canvas-split-grid" data-role="split-grid">
          <div class="canvas-frame">
            <div class="canvas-frame-header">
              <span class="canvas-frame-title" data-role="canvas-a-title">Canvas A · Primary Pen</span>
              <span class="badge badge-mono" data-role="canvas-a-meta">—</span>
            </div>
            <div class="canvas-wrap" data-role="canvas-a-wrap">
              <canvas data-testid="tratto-canvas-a" style="touch-action:none;"></canvas>
            </div>
            <div class="canvas-frame-footer">
              <span data-role="canvas-a-foot-l">World-space mm · 14 px/mm</span>
              <span data-role="canvas-a-foot-r">—</span>
            </div>
          </div>

          <div class="canvas-frame" data-role="canvas-b-frame" style="display:none;">
            <div class="canvas-frame-header">
              <span class="canvas-frame-title" data-role="canvas-b-title">Canvas B · Compare Pen</span>
              <span class="badge badge-mono" data-role="canvas-b-meta">—</span>
            </div>
            <div class="canvas-wrap" data-role="canvas-b-wrap">
              <canvas data-testid="tratto-canvas-b"></canvas>
            </div>
            <div class="canvas-frame-footer">
              <span data-role="canvas-b-foot-l">Identical Spine + Paper</span>
              <span data-role="canvas-b-foot-r">—</span>
            </div>
          </div>
        </div>

        <div data-role="envelope-dock-host"></div>

        <div class="atelier-card atelier-card-tight" ${provAttrs('agent-experimental', 'Riproduzione progressiva lungo l’arco del tratto per verificare flusso, velocità e stacco penna.')}>
          <div class="playback-bar">
            <button type="button" class="btn btn-sm btn-teal" data-testid="tratto-play-toggle">Play</button>
            <button type="button" class="btn btn-sm" data-role="replay-btn">Replay</button>
            <input
              type="range"
              class="playback-slider"
              min="0"
              max="1"
              step="0.005"
              value="1"
              data-testid="tratto-playback-slider"
              aria-label="Stroke Playback Progress"
            />
            <span class="playback-readout" data-role="playback-readout">100%</span>
          </div>
        </div>

        <div class="atelier-card" data-testid="tratto-metrology-card" ${provAttrs('agent-math-infra', 'Telemetria metrologica calcolata in tempo reale (larghezza media, LER RMS, copertura inchiostro, fold clamp, nodi).')}>
          <div class="card-header">
            <div>
              <h3 class="card-title">Live Stroke Metrology</h3>
              <p class="card-subtitle" data-role="metrology-subtitle">Physical cross-section &amp; topology telemetry</p>
            </div>
            <div class="chip-row" data-role="metrology-badges"></div>
          </div>
          <div class="metrology-grid" data-role="metrology-grid"></div>
        </div>
      </div>
    </div>
  `;

  // DOM References
  const engineSelectCard = container.querySelector<HTMLElement>('[data-role="engine-select-card"]')!;
  const penSelect = container.querySelector<HTMLSelectElement>('[data-testid="tratto-pen-select"]')!;
  const penBSelect = container.querySelector<HTMLSelectElement>('[data-testid="tratto-pen-b-select"]')!;
  const groupChips = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-group]'));
  const spineChips = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-spine]'));
  const penFamilyBadge = container.querySelector<HTMLElement>('[data-role="pen-family-badge"]')!;
  const penBKindBadge = container.querySelector<HTMLElement>('[data-role="pen-b-kind-badge"]')!;
  const penDescEl = container.querySelector<HTMLElement>('[data-role="pen-description"]')!;
  const abBtn = container.querySelector<HTMLButtonElement>('[data-testid="toggle-ab-compare"]')!;
  const comparePenBox = container.querySelector<HTMLElement>('[data-role="compare-pen-box"]')!;
  const resetPresetBtn = container.querySelector<HTMLButtonElement>('[data-role="reset-preset"]')!;

  const freehandBtn = container.querySelector<HTMLButtonElement>('[data-testid="tratto-freehand-toggle"]')!;
  const fitBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-fit]'));
  const clearFreehandBtn = container.querySelector<HTMLButtonElement>('[data-role="clear-freehand"]')!;
  const restorePresetBtn = container.querySelector<HTMLButtonElement>('[data-role="restore-preset"]')!;
  const freehandHint = container.querySelector<HTMLElement>('[data-role="freehand-hint"]')!;
  const stylusPill = container.querySelector<HTMLElement>('[data-testid="stylus-status-pill"]')!;

  const inkHexEl = container.querySelector<HTMLElement>('[data-role="ink-hex"]')!;
  const inkPicker = container.querySelector<HTMLInputElement>('[data-role="ink-picker"]')!;
  const inkSwatches = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-ink]'));
  const secInkRow = container.querySelector<HTMLElement>('[data-role="secondary-ink-row"]')!;
  const secInkHexEl = container.querySelector<HTMLElement>('[data-role="secondary-ink-hex"]')!;
  const secInkPicker = container.querySelector<HTMLInputElement>('[data-role="secondary-ink-picker"]')!;
  const secInkSwatches = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-secondary-ink]'));

  const widthSlidersHost = container.querySelector<HTMLElement>('[data-role="width-sliders"]')!;
  const materialSlidersHost = container.querySelector<HTMLElement>('[data-role="material-sliders"]')!;
  const toggleAllMatBtn = container.querySelector<HTMLButtonElement>('[data-role="toggle-all-material"]')!;

  const chalkCharWrap = container.querySelector<HTMLElement>('[data-role="chalk-character-wrap"]')!;
  const chalkCharSlider = container.querySelector<HTMLInputElement>('[data-testid="chalk-character-slider"]')!;
  const chalkCharVal = container.querySelector<HTMLElement>('[data-role="chalk-character-val"]')!;

  const wobbleNormalInput = container.querySelector<HTMLInputElement>('[data-role="wobble-normal"]')!;
  const wobbleNormalVal = container.querySelector<HTMLElement>('[data-role="wobble-normal-val"]')!;
  const wobbleCurvInput = container.querySelector<HTMLInputElement>('[data-role="wobble-curv"]')!;
  const wobbleCurvVal = container.querySelector<HTMLElement>('[data-role="wobble-curv-val"]')!;
  const wobbleJagInput = container.querySelector<HTMLInputElement>('[data-role="wobble-jag"]')!;
  const wobbleJagVal = container.querySelector<HTMLElement>('[data-role="wobble-jag-val"]')!;
  const seedInput = container.querySelector<HTMLInputElement>('[data-role="seed-input"]')!;
  const seedRandomBtn = container.querySelector<HTMLButtonElement>('[data-role="seed-random"]')!;

  const chalkTip = container.querySelector<HTMLElement>('[data-role="chalk-tip"]')!;
  const switchSlateBtn = container.querySelector<HTMLButtonElement>('[data-role="switch-slate-btn"]')!;
  const useUltraChalkBtn = container.querySelector<HTMLButtonElement>('[data-role="use-ultra-chalk-btn"]')!;

  const overlayCheckboxes = Array.from(
    container.querySelectorAll<HTMLInputElement>('[data-overlay]'),
  );
  const exportSvgBtn = container.querySelector<HTMLButtonElement>('[data-testid="tratto-export-svg"]')!;
  const exportPngBtn = container.querySelector<HTMLButtonElement>('[data-testid="tratto-export-png"]')!;
  const exportJsonBtn = container.querySelector<HTMLButtonElement>('[data-testid="tratto-export-json"]')!;

  const splitGrid = container.querySelector<HTMLElement>('[data-role="split-grid"]')!;
  const zoomHost = container.querySelector<HTMLElement>('[data-role="tratto-zoom-host"]')!;
  const canvasA = container.querySelector<HTMLCanvasElement>('[data-testid="tratto-canvas-a"]')!;
  const canvasAWrap = container.querySelector<HTMLElement>('[data-role="canvas-a-wrap"]')!;
  const canvasATitle = container.querySelector<HTMLElement>('[data-role="canvas-a-title"]')!;
  const canvasAMeta = container.querySelector<HTMLElement>('[data-role="canvas-a-meta"]')!;
  const canvasAFootL = container.querySelector<HTMLElement>('[data-role="canvas-a-foot-l"]')!;
  const canvasAFootR = container.querySelector<HTMLElement>('[data-role="canvas-a-foot-r"]')!;

  const canvasBFrame = container.querySelector<HTMLElement>('[data-role="canvas-b-frame"]')!;
  const canvasB = container.querySelector<HTMLCanvasElement>('[data-testid="tratto-canvas-b"]')!;
  const canvasBWrap = container.querySelector<HTMLElement>('[data-role="canvas-b-wrap"]')!;
  const canvasBTitle = container.querySelector<HTMLElement>('[data-role="canvas-b-title"]')!;
  const canvasBMeta = container.querySelector<HTMLElement>('[data-role="canvas-b-meta"]')!;
  const canvasBFootR = container.querySelector<HTMLElement>('[data-role="canvas-b-foot-r"]')!;

  const playBtn = container.querySelector<HTMLButtonElement>('[data-testid="tratto-play-toggle"]')!;
  const replayBtn = container.querySelector<HTMLButtonElement>('[data-role="replay-btn"]')!;
  const playbackSlider = container.querySelector<HTMLInputElement>('[data-testid="tratto-playback-slider"]')!;
  const playbackReadout = container.querySelector<HTMLElement>('[data-role="playback-readout"]')!;

  const metrologyGrid = container.querySelector<HTMLElement>('[data-role="metrology-grid"]')!;
  const metrologyBadges = container.querySelector<HTMLElement>('[data-role="metrology-badges"]')!;
  const metrologySubtitle = container.querySelector<HTMLElement>('[data-role="metrology-subtitle"]')!;
  const envelopeDockHost = container.querySelector<HTMLElement>('[data-role="envelope-dock-host"]')!;

  // Explicitly lock touch-action on interactive freehand/pan canvases for iPadOS Safari
  canvasA.style.touchAction = 'none';
  canvasB.style.touchAction = 'none';

  let activeRasterPxPerMm = 14;
  const getActivePaddingMm = (): number => (overlays.paramEnvelope ? 14 : 6);

  const cameraCtrl = createCanvasCameraController({
    basePxPerMm: () => 14,
    getBoundsMm: () => lastSceneA?.boundsMm,
    onCameraChange: () => {
      renderOnlyCanvases();
    },
    onMacroReEval: (targetPx) => {
      activeRasterPxPerMm = targetPx;
      evaluateAndRender();
    },
  });
  mountZoomToolbar(zoomHost, cameraCtrl);
  cameraCtrl.attachCanvas({
    canvas: canvasA,
    getScene: () => lastSceneA,
    getPaddingMm: getActivePaddingMm,
    isPanAllowed: (evt, spacePressed) => {
      if (!freehandMode && evt.pointerType !== 'pen') {
        return evt.button === 0 || evt.button === 1 || evt.button === 2;
      }
      return spacePressed || evt.button === 1 || evt.button === 2;
    },
    isDoubleClickZoomAllowed: () => !freehandMode,
  });
  cameraCtrl.attachCanvas({
    canvas: canvasB,
    getScene: () => lastSceneB,
    getPaddingMm: getActivePaddingMm,
    isPanAllowed: (evt) => evt.button === 0 || evt.button === 1 || evt.button === 2,
    isDoubleClickZoomAllowed: () => true,
  });

  const envelopeEditor = createEnvelopeEditor(envelopeDockHost, {
    isDarkTheme: () => ctx.isDarkTheme(),
    showToast: (msg) => ctx.showToast(msg),
    onChange: (kind) => {
      overlays.paramEnvelope = envelopeEditor.getOverlayConfig();
      if (kind === 'overlay') {
        renderOnlyCanvases();
      } else {
        evaluateAndRender();
      }
      if (ctx.isProvenanceViewActive()) {
        ctx.refreshProvenanceCounts();
      }
    },
  });

  const sliderInputs = new Map<keyof PenParams, { input: HTMLInputElement; valEl: HTMLElement; row: HTMLElement; def: SliderDef }>();

  function updateStylusPill(text: string, isPen: boolean): void {
    stylusStatusText = text;
    stylusActivePen = isPen;
    stylusPill.textContent = text;
    stylusPill.classList.toggle('badge-teal', isPen);
  }

  function inferChalkCharacterPct(activeParams: PenParams): number {
    const isConte = primaryPen === 's-gesso-conte';
    const maxDust = isConte ? 2.1 : 2.75;
    const opNorm = clamp(((activeParams.chalkOpacity ?? 0.9) - 0.72) / 0.28, 0, 1);
    const dustNorm = clamp(1 - ((activeParams.dustScatterMm ?? 1.4) - 0.15) / Math.max(0.1, maxDust - 0.15), 0, 1);
    const smudgeNorm = clamp(((activeParams.smudgeAmount ?? 0.42) - 0.06) / 0.86, 0, 1);
    const pct =
      primaryPen === 's-charcoal-vine'
        ? (dustNorm * 0.5 + smudgeNorm * 0.5) * 100
        : (opNorm * 0.25 + dustNorm * 0.35 + smudgeNorm * 0.4) * 100;
    return Math.round(clamp(pct, 0, 100));
  }

  function syncChalkMacroUi(activeParams: PenParams): void {
    const show = isChalkCharacterPen(primaryPen);
    chalkCharWrap.style.display = show ? 'flex' : 'none';
    if (show) {
      const pct = inferChalkCharacterPct(activeParams);
      chalkCharSlider.value = String(pct);
      chalkCharVal.textContent = formatChalkCharacter(pct);
    }
  }

  function mountSliderList(host: HTMLElement, defs: readonly SliderDef[]): void {
    host.innerHTML = '';
    for (const def of defs) {
      const row = document.createElement('div');
      row.className = 'slider-row';
      row.dataset.paramKey = String(def.key);

      const head = document.createElement('div');
      head.className = 'slider-head';
      const label = document.createElement('span');
      label.className = 'slider-label';
      label.textContent = def.label;
      const valEl = document.createElement('span');
      valEl.className = 'slider-value';
      head.append(label, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.setAttribute('aria-label', def.label);

      input.addEventListener('input', () => {
        const raw = parseFloat(input.value);
        const val = def.integer ? Math.round(raw) : raw;
        (paramOverrides as Record<string, number>)[def.key as string] = val;
        valEl.textContent = formatSliderVal(def, val);
        if (
          def.key === 'chalkOpacity' ||
          def.key === 'dustScatterMm' ||
          def.key === 'smudgeAmount'
        ) {
          syncChalkMacroUi(getActivePenParams());
        }
        evaluateAndRender();
      });

      row.append(head, input);
      host.appendChild(row);
      sliderInputs.set(def.key, { input, valEl, row, def });
    }
  }

  mountSliderList(widthSlidersHost, WIDTH_DYNAMICS_SLIDERS);
  mountSliderList(materialSlidersHost, MATERIAL_SLIDERS);

  function getActivePenParams(): PenParams {
    return getPenParams(primaryPen, {
      ...paramOverrides,
      defaultInkColor: primaryInkColor,
      secondaryInkColor,
    });
  }

  function syncSlidersToActivePen(): void {
    const activeParams = getActivePenParams();
    const relevantSet = new Set<keyof PenParams>(RELEVANT_MATERIAL_KEYS[primaryPen] ?? []);

    for (const [key, item] of sliderInputs.entries()) {
      const raw = activeParams[key];
      const numVal = typeof raw === 'number' && Number.isFinite(raw) ? raw : item.def.min;
      item.input.value = String(numVal);
      item.valEl.textContent = formatSliderVal(item.def, numVal);

      if (MATERIAL_SLIDERS.some((d) => d.key === key)) {
        const isRel = relevantSet.has(key);
        item.row.classList.toggle('is-relevant', isRel);
        const shouldShow = showAllMaterialSliders || isRel || relevantSet.size === 0;
        item.row.style.display = shouldShow ? 'flex' : 'none';
      }
    }

    syncChalkMacroUi(activeParams);

    const usesSecondary =
      primaryPen === 's-pilot-parallel' || primaryPen === 's-calligraphic-ribbon-3d';
    secInkRow.style.display = usesSecondary || showAllMaterialSliders ? 'block' : 'none';

    const effectiveDisplayInk = ctx.isMonochromeBlack() ? '#111214' : primaryInkColor;
    inkHexEl.textContent = ctx.isMonochromeBlack()
      ? '#111214 (B&W)'
      : effectiveDisplayInk.toUpperCase();
    if (/^#[0-9a-fA-F]{6}$/.test(primaryInkColor)) {
      inkPicker.value = primaryInkColor;
    }
    for (const sw of inkSwatches) {
      sw.classList.toggle(
        'is-active',
        (sw.dataset.ink ?? '').toLowerCase() === primaryInkColor.toLowerCase(),
      );
    }

    secInkHexEl.textContent = ctx.isMonochromeBlack()
      ? '#3A3D45 (B&W)'
      : secondaryInkColor.toUpperCase();
    if (/^#[0-9a-fA-F]{6}$/.test(secondaryInkColor)) {
      secInkPicker.value = secondaryInkColor;
    }
    for (const sw of secInkSwatches) {
      sw.classList.toggle(
        'is-active',
        (sw.dataset.secondaryInk ?? '').toLowerCase() === secondaryInkColor.toLowerCase(),
      );
    }

    const preset = PEN_PRESETS[primaryPen];
    const fam = preset.proposalFamily ?? 'D';
    penFamilyBadge.textContent = `Proposal ${fam} · ${preset.outputKind}`;
    penDescEl.textContent = preset.description;

    const penProv = getPenProvenance(primaryPen);
    applyProvAttrs(engineSelectCard, penProv.id, penProv.reason);

    const presetB = PEN_PRESETS[comparePen];
    penBKindBadge.textContent = `Proposal ${presetB.proposalFamily ?? 'D'} · ${presetB.outputKind}`;

    toggleAllMatBtn.textContent = showAllMaterialSliders ? 'Relevant Only' : 'Show All 23';
    updateChalkBanner();
    if (ctx.isProvenanceViewActive()) {
      ctx.refreshProvenanceCounts();
    }
  }

  function updateChalkBanner(): void {
    const paper = ctx.getPaperConfig();
    const isChalk = primaryPen === 's-gesso-pastel' || primaryPen === 's-gesso-conte';
    const isLight = !PAPER_SHEET_TONES[paper.sheetTone]?.isDark;
    const isPaleInk = primaryInkColor.toLowerCase() === '#f4f0e6';
    // In Black on White mode, black chalk renders razor-sharp on Pure White; only hint when in color mode with pale ivory ink!
    const shouldShow = isChalk && isLight && !ctx.isMonochromeBlack() && isPaleInk;
    chalkTip.style.display = shouldShow ? 'flex' : 'none';
  }

  function getActiveSpine(): CubicBezier[] {
    if (customSpine && customSpine.length > 0) {
      return customSpine;
    }
    return buildSpinePreset(spinePreset);
  }

  function buildLabScene(
    penId: PenStrategyId,
    ink: string,
    overrides?: Partial<PenParams>,
    syncDescriptors = true,
  ): CompositionScene {
    const scope = envelopeEditor.getScope();
    const hasWobble =
      (wobble.normalAmpMm ?? 0) > 1e-4 ||
      (wobble.curvatureAmp ?? 0) > 1e-4 ||
      (wobble.jagAmpMm ?? 0) > 1e-4;

    if (scope === 'chain') {
      const chainSpines = buildThreeSegmentChainSpines();
      const descs: EnvelopeSegmentDescriptor[] = chainSpines.map((sp, idx) => {
        const samp = sampleSpineByArcLength(sp, 0.5);
        const lenMm = samp.length > 0 ? samp[samp.length - 1].s : 30;
        return {
          id: `lab-${penId}-seg-${idx}`,
          lengthMm: lenMm,
          curvatures: samp.map((s) => s.curvature),
        };
      });
      const built = envelopeEditor.buildStrokeEnvelopes(descs);
      if (syncDescriptors) {
        envelopeEditor.setSegmentDescriptors(descs);
      }

      const strokes: Stroke[] = chainSpines.map((sp, idx) => {
        const id = descs[idx].id;
        const envSet = built.perStrokeEnvelopes[id];
        const solvedSet = built.perStrokeSolved[id];
        return {
          id,
          spine: sp,
          direction: 1,
          order: idx,
          seed: `${seed}-seg-${idx}`,
          penId,
          inkColor: ink,
          penUpBefore: false,
          ...(hasWobble ? { wobble: { ...wobble } } : {}),
          ...(overrides ? { penOverrides: overrides } : {}),
          ...(envSet && Object.keys(envSet.channels).length > 0
            ? { envelopes: envSet }
            : {}),
          ...(solvedSet && Object.keys(solvedSet).length > 0
            ? { solvedEnvelopeSplines: solvedSet }
            : {}),
          meta: { role: 'lab-chain-segment', module: `chain-seg-${idx + 1}` },
        };
      });

      const allCubics = chainSpines.flat();
      const rawBounds = computeSpineBounds(allCubics);
      const boundsMm = {
        x: Math.min(0, rawBounds.x - 4),
        y: Math.min(0, rawBounds.y - 4),
        width: Math.max(88, rawBounds.width + 14),
        height: Math.max(54, rawBounds.height + 18),
      };

      return {
        id: `tratto-lab-chain-${penId}`,
        title: `Tratto Lab Chain · ${PEN_PRESETS[penId]?.label ?? penId}`,
        subtitle: `3-Segment G2 Chain (J1 · J2) · ${ctx.getPaperConfig().kind}`,
        boundsMm,
        strokes,
        metadata: {
          envelopeScope: 'chain',
          solvedEnvelopeChains: built.solvedChainsByChannel,
        },
      };
    }

    const spine = getActiveSpine();
    const spineSamples = sampleSpineByArcLength(spine, 0.6);
    const lengthMm =
      spineSamples.length > 0 ? spineSamples[spineSamples.length - 1].s : 82;
    const id = `lab-${penId}`;
    const desc: EnvelopeSegmentDescriptor = {
      id,
      lengthMm,
      curvatures: spineSamples.map((s) => s.curvature),
    };
    const built = envelopeEditor.buildStrokeEnvelopes([desc]);
    if (syncDescriptors) {
      envelopeEditor.setSegmentDescriptors([desc]);
    }
    const envSet = built.perStrokeEnvelopes[id];
    const solvedSet = built.perStrokeSolved[id];

    const stroke: Stroke = {
      id,
      spine,
      direction: 1,
      order: 0,
      seed,
      penId,
      inkColor: ink,
      ...(recordedPressures ? { recordedPressures } : {}),
      ...(recordedTilts ? { recordedTilts } : {}),
      ...(hasWobble ? { wobble: { ...wobble } } : {}),
      ...(overrides ? { penOverrides: overrides } : {}),
      ...(envSet && Object.keys(envSet.channels).length > 0
        ? { envelopes: envSet }
        : {}),
      ...(solvedSet && Object.keys(solvedSet).length > 0
        ? { solvedEnvelopeSplines: solvedSet }
        : {}),
      meta: { role: 'lab-specimen', module: spinePreset },
    };

    const rawBounds = computeSpineBounds(spine);
    const boundsMm = customSpine
      ? { x: 0, y: 0, width: 84, height: 50 }
      : {
          x: Math.min(0, rawBounds.x - 4),
          y: Math.min(0, rawBounds.y - 4),
          width: Math.max(84, rawBounds.width + 12),
          height: Math.max(50, rawBounds.height + 16),
        };

    return {
      id: `tratto-lab-${penId}`,
      title: `Tratto Lab · ${PEN_PRESETS[penId]?.label ?? penId}`,
      subtitle: `${spinePreset} · ${ctx.getPaperConfig().kind}`,
      boundsMm,
      strokes: [stroke],
      metadata: {
        envelopeScope: 'single',
        solvedEnvelopeChains: built.solvedChainsByChannel,
      },
    };
  }

  function computeCanvasHeight(cssW: number): number {
    return abCompare
      ? Math.max(290, Math.min(430, Math.round(cssW * 0.66)))
      : Math.max(340, Math.min(480, Math.round(cssW * 0.56)));
  }

  function renderOnlyCanvases(): void {
    if (!lastSceneA || lastEvalsA.length === 0) return;
    overlays.paramEnvelope = envelopeEditor.getOverlayConfig();
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    const cam = cameraCtrl.getCamera();

    const cssWA = Math.max(260, canvasAWrap.clientWidth || 720);
    const cssHA = computeCanvasHeight(cssWA);
    const dprA = ctx.sizeCanvas(canvasA, cssWA, cssHA);
    const c2dA = canvasA.getContext('2d');
    if (c2dA) {
      renderSceneToCanvas(c2dA, lastSceneA, lastEvalsA, {
        widthPx: cssWA,
        heightPx: cssHA,
        dpr: dprA,
        dark: isSlate,
        sheetTone: paper.sheetTone,
        paperConfig: paper,
        progress,
        overlays,
        paddingMm: 6,
        camera: cam,
      });

      // Faint live freehand trace while dragging (mouse or Apple Pencil) at any zoom/pan
      if (isDrawing && liveRecordedSamples.length >= 2) {
        const proj = computeSceneProjection(
          lastSceneA,
          cssWA,
          cssHA,
          getActivePaddingMm(),
          cam,
        );
        c2dA.save();
        c2dA.setTransform(dprA, 0, 0, dprA, 0, 0);
        c2dA.strokeStyle = isSlate ? 'rgba(125, 166, 255, 0.85)' : 'rgba(21, 51, 168, 0.72)';
        c2dA.lineWidth = 1.6;
        c2dA.setLineDash([4, 3]);
        c2dA.beginPath();
        c2dA.moveTo(
          proj.toX(liveRecordedSamples[0].x),
          proj.toY(liveRecordedSamples[0].y),
        );
        for (let i = 1; i < liveRecordedSamples.length; i++) {
          c2dA.lineTo(
            proj.toX(liveRecordedSamples[i].x),
            proj.toY(liveRecordedSamples[i].y),
          );
        }
        c2dA.stroke();
        c2dA.restore();
      }
    }

    if (abCompare && lastSceneB && lastEvalsB.length > 0) {
      const cssWB = Math.max(260, canvasBWrap.clientWidth || 380);
      const cssHB = computeCanvasHeight(cssWB);
      const dprB = ctx.sizeCanvas(canvasB, cssWB, cssHB);
      const c2dB = canvasB.getContext('2d');
      if (c2dB) {
        renderSceneToCanvas(c2dB, lastSceneB, lastEvalsB, {
          widthPx: cssWB,
          heightPx: cssHB,
          dpr: dprB,
          dark: isSlate,
          sheetTone: paper.sheetTone,
          paperConfig: paper,
          progress,
          overlays,
          paddingMm: 6,
          camera: cam,
        });
      }
    }
  }

  function renderMetrologyCard(): void {
    if (!lastMetrologyA || lastEvalsA.length === 0) return;
    const m = lastMetrologyA;
    const preset = PEN_PRESETS[primaryPen];
    const famId = preset.proposalFamily ?? 'D';
    const proposal = getEngineProposal(famId);
    const scopeLabel =
      envelopeEditor.getScope() === 'chain' ? ' · 3-Segment G2 Chain' : '';

    const provCounts = { measured: 0, manufacturer: 0, hypothesis: 0 };
    for (const tag of Object.values(preset.provenance)) {
      provCounts[tag]++;
    }

    metrologySubtitle.textContent = `${preset.label} · Proposal ${famId} (${proposal.name})${scopeLabel}`;
    metrologyBadges.innerHTML = `
      <span class="badge badge-accent">Proposal ${famId}</span>
      <span class="badge">${preset.outputKind}</span>
      ${provCounts.measured > 0 ? `<span class="badge badge-measured">${provCounts.measured} measured</span>` : ''}
      ${provCounts.manufacturer > 0 ? `<span class="badge badge-manufacturer">${provCounts.manufacturer} manufacturer</span>` : ''}
      ${provCounts.hypothesis > 0 ? `<span class="badge badge-hypothesis">${provCounts.hypothesis} hypothesis</span>` : ''}
    `;

    const cells: Array<{ k: string; v: string }> = [
      { k: 'Spine Length', v: `${m.lengthMm.toFixed(1)} mm` },
      { k: 'Mean ± Std Width', v: `${m.meanWidthMm.toFixed(2)} ± ${m.stdWidthMm.toFixed(2)} mm` },
      { k: 'Min / Max Width', v: `${m.minWidthMm.toFixed(2)} / ${m.maxWidthMm.toFixed(2)} mm` },
      { k: 'LER RMS', v: `${m.edgeRoughnessRmsMm.toFixed(3)} mm` },
      { k: 'Ink Coverage', v: `${(m.coverageFraction * 100).toFixed(1)}%` },
      { k: 'Fold Clamps', v: `${m.foldClampCount}` },
      { k: 'Vector Nodes', v: `${m.nodeCount}` },
      { k: 'Compute Time', v: `${m.computeMs.toFixed(1)} ms` },
    ];

    metrologyGrid.innerHTML = cells
      .map(
        (c) => `<div class="metric-cell"><span class="metric-k">${c.k}</span><span class="metric-v">${c.v}</span></div>`,
      )
      .join('');
  }

  function evaluateAndRender(): void {
    const paper = ctx.getPaperConfig();
    const isSlate = PAPER_SHEET_TONES[paper.sheetTone]?.isDark ?? false;
    const mono = ctx.isMonochromeBlack() && !isSlate;
    const isSingle = envelopeEditor.getScope() === 'single';

    const resolvedInkA = ctx.resolveVisibleInkColor(primaryPen, primaryInkColor, paper.sheetTone);
    const overridesA: Partial<PenParams> = {
      ...paramOverrides,
      defaultInkColor: resolvedInkA,
      secondaryInkColor,
    };

    lastSceneA = buildLabScene(primaryPen, resolvedInkA, overridesA, true);
    activeRasterPxPerMm = computeMacroPxPerMm(
      cameraCtrl.getCamera().zoom,
      lastSceneA.boundsMm,
      14,
    );
    cameraCtrl.noteEvaluatedPxPerMm(activeRasterPxPerMm);

    lastEvalsA = lastSceneA.strokes.map((st) =>
      evaluateStrokeGeometry(st, overridesA, {
        rasterPxPerMm: activeRasterPxPerMm,
        paperConfig: paper,
        monochromeBlack: mono,
        recordedPressures: isSingle ? recordedPressures : undefined,
        recordedTilts: isSingle ? recordedTilts : undefined,
      }),
    );
    lastMetrologyA = aggregateChainMetrology(lastEvalsA);

    const presetA = PEN_PRESETS[primaryPen];
    canvasATitle.textContent =
      envelopeEditor.getScope() === 'chain'
        ? `Canvas A · ${presetA.shortLabel} (3-Seg Chain)`
        : `Canvas A · ${presetA.shortLabel}`;
    canvasAFootL.textContent = `World-space mm · ${activeRasterPxPerMm} px/mm`;
    if (lastMetrologyA) {
      canvasAMeta.textContent = `W ${lastMetrologyA.meanWidthMm.toFixed(2)} mm · Cov ${(lastMetrologyA.coverageFraction * 100).toFixed(0)}% · ${lastMetrologyA.computeMs.toFixed(1)} ms`;
      canvasAFootR.textContent = `${lastMetrologyA.nodeCount} nodes · ${lastMetrologyA.foldClampCount} clamps`;
    }

    if (abCompare) {
      const inkB = ctx.resolveVisibleInkColor(
        comparePen,
        PEN_PRESETS[comparePen].defaultInkColor,
        paper.sheetTone,
      );
      lastSceneB = buildLabScene(comparePen, inkB, undefined, false);
      lastEvalsB = lastSceneB.strokes.map((st) =>
        evaluateStrokeGeometry(st, undefined, {
          rasterPxPerMm: activeRasterPxPerMm,
          paperConfig: paper,
          monochromeBlack: mono,
          recordedPressures: isSingle ? recordedPressures : undefined,
          recordedTilts: isSingle ? recordedTilts : undefined,
        }),
      );
      lastMetrologyB = aggregateChainMetrology(lastEvalsB);

      const presetB = PEN_PRESETS[comparePen];
      canvasBTitle.textContent = `Canvas B · ${presetB.shortLabel}`;
      if (lastMetrologyB) {
        canvasBMeta.textContent = `W ${lastMetrologyB.meanWidthMm.toFixed(2)} mm · Cov ${(lastMetrologyB.coverageFraction * 100).toFixed(0)}% · ${lastMetrologyB.computeMs.toFixed(1)} ms`;
        canvasBFootR.textContent = `${lastMetrologyB.nodeCount} nodes · ${lastMetrologyB.foldClampCount} clamps`;
      }
    } else {
      lastSceneB = null;
      lastEvalsB = [];
      lastMetrologyB = null;
    }

    renderOnlyCanvases();
    envelopeEditor.renderGraph();
    renderMetrologyCard();
  }

  function selectPen(penId: PenStrategyId): void {
    if (!PEN_PRESETS[penId]) return;
    primaryPen = penId;
    paramOverrides = {};
    primaryInkColor = PEN_PRESETS[penId].defaultInkColor;
    secondaryInkColor = PEN_PRESETS[penId].secondaryInkColor ?? '#1533A8';
    filterGroup = 'all';
    for (const c of groupChips) {
      c.classList.toggle('is-active', c.dataset.group === 'all');
    }
    ctx.populatePenSelect(penSelect, primaryPen, 'all');
    syncSlidersToActivePen();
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
    if (fromStart || progress >= 0.995) {
      progress = 0;
    }
    playing = true;
    playBtn.textContent = 'Pause';
    playLastTs = performance.now();

    const step = (ts: number) => {
      if (!playing) return;
      const dt = Math.min(0.08, (ts - playLastTs) / 1000);
      playLastTs = ts;
      progress = Math.min(1, progress + dt * 0.45);
      playbackSlider.value = progress.toFixed(3);
      playbackReadout.textContent = `${Math.round(progress * 100)}%`;
      renderOnlyCanvases();
      if (progress >= 1) {
        stopPlayback();
        return;
      }
      playRaf = window.requestAnimationFrame(step);
    };
    playRaf = window.requestAnimationFrame(step);
  }

  function pointerToWorldMm(evt: PointerEvent): Vec2 | null {
    if (!lastSceneA) return null;
    const rect = canvasA.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const px = evt.clientX - rect.left;
    const py = evt.clientY - rect.top;
    const proj = computeSceneProjection(
      lastSceneA,
      cssW,
      cssH,
      getActivePaddingMm(),
      cameraCtrl.getCamera(),
    );
    return proj.fromScreenPx(px, py);
  }

  function pushPointerSample(evt: PointerEvent, force = false): void {
    const pt = pointerToWorldMm(evt);
    if (!pt) return;
    const prev = liveRecordedSamples[liveRecordedSamples.length - 1];
    if (!force && prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) {
      return;
    }
    liveRecordedSamples.push({
      x: pt.x,
      y: pt.y,
      pressure: Number.isFinite(evt.pressure) ? evt.pressure : 0,
      tiltX: Number.isFinite(evt.tiltX) ? evt.tiltX : 0,
      tiltY: Number.isFinite(evt.tiltY) ? evt.tiltY : 0,
      pointerType: evt.pointerType || 'mouse',
      t: evt.timeStamp || performance.now(),
    });
  }

  function refitFreehandPoints(): void {
    if (customFreehandPoints.length < 2) return;
    customSpine =
      splineFitMode === 'hobby'
        ? fitHobbySpline(customFreehandPoints, 1.05, 0.9)
        : fitSmoothCubics(customFreehandPoints, 0.5);
    freehandHint.textContent = `Fitted ${customSpine.length} cubics (${splineFitMode === 'hobby' ? 'Hobby 1986' : 'Catmull-Rom'})`;
    evaluateAndRender();
  }

  // Event Wiring
  ctx.populatePenSelect(penSelect, primaryPen, filterGroup);
  ctx.populatePenSelect(penBSelect, comparePen, 'all');

  penSelect.addEventListener('change', () => {
    selectPen(penSelect.value as PenStrategyId);
  });

  penBSelect.addEventListener('change', () => {
    comparePen = penBSelect.value as PenStrategyId;
    syncSlidersToActivePen();
    evaluateAndRender();
  });

  chalkCharSlider.addEventListener('input', () => {
    const pct = parseFloat(chalkCharSlider.value);
    const t = clamp(pct / 100, 0, 1);
    const isConte = primaryPen === 's-gesso-conte';
    const maxDust = isConte ? 2.1 : 2.75;

    const nextOpacity = Number((0.72 + 0.28 * t).toFixed(2));
    const nextDust = Number((maxDust * (1 - t) + 0.15 * t).toFixed(2));
    const nextSmudge = Number((0.06 + 0.86 * t).toFixed(2));

    paramOverrides.chalkOpacity = nextOpacity;
    paramOverrides.dustScatterMm = nextDust;
    paramOverrides.smudgeAmount = nextSmudge;

    chalkCharVal.textContent = formatChalkCharacter(pct);

    // Sync individual fine sliders immediately while keeping them independently tunable
    const syncFine = (k: keyof PenParams, v: number) => {
      const item = sliderInputs.get(k);
      if (item) {
        item.input.value = String(v);
        item.valEl.textContent = formatSliderVal(item.def, v);
      }
    };
    syncFine('chalkOpacity', nextOpacity);
    syncFine('dustScatterMm', nextDust);
    syncFine('smudgeAmount', nextSmudge);

    evaluateAndRender();
  });

  for (const chip of groupChips) {
    chip.addEventListener('click', () => {
      filterGroup = (chip.dataset.group as PenGroupId | 'all') ?? 'all';
      for (const c of groupChips) c.classList.toggle('is-active', c === chip);
      ctx.populatePenSelect(penSelect, primaryPen, filterGroup);
      const nextVal = penSelect.value as PenStrategyId;
      if (nextVal && nextVal !== primaryPen) {
        primaryPen = nextVal;
        paramOverrides = {};
        primaryInkColor = PEN_PRESETS[primaryPen].defaultInkColor;
        secondaryInkColor = PEN_PRESETS[primaryPen].secondaryInkColor ?? '#1533A8';
        syncSlidersToActivePen();
        evaluateAndRender();
      }
    });
  }

  abBtn.addEventListener('click', () => {
    abCompare = !abCompare;
    abBtn.classList.toggle('is-active', abCompare);
    abBtn.setAttribute('aria-pressed', abCompare ? 'true' : 'false');
    comparePenBox.style.display = abCompare ? 'block' : 'none';
    canvasBFrame.style.display = abCompare ? 'flex' : 'none';
    splitGrid.classList.toggle('is-split', abCompare);
    evaluateAndRender();
  });

  resetPresetBtn.addEventListener('click', () => {
    paramOverrides = {};
    primaryInkColor = PEN_PRESETS[primaryPen].defaultInkColor;
    secondaryInkColor = PEN_PRESETS[primaryPen].secondaryInkColor ?? '#1533A8';
    syncSlidersToActivePen();
    evaluateAndRender();
    ctx.showToast(`Reset ${PEN_PRESETS[primaryPen].shortLabel} to default preset`);
  });

  for (const chip of spineChips) {
    chip.addEventListener('click', () => {
      spinePreset = chip.dataset.spine as SpinePresetId;
      customSpine = null;
      customFreehandPoints = [];
      recordedPressures = undefined;
      recordedTilts = undefined;
      updateStylusPill('Desktop Pointer · Plamondon', false);
      freehandHint.textContent = '';
      for (const c of spineChips) c.classList.toggle('is-active', c === chip);
      evaluateAndRender();
    });
  }

  freehandBtn.addEventListener('click', () => {
    freehandMode = !freehandMode;
    freehandBtn.classList.toggle('is-active', freehandMode);
    freehandBtn.setAttribute('aria-pressed', freehandMode ? 'true' : 'false');
    canvasAWrap.classList.toggle('is-freehand', freehandMode);
    freehandHint.textContent = freehandMode
      ? 'Draw on Canvas A with mouse, trackpad, or Apple Pencil'
      : '';
  });

  for (const btn of fitBtns) {
    btn.addEventListener('click', () => {
      splineFitMode = (btn.dataset.fit as SplineFitMode) ?? 'hobby';
      for (const b of fitBtns) b.classList.toggle('is-active', b === btn);
      if (customFreehandPoints.length >= 2) {
        refitFreehandPoints();
      }
    });
  }

  clearFreehandBtn.addEventListener('click', () => {
    customFreehandPoints = [];
    recordedPressures = undefined;
    recordedTilts = undefined;
    customSpine = [
      { p0: { x: 42, y: 24 }, p1: { x: 42.1, y: 24 }, p2: { x: 42.2, y: 24 }, p3: { x: 42.3, y: 24 } },
    ];
    freehandHint.textContent = 'Canvas cleared — draw on Canvas A or Restore Preset';
    evaluateAndRender();
  });

  restorePresetBtn.addEventListener('click', () => {
    customFreehandPoints = [];
    customSpine = null;
    recordedPressures = undefined;
    recordedTilts = undefined;
    updateStylusPill('Desktop Pointer · Plamondon', false);
    freehandHint.textContent = '';
    evaluateAndRender();
  });

  // Freehand + Passive Zero-Install Apple Pencil PointerEvent Handlers on Canvas A
  canvasA.addEventListener('pointerdown', (evt) => {
    if (cameraCtrl.isSpacePressed() || evt.button === 1 || evt.button === 2) {
      return;
    }
    const isPen = evt.pointerType === 'pen';
    if (!freehandMode && !isPen) return;

    // Auto-enable freehand mode seamlessly when an Apple Pencil touches Canvas A
    if (isPen && !freehandMode) {
      freehandMode = true;
      freehandBtn.classList.add('is-active');
      freehandBtn.setAttribute('aria-pressed', 'true');
      canvasAWrap.classList.add('is-freehand');
    }

    evt.preventDefault();
    liveRecordedSamples = [];
    pushPointerSample(evt, true);
    if (liveRecordedSamples.length === 0) return;

    isDrawing = true;
    if (typeof canvasA.setPointerCapture === 'function') {
      try {
        canvasA.setPointerCapture(evt.pointerId);
      } catch {
        // Ignore synthetic test events without active pointerId
      }
    }
    if (isPen) {
      updateStylusPill('Apple Pencil · Capturing…', true);
    }
    renderOnlyCanvases();
  });

  canvasA.addEventListener('pointermove', (evt) => {
    if (!isDrawing) return;
    evt.preventDefault();
    const coalesced =
      typeof evt.getCoalescedEvents === 'function'
        ? evt.getCoalescedEvents()
        : null;
    const events = coalesced && coalesced.length > 0 ? coalesced : [evt];
    const before = liveRecordedSamples.length;
    for (const e of events) {
      pushPointerSample(e, false);
    }
    if (liveRecordedSamples.length > before) {
      renderOnlyCanvases();
    }
  });

  const finishFreehand = () => {
    if (!isDrawing) return;
    isDrawing = false;
    if (liveRecordedSamples.length >= 2) {
      const isPen = liveRecordedSamples.some((s) => s.pointerType === 'pen');
      let minP = Infinity;
      let maxP = -Infinity;
      let hasRealTilt = false;

      for (const s of liveRecordedSamples) {
        if (s.pressure < minP) minP = s.pressure;
        if (s.pressure > maxP) maxP = s.pressure;
        if (Math.abs(s.tiltX) > 1.5 || Math.abs(s.tiltY) > 1.5) {
          hasRealTilt = true;
        }
      }

      // Apple Pencil 2nd Gen / Pro yields variable pressure > 0;
      // USB-C Apple Pencil reports tilt with constant 0.5 or 0 pressure -> fall back cleanly to Plamondon pressure!
      const hasVariablePressure =
        isPen &&
        maxP > 0 &&
        (maxP - minP > 0.025 || (Math.abs(maxP - 0.5) > 0.02 && maxP < 0.995));

      if (hasVariablePressure) {
        recordedPressures = liveRecordedSamples.map((s) => clamp(s.pressure, 0.04, 1.0));
      } else {
        recordedPressures = undefined;
      }

      if (isPen && hasRealTilt) {
        recordedTilts = liveRecordedSamples.map((s) =>
          pointerTiltToElevationRad(s.tiltX, s.tiltY),
        );
      } else {
        recordedTilts = undefined;
      }

      if (isPen) {
        if (hasVariablePressure && hasRealTilt) {
          updateStylusPill('Apple Pencil · Pressure + Tilt', true);
        } else if (hasRealTilt) {
          updateStylusPill('Apple Pencil · Tilt + Plamondon', true);
        } else if (hasVariablePressure) {
          updateStylusPill('Apple Pencil · Live Pressure', true);
        } else {
          updateStylusPill('Apple Pencil · Plamondon', true);
        }
      } else {
        updateStylusPill('Desktop Pointer · Plamondon', false);
      }

      // Subsample lightly so spline fitters produce clean fair curves
      const simplified: Vec2[] = [
        { x: liveRecordedSamples[0].x, y: liveRecordedSamples[0].y },
      ];
      for (let i = 1; i < liveRecordedSamples.length - 1; i++) {
        const last = simplified[simplified.length - 1];
        const cur = liveRecordedSamples[i];
        if (Math.hypot(cur.x - last.x, cur.y - last.y) >= 3.0) {
          simplified.push({ x: cur.x, y: cur.y });
        }
      }
      const tail = liveRecordedSamples[liveRecordedSamples.length - 1];
      simplified.push({ x: tail.x, y: tail.y });
      customFreehandPoints = simplified;
      refitFreehandPoints();
    }
    liveRecordedSamples = [];
  };

  canvasA.addEventListener('pointerup', finishFreehand);
  canvasA.addEventListener('pointercancel', finishFreehand);

  for (const sw of inkSwatches) {
    sw.addEventListener('click', () => {
      primaryInkColor = sw.dataset.ink ?? '#141416';
      if (ctx.isMonochromeBlack() && !isDarkHex(primaryInkColor)) {
        ctx.setMonochromeBlack(false, true);
        ctx.showToast('Switched to Instrument Colors');
      }
      syncSlidersToActivePen();
      evaluateAndRender();
    });
  }

  inkPicker.addEventListener('input', () => {
    primaryInkColor = inkPicker.value;
    if (ctx.isMonochromeBlack() && !isDarkHex(primaryInkColor)) {
      ctx.setMonochromeBlack(false, true);
    }
    syncSlidersToActivePen();
    evaluateAndRender();
  });

  for (const sw of secInkSwatches) {
    sw.addEventListener('click', () => {
      secondaryInkColor = sw.dataset.secondaryInk ?? '#1533A8';
      if (ctx.isMonochromeBlack() && !isDarkHex(secondaryInkColor)) {
        ctx.setMonochromeBlack(false, true);
        ctx.showToast('Switched to Instrument Colors');
      }
      syncSlidersToActivePen();
      evaluateAndRender();
    });
  }

  secInkPicker.addEventListener('input', () => {
    secondaryInkColor = secInkPicker.value;
    if (ctx.isMonochromeBlack() && !isDarkHex(secondaryInkColor)) {
      ctx.setMonochromeBlack(false, true);
    }
    syncSlidersToActivePen();
    evaluateAndRender();
  });

  toggleAllMatBtn.addEventListener('click', () => {
    showAllMaterialSliders = !showAllMaterialSliders;
    syncSlidersToActivePen();
  });

  wobbleNormalInput.addEventListener('input', () => {
    const v = parseFloat(wobbleNormalInput.value);
    wobble.normalAmpMm = v;
    wobbleNormalVal.textContent = `${v.toFixed(2)} mm`;
    evaluateAndRender();
  });

  wobbleCurvInput.addEventListener('input', () => {
    const v = parseFloat(wobbleCurvInput.value);
    wobble.curvatureAmp = v;
    wobbleCurvVal.textContent = v.toFixed(2);
    evaluateAndRender();
  });

  wobbleJagInput.addEventListener('input', () => {
    const v = parseFloat(wobbleJagInput.value);
    wobble.jagAmpMm = v;
    wobbleJagVal.textContent = `${v.toFixed(2)} mm`;
    evaluateAndRender();
  });

  seedInput.addEventListener('change', () => {
    seed = seedInput.value.trim() || 'tratto-01';
    evaluateAndRender();
  });

  seedRandomBtn.addEventListener('click', () => {
    seed = `tratto-${Math.floor(1000 + Math.random() * 9000)}`;
    seedInput.value = seed;
    evaluateAndRender();
  });

  switchSlateBtn.addEventListener('click', () => {
    ctx.setPaperSheetTone('slate');
  });

  useUltraChalkBtn.addEventListener('click', () => {
    primaryInkColor = '#1533A8';
    if (ctx.isMonochromeBlack()) {
      ctx.setMonochromeBlack(false, true);
    }
    syncSlidersToActivePen();
    evaluateAndRender();
  });

  for (const cb of overlayCheckboxes) {
    cb.addEventListener('change', () => {
      const key = cb.dataset.overlay as Exclude<
        keyof StrokeRenderOverlays,
        'paramEnvelope'
      >;
      overlays[key] = cb.checked;
      renderOnlyCanvases();
    });
  }

  playBtn.addEventListener('click', () => {
    if (playing) stopPlayback();
    else startPlayback(false);
  });

  replayBtn.addEventListener('click', () => {
    startPlayback(true);
  });

  playbackSlider.addEventListener('input', () => {
    stopPlayback();
    progress = parseFloat(playbackSlider.value);
    playbackReadout.textContent = `${Math.round(progress * 100)}%`;
    renderOnlyCanvases();
  });

  exportSvgBtn.addEventListener('click', () => {
    if (!lastSceneA || lastEvalsA.length === 0) return;
    ctx.exportSceneSvg(lastSceneA, lastEvalsA, `tratto-${primaryPen}.svg`);
  });

  exportPngBtn.addEventListener('click', () => {
    if (!lastSceneA) return;
    ctx.exportScenePng2x(lastSceneA, {
      filename: `tratto-${primaryPen}-2x.png`,
      overrideParams: { ...paramOverrides, defaultInkColor: primaryInkColor, secondaryInkColor },
      overlays,
      progress,
    });
  });

  exportJsonBtn.addEventListener('click', () => {
    if (!lastSceneA) return;
    ctx.exportStrokesJson(lastSceneA.strokes, `tratto-${primaryPen}.segno.json`);
  });

  syncSlidersToActivePen();

  return {
    selectPen,
    setEnvelopeDemo: (opts) => {
      envelopeEditor.setDemo(opts);
    },
    setZoom: (zoom, panXMm, panYMm) => {
      cameraCtrl.setCamera(zoom, panXMm, panYMm, { immediateReEval: true });
    },
    getCamera: () => cameraCtrl.getCamera(),
    onActivate: () => {
      syncSlidersToActivePen();
      evaluateAndRender();
    },
    onPaperChange: () => {
      syncSlidersToActivePen();
      evaluateAndRender();
    },
    onThemeChange: () => {
      renderOnlyCanvases();
      envelopeEditor.onThemeChange();
    },
    getState: () => {
      const cam = cameraCtrl.getCamera();
      return {
        primaryPen,
        comparePen,
        abCompare,
        spinePreset,
        freehandMode,
        splineFitMode,
        primaryInkColor,
        stylusMode: stylusStatusText,
        stylusActivePen,
        chalkCharacterPct: isChalkCharacterPen(primaryPen)
          ? parseInt(chalkCharSlider.value, 10)
          : null,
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
        envelopes: envelopeEditor.getState(),
      };
    },
    getMetrologySummary: () => {
      const envSnap = envelopeEditor.getSnapshot();
      return {
        strokeCount: lastSceneA ? lastSceneA.strokes.length : 0,
        totalNodes: lastMetrologyA?.nodeCount ?? 0,
        totalComputeMs: lastMetrologyA?.computeMs ?? 0,
        primaryMetrology: lastMetrologyA ?? undefined,
        envelopeContinuity: {
          scope: envSnap.scope,
          channel: envSnap.activeChannel,
          mix: envSnap.mix,
          onLineOverlay: envSnap.onLineOverlay,
          junctions: envSnap.junctions,
        },
      };
    },
  };
}
