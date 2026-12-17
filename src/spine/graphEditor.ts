/**
 * Interactive SVG 1D Derivative Graph Editor for Spine Lab (Rule 3 Compliant).
 *
 * Allows direct manipulation of knots `(u, v)` along `[0, 1]`, per-knot continuity
 * (`step` ■ / `C0` ◆ / `C1` ● with draggable incoming & outgoing tangent handles / `C2` ◎),
 * outgoing span interpolation (`auto | linear | smooth | step`), double-click insertion,
 * and bidirectional hover synchronization (`hoverU` / `onHoverU`) without ever losing
 * pointer drag state across external `update()` calls.
 */

import type { EnvelopeKnot, KnotContinuity, SpanInterpMode } from '../core/envelopes';
import {
  compileSpineGraph,
  evalCompiledSpineGraph,
  type CompiledSpineGraph,
} from '../core/spineRules';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface DerivativeGraphEditorOptions {
  knots: EnvelopeKnot[];
  yMin: number;
  yMax: number;
  unit: string;
  title: string;
  subtitle?: string;
  hoverU?: number | null;
  onChange: (nextKnots: EnvelopeKnot[]) => void;
  onHoverU?: (u: number | null) => void;
}

export interface DerivativeGraphEditorHandle {
  update(patch: Partial<DerivativeGraphEditorOptions>): void;
  destroy(): void;
}

type DragState =
  | { kind: 'knot'; index: number; pointerId: number }
  | { kind: 'tangent'; index: number; side: 'in' | 'out'; pointerId: number };

const VB_W = 316;
const VB_H = 186;
const PLOT_LEFT = 46;
const PLOT_RIGHT = 14;
const PLOT_TOP = 16;
const PLOT_BOTTOM = 26;
const PLOT_W = VB_W - PLOT_LEFT - PLOT_RIGHT;
const PLOT_H = VB_H - PLOT_TOP - PLOT_BOTTOM;
const TANGENT_ARM_PX = 34;

const CONT_OPTIONS: ReadonlyArray<{ id: KnotContinuity; label: string; title: string }> = [
  { id: 'step', label: '■ Step', title: 'Salto a gradino (discontinuo)' },
  { id: 'C0', label: '◆ C0', title: 'Spigolo continuo nel valore (C0)' },
  { id: 'C1', label: '● C1', title: 'Tangente continua con maniglie trascinabili (C1)' },
  { id: 'C2', label: '◎ C2', title: 'Spline naturale liscia in curvatura (C2)' },
];

