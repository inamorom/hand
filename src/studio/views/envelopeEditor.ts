import {
  ENVELOPE_CHANNEL_META,
  ENVELOPE_CHANNEL_ORDER,
  bakeProceduralToKnots,
  createDefaultEnvelope,
  enforceEnvelopeChainContinuity,
  evaluateParamEnvelope,
  evaluateSolvedSegment,
  resolveKnotContinuity,
  resolveSpanMode,
  type EnvelopeChainSegmentInput,
  type EnvelopeChannelId,
  type EnvelopeContinuity,
  type EnvelopeGeneratorKind,
  type EnvelopeKnot,
  type KnotContinuity,
  type ParamEnvelope,
  type SolvedEnvelopeChain,
  type SolvedSegmentSpline,
  type SpanInterpMode,
  type StrokeEnvelopeSet,
} from '../../core/index';
import {
  ENVELOPE_DOCK_PROVENANCE,
  ENVELOPE_SOLVER_PROVENANCE,
  KNOT_CONTINUITY_PROVENANCE,
  provAttrs,
} from '../provenance';

export type EnvelopeScope = 'single' | 'chain';

export interface EnvelopeDemoOptions {
  scope?: EnvelopeScope;
  channel?: EnvelopeChannelId;
  mode?: EnvelopeGeneratorKind;
  mix?: number;
  onLineOverlay?: boolean;
  junctionContinuities?: [EnvelopeContinuity, EnvelopeContinuity];
  knotContinuities?: KnotContinuity[];
  spanModes?: SpanInterpMode[];
  selectedKnotIndex?: number;
}

export interface EnvelopeSegmentDescriptor {
  id: string;
  lengthMm: number;
  curvatures?: number[];
}

export interface EnvelopeJunctionMetrologySummary {
  label: string;
  sMm: number;
  continuity: EnvelopeContinuity;
  valueBefore: number;
  valueAfter: number;
  deltaValue: number;
  slopeBeforePerMm: number;
  slopeAfterPerMm: number;
  deltaSlopePerMm: number;
  curvatureBeforePerMm2: number;
  curvatureAfterPerMm2: number;
  deltaCurvaturePerMm2: number;
}

export interface EnvelopeEditorSnapshot {
  scope: EnvelopeScope;
  activeChannel: EnvelopeChannelId;
  onLineOverlay: boolean;
  mode: EnvelopeGeneratorKind;
  mix: number;
  junctionContinuities: [EnvelopeContinuity, EnvelopeContinuity];
  segmentCount: number;
  totalLengthMm: number;
  activeSolvedChain: SolvedEnvelopeChain;
  solvedChainsByChannel: Partial<Record<EnvelopeChannelId, SolvedEnvelopeChain>>;
  junctions: EnvelopeJunctionMetrologySummary[];
}

export interface BuiltStrokeEnvelopes {
  perStrokeEnvelopes: Record<string, StrokeEnvelopeSet>;
  perStrokeSolved: Record<
    string,
    Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>
  >;
  solvedChainsByChannel: Partial<Record<EnvelopeChannelId, SolvedEnvelopeChain>>;
}

export interface EnvelopeEditorController {
  getScope(): EnvelopeScope;
  getActiveChannel(): EnvelopeChannelId;
  isOnLineOverlayActive(): boolean;
  getOverlayConfig(): { channel: EnvelopeChannelId; showJunctions?: boolean } | undefined;
  setSegmentDescriptors(segments: EnvelopeSegmentDescriptor[]): void;
  buildStrokeEnvelopes(segments: EnvelopeSegmentDescriptor[]): BuiltStrokeEnvelopes;
  setDemo(opts: EnvelopeDemoOptions): void;
  renderGraph(): void;
  onThemeChange(): void;
  getSnapshot(): EnvelopeEditorSnapshot;
  getState(): Record<string, unknown>;
}

const CHANNEL_PILL_LABELS: Record<EnvelopeChannelId, string> = {
  width: 'Width (×)',
  tilt: 'Tilt (°)',
  pressure: 'Pressure',
  azimuth: 'Azimuth (°)',
  speed: 'Speed',
  wetness: 'Wetness',
};

const MODE_OPTIONS: ReadonlyArray<{ id: EnvelopeGeneratorKind; label: string }> = [
  { id: 'manual', label: 'Manual Knots' },
  { id: 'plamondon', label: 'Plamondon Auto' },
  { id: 'swell', label: 'Bell Swell' },
  { id: 'taper', label: 'Taper Flick' },
  { id: 'wave', label: 'Wave' },
  { id: 'ramp', label: 'Ramp' },
  { id: 'curvature', label: 'Curvature' },
];

const CONTINUITY_CYCLE: readonly EnvelopeContinuity[] = ['none', 'C0', 'C1', 'C2'];
const KNOT_CONTINUITY_CYCLE: readonly KnotContinuity[] = ['step', 'C0', 'C1', 'C2'];

const KNOT_CONTINUITY_GLYPH: Record<KnotContinuity, string> = {
  step: '■',
  C0: '◆',
  C1: '●',
  C2: '◎',
};

const KNOT_CONTINUITY_LABEL: Record<KnotContinuity, string> = {
  step: 'Step',
  C0: 'C0',
  C1: 'C1',
  C2: 'C2',
};