const SPAN_OPTIONS: ReadonlyArray<{ id: SpanInterpMode; label: string; title: string }> = [
  { id: 'auto', label: 'Auto', title: 'Interpolazione automatica dal tipo dei nodi' },
  { id: 'linear', label: 'Lineare', title: 'Tratto rettilineo fino al nodo successivo' },
  { id: 'smooth', label: 'Liscio', title: 'Tratto cubico morbido fino al nodo successivo' },
  { id: 'step', label: 'Gradino', title: 'Valore costante con salto al nodo successivo' },
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function resolveCont(k: EnvelopeKnot): KnotContinuity {
  if (
    k.continuity === 'step' ||
    k.continuity === 'C0' ||
    k.continuity === 'C1' ||
    k.continuity === 'C2'
  ) {
    return k.continuity;
  }
  if (k.handleMode === 'corner') return 'C0';
  if (k.handleMode === 'manual') return 'C1';
  return 'C2';
}

function resolveSpan(k: EnvelopeKnot): SpanInterpMode {
  if (k.spanMode === 'linear' || k.spanMode === 'smooth' || k.spanMode === 'step') {
    return k.spanMode;
  }
  return 'auto';
}

function cloneKnots(knots: EnvelopeKnot[]): EnvelopeKnot[] {
  const cleaned = knots
    .filter((k) => Number.isFinite(k.u) && Number.isFinite(k.v))
    .map((k) => ({
      ...k,
      u: clamp(k.u, 0, 1),
      continuity: resolveCont(k),
      spanMode: resolveSpan(k),
    }))
    .sort((a, b) => a.u - b.u);

  if (cleaned.length >= 2) {
    cleaned[0].u = 0;
    cleaned[cleaned.length - 1].u = 1;
    return cleaned;
  }
  if (cleaned.length === 1) {
    return [
      { ...cleaned[0], u: 0 },
      { ...cleaned[0], u: 1 },
    ];
  }
  return [
    { u: 0, v: 0, continuity: 'C2', spanMode: 'auto' },
    { u: 1, v: 0, continuity: 'C2', spanMode: 'auto' },
  ];
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  text?: string,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

function formatVal(v: number, span: number): string {
  const absSpan = Math.abs(span);
  const decimals = absSpan <= 4 ? 2 : absSpan <= 40 ? 1 : 0;
  const rounded = Math.abs(v) < 1e-6 ? 0 : v;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(decimals)}`;
}

function formatTick(v: number, span: number): string {
  const absSpan = Math.abs(span);
  const decimals = absSpan <= 4 ? 1 : 0;
  const rounded = Math.abs(v) < 1e-6 ? 0 : v;
  return rounded.toFixed(decimals);
}

function roundForSpan(v: number, span: number): number {
  const absSpan = Math.abs(span);
  const factor = absSpan <= 4 ? 100 : absSpan <= 40 ? 10 : 2;
  return Math.round(v * factor) / factor;
}

export function mountDerivativeGraphEditor(
  container: HTMLElement,
  initialOpts: DerivativeGraphEditorOptions,
): DerivativeGraphEditorHandle {
  const state: {
    knots: EnvelopeKnot[];
    yMin: number;
    yMax: number;
    unit: string;
    title: string;
    subtitle: string;
    hoverU: number | null;
    localHoverU: number | null;
    selectedIndex: number;
    onChange: (nextKnots: EnvelopeKnot[]) => void;
    onHoverU?: (u: number | null) => void;
  } = {
    knots: cloneKnots(initialOpts.knots),
    yMin: initialOpts.yMin,
    yMax: initialOpts.yMax > initialOpts.yMin ? initialOpts.yMax : initialOpts.yMin + 1,
    unit: initialOpts.unit,
    title: initialOpts.title,
    subtitle: initialOpts.subtitle ?? '',
    hoverU: initialOpts.hoverU ?? null,
    localHoverU: null,
    selectedIndex: 0,
    onChange: initialOpts.onChange,
    onHoverU: initialOpts.onHoverU,
  };

  let drag: DragState | null = null;
  let compiled: CompiledSpineGraph = compileSpineGraph(state.knots);

  // --- Build persistent DOM shell (SVG element never replaced, preserving pointer capture!) ---
  const root = document.createElement('div');
  root.className = 'spine-graph-editor';

  const head = document.createElement('div');
  head.className = 'spine-graph-head';

  const titlesWrap = document.createElement('div');
  titlesWrap.className = 'spine-graph-titles';

  const titleEl = document.createElement('div');
  titleEl.className = 'spine-graph-title';
  const subtitleEl = document.createElement('div');
  subtitleEl.className = 'spine-graph-subtitle';
  titlesWrap.append(titleEl, subtitleEl);

  const liveReadoutEl = document.createElement('div');
  liveReadoutEl.className = 'spine-graph-readout';

  head.append(titlesWrap, liveReadoutEl);

  // Persistent SVG + ordered layers
  const svg = svgEl('svg', {
    class: 'spine-graph-svg',
    viewBox: `0 0 ${VB_W} ${VB_H}`,
    role: 'img',
    'aria-label': initialOpts.title,
  });

  const clipId = `spine-ge-clip-${Math.random().toString(36).slice(2, 9)}`;
  const defs = svgEl('defs');
  const clipPath = svgEl('clipPath', { id: clipId });
  clipPath.append(
    svgEl('rect', {
      x: PLOT_LEFT - 2,
      y: PLOT_TOP - 8,
      width: PLOT_W + 4,
      height: PLOT_H + 16,
    }),
  );
  defs.append(clipPath);

  const gridLayer = svgEl('g', { class: 'spine-ge-grid' });
  const curveLayer = svgEl('g', { class: 'spine-ge-curve', 'clip-path': `url(#${clipId})` });
  const hoverLayer = svgEl('g', { class: 'spine-ge-hover', 'pointer-events': 'none' });
  const tangentLayer = svgEl('g', { class: 'spine-ge-tangents' });
  const knotLayer = svgEl('g', { class: 'spine-ge-knots' });

  svg.append(defs, gridLayer, curveLayer, hoverLayer, tangentLayer, knotLayer);

  // Compact toolbar under SVG
  const toolbar = document.createElement('div');
  toolbar.className = 'spine-graph-toolbar';

  // Row 1: Continuity buttons
  const contRow = document.createElement('div');
  contRow.className = 'spine-graph-row';
  const contLabel = document.createElement('span');
  contLabel.className = 'spine-graph-label';
  contLabel.textContent = 'Nodo';
  const contGroup = document.createElement('div');
  contGroup.className = 'spine-seg-group';
  const contBtns = new Map<KnotContinuity, HTMLButtonElement>();
  for (const item of CONT_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine-seg-btn';
    btn.textContent = item.label;
    btn.title = item.title;
    btn.dataset.knotCont = item.id;
    btn.addEventListener('click', () => {
      applyContinuity(item.id);
    });
    contBtns.set(item.id, btn);
    contGroup.append(btn);
  }
  contRow.append(contLabel, contGroup);

  // Row 2: Outgoing span interpolation buttons
  const spanRow = document.createElement('div');
  spanRow.className = 'spine-graph-row';
  const spanLabel = document.createElement('span');
  spanLabel.className = 'spine-graph-label';
  spanLabel.textContent = 'Tratto';
  const spanGroup = document.createElement('div');
  spanGroup.className = 'spine-seg-group';
  const spanBtns = new Map<SpanInterpMode, HTMLButtonElement>();
  for (const item of SPAN_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine-seg-btn';
    btn.textContent = item.label;
    btn.title = item.title;
    btn.dataset.spanMode = item.id;
    btn.addEventListener('click', () => {
      applySpanMode(item.id);
    });
    spanBtns.set(item.id, btn);
    spanGroup.append(btn);
  }
  spanRow.append(spanLabel, spanGroup);

  // Row 3: Numeric readout + Add / Delete buttons
  const metaRow = document.createElement('div');
  metaRow.className = 'spine-graph-row';

  const metricsEl = document.createElement('div');
  metricsEl.className = 'spine-graph-metrics';

  const actionsEl = document.createElement('div');
  actionsEl.className = 'spine-graph-actions';

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'spine-btn spine-btn-sm';
  addBtn.textContent = '+ Nodo';
  addBtn.title = 'Aggiungi un nodo intermedio';
  addBtn.addEventListener('click', handleAddKnotButton);

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'spine-btn spine-btn-sm spine-btn-danger';
  delBtn.textContent = 'Elimina nodo';
  delBtn.title = 'Elimina il nodo selezionato (disabilitato agli estremi)';
  delBtn.addEventListener('click', handleDeleteKnotButton);

  actionsEl.append(addBtn, delBtn);
  metaRow.append(metricsEl, actionsEl);

  const hintEl = document.createElement('p');
  hintEl.className = 'spine-graph-hint';
  hintEl.textContent = 'Doppio clic nel grafico per aggiungere un nodo · Trascina nodi e maniglie C1.';

  toolbar.append(contRow, spanRow, metaRow);
  root.append(head, svg, toolbar, hintEl);
  container.replaceChildren(root);

  // --- Coordinate helpers ---
  function ySpan(): number {
    return Math.max(1e-6, state.yMax - state.yMin);
  }

  function uToX(u: number): number {
    return PLOT_LEFT + clamp(u, 0, 1) * PLOT_W;
  }

  function vToY(v: number): number {
    return PLOT_TOP + PLOT_H - ((v - state.yMin) / ySpan()) * PLOT_H;
  }

  function xToU(x: number): number {
    return clamp((x - PLOT_LEFT) / PLOT_W, 0, 1);
  }

  function yToV(y: number): number {
    return clamp(state.yMin + ((PLOT_TOP + PLOT_H - y) / PLOT_H) * ySpan(), state.yMin, state.yMax);
  }

  function clientToSvg(ev: { clientX: number; clientY: number }): { x: number; y: number } {
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
      return { x: pt.x, y: pt.y };
    }
    const rect = svg.getBoundingClientRect();
    const rx = rect.width > 0 ? (ev.clientX - rect.left) / rect.width : 0;
    const ry = rect.height > 0 ? (ev.clientY - rect.top) / rect.height : 0;
    return { x: rx * VB_W, y: ry * VB_H };
  }

  function effectiveHoverU(): number | null {
    return state.localHoverU !== null ? state.localHoverU : state.hoverU;
  }

  function emitChange(nextKnots: EnvelopeKnot[]): void {
    state.knots = cloneKnots(nextKnots);
    state.selectedIndex = clamp(state.selectedIndex, 0, state.knots.length - 1);
    compiled = compileSpineGraph(state.knots);
    renderAll();
    state.onChange(state.knots.map((k) => ({ ...k })));
  }

  function applyContinuity(nextCont: KnotContinuity): void {
    const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
    const next = state.knots.map((k, i) => {
      if (i !== idx) return { ...k };
      if (nextCont === 'C0') {
        return {
          ...k,
          continuity: 'C0' as KnotContinuity,
          handleMode: 'corner' as const,
          slope: undefined,
          outSlope: undefined,
        };
      }
      if (nextCont === 'step' || nextCont === 'C2') {
        return {
          ...k,
          continuity: nextCont,
          handleMode: 'auto' as const,
          slope: undefined,
          outSlope: undefined,
        };
      }
      // C1: preserve existing slope or seed from current compiled slope
      const curSlope = getKnotSlope(idx);
      return {
        ...k,
        continuity: 'C1' as KnotContinuity,
        handleMode: k.handleMode === 'manual' ? ('manual' as const) : ('auto' as const),
        slope: k.handleMode === 'manual' ? (k.slope ?? curSlope) : undefined,
        outSlope: k.handleMode === 'manual' ? (k.outSlope ?? curSlope) : undefined,
      };
    });
    emitChange(next);
  }

  function applySpanMode(nextSpan: SpanInterpMode): void {
    const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
    if (idx >= state.knots.length - 1) return;
    const next = state.knots.map((k, i) => (i === idx ? { ...k, spanMode: nextSpan } : { ...k }));
    emitChange(next);
  }

  function handleAddKnotButton(): void {
    const ks = state.knots;
    if (ks.length >= 24) return;
    // Insert midpoint after selected knot (or in the widest span if last knot is selected)
    let spanIdx = state.selectedIndex;
    if (spanIdx >= ks.length - 1) {
      let bestSpan = 0;
      let bestGap = -1;
      for (let i = 0; i < ks.length - 1; i++) {
        const gap = ks[i + 1].u - ks[i].u;
        if (gap > bestGap) {
          bestGap = gap;
          bestSpan = i;
        }
      }
      spanIdx = bestSpan;
    }
    const a = ks[spanIdx];
    const b = ks[spanIdx + 1];
    if (!a || !b || b.u - a.u < 0.04) return;
    const uMid = Math.round(((a.u + b.u) * 0.5) * 1000) / 1000;
    const vMid = clamp(
      roundForSpan(evalCompiledSpineGraph(compiled, uMid).value, ySpan()),
      state.yMin,
      state.yMax,
    );
    const nextKnot: EnvelopeKnot = {
      u: uMid,
      v: vMid,
      continuity: 'C1',
      spanMode: 'auto',
      handleMode: 'auto',
    };
    const next = [...ks, nextKnot].sort((p, q) => p.u - q.u);
    state.selectedIndex = next.findIndex((k) => Math.abs(k.u - uMid) < 1e-6);
    emitChange(next);
  }

  function handleDeleteKnotButton(): void {
    const idx = state.selectedIndex;
    if (idx <= 0 || idx >= state.knots.length - 1 || state.knots.length <= 2) return;
    const next = state.knots.filter((_, i) => i !== idx);
    state.selectedIndex = clamp(idx - 1, 0, next.length - 1);
    emitChange(next);
  }

  function getKnotSlope(index: number): number {
    const k = state.knots[index];
    if (!k) return 0;
    if (typeof k.outSlope === 'number' && Number.isFinite(k.outSlope)) return k.outSlope;
    if (typeof k.slope === 'number' && Number.isFinite(k.slope)) return k.slope;
    const spOut = compiled.spanSlopes[index];
    const spIn = compiled.spanSlopes[index - 1];
    if (spOut && !spOut.isStep && spIn && !spIn.isStep) {
      return 0.5 * (spOut.m0 + spIn.m1);
    }
    if (spOut && !spOut.isStep) return spOut.m0;
    if (spIn && !spIn.isStep) return spIn.m1;
    return 0;
  }

  // --- Render layers ---
  function renderHeader(): void {
    titleEl.textContent = state.title;
    subtitleEl.textContent = state.subtitle;
    subtitleEl.hidden = state.subtitle.length === 0;
    svg.setAttribute('aria-label', state.title);
    renderLiveReadout();
  }

  function renderLiveReadout(): void {
    const hu = effectiveHoverU();
    const unitSuffix = state.unit ? ` ${state.unit}` : '';
    if (hu !== null) {
      const ev = evalCompiledSpineGraph(compiled, hu);
      liveReadoutEl.textContent = `u ${Math.round(hu * 100)}% · ${formatVal(ev.value, ySpan())}${unitSuffix}`;
      return;
    }
    const sel = state.knots[clamp(state.selectedIndex, 0, state.knots.length - 1)];
    if (sel) {
      liveReadoutEl.textContent = `u ${Math.round(sel.u * 100)}% · ${formatVal(sel.v, ySpan())}${unitSuffix}`;
    } else {
      liveReadoutEl.textContent = '';
    }
  }

  function renderGrid(): void {
    const nodes: SVGElement[] = [];
    const span = ySpan();

    // Crisp white plot frame
    nodes.push(
      svgEl('rect', {
        x: PLOT_LEFT,
        y: PLOT_TOP,
        width: PLOT_W,
        height: PLOT_H,
        fill: '#FFFFFF',
        stroke: '#ECECE8',
        'stroke-width': 1,
      }),
    );

    // Horizontal grid ticks: yMin, mid/0, yMax
    const hasZero = state.yMin < 0 && state.yMax > 0;
    const yTicks = hasZero
      ? [state.yMin, state.yMin * 0.5, 0, state.yMax * 0.5, state.yMax]
      : [state.yMin, state.yMin + span * 0.5, state.yMax];

    for (const val of yTicks) {
      const y = vToY(val);
      const isZero = Math.abs(val) < 1e-6;
      nodes.push(
        svgEl('line', {
          x1: PLOT_LEFT,
          y1: y.toFixed(2),
          x2: PLOT_LEFT + PLOT_W,
          y2: y.toFixed(2),
          stroke: isZero ? '#8A8D96' : '#EFEFEB',
          'stroke-width': isZero ? 1.2 : 1,
          ...(isZero ? { 'stroke-dasharray': '4 3' } : {}),
        }),
      );
      if (isZero || val === state.yMin || val === state.yMax) {
        nodes.push(
          svgEl(
            'text',
            {
              x: PLOT_LEFT - 6,
              y: (y + 4).toFixed(2),
              'text-anchor': 'end',
              'font-size': 12,
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: isZero ? '#111214' : '#52555E',
            },
            isZero ? '0' : formatTick(val, span),
          ),
        );
      }
    }

    // Vertical grid lines (0%, 25%, 50%, 75%, 100%)
    for (const uTick of [0, 0.25, 0.5, 0.75, 1]) {
      const x = uToX(uTick);
      nodes.push(
        svgEl('line', {
          x1: x.toFixed(2),
          y1: PLOT_TOP,
          x2: x.toFixed(2),
          y2: PLOT_TOP + PLOT_H,
          stroke: '#F0F0EC',
          'stroke-width': 1,
        }),
      );
      if (uTick === 0 || uTick === 0.5 || uTick === 1) {
        const anchor = uTick === 0 ? 'start' : uTick === 1 ? 'end' : 'middle';
        nodes.push(
          svgEl(
            'text',
            {
              x: x.toFixed(2),
              y: VB_H - 7,
              'text-anchor': anchor,
              'font-size': 12,
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fill: '#52555E',
            },
            `${Math.round(uTick * 100)}%`,
          ),
        );
      }
    }

    gridLayer.replaceChildren(...nodes);
  }

  function renderCurve(): void {
    const ks = compiled.knots;
    if (ks.length < 2) {
      curveLayer.replaceChildren();
      return;
    }

    const zeroVal = clamp(0, state.yMin, state.yMax);
    const yBase = vToY(zeroVal);

    const strokePaths: string[] = [];
    const jumpLines: Array<{ x: number; y1: number; y2: number }> = [];
    const areaPoints: Array<{ x: number; y: number }> = [];

    for (let i = 0; i < ks.length - 1; i++) {
      const k0 = ks[i];
      const k1 = ks[i + 1];
      const sp = compiled.spanSlopes[i];
      const x0 = uToX(k0.u);
      const y0 = vToY(k0.v);
      const x1 = uToX(k1.u);
      const y1 = vToY(k1.v);

      if (sp.isStep) {
        strokePaths.push(`M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y0.toFixed(2)}`);
        if (Math.abs(y1 - y0) > 0.5) {
          jumpLines.push({ x: x1, y1: y0, y2: y1 });
        }
        areaPoints.push({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 });
        continue;
      }

      if (sp.isLinear) {
        strokePaths.push(`M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`);
        areaPoints.push({ x: x0, y: y0 }, { x: x1, y: y1 });
        continue;
      }

      const steps = Math.max(14, Math.min(44, Math.ceil((k1.u - k0.u) * 72)));
      let segD = '';
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const u = s === 0 ? k0.u : s === steps ? k1.u : k0.u + (k1.u - k0.u) * frac;
        const v = s === 0 ? k0.v : s === steps ? k1.v : evalCompiledSpineGraph(compiled, u).value;
        const px = uToX(u);
        const py = clamp(vToY(v), PLOT_TOP - 8, PLOT_TOP + PLOT_H + 8);
        segD += `${s === 0 ? 'M' : 'L'}${px.toFixed(2)} ${py.toFixed(2)}`;
        areaPoints.push({ x: px, y: py });
      }
      strokePaths.push(segD);
    }

    const nodes: SVGElement[] = [];

    // Subtle translucent area fill to baseline
    if (areaPoints.length >= 2) {
      const firstPt = areaPoints[0];
      const lastPt = areaPoints[areaPoints.length - 1];
      let areaD = `M${firstPt.x.toFixed(2)} ${yBase.toFixed(2)}`;
      for (const pt of areaPoints) {
        areaD += `L${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`;
      }
      areaD += `L${lastPt.x.toFixed(2)} ${yBase.toFixed(2)}Z`;
      nodes.push(
        svgEl('path', {
          d: areaD,
          fill: 'rgba(17, 18, 20, 0.055)',
          stroke: 'none',
        }),
      );
    }

    // Dashed vertical risers at step jumps
    for (const j of jumpLines) {
      nodes.push(
        svgEl('line', {
          x1: j.x.toFixed(2),
          y1: j.y1.toFixed(2),
          x2: j.x.toFixed(2),
          y2: j.y2.toFixed(2),
          stroke: '#52555E',
          'stroke-width': 1.4,
          'stroke-dasharray': '3 2.5',
        }),
      );
    }

    // Main pure black curve
    nodes.push(
      svgEl('path', {
        d: strokePaths.join(' '),
        fill: 'none',
        stroke: '#111214',
        'stroke-width': 2.1,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );

    curveLayer.replaceChildren(...nodes);
  }

  function renderHover(): void {
    const hu = effectiveHoverU();
    renderLiveReadout();
    if (hu === null) {
      hoverLayer.replaceChildren();
      return;
    }
    const ev = evalCompiledSpineGraph(compiled, hu);
    const x = uToX(hu);
    const y = clamp(vToY(ev.value), PLOT_TOP, PLOT_TOP + PLOT_H);
    hoverLayer.replaceChildren(
      svgEl('line', {
        x1: x.toFixed(2),
        y1: PLOT_TOP,
        x2: x.toFixed(2),
        y2: PLOT_TOP + PLOT_H,
        stroke: '#1D4ED8',
        'stroke-width': 1.2,
        'stroke-dasharray': '3 2.5',
        opacity: 0.75,
      }),
      svgEl('circle', {
        cx: x.toFixed(2),
        cy: y.toFixed(2),
        r: 4,
        fill: '#1D4ED8',
        stroke: '#FFFFFF',
        'stroke-width': 1.5,
      }),
    );
  }

  function renderTangents(): void {
    const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
    const k = state.knots[idx];
    if (!k || resolveCont(k) !== 'C1') {
      tangentLayer.replaceChildren();
      return;
    }

    const slope = getKnotSlope(idx);
    const kx = uToX(k.u);
    const ky = vToY(k.v);
    const dxUnit = PLOT_W;
    const dyUnit = -(slope * (PLOT_H / ySpan()));
    const len = Math.hypot(dxUnit, dyUnit) || 1;
    const ux = (dxUnit / len) * TANGENT_ARM_PX;
    const uy = (dyUnit / len) * TANGENT_ARM_PX;

    const isManual =
      k.handleMode === 'manual' ||
      typeof k.slope === 'number' ||
      typeof k.outSlope === 'number';

    const nodes: SVGElement[] = [];

    const drawArm = (side: 'in' | 'out', dir: number) => {
      const tx = clamp(kx + ux * dir, PLOT_LEFT + 3, PLOT_LEFT + PLOT_W - 3);
      const ty = clamp(ky + uy * dir, PLOT_TOP + 3, PLOT_TOP + PLOT_H - 3);
      const isDraggingThis =
        drag !== null && drag.kind === 'tangent' && drag.index === idx && drag.side === side;

      const g = svgEl('g', {
        class: 'spine-graph-tangent',
        'data-tangent-side': side,
        'data-knot-index': idx,
      });
      g.append(
        svgEl('line', {
          x1: kx.toFixed(2),
          y1: ky.toFixed(2),
          x2: tx.toFixed(2),
          y2: ty.toFixed(2),
          stroke: '#1D4ED8',
          'stroke-width': isManual || isDraggingThis ? 1.8 : 1.4,
          ...(isManual || isDraggingThis ? {} : { 'stroke-dasharray': '3.5 2.5' }),
        }),
        svgEl('circle', {
          cx: tx.toFixed(2),
          cy: ty.toFixed(2),
          r: 12,
          fill: 'transparent',
        }),
        svgEl('circle', {
          cx: tx.toFixed(2),
          cy: ty.toFixed(2),
          r: isDraggingThis ? 5.2 : 4.2,
          fill: isManual || isDraggingThis ? '#1D4ED8' : '#FFFFFF',
          stroke: '#1D4ED8',
          'stroke-width': 1.8,
        }),
      );
      nodes.push(g);
    };

    const prevKnot = state.knots[idx - 1];
    const hasInSpan = idx > 0 && (!prevKnot || resolveSpan(prevKnot) !== 'step');
    const hasOutSpan = idx < state.knots.length - 1 && resolveSpan(k) !== 'step';

    if (hasInSpan) drawArm('in', -1);
    if (hasOutSpan) drawArm('out', 1);

    tangentLayer.replaceChildren(...nodes);
  }

  function renderKnots(): void {
    const nodes: SVGElement[] = [];
    const span = ySpan();
    const unitSuffix = state.unit ? ` ${state.unit}` : '';

    state.knots.forEach((k, i) => {
      const cont = resolveCont(k);
      const cx = uToX(k.u);
      const cy = vToY(k.v);
      const isSel = i === state.selectedIndex;
      const strokeColor = isSel ? '#1D4ED8' : '#111214';

      const g = svgEl('g', {
        class: `spine-graph-knot${isSel ? ' is-selected' : ''}`,
        transform: `translate(${cx.toFixed(2)} ${cy.toFixed(2)})`,
        'data-knot-index': i,
      });

      // Invisible generous hit area for effortless drag
      g.append(svgEl('circle', { r: 13, fill: 'transparent' }));

      if (isSel) {
        g.append(
          svgEl('circle', {
            r: 9.5,
            fill: 'rgba(29, 78, 216, 0.12)',
            stroke: 'none',
          }),
        );
      }

      if (cont === 'step') {
        // ■ Solid square
        g.append(
          svgEl('rect', {
            x: -4.8,
            y: -4.8,
            width: 9.6,
            height: 9.6,
            rx: 1,
            fill: strokeColor,
            stroke: '#FFFFFF',
            'stroke-width': 1.6,
          }),
        );
      } else if (cont === 'C0') {
        // ◆ Diamond
        g.append(
          svgEl('polygon', {
            points: '0,-6.5 6.5,0 0,6.5 -6.5,0',
            fill: strokeColor,
            stroke: '#FFFFFF',
            'stroke-width': 1.6,
          }),
        );
      } else if (cont === 'C1') {
        // ● Solid circle
        g.append(
          svgEl('circle', {
            r: 5.2,
            fill: strokeColor,
            stroke: '#FFFFFF',
            'stroke-width': 1.6,
          }),
        );
      } else {
        // ◎ Double-ring circle
        g.append(
          svgEl('circle', {
            r: 6.6,
            fill: '#FFFFFF',
            stroke: strokeColor,
            'stroke-width': 1.8,
          }),
          svgEl('circle', {
            r: 2.9,
            fill: strokeColor,
          }),
        );
      }

      g.append(
        svgEl(
          'title',
          {},
          `Nodo ${i + 1} (${cont}) · u=${Math.round(k.u * 100)}% · ${formatVal(k.v, span)}${unitSuffix}`,
        ),
      );
      nodes.push(g);
    });

    knotLayer.replaceChildren(...nodes);
  }

  function renderToolbar(): void {
    const idx = clamp(state.selectedIndex, 0, state.knots.length - 1);
    const k = state.knots[idx];
    if (!k) return;

    const cont = resolveCont(k);
    const spanMode = resolveSpan(k);
    const isEndpoint = idx === 0 || idx === state.knots.length - 1;
    const isLast = idx === state.knots.length - 1;

    for (const [id, btn] of contBtns) {
      const active = id === cont;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    for (const [id, btn] of spanBtns) {
      const active = !isLast && id === spanMode;
      btn.disabled = isLast;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const unitSuffix = state.unit ? ` ${state.unit}` : '';
    metricsEl.textContent = `u ${Math.round(k.u * 100)}% · ${formatVal(k.v, ySpan())}${unitSuffix}`;
    delBtn.disabled = isEndpoint || state.knots.length <= 2;
    addBtn.disabled = state.knots.length >= 24;
  }

  function renderAll(): void {
    renderHeader();
    renderGrid();
    renderCurve();
    renderHover();
    renderTangents();
    renderKnots();
    renderToolbar();
  }

  // --- Pointer Events on persistent <svg> ---
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    const target = ev.target as Element | null;
    if (!target) return;

    // 1. Check tangent handle hit first
    const tangentEl = target.closest('[data-tangent-side]');
    if (tangentEl && svg.contains(tangentEl)) {
      const idx = Number(tangentEl.getAttribute('data-knot-index'));
      const side = tangentEl.getAttribute('data-tangent-side') === 'in' ? 'in' : 'out';
      if (Number.isInteger(idx) && state.knots[idx]) {
        ev.preventDefault();
        ev.stopPropagation();
        state.selectedIndex = idx;
        drag = { kind: 'tangent', index: idx, side, pointerId: ev.pointerId };
        svg.setPointerCapture(ev.pointerId);
        renderTangents();
        renderKnots();
        renderToolbar();
        return;
      }
    }

    // 2. Check knot hit
    const knotEl = target.closest('[data-knot-index]');
    if (knotEl && svg.contains(knotEl)) {
      const idx = Number(knotEl.getAttribute('data-knot-index'));
      if (Number.isInteger(idx) && state.knots[idx]) {
        ev.preventDefault();
        ev.stopPropagation();
        state.selectedIndex = idx;
        drag = { kind: 'knot', index: idx, pointerId: ev.pointerId };
        svg.setPointerCapture(ev.pointerId);
        renderTangents();
        renderKnots();
        renderToolbar();
      }
    }
  };

  const onPointerMove = (ev: PointerEvent) => {
    const pt = clientToSvg(ev);

    if (drag && ev.pointerId === drag.pointerId) {
      ev.preventDefault();
      if (drag.kind === 'knot') {
        const idx = drag.index;
        const ks = state.knots;
        if (!ks[idx]) return;
        const isFirst = idx === 0;
        const isLast = idx === ks.length - 1;
        let nextU = ks[idx].u;
        if (isFirst) {
          nextU = 0;
        } else if (isLast) {
          nextU = 1;
        } else {
          const minU = (ks[idx - 1]?.u ?? 0) + 0.02;
          const maxU = (ks[idx + 1]?.u ?? 1) - 0.02;
          nextU = Math.round(clamp(xToU(pt.x), minU, maxU) * 1000) / 1000;
        }
        const nextV = clamp(roundForSpan(yToV(pt.y), ySpan()), state.yMin, state.yMax);
        const next = ks.map((k, i) => (i === idx ? { ...k, u: nextU, v: nextV } : { ...k }));
        state.localHoverU = nextU;
        emitChange(next);
        state.onHoverU?.(nextU);
        return;
      }

      if (drag.kind === 'tangent') {
        const idx = drag.index;
        const k = state.knots[idx];
        if (!k) return;
        const kx = uToX(k.u);
        const ky = vToY(k.v);
        const rawDu = (pt.x - kx) / PLOT_W;
        const du = drag.side === 'out' ? Math.max(0.025, rawDu) : Math.min(-0.025, rawDu);
        const dv = -((pt.y - ky) / PLOT_H) * ySpan();
        const maxSlope = ySpan() * 14;
        const nextSlope = Math.round(clamp(dv / du, -maxSlope, maxSlope) * 100) / 100;

        const next = state.knots.map((item, i) => {
          if (i === idx) {
            const nextSpan =
              drag?.kind === 'tangent' &&
              drag.side === 'out' &&
              (resolveSpan(item) === 'linear' || resolveSpan(item) === 'step')
                ? ('auto' as SpanInterpMode)
                : resolveSpan(item);
            return {
              ...item,
              continuity: 'C1' as KnotContinuity,
              handleMode: 'manual' as const,
              slope: nextSlope,
              outSlope: nextSlope,
              spanMode: nextSpan,
            };
          }
          if (
            drag?.kind === 'tangent' &&
            drag.side === 'in' &&
            i === idx - 1 &&
            (resolveSpan(item) === 'linear' || resolveSpan(item) === 'step')
          ) {
            return { ...item, spanMode: 'auto' as SpanInterpMode };
          }
          return { ...item };
        });
        emitChange(next);
        return;
      }
    }

    // Hover tracking inside plot rectangle
    const insidePlot =
      pt.x >= PLOT_LEFT - 4 &&
      pt.x <= PLOT_LEFT + PLOT_W + 4 &&
      pt.y >= PLOT_TOP - 4 &&
      pt.y <= PLOT_TOP + PLOT_H + 4;
    const nextHover = insidePlot ? xToU(pt.x) : null;
    if (nextHover !== state.localHoverU) {
      state.localHoverU = nextHover;
      renderHover();
      state.onHoverU?.(nextHover);
    }
  };

  const endDrag = (ev: PointerEvent) => {
    if (!drag || ev.pointerId !== drag.pointerId) return;
    if (svg.hasPointerCapture(ev.pointerId)) {
      svg.releasePointerCapture(ev.pointerId);
    }
    drag = null;
    renderTangents();
    renderKnots();
  };

  const onPointerLeave = () => {
    if (drag) return;
    if (state.localHoverU !== null) {
      state.localHoverU = null;
      renderHover();
      state.onHoverU?.(null);
    }
  };

  const onDblClick = (ev: MouseEvent) => {
    const target = ev.target as Element | null;
    // Only insert when double-clicking on empty plot area (not on an existing knot or tangent handle)
    if (target?.closest('[data-knot-index]') || target?.closest('[data-tangent-side]')) {
      return;
    }
    if (state.knots.length >= 24) return;
    const pt = clientToSvg(ev);
    if (
      pt.x < PLOT_LEFT ||
      pt.x > PLOT_LEFT + PLOT_W ||
      pt.y < PLOT_TOP ||
      pt.y > PLOT_TOP + PLOT_H
    ) {
      return;
    }
    const u = Math.round(clamp(xToU(pt.x), 0.03, 0.97) * 1000) / 1000;
    if (state.knots.some((k) => Math.abs(k.u - u) < 0.018)) return;
    const v = clamp(roundForSpan(yToV(pt.y), ySpan()), state.yMin, state.yMax);

    const next = [
      ...state.knots,
      {
        u,
        v,
        continuity: 'C1' as KnotContinuity,
        spanMode: 'auto' as SpanInterpMode,
        handleMode: 'auto' as const,
      },
    ].sort((a, b) => a.u - b.u);
    state.selectedIndex = next.findIndex((k) => Math.abs(k.u - u) < 1e-6);
    emitChange(next);
  };

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('pointerleave', onPointerLeave);
  svg.addEventListener('dblclick', onDblClick);

  renderAll();

  return {
    update(patch: Partial<DerivativeGraphEditorOptions>): void {
      const onlyHoverChanged =
        patch.hoverU !== undefined &&
        patch.knots === undefined &&
        patch.yMin === undefined &&
        patch.yMax === undefined &&
        patch.unit === undefined &&
        patch.title === undefined &&
        patch.subtitle === undefined;

      if (patch.onChange !== undefined) state.onChange = patch.onChange;
      if (patch.onHoverU !== undefined) state.onHoverU = patch.onHoverU;
      if (patch.hoverU !== undefined) state.hoverU = patch.hoverU;

      if (onlyHoverChanged) {
        renderHover();
        return;
      }

      if (patch.yMin !== undefined) state.yMin = patch.yMin;
      if (patch.yMax !== undefined) {
        state.yMax = patch.yMax > state.yMin ? patch.yMax : state.yMin + 1;
      }
      if (patch.unit !== undefined) state.unit = patch.unit;
      if (patch.title !== undefined) state.title = patch.title;
      if (patch.subtitle !== undefined) state.subtitle = patch.subtitle;
      if (patch.knots !== undefined) {
        state.knots = cloneKnots(patch.knots);
        state.selectedIndex = clamp(state.selectedIndex, 0, state.knots.length - 1);
        if (drag && drag.index >= state.knots.length) {
          drag = null;
        }
        compiled = compileSpineGraph(state.knots);
      }

      renderAll();
    },

    destroy(): void {
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('pointermove', onPointerMove);
      svg.removeEventListener('pointerup', endDrag);
      svg.removeEventListener('pointercancel', endDrag);
      svg.removeEventListener('pointerleave', onPointerLeave);
      svg.removeEventListener('dblclick', onDblClick);
      container.replaceChildren();
    },
  };
}