const DARK_CHANNEL_COLORS: Record<EnvelopeChannelId, string> = {
  width: '#60A5FA',
  pressure: '#2DD4BF',
  tilt: '#FBBF24',
  azimuth: '#C084FC',
  speed: '#38BDF8',
  wetness: '#34D399',
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function formatContinuityLabel(c: EnvelopeContinuity): string {
  return c === 'none' ? 'Free' : c;
}

function nextContinuity(c: EnvelopeContinuity): EnvelopeContinuity {
  const idx = CONTINUITY_CYCLE.indexOf(c);
  return CONTINUITY_CYCLE[(idx + 1) % CONTINUITY_CYCLE.length];
}

function nextKnotContinuity(c: KnotContinuity): KnotContinuity {
  const idx = KNOT_CONTINUITY_CYCLE.indexOf(c);
  return KNOT_CONTINUITY_CYCLE[(idx + 1) % KNOT_CONTINUITY_CYCLE.length];
}

function continuityButtonClass(c: EnvelopeContinuity): string {
  switch (c) {
    case 'C2':
      return 'is-cont-c2';
    case 'C1':
      return 'is-cont-c1';
    case 'C0':
      return 'is-cont-c0';
    case 'none':
    default:
      return 'is-cont-free';
  }
}

function cloneEnvelope(env: ParamEnvelope): ParamEnvelope {
  return {
    channel: env.channel,
    mode: env.mode,
    mix: env.mix,
    knots: env.knots.map((k) => ({ ...k })),
    procedural: env.procedural ? { ...env.procedural } : undefined,
  };
}

function createInitialSingleEnvelope(channel: EnvelopeChannelId): ParamEnvelope {
  const env = createDefaultEnvelope(channel, 'manual');
  // Width starts neutral (flat 1.0x) with mix=1 so dragging any knot reshapes Canvas A live immediately;
  // other channels start at mix=0 so Plamondon physics drives them untouched until edited/activated.
  env.mix = channel === 'width' ? 1 : 0;
  return env;
}

function createExpressiveSingleKnots(
  channel: EnvelopeChannelId,
  count: number,
): EnvelopeKnot[] {
  const meta = ENVELOPE_CHANNEL_META[channel];
  const n = Math.max(3, count);
  const span = meta.max - meta.min;
  // Expressive alternating high/low profile showcasing step, linear C0, smooth C1, and C2 curves clearly
  const pattern = [0.22, 0.78, 0.34, 0.86, 0.28, 0.72, 0.44];
  const knots: EnvelopeKnot[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const frac = pattern[i % pattern.length];
    const v = clamp(meta.min + frac * span, meta.min, meta.max);
    knots.push({ u, v, handleMode: 'auto', continuity: 'C1', spanMode: 'auto' });
  }
  return knots;
}

function createExpressiveChainEnvelopes(
  channel: EnvelopeChannelId,
  mix: number,
): [ParamEnvelope, ParamEnvelope, ParamEnvelope] {
  const mk = (knots: Array<[number, number]>): ParamEnvelope => ({
    channel,
    mode: 'manual',
    mix,
    knots: knots.map(([u, v]) => ({
      u,
      v,
      handleMode: 'auto',
      continuity: 'C1',
      spanMode: 'auto',
    })),
  });

  switch (channel) {
    case 'width':
      return [
        mk([
          [0, 0.66],
          [0.48, 1.82],
          [1, 1.44],
        ]),
        mk([
          [0, 0.72],
          [0.5, 1.38],
          [1, 0.88],
        ]),
        mk([
          [0, 1.68],
          [0.44, 2.02],
          [1, 0.46],
        ]),
      ];
    case 'tilt':
      return [
        mk([
          [0, 74],
          [0.48, 26],
          [1, 44],
        ]),
        mk([
          [0, 68],
          [0.5, 22],
          [1, 58],
        ]),
        mk([
          [0, 30],
          [0.46, 78],
          [1, 66],
        ]),
      ];
    case 'pressure':
      return [
        mk([
          [0, 0.28],
          [0.45, 0.92],
          [1, 0.66],
        ]),
        mk([
          [0, 0.3],
          [0.5, 0.84],
          [1, 0.42],
        ]),
        mk([
          [0, 0.84],
          [0.44, 0.95],
          [1, 0.18],
        ]),
      ];
    case 'azimuth':
      return [
        mk([
          [0, -48],
          [0.5, 36],
          [1, 18],
        ]),
        mk([
          [0, -34],
          [0.5, 56],
          [1, -18],
        ]),
        mk([
          [0, 42],
          [0.46, -54],
          [1, 12],
        ]),
      ];
    case 'speed':
      return [
        mk([
          [0, 0.56],
          [0.45, 1.66],
          [1, 1.12],
        ]),
        mk([
          [0, 0.46],
          [0.5, 1.32],
          [1, 0.72],
        ]),
        mk([
          [0, 1.48],
          [0.45, 1.82],
          [1, 0.58],
        ]),
      ];
    case 'wetness':
      return [
        mk([
          [0, 0.12],
          [0.5, 0.86],
          [1, 0.56],
        ]),
        mk([
          [0, 0.18],
          [0.5, 0.94],
          [1, 0.34],
        ]),
        mk([
          [0, 0.82],
          [0.46, 0.92],
          [1, 0.14],
        ]),
      ];
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '');
  const r = parseInt(cleaned.slice(0, 2), 16) || 29;
  const g = parseInt(cleaned.slice(2, 4), 16) || 78;
  const b = parseInt(cleaned.slice(4, 6), 16) || 216;
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function formatChannelValue(channel: EnvelopeChannelId, v: number): string {
  const meta = ENVELOPE_CHANNEL_META[channel];
  const digits = channel === 'tilt' || channel === 'azimuth' ? 1 : 2;
  return `${v.toFixed(digits)}${meta.unit}`;
}

function formatDeltaValue(channel: EnvelopeChannelId, v: number): string {
  const meta = ENVELOPE_CHANNEL_META[channel];
  const digits = 3;
  return `${Math.abs(v) < 5e-4 ? '0.000' : v.toFixed(digits)}${meta.unit}`;
}

function formatSlopeUnit(channel: EnvelopeChannelId): string {
  const u = ENVELOPE_CHANNEL_META[channel].unit;
  return u ? `${u}/mm` : '1/mm';
}

function sampleCurvatureAtU(curvatures: number[] | undefined, u: number): number | undefined {
  if (!curvatures || curvatures.length === 0) return undefined;
  if (curvatures.length === 1) return curvatures[0];
  const f = clamp(u, 0, 1) * (curvatures.length - 1);
  const i0 = Math.floor(f);
  const i1 = Math.min(curvatures.length - 1, i0 + 1);
  const frac = f - i0;
  return curvatures[i0] + (curvatures[i1] - curvatures[i0]) * frac;
}

interface HitHandle {
  globalIndex: number;
  segIdx: number;
  knotIdx: number;
  /** When dragging a joined C0/C1/C2 junction, move both prev segment end and curr segment start together */
  pairedPrevSegIdx?: number;
  xPx: number;
  yPx: number;
  u: number;
  sMm: number;
  value: number;
  slopePerMm: number;
  continuity: KnotContinuity;
  spanMode: SpanInterpMode;
  handleMode: 'auto' | 'manual' | 'corner';
  isEndpoint: boolean;
  isJunction: boolean;
}

interface TangentTipHit {
  segIdx: number;
  knotIdx: number;
  pairedPrevSegIdx?: number;
  side: 'left' | 'right';
  anchorX: number;
  anchorY: number;
  tipX: number;
  tipY: number;
}

export function createEnvelopeEditor(
  host: HTMLElement,
  opts: {
    isDarkTheme: () => boolean;
    onChange: (kind: 'geometry' | 'overlay') => void;
    showToast?: (message: string) => void;
  },
): EnvelopeEditorController {
  let scope: EnvelopeScope = 'single';
  let activeChannel: EnvelopeChannelId = 'width';
  let onLineOverlay = false;

  const singleEnvelopes: Record<EnvelopeChannelId, ParamEnvelope> = {
    width: createInitialSingleEnvelope('width'),
    pressure: createInitialSingleEnvelope('pressure'),
    tilt: createInitialSingleEnvelope('tilt'),
    azimuth: createInitialSingleEnvelope('azimuth'),
    speed: createInitialSingleEnvelope('speed'),
    wetness: createInitialSingleEnvelope('wetness'),
  };

  const chainEnvelopes: Record<
    EnvelopeChannelId,
    [ParamEnvelope, ParamEnvelope, ParamEnvelope]
  > = {
    width: createExpressiveChainEnvelopes('width', 1),
    pressure: createExpressiveChainEnvelopes('pressure', 0),
    tilt: createExpressiveChainEnvelopes('tilt', 0),
    azimuth: createExpressiveChainEnvelopes('azimuth', 0),
    speed: createExpressiveChainEnvelopes('speed', 0),
    wetness: createExpressiveChainEnvelopes('wetness', 0),
  };

  const junctionContinuitiesByChannel: Record<
    EnvelopeChannelId,
    [EnvelopeContinuity, EnvelopeContinuity]
  > = {
    width: ['C1', 'C2'],
    pressure: ['C1', 'C2'],
    tilt: ['C1', 'C2'],
    azimuth: ['C1', 'C2'],
    speed: ['C1', 'C2'],
    wetness: ['C1', 'C2'],
  };

  let segmentDescriptors: EnvelopeSegmentDescriptor[] = [
    { id: 'lab-single', lengthMm: 82 },
  ];

  // Track active selected knot for per-knot continuity, span mode & C1 tangent handles
  let selectedKnot: { segIdx: number; knotIdx: number } = { segIdx: 0, knotIdx: 1 };
  let hoveredHandle: HitHandle | null = null;
  let hoveredTangent: TangentTipHit | null = null;
  let draggingHandle: HitHandle | null = null;
  let draggingTangent: TangentTipHit | null = null;
  let activePointerId: number | null = null;
  let lastClickRecord: { segIdx: number; knotIdx: number; ts: number } | null = null;

  host.innerHTML = `
    <div
      class="atelier-card envelope-dock"
      data-testid="envelope-dock"
      ${provAttrs(ENVELOPE_DOCK_PROVENANCE.id, ENVELOPE_DOCK_PROVENANCE.reason)}
    >
      <div class="envelope-dock-header">
        <div class="envelope-dock-title-row">
          <h3 class="card-title">Parameter Envelopes &amp; Cross-Stroke Continuity</h3>
          <span
            class="badge badge-teal envelope-solver-pill"
            data-testid="envelope-solver-badge"
            ${provAttrs(ENVELOPE_SOLVER_PROVENANCE.id, ENVELOPE_SOLVER_PROVENANCE.reason, true)}
          >Arc-Length PCHIP · C2 Tridiagonal</span>
        </div>

        <div class="envelope-scope-row">
          <div class="segmented" role="group" aria-label="Envelope Scope">
            <button
              type="button"
              class="segmented-btn is-active"
              data-testid="envelope-scope-single"
              aria-pressed="true"
            >Single Stroke</button>
            <button
              type="button"
              class="segmented-btn"
              data-testid="envelope-scope-chain"
              aria-pressed="false"
            >3-Segment Chain (J1 · J2)</button>
          </div>

          <button
            type="button"
            class="btn btn-sm btn-toggle"
            data-testid="toggle-envelope-on-line"
            aria-pressed="false"
          >Overlay on Line</button>
        </div>
      </div>

      <div class="envelope-controls-row">
        <div class="chip-row envelope-channel-pills" role="tablist" aria-label="Envelope Channels">
          ${ENVELOPE_CHANNEL_ORDER.map((ch) => {
            const meta = ENVELOPE_CHANNEL_META[ch];
            return `<button
              type="button"
              class="chip envelope-channel-pill${ch === activeChannel ? ' is-active' : ''}"
              data-envelope-channel="${ch}"
              role="tab"
              aria-selected="${ch === activeChannel ? 'true' : 'false'}"
              title="${meta.label}: ${meta.description}"
            >
              <span class="envelope-ch-dot" style="background:${meta.color};"></span>
              <span>${CHANNEL_PILL_LABELS[ch]}</span>
            </button>`;
          }).join('')}
        </div>

        <div class="envelope-mode-controls">
          <select
            class="atelier-select envelope-mode-select"
            data-testid="envelope-mode-select"
            aria-label="Envelope Generator Mode"
          >
            ${MODE_OPTIONS.map(
              (m) => `<option value="${m.id}">${m.label}</option>`,
            ).join('')}
          </select>

          <label class="envelope-mix-inline">
            <span>Mix</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value="100"
              data-testid="envelope-mix-slider"
              aria-label="Envelope Mix Percentage"
            />
            <span class="envelope-mix-val" data-role="envelope-mix-val">100%</span>
          </label>

          <button type="button" class="btn btn-sm" data-testid="envelope-bake">Bake to Knots</button>
          <button type="button" class="btn btn-sm" data-testid="envelope-reset">Reset</button>
        </div>
      </div>

      <div
        class="envelope-knot-strip"
        data-testid="knot-continuity-strip"
        ${provAttrs(KNOT_CONTINUITY_PROVENANCE.id, KNOT_CONTINUITY_PROVENANCE.reason, true)}
      >
        <div class="envelope-knot-group">
          <span class="envelope-knot-readout" data-testid="selected-knot-readout" data-role="selected-knot-readout">Knot #2 · 41.0 mm · 1.00×</span>
          <div class="segmented envelope-knot-cont-btns" role="group" aria-label="Selected Knot Continuity">
            <button type="button" class="segmented-btn knot-cont-btn" data-testid="knot-cont-step" data-knot-cont="step" aria-pressed="false" title="Step hold with crisp vertical jump">■ Step</button>
            <button type="button" class="segmented-btn knot-cont-btn" data-testid="knot-cont-C0" data-knot-cont="C0" aria-pressed="false" title="C0 corner / straight linear span">◆ C0</button>
            <button type="button" class="segmented-btn knot-cont-btn is-active" data-testid="knot-cont-C1" data-knot-cont="C1" aria-pressed="true" title="C1 smooth slope + draggable tangent handles">● C1</button>
            <button type="button" class="segmented-btn knot-cont-btn" data-testid="knot-cont-C2" data-knot-cont="C2" aria-pressed="false" title="C2 tridiagonal smooth curvature">◎ C2</button>
          </div>
          <label class="envelope-span-inline">
            <span>Span</span>
            <select
              class="atelier-select envelope-span-select"
              data-testid="span-mode-select"
              aria-label="Outgoing Span Interpolation Mode"
            >
              <option value="auto">Auto</option>
              <option value="linear">Linear</option>
              <option value="smooth">Smooth</option>
              <option value="step">Step</option>
            </select>
          </label>
        </div>

        <div class="envelope-knot-batch">
          <span class="envelope-batch-label">All Points:</span>
          <button type="button" class="btn btn-sm knot-batch-btn" data-testid="all-knots-step" data-all-knots="step">Step</button>
          <button type="button" class="btn btn-sm knot-batch-btn" data-testid="all-knots-C0" data-all-knots="C0">C0</button>
          <button type="button" class="btn btn-sm knot-batch-btn" data-testid="all-knots-C1" data-all-knots="C1">C1</button>
          <button type="button" class="btn btn-sm knot-batch-btn" data-testid="all-knots-C2" data-all-knots="C2">C2</button>
        </div>
      </div>

      <div class="envelope-junction-bar" data-role="envelope-junction-bar" style="display:none;">
        <div class="envelope-junction-buttons">
          <span class="envelope-junction-label">Junction Continuity (click to cycle):</span>
          <button
            type="button"
            class="btn btn-sm envelope-j-btn is-cont-c1"
            data-testid="junction-cont-0"
          >J1 · C1</button>
          <button
            type="button"
            class="btn btn-sm envelope-j-btn is-cont-c2"
            data-testid="junction-cont-1"
          >J2 · C2</button>
        </div>
        <span class="envelope-graph-hint">Right-click / Shift+Click knot to cycle ■ Step · ◆ C0 · ● C1 · ◎ C2</span>
      </div>

      <div class="envelope-graph-wrap" data-role="envelope-graph-wrap">
        <canvas
          data-testid="envelope-graph-canvas"
          class="envelope-graph-canvas"
          style="touch-action:none;"
        ></canvas>
      </div>

      <div class="envelope-footer-bar">
        <div
          class="envelope-metrology-readout"
          data-role="envelope-junction-readout"
          aria-live="polite"
        >—</div>
        <div class="envelope-legend-row" data-role="envelope-legend-row">
          <span class="envelope-knot-legend">■ Step · ◆ C0 · ● C1 · ◎ C2</span>
          <span class="envelope-single-hint" data-role="envelope-single-hint">Drag knots or C1 arms · Right-click / Shift+Click cycles · Click empty to add · Double-click to delete</span>
        </div>
      </div>
    </div>
  `;

  // DOM refs
  const scopeSingleBtn = host.querySelector<HTMLButtonElement>('[data-testid="envelope-scope-single"]')!;
  const scopeChainBtn = host.querySelector<HTMLButtonElement>('[data-testid="envelope-scope-chain"]')!;
  const onLineBtn = host.querySelector<HTMLButtonElement>('[data-testid="toggle-envelope-on-line"]')!;
  const channelPills = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[data-envelope-channel]'),
  );
  const modeSelect = host.querySelector<HTMLSelectElement>('[data-testid="envelope-mode-select"]')!;
  const mixSlider = host.querySelector<HTMLInputElement>('[data-testid="envelope-mix-slider"]')!;
  const mixValEl = host.querySelector<HTMLElement>('[data-role="envelope-mix-val"]')!;
  const bakeBtn = host.querySelector<HTMLButtonElement>('[data-testid="envelope-bake"]')!;
  const resetBtn = host.querySelector<HTMLButtonElement>('[data-testid="envelope-reset"]')!;
  const selectedKnotReadout = host.querySelector<HTMLElement>('[data-role="selected-knot-readout"]')!;
  const knotContBtns = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[data-knot-cont]'),
  );
  const spanModeSelect = host.querySelector<HTMLSelectElement>('[data-testid="span-mode-select"]')!;
  const allKnotsBtns = Array.from(
    host.querySelectorAll<HTMLButtonElement>('[data-all-knots]'),
  );
  const junctionBar = host.querySelector<HTMLElement>('[data-role="envelope-junction-bar"]')!;
  const jBtn0 = host.querySelector<HTMLButtonElement>('[data-testid="junction-cont-0"]')!;
  const jBtn1 = host.querySelector<HTMLButtonElement>('[data-testid="junction-cont-1"]')!;
  const graphWrap = host.querySelector<HTMLElement>('[data-role="envelope-graph-wrap"]')!;
  const graphCanvas = host.querySelector<HTMLCanvasElement>('[data-testid="envelope-graph-canvas"]')!;
  const readoutEl = host.querySelector<HTMLElement>('[data-role="envelope-junction-readout"]')!;
  const singleHintEl = host.querySelector<HTMLElement>('[data-role="envelope-single-hint"]')!;

  graphCanvas.style.touchAction = 'none';

  function getActiveEnvelopesForChannel(channel: EnvelopeChannelId): ParamEnvelope[] {
    return scope === 'chain'
      ? chainEnvelopes[channel]
      : [singleEnvelopes[channel]];
  }

  function getActiveDescriptors(): EnvelopeSegmentDescriptor[] {
    if (scope === 'chain') {
      if (segmentDescriptors.length === 3) return segmentDescriptors;
      return [
        { id: 'lab-chain-0', lengthMm: 42 },
        { id: 'lab-chain-1', lengthMm: 22 },
        { id: 'lab-chain-2', lengthMm: 32 },
      ];
    }
    return [segmentDescriptors[0] ?? { id: 'lab-single', lengthMm: 82 }];
  }

  function isChannelActiveForStroke(
    channel: EnvelopeChannelId,
    envs: ParamEnvelope[],
  ): boolean {
    const meta = ENVELOPE_CHANNEL_META[channel];
    return envs.some((e) => {
      if (!Number.isFinite(e.mix) || e.mix <= 1e-6) return false;
      if (channel === 'width' && e.mode === 'manual') {
        return e.knots.some((k) => Math.abs(k.v - meta.defaultVal) > 1e-4);
      }
      return true;
    });
  }

  function solveChannelChain(
    channel: EnvelopeChannelId,
    descs: EnvelopeSegmentDescriptor[],
  ): SolvedEnvelopeChain {
    const envs = getActiveEnvelopesForChannel(channel);
    const conts = junctionContinuitiesByChannel[channel];
    const inputs: EnvelopeChainSegmentInput[] = descs.map((seg, idx) => ({
      id: seg.id,
      lengthMm: Math.max(1e-3, seg.lengthMm),
      envelope: envs[Math.min(idx, envs.length - 1)],
      entryContinuity: idx === 0 ? 'none' : conts[Math.min(idx - 1, 1)],
    }));
    return enforceEnvelopeChainContinuity(inputs);
  }

  function buildStrokeEnvelopes(
    segments: EnvelopeSegmentDescriptor[],
  ): BuiltStrokeEnvelopes {
    segmentDescriptors = segments.map((s) => ({ ...s }));
    const perStrokeEnvelopes: Record<string, StrokeEnvelopeSet> = {};
    const perStrokeSolved: Record<
      string,
      Partial<Record<EnvelopeChannelId, SolvedSegmentSpline>>
    > = {};
    const solvedChainsByChannel: Partial<
      Record<EnvelopeChannelId, SolvedEnvelopeChain>
    > = {};

    for (const seg of segments) {
      perStrokeEnvelopes[seg.id] = { channels: {}, entryContinuity: {} };
      perStrokeSolved[seg.id] = {};
    }

    for (const ch of ENVELOPE_CHANNEL_ORDER) {
      const envs = getActiveEnvelopesForChannel(ch);
      const conts = junctionContinuitiesByChannel[ch];
      const active = isChannelActiveForStroke(ch, envs);
      const shouldSolveChain = active || ch === activeChannel;
      if (!shouldSolveChain) continue;

      const chain = solveChannelChain(ch, segments);
      solvedChainsByChannel[ch] = chain;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const env = envs[Math.min(i, envs.length - 1)];
        const entryCont: EnvelopeContinuity =
          i === 0 ? 'none' : conts[Math.min(i - 1, 1)];

        if (active) {
          perStrokeEnvelopes[seg.id].channels[ch] = cloneEnvelope(env);
          if (i > 0) {
            perStrokeEnvelopes[seg.id].entryContinuity![ch] = entryCont;
          }
          // In single-stroke curvature mode, let evaluateParamEnvelope use live per-sample curvature directly
          const useSolved =
            scope === 'chain' || env.mode !== 'curvature';
          if (useSolved && chain.segments[i]) {
            perStrokeSolved[seg.id][ch] = chain.segments[i];
          }
        }
      }
    }

    return {
      perStrokeEnvelopes,
      perStrokeSolved,
      solvedChainsByChannel,
    };
  }

  // Geometry metrics of the 1D graph canvas for pointer hit-testing & rendering
  const PAD_L = 56;
  const PAD_R = 18;
  const PAD_T = 26;
  const PAD_B = 28;
  const GRAPH_CSS_H = 204;
  const TANGENT_ARM_PX = 34;

  function getPlotBox(): {
    cssW: number;
    cssH: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } {
    const cssW = Math.max(300, Math.round(graphWrap.clientWidth || 720));
    const cssH = GRAPH_CSS_H;
    return {
      cssW,
      cssH,
      left: PAD_L,
      top: PAD_T,
      width: Math.max(80, cssW - PAD_L - PAD_R),
      height: Math.max(60, cssH - PAD_T - PAD_B),
    };
  }

  function computeHandles(
    chain: SolvedEnvelopeChain,
    plot: ReturnType<typeof getPlotBox>,
  ): HitHandle[] {
    const meta = ENVELOPE_CHANNEL_META[activeChannel];
    const totalLen = Math.max(1e-3, chain.totalLengthMm);
    const valSpan = Math.max(1e-6, meta.max - meta.min);
    const sToX = (sMm: number) => plot.left + (sMm / totalLen) * plot.width;
    const vToY = (v: number) =>
      plot.top + plot.height - ((clamp(v, meta.min, meta.max) - meta.min) / valSpan) * plot.height;

    const envs = getActiveEnvelopesForChannel(activeChannel);
    const conts = junctionContinuitiesByChannel[activeChannel];
    const handles: HitHandle[] = [];

    for (let segIdx = 0; segIdx < chain.segments.length; segIdx++) {
      const solvedSeg = chain.segments[segIdx];
      const rawEnv = envs[Math.min(segIdx, envs.length - 1)];
      const entryCont: EnvelopeContinuity =
        segIdx === 0 ? 'none' : conts[Math.min(segIdx - 1, 1)];
      const nextCont: EnvelopeContinuity =
        segIdx < chain.segments.length - 1
          ? conts[Math.min(segIdx, 1)]
          : 'none';

      const sourceKnots: EnvelopeKnot[] =
        rawEnv.mode === 'manual' && rawEnv.knots.length >= 2
          ? rawEnv.knots
          : solvedSeg.knots.map((k) => ({
              u: k.u,
              v: k.value,
              handleMode: k.handleMode ?? 'auto',
              continuity: k.continuity ?? 'C1',
              spanMode: k.spanMode ?? 'auto',
            }));

      for (let ki = 0; ki < sourceKnots.length; ki++) {
        const k = sourceKnots[ki];
        const isStart = ki === 0;
        const isEnd = ki === sourceKnots.length - 1;

        // When joined (C0/C1/C2) across a junction, skip the left segment's end knot
        // and expose a single unified junction handle owned by the right segment's start!
        if (isEnd && segIdx < chain.segments.length - 1 && nextCont !== 'none') {
          continue;
        }

        const isJunction =
          (isStart && segIdx > 0) || (isEnd && segIdx < chain.segments.length - 1);
        const uClamped = clamp(k.u, 0, 1);
        const sMm = solvedSeg.sStartMm + uClamped * solvedSeg.lengthMm;
        const solvedState = evaluateSolvedSegment(solvedSeg, uClamped);
        const solvedKnot = solvedSeg.knots[ki];
        const solvedVal = solvedState.value;
        const slopePerMm = solvedKnot?.slopePerMm ?? solvedState.slopePerMm;

        const knotCont =
          isStart && segIdx > 0 && entryCont !== 'none'
            ? k.continuity === 'step'
              ? 'step'
              : (entryCont as KnotContinuity)
            : resolveKnotContinuity(k);
        const spanMode = resolveSpanMode(k);
        const handleMode = k.handleMode ?? 'auto';

        let xPx = sToX(sMm);
        // Slightly separate unjoined Free junction endpoints horizontally so both are independently draggable
        if (isJunction && isEnd && nextCont === 'none') {
          xPx -= 5;
        } else if (isJunction && isStart && entryCont === 'none') {
          xPx += 5;
        }

        handles.push({
          globalIndex: handles.length + 1,
          segIdx,
          knotIdx: ki,
          pairedPrevSegIdx:
            isStart && segIdx > 0 && entryCont !== 'none' ? segIdx - 1 : undefined,
          xPx,
          yPx: vToY(solvedVal),
          u: uClamped,
          sMm,
          value: solvedVal,
          slopePerMm,
          continuity: knotCont,
          spanMode,
          handleMode,
          isEndpoint: isStart || isEnd,
          isJunction,
        });
      }
    }

    return handles;
  }

  function resolveSelectedHandle(handles: HitHandle[]): HitHandle | null {
    if (handles.length === 0) return null;
    const exact = handles.find(
      (h) => h.segIdx === selectedKnot.segIdx && h.knotIdx === selectedKnot.knotIdx,
    );
    if (exact) return exact;
    const fallback = handles[Math.min(1, handles.length - 1)];
    selectedKnot = { segIdx: fallback.segIdx, knotIdx: fallback.knotIdx };
    return fallback;
  }

  function computeTangentTips(
    handle: HitHandle | null,
    chain: SolvedEnvelopeChain,
    plot: ReturnType<typeof getPlotBox>,
  ): TangentTipHit[] {
    if (!handle || handle.continuity !== 'C1') return [];
    const meta = ENVELOPE_CHANNEL_META[activeChannel];
    const totalLen = Math.max(1e-3, chain.totalLengthMm);
    const valSpan = Math.max(1e-6, meta.max - meta.min);
    const pxPerMm = plot.width / totalLen;
    const pxPerVal = plot.height / valSpan;

    const vx = pxPerMm;
    const vy = -handle.slopePerMm * pxPerVal;
    const len = Math.hypot(vx, vy) || 1;
    const ux = vx / len;
    const uy = vy / len;

    const tips: TangentTipHit[] = [];
    if (handle.sMm > 1e-3) {
      tips.push({
        segIdx: handle.segIdx,
        knotIdx: handle.knotIdx,
        pairedPrevSegIdx: handle.pairedPrevSegIdx,
        side: 'left',
        anchorX: handle.xPx,
        anchorY: handle.yPx,
        tipX: clamp(handle.xPx - ux * TANGENT_ARM_PX, plot.left - 8, plot.left + plot.width + 8),
        tipY: clamp(handle.yPx - uy * TANGENT_ARM_PX, plot.top - 10, plot.top + plot.height + 10),
      });
    }
    if (handle.sMm < totalLen - 1e-3) {
      tips.push({
        segIdx: handle.segIdx,
        knotIdx: handle.knotIdx,
        pairedPrevSegIdx: handle.pairedPrevSegIdx,
        side: 'right',
        anchorX: handle.xPx,
        anchorY: handle.yPx,
        tipX: clamp(handle.xPx + ux * TANGENT_ARM_PX, plot.left - 8, plot.left + plot.width + 8),
        tipY: clamp(handle.yPx + uy * TANGENT_ARM_PX, plot.top - 10, plot.top + plot.height + 10),
      });
    }
    return tips;
  }

  function syncSelectedKnotStrip(chain?: SolvedEnvelopeChain): void {
    const descs = getActiveDescriptors();
    const solvedChain = chain ?? solveChannelChain(activeChannel, descs);
    const handles = computeHandles(solvedChain, getPlotBox());
    const sel = resolveSelectedHandle(handles);

    if (!sel) {
      selectedKnotReadout.textContent = 'No knot selected';
      return;
    }

    const modeTag =
      sel.continuity === 'C1' && sel.handleMode === 'manual' ? ' · manual' : '';
    selectedKnotReadout.textContent = `Knot #${sel.globalIndex} · ${sel.sMm.toFixed(1)} mm · ${formatChannelValue(activeChannel, sel.value)}${modeTag}`;

    for (const btn of knotContBtns) {
      const c = btn.dataset.knotCont as KnotContinuity;
      const active = c === sel.continuity;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    spanModeSelect.value = sel.spanMode;
  }

  function syncToolbarUi(chain?: SolvedEnvelopeChain): void {
    const isChain = scope === 'chain';
    scopeSingleBtn.classList.toggle('is-active', !isChain);
    scopeSingleBtn.setAttribute('aria-pressed', !isChain ? 'true' : 'false');
    scopeChainBtn.classList.toggle('is-active', isChain);
    scopeChainBtn.setAttribute('aria-pressed', isChain ? 'true' : 'false');

    onLineBtn.classList.toggle('is-active', onLineOverlay);
    onLineBtn.setAttribute('aria-pressed', onLineOverlay ? 'true' : 'false');

    for (const pill of channelPills) {
      const ch = pill.dataset.envelopeChannel as EnvelopeChannelId;
      const isSelected = ch === activeChannel;
      const envs = getActiveEnvelopesForChannel(ch);
      const isModulated = isChannelActiveForStroke(ch, envs);
      pill.classList.toggle('is-active', isSelected);
      pill.classList.toggle('is-modulated', isModulated);
      pill.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    }

    const activeEnvs = getActiveEnvelopesForChannel(activeChannel);
    const primaryEnv = activeEnvs[0];
    modeSelect.value = primaryEnv.mode;
    const mixPct = Math.round(clamp(primaryEnv.mix, 0, 1) * 100);
    mixSlider.value = String(mixPct);
    mixValEl.textContent = `${mixPct}%`;

    junctionBar.style.display = isChain ? 'flex' : 'none';
    singleHintEl.style.display = isChain ? 'none' : 'inline';

    const conts = junctionContinuitiesByChannel[activeChannel];
    const syncJBtn = (btn: HTMLButtonElement, idx: number, c: EnvelopeContinuity) => {
      btn.textContent = `J${idx + 1} · ${formatContinuityLabel(c)}`;
      btn.classList.remove('is-cont-free', 'is-cont-c0', 'is-cont-c1', 'is-cont-c2');
      btn.classList.add(continuityButtonClass(c));
    };
    syncJBtn(jBtn0, 0, conts[0]);
    syncJBtn(jBtn1, 1, conts[1]);

    syncSelectedKnotStrip(chain);
  }

  function updateReadout(chain: SolvedEnvelopeChain): void {
    const meta = ENVELOPE_CHANNEL_META[activeChannel];
    const slopeUnit = formatSlopeUnit(activeChannel);

    if (scope === 'chain' && chain.junctions.length > 0) {
      const parts = chain.junctions.map((j, idx) => {
        const cLabel = formatContinuityLabel(j.requestedContinuity);
        const dv = formatDeltaValue(activeChannel, j.deltaValue);
        const ds = `${Math.abs(j.deltaSlopePerMm) < 5e-4 ? '0.000' : j.deltaSlopePerMm.toFixed(3)} ${slopeUnit}`;
        const dk =
          j.requestedContinuity === 'C2'
            ? ` · Δκ = ${Math.abs(j.deltaCurvaturePerMm2) < 5e-4 ? '0.000' : j.deltaCurvaturePerMm2.toFixed(3)}`
            : '';
        return `J${idx + 1} (${cLabel}): Δv = ${dv} · Δslope = ${ds}${dk}`;
      });
      readoutEl.textContent = parts.join('  |  ');
      return;
    }

    const env = singleEnvelopes[activeChannel];
    const seg = chain.segments[0];
    const L = Math.max(1e-3, seg?.lengthMm ?? 82);
    const curvatures = getActiveDescriptors()[0]?.curvatures;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const v =
        env.mode === 'curvature'
          ? evaluateParamEnvelope(env, u, L, sampleCurvatureAtU(curvatures, u)).value
          : seg
            ? evaluateSolvedSegment(seg, u).value
            : evaluateParamEnvelope(env, u, L).value;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const endV =
      env.mode === 'curvature'
        ? evaluateParamEnvelope(env, 1, L, sampleCurvatureAtU(curvatures, 1)).value
        : seg
          ? evaluateSolvedSegment(seg, 1).value
          : evaluateParamEnvelope(env, 1, L).value;
    const mixPct = Math.round(clamp(env.mix, 0, 1) * 100);
    const statusSuffix =
      mixPct === 0 ? ' (Plamondon default — drag knot or raise Mix)' : '';
    readoutEl.textContent = `Single Stroke (L = ${L.toFixed(1)} mm) · ${meta.label}: min ${formatChannelValue(activeChannel, minV)} · peak ${formatChannelValue(activeChannel, maxV)} · end ${formatChannelValue(activeChannel, endV)} · Mix ${mixPct}%${statusSuffix}`;
  }

  function drawKnotShape(
    c2d: CanvasRenderingContext2D,
    h: HitHandle,
    lineColor: string,
    dark: boolean,
    isSelected: boolean,
    isFocused: boolean,
  ): void {
    const r = h.isJunction ? 6.4 : 5.8;
    const fillBg = isFocused || isSelected ? lineColor : dark ? '#1E2432' : '#FFFFFF';
    const innerDot = isFocused || isSelected ? (dark ? '#12151C' : '#FFFFFF') : lineColor;

    c2d.save();
    if (isFocused || isSelected) {
      c2d.fillStyle = hexToRgba(lineColor, isFocused ? 0.28 : 0.16);
      c2d.beginPath();
      c2d.arc(h.xPx, h.yPx, r + 5.2, 0, Math.PI * 2);
      c2d.fill();
    }

    c2d.strokeStyle = lineColor;
    c2d.lineWidth = isSelected || h.isJunction ? 2.4 : 2.0;

    switch (h.continuity) {
      case 'step': {
        // Filled Square (■)
        const s = r * 1.05;
        c2d.fillStyle = lineColor;
        c2d.beginPath();
        c2d.rect(h.xPx - s, h.yPx - s, s * 2, s * 2);
        c2d.fill();
        c2d.strokeStyle = dark ? '#0F172A' : '#FFFFFF';
        c2d.lineWidth = 1.5;
        c2d.stroke();
        if (isSelected) {
          c2d.strokeStyle = lineColor;
          c2d.lineWidth = 1.6;
          c2d.strokeRect(h.xPx - s - 2.5, h.yPx - s - 2.5, (s + 2.5) * 2, (s + 2.5) * 2);
        }
        break;
      }
      case 'C0': {
        // Crisp Diamond (◆)
        const d = r * 1.25;
        c2d.fillStyle = fillBg;
        c2d.beginPath();
        c2d.moveTo(h.xPx, h.yPx - d);
        c2d.lineTo(h.xPx + d, h.yPx);
        c2d.lineTo(h.xPx, h.yPx + d);
        c2d.lineTo(h.xPx - d, h.yPx);
        c2d.closePath();
        c2d.fill();
        c2d.stroke();
        c2d.fillStyle = innerDot;
        c2d.beginPath();
        c2d.arc(h.xPx, h.yPx, 1.9, 0, Math.PI * 2);
        c2d.fill();
        break;
      }
      case 'C2': {
        // Concentric Double Ring (◎)
        c2d.fillStyle = dark ? '#1E2432' : '#FFFFFF';
        c2d.beginPath();
        c2d.arc(h.xPx, h.yPx, r + 1.6, 0, Math.PI * 2);
        c2d.fill();
        c2d.stroke();

        c2d.fillStyle = isSelected || isFocused ? lineColor : (dark ? '#1E2432' : '#FFFFFF');
        c2d.lineWidth = 1.8;
        c2d.beginPath();
        c2d.arc(h.xPx, h.yPx, r * 0.56, 0, Math.PI * 2);
        c2d.fill();
        c2d.stroke();
        break;
      }
      case 'C1':
      default: {
        // Smooth Circle (●)
        c2d.fillStyle = fillBg;
        c2d.beginPath();
        c2d.arc(h.xPx, h.yPx, r, 0, Math.PI * 2);
        c2d.fill();
        c2d.stroke();

        c2d.fillStyle = innerDot;
        c2d.beginPath();
        c2d.arc(h.xPx, h.yPx, 2.2, 0, Math.PI * 2);
        c2d.fill();
        break;
      }
    }

    c2d.restore();
  }

  function renderGraph(): void {
    const descs = getActiveDescriptors();
    const chain = solveChannelChain(activeChannel, descs);
    const meta = ENVELOPE_CHANNEL_META[activeChannel];
    const dark = opts.isDarkTheme();
    const lineColor = dark ? DARK_CHANNEL_COLORS[activeChannel] : meta.color;

    const plot = getPlotBox();
    // Crisp 2x DPR minimum for sharp HiDPI lines on desktop, iPad, and headless captures
    const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 2));
    graphCanvas.width = Math.round(plot.cssW * dpr);
    graphCanvas.height = Math.round(plot.cssH * dpr);
    graphCanvas.style.width = `${plot.cssW}px`;
    graphCanvas.style.height = `${plot.cssH}px`;

    const c2d = graphCanvas.getContext('2d');
    if (!c2d) {
      updateReadout(chain);
      syncSelectedKnotStrip(chain);
      return;
    }

    const totalLen = Math.max(1e-3, chain.totalLengthMm);
    const valSpan = Math.max(1e-6, meta.max - meta.min);
    const sToX = (sMm: number) => plot.left + (sMm / totalLen) * plot.width;
    const vToY = (v: number) =>
      plot.top + plot.height - ((clamp(v, meta.min, meta.max) - meta.min) / valSpan) * plot.height;

    c2d.save();
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Drafting paper background
    c2d.fillStyle = dark ? '#151922' : '#FCFBF7';
    c2d.fillRect(0, 0, plot.cssW, plot.cssH);

    // 2. Alternating segment bands in 3-Segment Chain mode
    if (scope === 'chain') {
      for (let i = 0; i < chain.segments.length; i++) {
        const seg = chain.segments[i];
        const x0 = sToX(seg.sStartMm);
        const x1 = sToX(seg.sEndMm);
        c2d.fillStyle =
          i % 2 === 0
            ? dark
              ? 'rgba(148, 163, 184, 0.045)'
              : 'rgba(15, 23, 42, 0.025)'
            : dark
              ? 'rgba(56, 189, 248, 0.055)'
              : 'rgba(21, 51, 168, 0.035)';
        c2d.fillRect(x0, plot.top, Math.max(1, x1 - x0), plot.height);

        // Segment header label (>= 12px)
        c2d.fillStyle = dark ? '#CBD5E1' : '#475569';
        c2d.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(
          `Seg ${i + 1} (${seg.lengthMm.toFixed(0)}mm)`,
          0.5 * (x0 + x1),
          13,
        );
      }
    } else {
      c2d.fillStyle = dark ? '#CBD5E1' : '#475569';
      c2d.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      c2d.textAlign = 'left';
      c2d.textBaseline = 'middle';
      c2d.fillText(
        `${meta.label} · Arc Length 0 – ${totalLen.toFixed(1)} mm`,
        plot.left,
        13,
      );
    }

    // 3. Plot border & horizontal grid ticks (>= 12px)
    const yTicks = [meta.min, 0.5 * (meta.min + meta.max), meta.max];
    c2d.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    c2d.textAlign = 'right';
    c2d.textBaseline = 'middle';

    for (const val of yTicks) {
      const y = vToY(val);
      c2d.strokeStyle = dark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.18)';
      c2d.lineWidth = 1;
      c2d.beginPath();
      c2d.moveTo(plot.left, y);
      c2d.lineTo(plot.left + plot.width, y);
      c2d.stroke();

      c2d.fillStyle = dark ? '#9AA5B8' : '#5A5F6A';
      const label =
        activeChannel === 'tilt' || activeChannel === 'azimuth'
          ? `${Math.round(val)}${meta.unit}`
          : `${val.toFixed(val === 0 || val === 1 ? 1 : 2)}${meta.unit}`;
      c2d.fillText(label, plot.left - 7, y);
    }

    // Default value dashed reference line
    const defY = vToY(meta.defaultVal);
    c2d.save();
    c2d.strokeStyle = dark ? 'rgba(148, 163, 184, 0.32)' : 'rgba(100, 116, 139, 0.34)';
    c2d.lineWidth = 1;
    c2d.setLineDash([4, 4]);
    c2d.beginPath();
    c2d.moveTo(plot.left, defY);
    c2d.lineTo(plot.left + plot.width, defY);
    c2d.stroke();
    c2d.restore();

    // X-axis arc-length ticks (mm, >= 12px)
    const tickCount = Math.max(4, Math.min(8, Math.floor(plot.width / 105)));
    c2d.textAlign = 'center';
    c2d.textBaseline = 'top';
    c2d.fillStyle = dark ? '#9AA5B8' : '#5A5F6A';
    for (let i = 0; i <= tickCount; i++) {
      const frac = i / tickCount;
      const sVal = frac * totalLen;
      const x = sToX(sVal);
      c2d.strokeStyle = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.14)';
      c2d.lineWidth = 1;
      c2d.beginPath();
      c2d.moveTo(x, plot.top);
      c2d.lineTo(x, plot.top + plot.height);
      c2d.stroke();

      const textAlign =
        i === 0 ? 'left' : i === tickCount ? 'right' : 'center';
      c2d.textAlign = textAlign;
      c2d.fillText(`${sVal.toFixed(0)} mm`, x, plot.top + plot.height + 6);
    }

    // Plot frame box
    c2d.strokeStyle = dark ? '#2D3546' : '#D4CEBD';
    c2d.lineWidth = 1;
    c2d.strokeRect(plot.left, plot.top, plot.width, plot.height);

    // 4. Vertical dashed Junction Lines (J1, J2) in Chain mode
    if (scope === 'chain') {
      const conts = junctionContinuitiesByChannel[activeChannel];
      for (let j = 0; j < chain.junctions.length; j++) {
        const jRep = chain.junctions[j];
        const jx = sToX(jRep.sMm);
        const cont = conts[j] ?? 'none';
        const jCol =
          cont === 'C2'
            ? '#0F766E'
            : cont === 'C1'
              ? '#1D4ED8'
              : cont === 'C0'
                ? '#B45309'
                : '#64748B';

        c2d.save();
        c2d.strokeStyle = jCol;
        c2d.lineWidth = 1.6;
        c2d.setLineDash([5, 3]);
        c2d.beginPath();
        c2d.moveTo(jx, plot.top);
        c2d.lineTo(jx, plot.top + plot.height);
        c2d.stroke();
        c2d.setLineDash([]);

        const pill = `J${j + 1}·${formatContinuityLabel(cont)}`;
        c2d.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = c2d.measureText(pill).width;
        const pw = tw + 10;
        const ph = 18;
        const px = clamp(jx - pw * 0.5, plot.left + 2, plot.left + plot.width - pw - 2);
        const py = plot.top + 3;
        c2d.fillStyle = jCol;
        c2d.beginPath();
        if (typeof c2d.roundRect === 'function') {
          c2d.roundRect(px, py, pw, ph, 4);
        } else {
          c2d.rect(px, py, pw, ph);
        }
        c2d.fill();
        c2d.fillStyle = '#FFFFFF';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(pill, px + pw * 0.5, py + ph * 0.5 + 0.5);
        c2d.restore();
      }
    }

    // 5. Area fill, crisp step drop lines & smooth solved curve per segment
    const curvaturesSingle = descs[0]?.curvatures;
    const activeEnvs = getActiveEnvelopesForChannel(activeChannel);

    for (let segIdx = 0; segIdx < chain.segments.length; segIdx++) {
      const seg = chain.segments[segIdx];
      const rawEnv = activeEnvs[Math.min(segIdx, activeEnvs.length - 1)];
      const stepDropLines: Array<{ x: number; y0: number; y1: number }> = [];
      const areaPts: Array<{ x: number; y: number }> = [];
      const curveRuns: Array<Array<{ x: number; y: number }>> = [];
      let currRun: Array<{ x: number; y: number }> = [];

      const pushRunPoint = (x: number, y: number) => {
        currRun.push({ x, y });
        areaPts.push({ x, y });
      };

      if (scope === 'single' && rawEnv.mode === 'curvature') {
        const sampleN = 180;
        for (let i = 0; i <= sampleN; i++) {
          const u = i / sampleN;
          const sMm = seg.sStartMm + u * seg.lengthMm;
          const val = evaluateParamEnvelope(
            rawEnv,
            u,
            seg.lengthMm,
            sampleCurvatureAtU(curvaturesSingle, u),
          ).value;
          pushRunPoint(sToX(sMm), vToY(val));
        }
        if (currRun.length >= 2) curveRuns.push(currRun);
      } else {
        for (let pi = 0; pi < seg.pieces.length; pi++) {
          const piece = seg.pieces[pi];
          const x0 = sToX(seg.sStartMm + piece.sStartMm);
          const x1 = sToX(seg.sStartMm + piece.sEndMm);

          if (piece.isStep) {
            const yHold = vToY(piece.a);
            const nextVal =
              pi + 1 < seg.pieces.length
                ? seg.pieces[pi + 1].a
                : piece.stepEndValue ?? piece.a;
            const yNext = vToY(nextVal);

            // Finish flat plateau right up to x1, break solid run so vertical jump draws as crisp dashed drop line
            if (currRun.length > 0) {
              const lastPt = currRun[currRun.length - 1];
              if (Math.abs(lastPt.y - yHold) > 0.5) {
                curveRuns.push(currRun);
                currRun = [];
              }
            }
            pushRunPoint(x0, yHold);
            pushRunPoint(x1, yHold);
            curveRuns.push(currRun);
            currRun = [];

            if (Math.abs(yNext - yHold) > 0.5) {
              stepDropLines.push({ x: x1, y0: yHold, y1: yNext });
            }
            areaPts.push({ x: x1, y: yNext });
          } else {
            const pLen = Math.max(1e-4, piece.sEndMm - piece.sStartMm);
            const steps = Math.max(14, Math.round((pLen / totalLen) * 220));
            for (let i = 0; i <= steps; i++) {
              const frac = i / steps;
              const sLocal = piece.sStartMm + frac * pLen;
              const u = clamp(sLocal / Math.max(1e-4, seg.lengthMm), 0, 1);
              // Evaluate piece directly to avoid boundary jumps at interior step ends
              const dx = sLocal - piece.sStartMm;
              const rawV = piece.a + dx * (piece.b + dx * (piece.c + dx * piece.d));
              const v = clamp(rawV, meta.min, meta.max);
              const px = sToX(seg.sStartMm + u * seg.lengthMm);
              const py = vToY(v);
              if (i === 0 && currRun.length > 0) {
                const prev = currRun[currRun.length - 1];
                if (Math.hypot(prev.x - px, prev.y - py) < 0.5) continue;
              }
              pushRunPoint(px, py);
            }
          }
        }
        if (currRun.length >= 2) curveRuns.push(currRun);
      }

      if (areaPts.length >= 2) {
        c2d.save();
        c2d.fillStyle = hexToRgba(lineColor, dark ? 0.2 : 0.13);
        c2d.beginPath();
        c2d.moveTo(areaPts[0].x, plot.top + plot.height);
        for (let i = 0; i < areaPts.length; i++) {
          c2d.lineTo(areaPts[i].x, areaPts[i].y);
        }
        c2d.lineTo(areaPts[areaPts.length - 1].x, plot.top + plot.height);
        c2d.closePath();
        c2d.fill();

        // Solid curve spans
        c2d.strokeStyle = lineColor;
        c2d.lineWidth = 2.5;
        c2d.lineJoin = 'round';
        c2d.lineCap = 'round';
        for (const run of curveRuns) {
          if (run.length < 2) continue;
          c2d.beginPath();
          c2d.moveTo(run[0].x, run[0].y);
          for (let i = 1; i < run.length; i++) {
            c2d.lineTo(run[i].x, run[i].y);
          }
          c2d.stroke();
        }

        // Crisp vertical dashed step drop lines right before the next knot
        if (stepDropLines.length > 0) {
          c2d.strokeStyle = hexToRgba(lineColor, 0.85);
          c2d.lineWidth = 1.8;
          c2d.setLineDash([4, 3]);
          for (const drop of stepDropLines) {
            c2d.beginPath();
            c2d.moveTo(drop.x, drop.y0);
            c2d.lineTo(drop.x, drop.y1);
            c2d.stroke();
          }
          c2d.setLineDash([]);
        }
        c2d.restore();
      }
    }

    // 6. Draggable C1 Tangent Handle Arms for selected C1 knot (drawn underneath knot dot)
    const handles = computeHandles(chain, plot);
    const selHandle = resolveSelectedHandle(handles);
    const tangentTips = computeTangentTips(selHandle, chain, plot);

    if (selHandle && tangentTips.length > 0) {
      c2d.save();
      const isManual = selHandle.handleMode === 'manual';
      c2d.strokeStyle = hexToRgba(lineColor, isManual ? 0.92 : 0.65);
      c2d.lineWidth = 1.7;
      if (!isManual) {
        c2d.setLineDash([4, 3]);
      }
      for (const tip of tangentTips) {
        c2d.beginPath();
        c2d.moveTo(tip.anchorX, tip.anchorY);
        c2d.lineTo(tip.tipX, tip.tipY);
        c2d.stroke();
      }
      c2d.setLineDash([]);

      for (const tip of tangentTips) {
        const isTipActive =
          (draggingTangent !== null && draggingTangent.side === tip.side) ||
          (hoveredTangent !== null && hoveredTangent.side === tip.side);
        c2d.fillStyle = isTipActive || isManual ? lineColor : dark ? '#1E2432' : '#FFFFFF';
        c2d.strokeStyle = lineColor;
        c2d.lineWidth = 1.8;
        c2d.beginPath();
        c2d.arc(tip.tipX, tip.tipY, isTipActive ? 5.2 : 4.2, 0, Math.PI * 2);
        c2d.fill();
        c2d.stroke();
      }
      c2d.restore();
    }

    // 7. Draggable Per-Knot Visual Shapes (■ Step / ◆ C0 / ● C1 / ◎ C2)
    const activeHandle = draggingHandle ?? hoveredHandle;

    for (const h of handles) {
      const isSelected =
        selHandle !== null &&
        selHandle.segIdx === h.segIdx &&
        selHandle.knotIdx === h.knotIdx;
      const isFocused =
        activeHandle !== null &&
        activeHandle.segIdx === h.segIdx &&
        activeHandle.knotIdx === h.knotIdx;
      drawKnotShape(c2d, h, lineColor, dark, isSelected, isFocused);
    }

    // Floating value tooltip on hover or active drag (>= 12px)
    if (activeHandle || draggingTangent) {
      const refSeg = draggingTangent?.segIdx ?? activeHandle!.segIdx;
      const refKnot = draggingTangent?.knotIdx ?? activeHandle!.knotIdx;
      const match =
        handles.find((h) => h.segIdx === refSeg && h.knotIdx === refKnot) ?? activeHandle;
      if (match) {
        const glyph = KNOT_CONTINUITY_GLYPH[match.continuity];
        const contTxt = KNOT_CONTINUITY_LABEL[match.continuity];
        const tipText = draggingTangent
          ? `${glyph} ${contTxt} slope=${match.slopePerMm.toFixed(3)} ${formatSlopeUnit(activeChannel)}`
          : `${glyph} ${contTxt} · s=${match.sMm.toFixed(1)}mm · ${formatChannelValue(activeChannel, match.value)}`;
        c2d.save();
        c2d.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = c2d.measureText(tipText).width;
        const bw = tw + 12;
        const bh = 20;
        const bx = clamp(match.xPx - bw * 0.5, plot.left + 4, plot.left + plot.width - bw - 4);
        const by =
          match.yPx - bh - 14 >= plot.top + 2
            ? match.yPx - bh - 14
            : Math.min(plot.top + plot.height - bh - 4, match.yPx + 14);

        c2d.fillStyle = dark ? '#EFECE3' : '#17191E';
        c2d.beginPath();
        if (typeof c2d.roundRect === 'function') {
          c2d.roundRect(bx, by, bw, bh, 4);
        } else {
          c2d.rect(bx, by, bw, bh);
        }
        c2d.fill();
        c2d.fillStyle = dark ? '#12151C' : '#FBF9F4';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(tipText, bx + bw * 0.5, by + bh * 0.5 + 0.5);
        c2d.restore();
      }
    }

    c2d.restore();
    updateReadout(chain);
    syncSelectedKnotStrip(chain);
  }

  function ensureSegmentManual(segIdx: number): ParamEnvelope {
    const envs = getActiveEnvelopesForChannel(activeChannel);
    const idx = clamp(segIdx, 0, envs.length - 1);
    const curr = envs[idx];
    if (curr.mode !== 'manual') {
      const curvs = scope === 'single' ? getActiveDescriptors()[0]?.curvatures : undefined;
      const baked = bakeProceduralToKnots(
        { ...curr, mix: curr.mix <= 1e-6 ? 1 : curr.mix },
        7,
        curvs,
      );
      if (scope === 'chain') {
        chainEnvelopes[activeChannel][idx] = baked;
      } else {
        singleEnvelopes[activeChannel] = baked;
      }
      return baked;
    }
    if (curr.mix <= 1e-6) {
      curr.mix = 1;
    }
    return curr;
  }

  function ensureAllActiveChannelMix(): void {
    const envs = getActiveEnvelopesForChannel(activeChannel);
    const anyActive = envs.some((e) => e.mix > 1e-6);
    if (!anyActive) {
      for (const e of envs) {
        e.mix = 1;
      }
    }
  }

  function applyKnotContinuity(
    segIdx: number,
    knotIdx: number,
    nextCont: KnotContinuity,
    pairedPrevSegIdx?: number,
  ): void {
    ensureAllActiveChannelMix();
    const env = ensureSegmentManual(segIdx);
    const ki = clamp(knotIdx, 0, env.knots.length - 1);
    const knot = env.knots[ki];
    knot.continuity = nextCont;
    if (nextCont === 'C0') {
      knot.handleMode = 'corner';
      knot.slope = undefined;
      knot.outSlope = undefined;
    } else if (nextCont === 'step' || nextCont === 'C2') {
      knot.handleMode = 'auto';
      knot.slope = undefined;
      knot.outSlope = undefined;
    } else {
      // C1: default back to auto PCHIP unless already manual C1
      if (knot.handleMode === 'corner') {
        knot.handleMode = 'auto';
      }
    }

    // If user changes continuity on a joined chain junction knot, keep the junction mode consistent
    if (pairedPrevSegIdx !== undefined && segIdx > 0) {
      const conts = junctionContinuitiesByChannel[activeChannel];
      if (nextCont === 'C0' || nextCont === 'C1' || nextCont === 'C2') {
        conts[Math.min(segIdx - 1, 1)] = nextCont;
        if (knot.spanMode === 'step') {
          knot.spanMode = 'auto';
        }
      } else if (nextCont === 'step') {
        knot.spanMode = 'step';
      }
    }

    selectedKnot = { segIdx, knotIdx: ki };
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  }

  function applySpanModeToSelected(mode: SpanInterpMode): void {
    ensureAllActiveChannelMix();
    const env = ensureSegmentManual(selectedKnot.segIdx);
    const ki = clamp(selectedKnot.knotIdx, 0, env.knots.length - 1);
    env.knots[ki].spanMode = mode;
    selectedKnot = { segIdx: selectedKnot.segIdx, knotIdx: ki };
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  }

  function applyBatchContinuityToAllKnots(cont: KnotContinuity): void {
    ensureAllActiveChannelMix();
    const envs = getActiveEnvelopesForChannel(activeChannel);
    for (let s = 0; s < envs.length; s++) {
      const env = ensureSegmentManual(s);
      for (const k of env.knots) {
        k.continuity = cont;
        k.spanMode = 'auto';
        k.handleMode = cont === 'C0' ? 'corner' : 'auto';
        k.slope = undefined;
        k.outSlope = undefined;
      }
    }
    if (scope === 'chain' && (cont === 'C0' || cont === 'C1' || cont === 'C2')) {
      junctionContinuitiesByChannel[activeChannel] = [cont, cont];
    }
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
    opts.showToast?.(
      `Set all ${ENVELOPE_CHANNEL_META[activeChannel].shortLabel} knots to ${KNOT_CONTINUITY_GLYPH[cont]} ${KNOT_CONTINUITY_LABEL[cont]}`,
    );
  }

  function pointerCoords(evt: PointerEvent | MouseEvent): { x: number; y: number } {
    const rect = graphCanvas.getBoundingClientRect();
    return {
      x: evt.clientX - rect.left,
      y: evt.clientY - rect.top,
    };
  }

  function findHitHandle(
    px: number,
    py: number,
    handles: HitHandle[],
  ): HitHandle | null {
    let best: HitHandle | null = null;
    let bestDist = 15;
    for (const h of handles) {
      const d = Math.hypot(px - h.xPx, py - h.yPx);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  function findHitTangentTip(
    px: number,
    py: number,
    tips: TangentTipHit[],
  ): TangentTipHit | null {
    let best: TangentTipHit | null = null;
    let bestDist = 12;
    for (const t of tips) {
      const d = Math.hypot(px - t.tipX, py - t.tipY);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  function applyTangentDragAt(px: number, py: number): void {
    if (!draggingTangent) return;
    const descs = getActiveDescriptors();
    const chain = solveChannelChain(activeChannel, descs);
    const plot = getPlotBox();
    const meta = ENVELOPE_CHANNEL_META[activeChannel];
    const totalLen = Math.max(1e-3, chain.totalLengthMm);
    const valSpan = Math.max(1e-6, meta.max - meta.min);
    const pxPerMm = plot.width / totalLen;
    const pxPerVal = plot.height / valSpan;

    const env = ensureSegmentManual(draggingTangent.segIdx);
    const seg = chain.segments[draggingTangent.segIdx];
    const ki = clamp(draggingTangent.knotIdx, 0, env.knots.length - 1);
    const knot = env.knots[ki];
    const sMm = seg ? seg.sStartMm + clamp(knot.u, 0, 1) * seg.lengthMm : 0;
    const anchorX = plot.left + (sMm / totalLen) * plot.width;
    const anchorY =
      plot.top + plot.height - ((clamp(knot.v, meta.min, meta.max) - meta.min) / valSpan) * plot.height;

    const rawDx = px - anchorX;
    const dxPx =
      draggingTangent.side === 'right'
        ? Math.max(6, rawDx)
        : Math.min(-6, rawDx);
    const dyPx = py - anchorY;

    const slopePerMm = -(dyPx / pxPerVal) / (dxPx / pxPerMm);
    const segLen = Math.max(1e-3, seg?.lengthMm ?? totalLen);
    const slopeDu = clamp(slopePerMm * segLen, -valSpan * 12, valSpan * 12);

    knot.continuity = 'C1';
    knot.handleMode = 'manual';
    knot.slope = slopeDu;

    if (draggingTangent.pairedPrevSegIdx !== undefined) {
      const prevEnv = ensureSegmentManual(draggingTangent.pairedPrevSegIdx);
      const prevSeg = chain.segments[draggingTangent.pairedPrevSegIdx];
      if (prevEnv.knots.length > 0 && prevSeg) {
        const prevKnot = prevEnv.knots[prevEnv.knots.length - 1];
        prevKnot.continuity = 'C1';
        prevKnot.handleMode = 'manual';
        prevKnot.slope = clamp(slopePerMm * prevSeg.lengthMm, -valSpan * 12, valSpan * 12);
      }
    }

    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  }

  function applyDragAt(px: number, py: number): void {
    if (!draggingHandle) return;
    const descs = getActiveDescriptors();
    const chain = solveChannelChain(activeChannel, descs);
    const plot = getPlotBox();
    const meta = ENVELOPE_CHANNEL_META[activeChannel];
    const totalLen = Math.max(1e-3, chain.totalLengthMm);

    const sNew = clamp(((px - plot.left) / plot.width) * totalLen, 0, totalLen);
    const vNorm = clamp((plot.top + plot.height - py) / plot.height, 0, 1);
    const vNew = clamp(meta.min + vNorm * (meta.max - meta.min), meta.min, meta.max);

    const env = ensureSegmentManual(draggingHandle.segIdx);
    const seg = chain.segments[draggingHandle.segIdx];
    const ki = clamp(draggingHandle.knotIdx, 0, env.knots.length - 1);
    const knot = env.knots[ki];
    knot.v = vNew;

    if (!draggingHandle.isEndpoint && seg) {
      const uMin = (env.knots[ki - 1]?.u ?? 0) + 0.03;
      const uMax = (env.knots[ki + 1]?.u ?? 1) - 0.03;
      const rawU = (sNew - seg.sStartMm) / Math.max(1e-3, seg.lengthMm);
      knot.u = clamp(rawU, Math.min(uMin, uMax), Math.max(uMin, uMax));
    }

    // If dragging a joined C0/C1/C2 junction, move the upstream segment's exit knot in lockstep
    if (draggingHandle.pairedPrevSegIdx !== undefined) {
      const prevEnv = ensureSegmentManual(draggingHandle.pairedPrevSegIdx);
      if (prevEnv.knots.length > 0) {
        prevEnv.knots[prevEnv.knots.length - 1].v = vNew;
      }
    }

    selectedKnot = { segIdx: draggingHandle.segIdx, knotIdx: ki };
    draggingHandle = {
      ...draggingHandle,
      knotIdx: ki,
      u: knot.u,
      sMm: seg ? seg.sStartMm + knot.u * seg.lengthMm : sNew,
      value: vNew,
    };

    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  }

  // Right-click on any knot cycles continuity: step -> C0 -> C1 -> C2
  graphCanvas.addEventListener('contextmenu', (evt) => {
    const { x, y } = pointerCoords(evt);
    const descs = getActiveDescriptors();
    const chain = solveChannelChain(activeChannel, descs);
    const plot = getPlotBox();
    const handles = computeHandles(chain, plot);
    const hit = findHitHandle(x, y, handles);
    if (hit) {
      evt.preventDefault();
      const nextCont = nextKnotContinuity(hit.continuity);
      applyKnotContinuity(hit.segIdx, hit.knotIdx, nextCont, hit.pairedPrevSegIdx);
      opts.showToast?.(
        `Knot #${hit.globalIndex} → ${KNOT_CONTINUITY_GLYPH[nextCont]} ${KNOT_CONTINUITY_LABEL[nextCont]}`,
      );
    }
  });

  // Pointer interaction handlers on 1D graph canvas
  graphCanvas.addEventListener('pointerdown', (evt) => {
    // Ignore secondary button (handled by contextmenu cycle)
    if (evt.button === 2) return;

    const { x, y } = pointerCoords(evt);
    const descs = getActiveDescriptors();
    const chain = solveChannelChain(activeChannel, descs);
    const plot = getPlotBox();
    const handles = computeHandles(chain, plot);
    const selHandle = resolveSelectedHandle(handles);
    const tips = computeTangentTips(selHandle, chain, plot);

    // 1. Check draggable C1 tangent handle arms first
    const hitTip = findHitTangentTip(x, y, tips);
    if (hitTip) {
      evt.preventDefault();
      draggingTangent = hitTip;
      hoveredTangent = hitTip;
      activePointerId = evt.pointerId;
      if (typeof graphCanvas.setPointerCapture === 'function') {
        try {
          graphCanvas.setPointerCapture(evt.pointerId);
        } catch {
          // Ignore synthetic events without active pointerId
        }
      }
      applyTangentDragAt(x, y);
      return;
    }

    // 2. Check knot handles
    const hit = findHitHandle(x, y, handles);
    if (hit) {
      evt.preventDefault();
      selectedKnot = { segIdx: hit.segIdx, knotIdx: hit.knotIdx };

      // Shift+Click directly cycles knot continuity step -> C0 -> C1 -> C2
      if (evt.shiftKey) {
        const nextCont = nextKnotContinuity(hit.continuity);
        applyKnotContinuity(hit.segIdx, hit.knotIdx, nextCont, hit.pairedPrevSegIdx);
        opts.showToast?.(
          `Knot #${hit.globalIndex} → ${KNOT_CONTINUITY_GLYPH[nextCont]} ${KNOT_CONTINUITY_LABEL[nextCont]}`,
        );
        return;
      }

      const now = performance.now();
      // Double-click interior knot removes it cleanly
      if (
        !hit.isEndpoint &&
        lastClickRecord &&
        lastClickRecord.segIdx === hit.segIdx &&
        lastClickRecord.knotIdx === hit.knotIdx &&
        now - lastClickRecord.ts < 360
      ) {
        lastClickRecord = null;
        const env = ensureSegmentManual(hit.segIdx);
        if (hit.knotIdx > 0 && hit.knotIdx < env.knots.length - 1) {
          env.knots.splice(hit.knotIdx, 1);
          selectedKnot = {
            segIdx: hit.segIdx,
            knotIdx: Math.max(0, hit.knotIdx - 1),
          };
          draggingHandle = null;
          hoveredHandle = null;
          syncToolbarUi();
          renderGraph();
          opts.onChange('geometry');
          return;
        }
      }
      lastClickRecord = { segIdx: hit.segIdx, knotIdx: hit.knotIdx, ts: now };

      // Bake procedural segment automatically on drag start so dragging works immediately
      const envs = getActiveEnvelopesForChannel(activeChannel);
      const targetEnv = envs[Math.min(hit.segIdx, envs.length - 1)];
      let dragKnotIdx = hit.knotIdx;
      if (targetEnv.mode !== 'manual') {
        const baked = ensureSegmentManual(hit.segIdx);
        const targetU =
          chain.segments[hit.segIdx]?.knots[hit.knotIdx]?.u ??
          (hit.knotIdx === 0 ? 0 : 1);
        let closestIdx = 0;
        let closestDist = Infinity;
        for (let i = 0; i < baked.knots.length; i++) {
          const d = Math.abs(baked.knots[i].u - targetU);
          if (d < closestDist) {
            closestDist = d;
            closestIdx = i;
          }
        }
        dragKnotIdx = closestIdx;
      } else {
        ensureAllActiveChannelMix();
      }

      selectedKnot = { segIdx: hit.segIdx, knotIdx: dragKnotIdx };
      draggingHandle = { ...hit, knotIdx: dragKnotIdx };
      hoveredHandle = draggingHandle;
      activePointerId = evt.pointerId;
      if (typeof graphCanvas.setPointerCapture === 'function') {
        try {
          graphCanvas.setPointerCapture(evt.pointerId);
        } catch {
          // Ignore synthetic events without active pointerId
        }
      }
      applyDragAt(x, y);
      return;
    }

    // 3. Click empty plot area -> insert new manual knot and start dragging it immediately
    if (
      x >= plot.left &&
      x <= plot.left + plot.width &&
      y >= plot.top &&
      y <= plot.top + plot.height
    ) {
      evt.preventDefault();
      const meta = ENVELOPE_CHANNEL_META[activeChannel];
      const totalLen = Math.max(1e-3, chain.totalLengthMm);
      const sClick = clamp(((x - plot.left) / plot.width) * totalLen, 0, totalLen);
      const vNorm = clamp((plot.top + plot.height - y) / plot.height, 0, 1);
      const vClick = clamp(meta.min + vNorm * (meta.max - meta.min), meta.min, meta.max);

      let segIdx = chain.segments.length - 1;
      for (let i = 0; i < chain.segments.length; i++) {
        if (sClick <= chain.segments[i].sEndMm + 1e-6) {
          segIdx = i;
          break;
        }
      }
      const seg = chain.segments[segIdx];
      const localU = clamp(
        (sClick - seg.sStartMm) / Math.max(1e-3, seg.lengthMm),
        0.04,
        0.96,
      );

      ensureAllActiveChannelMix();
      const env = ensureSegmentManual(segIdx);
      const newKnot: EnvelopeKnot = {
        u: localU,
        v: vClick,
        handleMode: 'auto',
        continuity: 'C1',
        spanMode: 'auto',
      };
      env.knots.push(newKnot);
      env.knots.sort((a, b) => a.u - b.u);
      const insertedIdx = env.knots.indexOf(newKnot);

      selectedKnot = { segIdx, knotIdx: insertedIdx };
      draggingHandle = {
        globalIndex: insertedIdx + 1,
        segIdx,
        knotIdx: insertedIdx,
        xPx: x,
        yPx: y,
        u: localU,
        sMm: sClick,
        value: vClick,
        slopePerMm: 0,
        continuity: 'C1',
        spanMode: 'auto',
        handleMode: 'auto',
        isEndpoint: false,
        isJunction: false,
      };
      hoveredHandle = draggingHandle;
      activePointerId = evt.pointerId;
      if (typeof graphCanvas.setPointerCapture === 'function') {
        try {
          graphCanvas.setPointerCapture(evt.pointerId);
        } catch {
          // Ignore synthetic pointer capture failure
        }
      }
      syncToolbarUi();
      renderGraph();
      opts.onChange('geometry');
    }
  });

  graphCanvas.addEventListener('pointermove', (evt) => {
    const { x, y } = pointerCoords(evt);
    if (draggingTangent) {
      evt.preventDefault();
      applyTangentDragAt(x, y);
      return;
    }
    if (draggingHandle) {
      evt.preventDefault();
      applyDragAt(x, y);
      return;
    }
    const descs = getActiveDescriptors();
    const chain = solveChannelChain(activeChannel, descs);
    const plot = getPlotBox();
    const handles = computeHandles(chain, plot);
    const selHandle = resolveSelectedHandle(handles);
    const tips = computeTangentTips(selHandle, chain, plot);

    const hitTip = findHitTangentTip(x, y, tips);
    const hit = hitTip ? null : findHitHandle(x, y, handles);

    const tipChanged =
      (hitTip === null) !== (hoveredTangent === null) ||
      (hitTip !== null && hoveredTangent !== null && hitTip.side !== hoveredTangent.side);
    const handleChanged =
      (hit === null) !== (hoveredHandle === null) ||
      (hit !== null &&
        hoveredHandle !== null &&
        (hit.segIdx !== hoveredHandle.segIdx || hit.knotIdx !== hoveredHandle.knotIdx));

    hoveredTangent = hitTip;
    hoveredHandle = hit;
    graphCanvas.style.cursor = hitTip ? 'ns-resize' : hit ? 'grab' : 'crosshair';
    if (tipChanged || handleChanged) {
      renderGraph();
    }
  });

  const endDrag = () => {
    if (!draggingHandle && !draggingTangent) return;
    if (
      activePointerId !== null &&
      typeof graphCanvas.releasePointerCapture === 'function'
    ) {
      try {
        graphCanvas.releasePointerCapture(activePointerId);
      } catch {
        // Ignore
      }
    }
    draggingHandle = null;
    draggingTangent = null;
    activePointerId = null;
    graphCanvas.style.cursor = hoveredTangent
      ? 'ns-resize'
      : hoveredHandle
        ? 'grab'
        : 'crosshair';
    renderGraph();
  };

  graphCanvas.addEventListener('pointerup', endDrag);
  graphCanvas.addEventListener('pointercancel', endDrag);
  graphCanvas.addEventListener('pointerleave', () => {
    if (!draggingHandle && !draggingTangent && (hoveredHandle || hoveredTangent)) {
      hoveredHandle = null;
      hoveredTangent = null;
      renderGraph();
    }
  });

  // Per-knot & per-span control strip wiring
  for (const btn of knotContBtns) {
    btn.addEventListener('click', () => {
      const nextCont = btn.dataset.knotCont as KnotContinuity | undefined;
      if (!nextCont) return;
      const descs = getActiveDescriptors();
      const chain = solveChannelChain(activeChannel, descs);
      const handles = computeHandles(chain, getPlotBox());
      const sel = resolveSelectedHandle(handles);
      if (!sel) return;
      applyKnotContinuity(sel.segIdx, sel.knotIdx, nextCont, sel.pairedPrevSegIdx);
    });
  }

  spanModeSelect.addEventListener('change', () => {
    const nextSpan = spanModeSelect.value as SpanInterpMode;
    applySpanModeToSelected(nextSpan);
  });

  for (const btn of allKnotsBtns) {
    btn.addEventListener('click', () => {
      const targetCont = btn.dataset.allKnots as KnotContinuity | undefined;
      if (!targetCont) return;
      applyBatchContinuityToAllKnots(targetCont);
    });
  }

  // Control Bar Wiring
  scopeSingleBtn.addEventListener('click', () => {
    if (scope === 'single') return;
    scope = 'single';
    selectedKnot = { segIdx: 0, knotIdx: 1 };
    hoveredHandle = null;
    hoveredTangent = null;
    draggingHandle = null;
    draggingTangent = null;
    syncToolbarUi();
    opts.onChange('geometry');
  });

  scopeChainBtn.addEventListener('click', () => {
    if (scope === 'chain') return;
    scope = 'chain';
    selectedKnot = { segIdx: 0, knotIdx: 1 };
    hoveredHandle = null;
    hoveredTangent = null;
    draggingHandle = null;
    draggingTangent = null;
    ensureAllActiveChannelMix();
    syncToolbarUi();
    opts.onChange('geometry');
  });

  onLineBtn.addEventListener('click', () => {
    onLineOverlay = !onLineOverlay;
    syncToolbarUi();
    opts.onChange('overlay');
  });

  for (const pill of channelPills) {
    pill.addEventListener('click', () => {
      const ch = pill.dataset.envelopeChannel as EnvelopeChannelId | undefined;
      if (!ch || ch === activeChannel) return;
      activeChannel = ch;
      selectedKnot = { segIdx: 0, knotIdx: 1 };
      hoveredHandle = null;
      hoveredTangent = null;
      draggingHandle = null;
      draggingTangent = null;
      if (scope === 'chain') {
        ensureAllActiveChannelMix();
      }
      syncToolbarUi();
      renderGraph();
      opts.onChange(scope === 'chain' ? 'geometry' : 'overlay');
    });
  }

  modeSelect.addEventListener('change', () => {
    const nextMode = modeSelect.value as EnvelopeGeneratorKind;
    const envs = getActiveEnvelopesForChannel(activeChannel);
    if (scope === 'chain') {
      for (let i = 0; i < 3; i++) {
        if (nextMode === 'manual') {
          chainEnvelopes[activeChannel][i] = bakeProceduralToKnots(
            { ...envs[i], mix: envs[i].mix <= 1e-6 ? 1 : envs[i].mix },
            5,
          );
        } else {
          const fresh = createDefaultEnvelope(activeChannel, nextMode);
          fresh.mix = envs[i].mix <= 1e-6 ? 1 : envs[i].mix;
          chainEnvelopes[activeChannel][i] = fresh;
        }
      }
    } else {
      const curr = singleEnvelopes[activeChannel];
      const nextMix = curr.mix <= 1e-6 ? 1 : curr.mix;
      if (nextMode === 'manual') {
        const curvs = getActiveDescriptors()[0]?.curvatures;
        singleEnvelopes[activeChannel] = bakeProceduralToKnots(
          { ...curr, mix: nextMix },
          7,
          curvs,
        );
      } else {
        const fresh = createDefaultEnvelope(activeChannel, nextMode);
        fresh.mix = nextMix;
        singleEnvelopes[activeChannel] = fresh;
      }
    }
    selectedKnot = { segIdx: 0, knotIdx: 1 };
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  });

  mixSlider.addEventListener('input', () => {
    const pct = clamp(parseInt(mixSlider.value, 10) || 0, 0, 100);
    const mix = pct / 100;
    const envs = getActiveEnvelopesForChannel(activeChannel);
    for (const env of envs) {
      env.mix = mix;
    }
    mixValEl.textContent = `${pct}%`;
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  });

  bakeBtn.addEventListener('click', () => {
    const envs = getActiveEnvelopesForChannel(activeChannel);
    if (scope === 'chain') {
      for (let i = 0; i < 3; i++) {
        const e = envs[i];
        chainEnvelopes[activeChannel][i] = bakeProceduralToKnots(
          { ...e, mix: e.mix <= 1e-6 ? 1 : e.mix },
          5,
        );
      }
    } else {
      const e = singleEnvelopes[activeChannel];
      const curvs = getActiveDescriptors()[0]?.curvatures;
      singleEnvelopes[activeChannel] = bakeProceduralToKnots(
        { ...e, mix: e.mix <= 1e-6 ? 1 : e.mix },
        7,
        curvs,
      );
    }
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
    opts.showToast?.(`Baked ${ENVELOPE_CHANNEL_META[activeChannel].label} to editable manual knots`);
  });

  resetBtn.addEventListener('click', () => {
    if (scope === 'chain') {
      chainEnvelopes[activeChannel] = createExpressiveChainEnvelopes(
        activeChannel,
        activeChannel === 'width' ? 1 : 0,
      );
      junctionContinuitiesByChannel[activeChannel] = ['C1', 'C2'];
    } else {
      singleEnvelopes[activeChannel] = createInitialSingleEnvelope(activeChannel);
    }
    selectedKnot = { segIdx: 0, knotIdx: 1 };
    hoveredHandle = null;
    hoveredTangent = null;
    draggingHandle = null;
    draggingTangent = null;
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
    opts.showToast?.(`Reset ${ENVELOPE_CHANNEL_META[activeChannel].label} envelope`);
  });

  jBtn0.addEventListener('click', () => {
    const conts = junctionContinuitiesByChannel[activeChannel];
    conts[0] = nextContinuity(conts[0]);
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  });

  jBtn1.addEventListener('click', () => {
    const conts = junctionContinuitiesByChannel[activeChannel];
    conts[1] = nextContinuity(conts[1]);
    syncToolbarUi();
    renderGraph();
    opts.onChange('geometry');
  });

  function setDemo(demo: EnvelopeDemoOptions): void {
    if (demo.scope !== undefined) {
      scope = demo.scope;
    }
    if (demo.channel !== undefined) {
      activeChannel = demo.channel;
    }
    if (demo.onLineOverlay !== undefined) {
      onLineOverlay = Boolean(demo.onLineOverlay);
    }
    if (demo.junctionContinuities !== undefined) {
      junctionContinuitiesByChannel[activeChannel] = [
        demo.junctionContinuities[0],
        demo.junctionContinuities[1],
      ];
    }

    const targetMix =
      demo.mix !== undefined && Number.isFinite(demo.mix)
        ? clamp(demo.mix, 0, 1)
        : 1;

    if (demo.mode !== undefined) {
      if (scope === 'chain') {
        if (demo.mode === 'manual') {
          chainEnvelopes[activeChannel] = createExpressiveChainEnvelopes(
            activeChannel,
            targetMix,
          );
        } else {
          chainEnvelopes[activeChannel] = [
            { ...createDefaultEnvelope(activeChannel, demo.mode), mix: targetMix },
            { ...createDefaultEnvelope(activeChannel, demo.mode), mix: targetMix },
            { ...createDefaultEnvelope(activeChannel, demo.mode), mix: targetMix },
          ];
        }
      } else {
        const fresh = createDefaultEnvelope(activeChannel, demo.mode);
        fresh.mix = targetMix;
        singleEnvelopes[activeChannel] = fresh;
      }
    } else {
      const envs = getActiveEnvelopesForChannel(activeChannel);
      for (const e of envs) {
        if (demo.mix !== undefined) {
          e.mix = targetMix;
        } else if (e.mix <= 1e-6) {
          e.mix = 1;
        }
      }
    }

    // Apply per-knot continuities if supplied by demo/test harness
    if (demo.knotContinuities && demo.knotContinuities.length > 0) {
      const contList = demo.knotContinuities;
      if (scope === 'single') {
        const env = ensureSegmentManual(0);
        const meta = ENVELOPE_CHANNEL_META[activeChannel];
        const isFlatDefault = env.knots.every(
          (k) => Math.abs(k.v - meta.defaultVal) < 1e-4,
        );
        if (isFlatDefault || env.knots.length < contList.length) {
          env.knots = createExpressiveSingleKnots(
            activeChannel,
            Math.max(contList.length, 3),
          );
        }
        env.mix = targetMix;
        for (let i = 0; i < contList.length && i < env.knots.length; i++) {
          const c = contList[i];
          env.knots[i].continuity = c;
          env.knots[i].handleMode = c === 'C0' ? 'corner' : 'auto';
          env.knots[i].slope = undefined;
          env.knots[i].outSlope = undefined;
        }
      } else {
        let idx = 0;
        for (let s = 0; s < chainEnvelopes[activeChannel].length; s++) {
          const env = ensureSegmentManual(s);
          env.mix = targetMix;
          for (let k = 0; k < env.knots.length && idx < contList.length; k++) {
            const c = contList[idx++];
            env.knots[k].continuity = c;
            env.knots[k].handleMode = c === 'C0' ? 'corner' : 'auto';
            env.knots[k].slope = undefined;
            env.knots[k].outSlope = undefined;
          }
        }
      }
    }

    if (demo.spanModes && demo.spanModes.length > 0) {
      const env = ensureSegmentManual(0);
      for (let i = 0; i < demo.spanModes.length && i < env.knots.length; i++) {
        env.knots[i].spanMode = demo.spanModes[i];
      }
    }

    if (demo.selectedKnotIndex !== undefined) {
      const descs = getActiveDescriptors();
      const chain = solveChannelChain(activeChannel, descs);
      const handles = computeHandles(chain, getPlotBox());
      if (handles.length > 0) {
        const clampedIdx = clamp(Math.round(demo.selectedKnotIndex), 0, handles.length - 1);
        selectedKnot = {
          segIdx: handles[clampedIdx].segIdx,
          knotIdx: handles[clampedIdx].knotIdx,
        };
      }
    } else {
      selectedKnot = { segIdx: 0, knotIdx: 1 };
    }

    hoveredHandle = null;
    hoveredTangent = null;
    draggingHandle = null;
    draggingTangent = null;
    syncToolbarUi();
    opts.onChange('geometry');
  }

  function getSnapshot(): EnvelopeEditorSnapshot {
    const descs = getActiveDescriptors();
    const solvedChainsByChannel: Partial<
      Record<EnvelopeChannelId, SolvedEnvelopeChain>
    > = {};
    for (const ch of ENVELOPE_CHANNEL_ORDER) {
      const envs = getActiveEnvelopesForChannel(ch);
      if (ch === activeChannel || isChannelActiveForStroke(ch, envs)) {
        solvedChainsByChannel[ch] = solveChannelChain(ch, descs);
      }
    }
    const activeSolvedChain = solvedChainsByChannel[activeChannel]!;
    const activeEnvs = getActiveEnvelopesForChannel(activeChannel);
    const conts = junctionContinuitiesByChannel[activeChannel];

    const junctions: EnvelopeJunctionMetrologySummary[] =
      activeSolvedChain.junctions.map((j, idx) => ({
        label: `J${idx + 1}`,
        sMm: j.sMm,
        continuity: j.requestedContinuity,
        valueBefore: j.valueBefore,
        valueAfter: j.valueAfter,
        deltaValue: j.deltaValue,
        slopeBeforePerMm: j.slopeBeforePerMm,
        slopeAfterPerMm: j.slopeAfterPerMm,
        deltaSlopePerMm: j.deltaSlopePerMm,
        curvatureBeforePerMm2: j.curvatureBeforePerMm2,
        curvatureAfterPerMm2: j.curvatureAfterPerMm2,
        deltaCurvaturePerMm2: j.deltaCurvaturePerMm2,
      }));

    return {
      scope,
      activeChannel,
      onLineOverlay,
      mode: activeEnvs[0].mode,
      mix: activeEnvs[0].mix,
      junctionContinuities: [conts[0], conts[1]],
      segmentCount: descs.length,
      totalLengthMm: activeSolvedChain.totalLengthMm,
      activeSolvedChain,
      solvedChainsByChannel,
      junctions,
    };
  }

  syncToolbarUi();

  return {
    getScope: () => scope,
    getActiveChannel: () => activeChannel,
    isOnLineOverlayActive: () => onLineOverlay,
    getOverlayConfig: () =>
      onLineOverlay
        ? { channel: activeChannel, showJunctions: scope === 'chain' }
        : undefined,
    setSegmentDescriptors: (segments) => {
      segmentDescriptors = segments.map((s) => ({ ...s }));
    },
    buildStrokeEnvelopes,
    setDemo,
    renderGraph,
    onThemeChange: () => {
      renderGraph();
    },
    getSnapshot,
    getState: () => {
      const snap = getSnapshot();
      const handles = computeHandles(snap.activeSolvedChain, getPlotBox());
      const sel = resolveSelectedHandle(handles);
      return {
        scope: snap.scope,
        activeChannel: snap.activeChannel,
        onLineOverlay: snap.onLineOverlay,
        mode: snap.mode,
        mix: snap.mix,
        junctionContinuities: snap.junctionContinuities,
        segmentCount: snap.segmentCount,
        totalLengthMm: Number(snap.totalLengthMm.toFixed(2)),
        junctions: snap.junctions,
        selectedKnot: sel
          ? {
              globalIndex: sel.globalIndex,
              segIdx: sel.segIdx,
              knotIdx: sel.knotIdx,
              u: Number(sel.u.toFixed(4)),
              sMm: Number(sel.sMm.toFixed(2)),
              value: Number(sel.value.toFixed(3)),
              continuity: sel.continuity,
              spanMode: sel.spanMode,
              handleMode: sel.handleMode,
            }
          : null,
        knots: handles.map((h) => ({
          globalIndex: h.globalIndex,
          segIdx: h.segIdx,
          knotIdx: h.knotIdx,
          u: Number(h.u.toFixed(4)),
          sMm: Number(h.sMm.toFixed(2)),
          value: Number(h.value.toFixed(3)),
          continuity: h.continuity,
          spanMode: h.spanMode,
          handleMode: h.handleMode,
        })),
      };
    },
  };
}
