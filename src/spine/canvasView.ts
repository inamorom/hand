/**
 * Interactive Pure-White Atelier Spine Viewport, Direct-on-Sign Handles,
 * Interactive Chain Junction Popover, Differential Overlays, Optional 3-Strip
 * Telemetry, and Thumbnail Renderer.
 *
 * Coordinate contract (from `src/core/types.ts`):
 * - World coordinates are right-handed y-up millimeters (`+x` right, `+y` UP).
 * - Screen SVG coordinates are pixel-exact (`+x` right, `+y` down), performing
 *   the single y-flip so all strokes, labels, arrows, and handles remain crisp.
 */

import type { CubicBezier, Vec2 } from '../core/types';
import {
  RAD_MM_TO_DEG_PER_CM,
  type PureSpineResult,
  type SpineConstructionGuide,
  type SpineHandleKind,
  type SpineHandleMeta,
  type SpineTelemetryPoint,
} from '../core/spineRules';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
/** 1 rad/mm^2 in deg/cm^2 = (180 / pi) * 100. */
const RAD_MM2_TO_DEG_PER_CM2 = RAD_TO_DEG * 100;

export interface SpineOverlayFlags {
  curvatureComb: boolean;
  dkappaComb: boolean;
  inflections: boolean;
  osculating: boolean;
  guides: boolean;
  handles: boolean;
  grid: boolean;
}

export const DEFAULT_SPINE_OVERLAY_FLAGS: SpineOverlayFlags = {
  curvatureComb: false,
  dkappaComb: false,
  inflections: false,
  osculating: false,
  guides: true,
  handles: true,
  grid: true,
};

export interface SpineHandleDragContext {
  id: string;
  phase: 'start' | 'move' | 'end';
  worldPos: Vec2;
  startWorldPos: Vec2;
  deltaWorld: Vec2;
  frozenAnchor: Vec2;
  frozenRailAxis?: Vec2;
  initialValue?: number;
  frozenBaseAngleRad?: number;
  shiftKey: boolean;
  altKey: boolean;
}

export interface SpineJunctionPopoverState {
  linkIndex: number;
  linkLabel: string;
  prevLinkLabel: string;
  joinContinuity: 'G0' | 'G1' | 'G2' | 'G3';
  anchorGraphToJoin: boolean;
  cornerTurnDeg: number;
  incomingSummary?: string;
}

export interface SpineJunctionPatch {
  joinContinuity?: 'G0' | 'G1' | 'G2' | 'G3';
  anchorGraphToJoin?: boolean;
  cornerTurnDeg?: number;
  selectLink?: boolean;
}

export interface SpineCanvasViewOptions {
  result: PureSpineResult;
  overlays?: Partial<SpineOverlayFlags>;
  hoverU?: number | null;
  selectedLinkIndex?: number;
  /** Default true for backward compat; set false when unified Bottom Graph Studio mounts below canvas. */
  showTelemetryStrips?: boolean;
  onDragHandle?: (id: string, worldPos: Vec2, ctx: SpineHandleDragContext) => void;
  onResetHandle?: (id: string, resetValue: number) => void;
  onActiveHandleChange?: (info: { id: string; paramKeys?: string[]; dragging: boolean } | null) => void;
  onSelectLink?: (linkIndex: number) => void;
  getJunctionPopoverState?: (linkIndex: number) => SpineJunctionPopoverState | null;
  onUpdateJunction?: (linkIndex: number, patch: SpineJunctionPatch) => void;
  onToggleHandles?: (enabled: boolean) => void;
  onHoverU?: (u: number | null) => void;
}

export interface SpineCanvasViewUpdatePatch {
  result?: PureSpineResult;
  overlays?: Partial<SpineOverlayFlags>;
  hoverU?: number | null;
  selectedLinkIndex?: number;
  autoFit?: boolean;
}

export interface SpineCanvasViewHandle {
  update(patch: SpineCanvasViewUpdatePatch): void;
  fitToBounds(): void;
  getOverlays(): SpineOverlayFlags;
  destroy(): void;
}

interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface ResolvedHandle {
  id: string;
  guideKind: 'point' | 'ray';
  kind: SpineHandleKind;
  /** Concise 1–2 word label shown beside the handle at rest on the canvas. */
  shortLabel?: string;
  /** For 'point': handle world position; for 'ray': arrow tip world position (`to`). */
  pos: Vec2;
  /** For 'ray': arrow origin (`from`); for 'point': `railOrigin ?? pos`. */
  anchor: Vec2;
  color: string;
  hint: string;
  valueText?: string;
  paramKeys?: string[];
  railAxis?: Vec2;
  railOrigin?: Vec2;
  railHalfSpanMm?: number;
  initialValue?: number;
  resetValue?: number;
  baseAngleRad?: number;
  dormant: boolean;
  coneHalfAngleDeg?: number;
}

interface HandleDragInteraction {
  kind: 'handle';
  id: string;
  handleKind: SpineHandleKind;
  pointerId: number;
  startWorldPos: Vec2;
  lastRawWorld: Vec2;
  accumDelta: Vec2;
  lastEffectiveWorld: Vec2;
  frozenAnchor: Vec2;
  frozenRailAxis?: Vec2;
  initialValue?: number;
  frozenBaseAngleRad?: number;
  paramKeys?: string[];
  shiftKey: boolean;
  altKey: boolean;
  moved: boolean;
}

interface PanInteraction {
  kind: 'pan';
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startCx: number;
  startCy: number;
  pendingLinkIndex: number | null;
  moved: boolean;
}

type InteractionState = HandleDragInteraction | PanInteraction;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function unitVec2(v: Vec2 | undefined, fallback: Vec2 = { x: 1, y: 0 }): Vec2 {
  if (!v) return fallback;
  const len = Math.hypot(v.x, v.y);
  if (!Number.isFinite(len) || len < 1e-6) return fallback;
  return { x: v.x / len, y: v.y / len };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(29, 78, 216, ${alpha})`;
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

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeResultBounds(result: PureSpineResult, includeGuides: boolean): WorldBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const pushPt = (p: Vec2) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  };

  for (const seg of result.spine) {
    pushPt(seg.p0);
    pushPt(seg.p1);
    pushPt(seg.p2);
    pushPt(seg.p3);
  }
  for (const t of result.telemetry) {
    pushPt({ x: t.x, y: t.y });
  }

  if (includeGuides) {
    for (const g of result.guides) {
      if (g.kind === 'point') {
        pushPt(g.pos);
      } else if (g.kind === 'ray') {
        pushPt(g.from);
        pushPt(g.to);
      } else if (g.kind === 'polyline') {
        for (const p of g.points) pushPt(p);
      } else if (g.kind === 'circle') {
        const r = clamp(g.radiusMm, 0, 40);
        pushPt({ x: g.center.x - r, y: g.center.y - r });
        pushPt({ x: g.center.x + r, y: g.center.y + r });
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return { minX: -30, maxX: 60, minY: -20, maxY: 60 };
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const minSpan = 20;
  if (spanX < minSpan) {
    const mid = 0.5 * (minX + maxX);
    minX = mid - minSpan * 0.5;
    maxX = mid + minSpan * 0.5;
  }
  if (spanY < minSpan) {
    const mid = 0.5 * (minY + maxY);
    minY = mid - minSpan * 0.5;
    maxY = mid + minSpan * 0.5;
  }

  return { minX, maxX, minY, maxY };
}

function buildCubicPathD(
  spine: CubicBezier[],
  toX: (wx: number) => number,
  toY: (wy: number) => number,
): string {
  if (spine.length === 0) return '';
  let d = '';
  for (let i = 0; i < spine.length; i++) {
    const seg = spine[i];
    const prev = i > 0 ? spine[i - 1] : null;
    const connected =
      prev !== null &&
      Math.hypot(seg.p0.x - prev.p3.x, seg.p0.y - prev.p3.y) < 1e-2;
    if (!connected) {
      d += `M${toX(seg.p0.x).toFixed(2)} ${toY(seg.p0.y).toFixed(2)}`;
    }
    d += `C${toX(seg.p1.x).toFixed(2)} ${toY(seg.p1.y).toFixed(2)} ${toX(seg.p2.x).toFixed(2)} ${toY(seg.p2.y).toFixed(2)} ${toX(seg.p3.x).toFixed(2)} ${toY(seg.p3.y).toFixed(2)}`;
  }
  return d;
}

function buildPolylinePathD(
  pts: SpineTelemetryPoint[],
  toX: (wx: number) => number,
  toY: (wy: number) => number,
  stride = 1,
): string {
  const n = pts.length;
  if (n < 2) return '';
  let d = `M${toX(pts[0].x).toFixed(1)} ${toY(pts[0].y).toFixed(1)}`;
  const step = Math.max(1, stride);
  for (let i = step; i < n - 1; i += step) {
    d += `L${toX(pts[i].x).toFixed(1)} ${toY(pts[i].y).toFixed(1)}`;
  }
  const last = pts[n - 1];
  d += `L${toX(last.x).toFixed(1)} ${toY(last.y).toFixed(1)}`;
  return d;
}

function interpolateTelemetry(
  telemetry: SpineTelemetryPoint[],
  uRaw: number,
): SpineTelemetryPoint | null {
  const n = telemetry.length;
  if (n === 0) return null;
  if (n === 1) return telemetry[0];
  const u = clamp(uRaw, 0, 1);
  if (u <= telemetry[0].u) return telemetry[0];
  if (u >= telemetry[n - 1].u) return telemetry[n - 1];

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (telemetry[mid].u <= u) lo = mid;
    else hi = mid;
  }
  const a = telemetry[lo];
  const b = telemetry[hi];
  const du = Math.max(1e-9, b.u - a.u);
  const f = clamp((u - a.u) / du, 0, 1);
  const dTheta = wrapAngle(b.thetaRad - a.thetaRad);

  return {
    u,
    sMm: a.sMm + (b.sMm - a.sMm) * f,
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    thetaRad: a.thetaRad + dTheta * f,
    kappa: a.kappa + (b.kappa - a.kappa) * f,
    dkappaDs: a.dkappaDs + (b.dkappaDs - a.dkappaDs) * f,
    linkIndex: a.linkIndex,
  };
}

function unwrapAnglesDeg(telemetry: SpineTelemetryPoint[]): number[] {
  if (telemetry.length === 0) return [];
  const out: number[] = new Array(telemetry.length);
  let acc = telemetry[0].thetaRad;
  out[0] = acc * RAD_TO_DEG;
  for (let i = 1; i < telemetry.length; i++) {
    acc += wrapAngle(telemetry[i].thetaRad - telemetry[i - 1].thetaRad);
    out[i] = acc * RAD_TO_DEG;
  }
  return out;
}

function pickNiceStep(rawStep: number): number {
  const steps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
  for (const s of steps) {
    if (s >= rawStep) return s;
  }
  return 500;
}

function junctionColorForLabel(label?: string): string {
  if (!label) return '#111214';
  if (/\bG0\b/i.test(label)) return '#BE123C';
  if (/\bG1\b/i.test(label)) return '#B45309';
  if (/\bG2\b/i.test(label)) return '#1D4ED8';
  if (/\bG3\b/i.test(label)) return '#047857';
  return '#111214';
}

function robustPeak(values: number[], fallback: number): number {
  const abs = values
    .map((v) => (Number.isFinite(v) ? Math.abs(v) : 0))
    .sort((a, b) => a - b);
  if (abs.length === 0) return fallback;
  const p95 = abs[Math.min(abs.length - 1, Math.floor(abs.length * 0.95))];
  const pMax = abs[abs.length - 1];
  const chosen = p95 > 1e-6 ? p95 : pMax;
  return Math.max(fallback, chosen);
}

function formatSigned(v: number, decimals = 1): string {
  const clean = Math.abs(v) < Math.pow(10, -(decimals + 1)) ? 0 : v;
  const sign = clean > 0 ? '+' : '';
  return `${sign}${clean.toFixed(decimals)}`;
}

function resolveHandlesFromResult(result: PureSpineResult): ResolvedHandle[] {
  const handles: ResolvedHandle[] = [];
  for (const g of result.guides) {
    if (g.kind === 'point' && (g.handle || g.draggableId)) {
      const meta: SpineHandleMeta | undefined = g.handle;
      const id = meta?.id ?? g.draggableId ?? '';
      if (!id) continue;
      const kind: SpineHandleKind = meta?.kind ?? 'position';
      const defaultColor =
        g.role === 'apex' ? '#7C3AED' : g.role === 'end' ? '#4338CA' : '#1D4ED8';
      const railOrigin = meta?.railOrigin ? { ...meta.railOrigin } : undefined;
      handles.push({
        id,
        guideKind: 'point',
        kind,
        shortLabel: meta?.shortLabel ?? g.label,
        pos: { ...g.pos },
        anchor: railOrigin ?? { ...g.pos },
        color: meta?.color ?? defaultColor,
        hint: meta?.hint ?? (g.label || 'Trascina la maniglia per regolare il parametro'),
        valueText: meta?.valueText,
        paramKeys: meta?.paramKeys,
        railAxis: meta?.railAxis ? unitVec2(meta.railAxis) : undefined,
        railOrigin,
        railHalfSpanMm: meta?.railHalfSpanMm,
        initialValue: meta?.initialValue,
        resetValue: meta?.resetValue,
        baseAngleRad: meta?.baseAngleRad,
        dormant: Boolean(meta?.dormant),
        coneHalfAngleDeg: meta?.coneHalfAngleDeg,
      });
    } else if (g.kind === 'ray' && (g.handle || g.draggableId)) {
      const meta: SpineHandleMeta | undefined = g.handle;
      const id = meta?.id ?? g.draggableId ?? '';
      if (!id) continue;
      const kind: SpineHandleKind = meta?.kind ?? 'angle';
      const defaultColor =
        g.role === 'force' ? '#B45309' : g.role === 'end' ? '#4338CA' : '#1D4ED8';
      handles.push({
        id,
        guideKind: 'ray',
        kind,
        shortLabel: meta?.shortLabel ?? g.label,
        pos: { ...g.to },
        anchor: { ...g.from },
        color: meta?.color ?? defaultColor,
        hint: meta?.hint ?? (g.label || 'Trascina la freccia per orientare la direzione'),
        valueText: meta?.valueText,
        paramKeys: meta?.paramKeys,
        railAxis: meta?.railAxis ? unitVec2(meta.railAxis) : undefined,
        railOrigin: meta?.railOrigin ? { ...meta.railOrigin } : { ...g.from },
        railHalfSpanMm: meta?.railHalfSpanMm,
        initialValue: meta?.initialValue,
        resetValue: meta?.resetValue,
        baseAngleRad: meta?.baseAngleRad,
        dormant: Boolean(meta?.dormant),
        coneHalfAngleDeg: meta?.coneHalfAngleDeg,
      });
    }
  }
  return handles;
}

// ---------------------------------------------------------------------------
// Compare-All-8 Lightweight Thumbnail Renderer
// ---------------------------------------------------------------------------

export function renderPureSpineThumbnailSvg(
  result: PureSpineResult,
  width = 180,
  height = 112,
): string {
  const w = Math.max(40, Math.round(width));
  const h = Math.max(32, Math.round(height));
  const bounds = computeResultBounds(result, false);

  const pad = Math.min(w, h) * 0.14;
  const availW = Math.max(10, w - 2 * pad);
  const availH = Math.max(10, h - 2 * pad);
  const spanX = Math.max(1e-3, bounds.maxX - bounds.minX);
  const spanY = Math.max(1e-3, bounds.maxY - bounds.minY);
  const scale = Math.min(availW / spanX, availH / spanY);
  const cx = 0.5 * (bounds.minX + bounds.maxX);
  const cy = 0.5 * (bounds.minY + bounds.maxY);

  const toX = (wx: number) => w * 0.5 + (wx - cx) * scale;
  const toY = (wy: number) => h * 0.5 - (wy - cy) * scale;

  const spineD = buildCubicPathD(result.spine, toX, toY);
  const startPt =
    result.spine[0]?.p0 ??
    (result.telemetry[0] ? { x: result.telemetry[0].x, y: result.telemetry[0].y } : null);
  const endSeg = result.spine[result.spine.length - 1];
  const endPt = endSeg?.p3 ?? null;

  const originX = toX(0);
  const originY = toY(0);
  const showOrigin = originX >= 4 && originX <= w - 4 && originY >= 4 && originY <= h - 4;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escapeXml(result.paradigmId)}">`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="#FFFFFF"/>`,
  ];

  if (showOrigin) {
    parts.push(
      `<line x1="${(originX - 5).toFixed(1)}" y1="${originY.toFixed(1)}" x2="${(originX + 5).toFixed(1)}" y2="${originY.toFixed(1)}" stroke="#D9D9D3" stroke-width="1"/>`,
      `<line x1="${originX.toFixed(1)}" y1="${(originY - 5).toFixed(1)}" x2="${originX.toFixed(1)}" y2="${(originY + 5).toFixed(1)}" stroke="#D9D9D3" stroke-width="1"/>`,
    );
  }

  if (spineD) {
    parts.push(
      `<path d="${spineD}" fill="none" stroke="#111214" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
    );
  }

  for (const inf of result.inflections) {
    parts.push(
      `<circle cx="${toX(inf.pos.x).toFixed(1)}" cy="${toY(inf.pos.y).toFixed(1)}" r="2.8" fill="#FFFFFF" stroke="#111214" stroke-width="1.3"/>`,
    );
  }

  if (startPt) {
    parts.push(
      `<circle cx="${toX(startPt.x).toFixed(1)}" cy="${toY(startPt.y).toFixed(1)}" r="2.8" fill="#1D4ED8" stroke="#FFFFFF" stroke-width="1"/>`,
    );
  }
  if (endPt) {
    parts.push(
      `<circle cx="${toX(endPt.x).toFixed(1)}" cy="${toY(endPt.y).toFixed(1)}" r="2.2" fill="#111214"/>`,
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

// ---------------------------------------------------------------------------
// Legacy Optional 3-Strip Synchronized Differential Telemetry Panel
// ---------------------------------------------------------------------------

interface TelemetryStripHandle {
  svg: SVGSVGElement;
  valEl: HTMLElement;
  renderData(
    telemetry: SpineTelemetryPoint[],
    values: number[],
    colorMode: 'ink' | 'signed-kappa' | 'teal',
    inflections: number[],
  ): void;
  renderHover(u: number | null, telemetry: SpineTelemetryPoint[], values: number[]): void;
}

const STRIP_W = 220;
const STRIP_H = 76;
const STRIP_PL = 6;
const STRIP_PR = 6;
const STRIP_PT = 10;
const STRIP_PB = 10;
const STRIP_PW = STRIP_W - STRIP_PL - STRIP_PR;
const STRIP_PH = STRIP_H - STRIP_PT - STRIP_PB;

function createTelemetryStrip(
  title: string,
  unit: string,
  onHoverU: (u: number | null) => void,
): { card: HTMLElement; strip: TelemetryStripHandle; destroy: () => void } {
  const card = document.createElement('div');
  card.className = 'spine-telemetry-card';

  const head = document.createElement('div');
  head.className = 'spine-telemetry-head';

  const titleEl = document.createElement('span');
  titleEl.className = 'spine-telemetry-title';
  titleEl.textContent = title;

  const valEl = document.createElement('span');
  valEl.className = 'spine-telemetry-val';
  valEl.textContent = '—';

  head.append(titleEl, valEl);

  const svg = svgEl('svg', {
    class: 'spine-telemetry-svg',
    viewBox: `0 0 ${STRIP_W} ${STRIP_H}`,
    role: 'img',
    'aria-label': title,
  });

  const baseLayer = svgEl('g');
  const curveLayer = svgEl('g');
  const hoverLayer = svgEl('g', { 'pointer-events': 'none' });
  svg.append(baseLayer, curveLayer, hoverLayer);

  card.append(head, svg);

  let minV = -1;
  let maxV = 1;
  let lastValues: number[] = [];

  const uToX = (u: number) => STRIP_PL + clamp(u, 0, 1) * STRIP_PW;
  const vToY = (v: number) =>
    STRIP_PT + STRIP_PH - ((clamp(v, minV, maxV) - minV) / Math.max(1e-6, maxV - minV)) * STRIP_PH;

  const pointerToU = (ev: PointerEvent): number => {
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const xSvg = ((ev.clientX - rect.left) / rect.width) * STRIP_W;
    return clamp((xSvg - STRIP_PL) / STRIP_PW, 0, 1);
  };

  const onMove = (ev: PointerEvent) => {
    onHoverU(pointerToU(ev));
  };
  const onDown = (ev: PointerEvent) => {
    onHoverU(pointerToU(ev));
  };
  const onLeave = () => {
    onHoverU(null);
  };

  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointerleave', onLeave);

  const strip: TelemetryStripHandle = {
    svg,
    valEl,

    renderData(telemetry, values, colorMode, inflectionUs) {
      lastValues = values;
      if (telemetry.length < 2 || values.length < 2) {
        baseLayer.replaceChildren();
        curveLayer.replaceChildren();
        valEl.textContent = '—';
        return;
      }

      if (colorMode === 'signed-kappa' || colorMode === 'teal') {
        const peak = robustPeak(values, colorMode === 'signed-kappa' ? 10 : 5) * 1.18;
        minV = -peak;
        maxV = peak;
      } else {
        let lo = Infinity;
        let hi = -Infinity;
        for (const v of values) {
          if (!Number.isFinite(v)) continue;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
          lo = -10;
          hi = 10;
        }
        const pad = Math.max(8, (hi - lo) * 0.14);
        minV = lo - pad;
        maxV = hi + pad;
      }

      const baseNodes: SVGElement[] = [
        svgEl('rect', {
          x: 0.5,
          y: 0.5,
          width: STRIP_W - 1,
          height: STRIP_H - 1,
          rx: 4,
          fill: '#FFFFFF',
          stroke: '#ECECE8',
          'stroke-width': 1,
        }),
      ];

      if (minV < 0 && maxV > 0) {
        const zy = vToY(0);
        baseNodes.push(
          svgEl('line', {
            x1: STRIP_PL,
            y1: zy.toFixed(2),
            x2: STRIP_PL + STRIP_PW,
            y2: zy.toFixed(2),
            stroke: '#B5B8C0',
            'stroke-width': 1,
            'stroke-dasharray': '3 3',
          }),
        );
      }

      baseLayer.replaceChildren(...baseNodes);

      const curveNodes: SVGElement[] = [];
      const stride = Math.max(1, Math.floor(telemetry.length / 180));
      const indices: number[] = [];
      for (let i = 0; i < telemetry.length; i += stride) {
        indices.push(i);
      }
      if (indices[indices.length - 1] !== telemetry.length - 1) {
        indices.push(telemetry.length - 1);
      }

      if (colorMode === 'signed-kappa') {
        const zy = vToY(0);
        let posD = '';
        let negD = '';
        let posOpen = false;
        let negOpen = false;
        let prevX = 0;
        let prevV = 0;

        for (let k = 0; k < indices.length; k++) {
          const i = indices[k];
          const x = uToX(telemetry[i].u);
          const v = values[i];
          const y = vToY(v);

          if (k > 0 && ((prevV > 0 && v < 0) || (prevV < 0 && v > 0))) {
            const f = Math.abs(prevV) / Math.max(1e-9, Math.abs(prevV) + Math.abs(v));
            const zx = prevX + (x - prevX) * f;
            if (posOpen) {
              posD += `L${zx.toFixed(1)} ${zy.toFixed(1)}`;
              posOpen = false;
            }
            if (negOpen) {
              negD += `L${zx.toFixed(1)} ${zy.toFixed(1)}`;
              negOpen = false;
            }
            if (v >= 0) {
              posD += `M${zx.toFixed(1)} ${zy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
              posOpen = true;
            } else {
              negD += `M${zx.toFixed(1)} ${zy.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
              negOpen = true;
            }
          } else if (v >= 0) {
            posD += `${posOpen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
            posOpen = true;
            negOpen = false;
          } else {
            negD += `${negOpen ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
            negOpen = true;
            posOpen = false;
          }

          prevX = x;
          prevV = v;
        }
        if (posD) {
          curveNodes.push(
            svgEl('path', {
              d: posD,
              fill: 'none',
              stroke: '#1D4ED8',
              'stroke-width': 1.8,
              'stroke-linejoin': 'round',
              'stroke-linecap': 'round',
            }),
          );
        }
        if (negD) {
          curveNodes.push(
            svgEl('path', {
              d: negD,
              fill: 'none',
              stroke: '#BE123C',
              'stroke-width': 1.8,
              'stroke-linejoin': 'round',
              'stroke-linecap': 'round',
            }),
          );
        }
        for (const iu of inflectionUs) {
          curveNodes.push(
            svgEl('circle', {
              cx: uToX(iu).toFixed(1),
              cy: zy.toFixed(1),
              r: 3,
              fill: '#FFFFFF',
              stroke: '#111214',
              'stroke-width': 1.4,
            }),
          );
        }
      } else {
        const strokeColor = colorMode === 'teal' ? '#0E7490' : '#111214';
        let d = '';
        for (let k = 0; k < indices.length; k++) {
          const i = indices[k];
          const x = uToX(telemetry[i].u);
          const y = vToY(values[i]);
          d += `${k === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
        }
        curveNodes.push(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: strokeColor,
            'stroke-width': 1.7,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
          }),
        );
      }

      curveLayer.replaceChildren(...curveNodes);
    },

    renderHover(u, telemetry, values) {
      const vals = values.length > 0 ? values : lastValues;
      if (u === null || telemetry.length < 2 || vals.length < 2) {
        hoverLayer.replaceChildren();
        if (vals.length > 0) {
          const endVal = vals[vals.length - 1];
          valEl.textContent = `${formatSigned(endVal, 1)} ${unit}`;
        } else {
          valEl.textContent = '—';
        }
        return;
      }

      const idxF = clamp(u, 0, 1) * (vals.length - 1);
      const i0 = Math.floor(idxF);
      const i1 = Math.min(vals.length - 1, i0 + 1);
      const f = idxF - i0;
      const v = vals[i0] + (vals[i1] - vals[i0]) * f;

      valEl.textContent = `${formatSigned(v, 1)} ${unit}`;
      const x = uToX(u);
      const y = vToY(v);
      hoverLayer.replaceChildren(
        svgEl('line', {
          x1: x.toFixed(1),
          y1: 2,
          x2: x.toFixed(1),
          y2: STRIP_H - 2,
          stroke: '#1D4ED8',
          'stroke-width': 1.2,
          'stroke-dasharray': '3 2',
        }),
        svgEl('circle', {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: 3.4,
          fill: '#1D4ED8',
          stroke: '#FFFFFF',
          'stroke-width': 1.3,
        }),
      );
    },
  };

  return {
    card,
    strip,
    destroy() {
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerdown', onDown);
      svg.removeEventListener('pointerleave', onLeave);
    },
  };
}

// ---------------------------------------------------------------------------
// Interactive Spine Canvas View (Direct-on-Sign Engine)
// ---------------------------------------------------------------------------

export function mountSpineCanvasView(
  container: HTMLElement,
  initialOpts: SpineCanvasViewOptions,
): SpineCanvasViewHandle {
  let result: PureSpineResult = initialOpts.result;
  let overlays: SpineOverlayFlags = {
    ...DEFAULT_SPINE_OVERLAY_FLAGS,
    ...initialOpts.overlays,
  };
  let externalHoverU: number | null = initialOpts.hoverU ?? null;
  let localHoverU: number | null = null;
  let selectedLinkIndex: number =
    typeof initialOpts.selectedLinkIndex === 'number'
      ? initialOpts.selectedLinkIndex
      : typeof result.metadata.selectedLinkIndex === 'number'
        ? (result.metadata.selectedLinkIndex as number)
        : 0;
  const showTelemetryStrips = initialOpts.showTelemetryStrips !== false;

  const onDragHandle = initialOpts.onDragHandle;
  const onResetHandle = initialOpts.onResetHandle;
  const onActiveHandleChange = initialOpts.onActiveHandleChange;
  const onSelectLink = initialOpts.onSelectLink;
  const getJunctionPopoverState = initialOpts.getJunctionPopoverState;
  const onUpdateJunction = initialOpts.onUpdateJunction;
  const onHoverU = initialOpts.onHoverU;

  // Camera state (world mm center + screen px per mm)
  let vpW = 760;
  let vpH = 480;
  let cam = { cx: 35, cy: 20, scale: 4.5 };
  let cameraUserMoved = false;
  let interaction: InteractionState | null = null;

  // Direct-on-Sign interactive state
  let resolvedHandles: ResolvedHandle[] = [];
  let handleMap = new Map<string, ResolvedHandle>();
  let hoveredHandleId: string | null = null;
  let hoveredJunctionLinkIndex: number | null = null;
  let hoveredLinkIndex: number | null = null;
  let openJunctionLinkIndex: number | null = null;
  let lastNotifiedActiveKey = '';

  // Cached telemetry arrays for optional synchronized 3-strip readout
  let thetaDegSeries: number[] = [];
  let kappaDegCmSeries: number[] = [];
  let dkappaDegCm2Series: number[] = [];

  // --- Build persistent DOM ---
  const root = document.createElement('div');
  root.className = 'spine-canvas-root';

  const frame = document.createElement('div');
  frame.className = 'spine-viewport-frame';

  const svg = svgEl('svg', {
    class: 'spine-viewport-svg',
    viewBox: `0 0 ${vpW} ${vpH}`,
    role: 'img',
    'aria-label': 'Viewport spina parametrica pura',
  });

  // Reusable arrowhead markers for static rays & tangent hover
  const uid = Math.random().toString(36).slice(2, 8);
  const defs = svgEl('defs');
  const makeArrowMarker = (id: string, color: string) => {
    const m = svgEl('marker', {
      id,
      viewBox: '0 0 10 10',
      refX: 8.5,
      refY: 5,
      markerWidth: 6.5,
      markerHeight: 6.5,
      orient: 'auto-start-reverse',
    });
    m.append(svgEl('path', { d: 'M1,1.5 L9,5 L1,8.5 Z', fill: color }));
    return m;
  };
  const mStartId = `spine-arr-start-${uid}`;
  const mEndId = `spine-arr-end-${uid}`;
  const mForceId = `spine-arr-force-${uid}`;
  const mTanId = `spine-arr-tan-${uid}`;
  defs.append(
    makeArrowMarker(mStartId, '#1D4ED8'),
    makeArrowMarker(mEndId, '#4338CA'),
    makeArrowMarker(mForceId, '#B45309'),
    makeArrowMarker(mTanId, '#111214'),
  );

  const gridLayer = svgEl('g', { class: 'spine-layer-grid' });
  const guideBackLayer = svgEl('g', { class: 'spine-layer-guides-back' });
  const dkappaLayer = svgEl('g', { class: 'spine-layer-dkappa' });
  const combLayer = svgEl('g', { class: 'spine-layer-comb' });
  const activeLinkHaloLayer = svgEl('g', {
    class: 'spine-layer-active-link',
    'pointer-events': 'none',
  });
  const spineLayer = svgEl('g', { class: 'spine-layer-spine' });
  const linkHitLayer = svgEl('g', { class: 'spine-layer-link-hits' });
  const inflectionLayer = svgEl('g', { class: 'spine-layer-inflections' });
  const osculatingLayer = svgEl('g', {
    class: 'spine-layer-osculating',
    'pointer-events': 'none',
  });
  const guideFrontLayer = svgEl('g', { class: 'spine-layer-guides-front' });
  const handleLayer = svgEl('g', { class: 'spine-layer-handles' });
  const handleFeedbackLayer = svgEl('g', {
    class: 'spine-layer-handle-feedback',
    'pointer-events': 'none',
  });

  svg.append(
    defs,
    gridLayer,
    guideBackLayer,
    dkappaLayer,
    combLayer,
    activeLinkHaloLayer,
    spineLayer,
    linkHitLayer,
    inflectionLayer,
    osculatingLayer,
    guideFrontLayer,
    handleLayer,
    handleFeedbackLayer,
  );

  // Floating HUD (top-left)
  const hudEl = document.createElement('div');
  hudEl.className = 'spine-hud';
  hudEl.setAttribute('aria-live', 'polite');

  // Floating camera buttons (top-right)
  const camBar = document.createElement('div');
  camBar.className = 'spine-cam-controls';

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'spine-cam-btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.title = 'Riduci zoom';
  zoomOutBtn.setAttribute('aria-label', 'Riduci zoom');

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'spine-cam-btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.title = 'Aumenta zoom';
  zoomInBtn.setAttribute('aria-label', 'Aumenta zoom');

  const fitBtn = document.createElement('button');
  fitBtn.type = 'button';
  fitBtn.className = 'spine-cam-btn';
  fitBtn.textContent = 'Fit';
  fitBtn.title = 'Adatta la vista alla spina';

  camBar.append(zoomOutBtn, zoomInBtn, fitBtn);

  // Physical millimeter scale bar (bottom-left)
  const scaleBar = document.createElement('div');
  scaleBar.className = 'spine-scale-bar';
  const scaleBracket = document.createElement('span');
  scaleBracket.className = 'spine-scale-bracket';
  const scaleLabel = document.createElement('span');
  scaleLabel.className = 'spine-scale-label';
  const scaleZoom = document.createElement('span');
  scaleZoom.className = 'spine-scale-zoom';
  scaleBar.append(scaleBracket, scaleLabel, scaleZoom);

  // Bottom-right contextual action pill (serene & hidden when idle; Vista ▾ owns Maniglie toggle)
  const hintBar = document.createElement('div');
  hintBar.className = 'spine-handle-hintbar';
  hintBar.hidden = true;
  hintBar.style.padding = '4px 11px';
  hintBar.style.pointerEvents = 'none';

  const hintTextEl = document.createElement('span');
  hintTextEl.className = 'spine-handle-hint-text';

  hintBar.append(hintTextEl);

  // Inline floating joint popover (edge-clamped inside .spine-viewport-frame)
  const popoverEl = document.createElement('div');
  popoverEl.className = 'spine-joint-popover';
  popoverEl.setAttribute('role', 'dialog');
  popoverEl.setAttribute('aria-label', 'Controlli giunzione tratto');
  popoverEl.hidden = true;

  // Persistent inner DOM for popover (so dragging Spigolo slider never loses focus/capture)
  const popHead = document.createElement('div');
  popHead.className = 'spine-joint-popover-head';
  const popTitleWrap = document.createElement('div');
  popTitleWrap.style.minWidth = '0';
  popTitleWrap.style.display = 'flex';
  popTitleWrap.style.flexDirection = 'column';
  const popTitleEl = document.createElement('strong');
  popTitleEl.className = 'spine-joint-popover-title';
  const popSubEl = document.createElement('span');
  popSubEl.style.fontSize = '12px';
  popSubEl.style.color = 'var(--spine-muted, #52555E)';
  popSubEl.style.overflow = 'hidden';
  popSubEl.style.textOverflow = 'ellipsis';
  popSubEl.style.whiteSpace = 'nowrap';
  popTitleWrap.append(popTitleEl, popSubEl);

  const popCloseBtn = document.createElement('button');
  popCloseBtn.type = 'button';
  popCloseBtn.className = 'spine-joint-popover-close';
  popCloseBtn.textContent = '×';
  popCloseBtn.setAttribute('aria-label', 'Chiudi finestra giunzione');
  popHead.append(popTitleWrap, popCloseBtn);

  const popContGroup = document.createElement('div');
  popContGroup.className = 'spine-seg-group';
  const popContBtns = new Map<'G0' | 'G1' | 'G2' | 'G3', HTMLButtonElement>();
  const CONT_LEVELS: readonly ('G0' | 'G1' | 'G2' | 'G3')[] = ['G0', 'G1', 'G2', 'G3'];
  for (const level of CONT_LEVELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `spine-seg-btn is-${level.toLowerCase()}`;
    btn.textContent = level;
    btn.dataset.joinLevel = level;
    btn.addEventListener('click', () => {
      if (openJunctionLinkIndex === null) return;
      onUpdateJunction?.(openJunctionLinkIndex, { joinContinuity: level });
    });
    popContBtns.set(level, btn);
    popContGroup.append(btn);
  }

  // G0 corner angle slider row (shown only when joinContinuity === 'G0')
  const popCornerWrap = document.createElement('div');
  popCornerWrap.className = 'spine-control';
  const popCornerRow = document.createElement('div');
  popCornerRow.className = 'spine-control-row';
  const popCornerLabel = document.createElement('span');
  popCornerLabel.className = 'spine-control-label';
  popCornerLabel.textContent = 'Spigolo';
  const popCornerVal = document.createElement('span');
  popCornerVal.className = 'spine-control-value';
  popCornerRow.append(popCornerLabel, popCornerVal);

  const popCornerSlider = document.createElement('input');
  popCornerSlider.type = 'range';
  popCornerSlider.className = 'spine-slider';
  popCornerSlider.min = '-160';
  popCornerSlider.max = '160';
  popCornerSlider.step = '1';
  popCornerSlider.setAttribute('aria-label', 'Angolo spigolo G0 in gradi');
  popCornerSlider.addEventListener('input', () => {
    if (openJunctionLinkIndex === null) return;
    const val = Number(popCornerSlider.value);
    popCornerVal.textContent = `${formatSigned(val, 0)}°`;
    onUpdateJunction?.(openJunctionLinkIndex, { cornerTurnDeg: val });
  });
  popCornerWrap.append(popCornerRow, popCornerSlider);

  // Explicit Gio Freedom toggle (Aggancia al tratto prec. vs Indipendente)
  const popFreedomGroup = document.createElement('div');
  popFreedomGroup.className = 'spine-joint-popover-freedom';
  popFreedomGroup.style.flexWrap = 'wrap';
  const popAnchorBtn = document.createElement('button');
  popAnchorBtn.type = 'button';
  popAnchorBtn.className = 'spine-btn spine-btn-sm';
  popAnchorBtn.style.flex = '1 1 auto';
  popAnchorBtn.textContent = '⚓ Aggancia al tratto prec.';
  popAnchorBtn.addEventListener('click', () => {
    if (openJunctionLinkIndex === null) return;
    onUpdateJunction?.(openJunctionLinkIndex, { anchorGraphToJoin: true });
  });

  const popFreeBtn = document.createElement('button');
  popFreeBtn.type = 'button';
  popFreeBtn.className = 'spine-btn spine-btn-sm';
  popFreeBtn.style.flex = '1 1 auto';
  popFreeBtn.textContent = '≠ Indipendente';
  popFreeBtn.addEventListener('click', () => {
    if (openJunctionLinkIndex === null) return;
    onUpdateJunction?.(openJunctionLinkIndex, { anchorGraphToJoin: false });
  });
  popFreedomGroup.append(popAnchorBtn, popFreeBtn);

  // Incoming telemetry summary
  const popTelemetryEl = document.createElement('div');
  popTelemetryEl.className = 'spine-joint-popover-meta';

  // Footer with Seleziona tratto CTA
  const popFooter = document.createElement('div');
  popFooter.className = 'spine-joint-popover-actions';
  const popSelectLinkBtn = document.createElement('button');
  popSelectLinkBtn.type = 'button';
  popSelectLinkBtn.className = 'spine-btn spine-btn-sm';
  popSelectLinkBtn.style.width = '100%';
  popSelectLinkBtn.textContent = 'Seleziona tratto';
  popSelectLinkBtn.addEventListener('click', () => {
    if (openJunctionLinkIndex === null) return;
    const idx = openJunctionLinkIndex;
    selectedLinkIndex = idx;
    onUpdateJunction?.(idx, { selectLink: true });
    onSelectLink?.(idx);
    renderActiveLinkAndHits();
  });
  popFooter.append(popSelectLinkBtn);

  popoverEl.append(
    popHead,
    popContGroup,
    popCornerWrap,
    popFreedomGroup,
    popTelemetryEl,
    popFooter,
  );

  frame.append(svg, hudEl, camBar, scaleBar, hintBar, popoverEl);

  // Optional 3-Strip Synchronized Differential Telemetry Panel (default true for backward compat)
  let thetaStrip: ReturnType<typeof createTelemetryStrip> | null = null;
  let kappaStrip: ReturnType<typeof createTelemetryStrip> | null = null;
  let dkappaStrip: ReturnType<typeof createTelemetryStrip> | null = null;

  if (showTelemetryStrips) {
    const telemetryGrid = document.createElement('div');
    telemetryGrid.className = 'spine-telemetry-grid';

    const handleStripHover = (u: number | null) => {
      if (localHoverU === u) return;
      localHoverU = u;
      renderHoverElements();
      onHoverU?.(u);
    };

    thetaStrip = createTelemetryStrip('Angolo θ(u)', '°', handleStripHover);
    kappaStrip = createTelemetryStrip('Curvatura κ(u)', '°/cm', handleStripHover);
    dkappaStrip = createTelemetryStrip('Variazione κ′(u)', '°/cm²', handleStripHover);
    telemetryGrid.append(thetaStrip.card, kappaStrip.card, dkappaStrip.card);
    root.append(frame, telemetryGrid);
  } else {
    root.append(frame);
  }

  container.replaceChildren(root);

  // --- World <-> Screen transforms ---
  function worldToScreenX(wx: number): number {
    return vpW * 0.5 + (wx - cam.cx) * cam.scale;
  }

  function worldToScreenY(wy: number): number {
    return vpH * 0.5 - (wy - cam.cy) * cam.scale;
  }

  function screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: cam.cx + (sx - vpW * 0.5) / cam.scale,
      y: cam.cy - (sy - vpH * 0.5) / cam.scale,
    };
  }

  function clientToLocalPx(ev: { clientX: number; clientY: number }): Vec2 {
    const rect = svg.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  function effectiveHoverU(): number | null {
    // Suppress spine osculating hover while interacting with or hovering handles / junctions
    if (interaction?.kind === 'handle' || hoveredHandleId !== null || hoveredJunctionLinkIndex !== null) {
      return null;
    }
    return localHoverU !== null ? localHoverU : externalHoverU;
  }

  function notifyActiveHandle(info: { id: string; paramKeys?: string[]; dragging: boolean } | null): void {
    const key = info ? `${info.id}:${info.dragging ? '1' : '0'}` : '';
    if (key === lastNotifiedActiveKey) return;
    lastNotifiedActiveKey = key;
    onActiveHandleChange?.(info);
  }

  function refreshHandleCache(): void {
    resolvedHandles = resolveHandlesFromResult(result);
    handleMap = new Map();
    for (const h of resolvedHandles) {
      handleMap.set(h.id, h);
    }
    if (hoveredHandleId !== null && !handleMap.has(hoveredHandleId)) {
      hoveredHandleId = null;
      if (interaction?.kind !== 'handle') {
        notifyActiveHandle(null);
      }
    }
  }

  function recomputeTelemetrySeries(): void {
    thetaDegSeries = unwrapAnglesDeg(result.telemetry);
    kappaDegCmSeries = result.telemetry.map((t) => t.kappa * RAD_MM_TO_DEG_PER_CM);
    dkappaDegCm2Series = result.telemetry.map((t) => t.dkappaDs * RAD_MM2_TO_DEG_PER_CM2);
  }

  function fitCamera(): void {
    const bounds = computeResultBounds(result, overlays.guides || overlays.handles);
    const spanX = Math.max(16, bounds.maxX - bounds.minX);
    const spanY = Math.max(16, bounds.maxY - bounds.minY);
    const padFactor = overlays.curvatureComb ? 0.68 : 0.78;
    const scaleX = (vpW * padFactor) / spanX;
    const scaleY = (vpH * padFactor) / spanY;
    cam = {
      cx: 0.5 * (bounds.minX + bounds.maxX),
      cy: 0.5 * (bounds.minY + bounds.maxY),
      scale: clamp(Math.min(scaleX, scaleY), 0.35, 64),
    };
  }

  // --- Geometry Helpers for Zoom-Invariant Handles ---
  interface HandleScreenGeom {
    ax: number;
    ay: number;
    tipX: number;
    tipY: number;
    angWorld: number;
    ux: number;
    uy: number;
    armPx: number;
  }

  function getHandleScreenGeom(h: ResolvedHandle): HandleScreenGeom {
    const ax = worldToScreenX(h.anchor.x);
    const ay = worldToScreenY(h.anchor.y);
    if (h.guideKind === 'point') {
      const tipX = worldToScreenX(h.pos.x);
      const tipY = worldToScreenY(h.pos.y);
      const dx = tipX - ax;
      const dy = tipY - ay;
      const len = Math.hypot(dx, dy);
      return {
        ax,
        ay,
        tipX,
        tipY,
        angWorld: Math.atan2(h.pos.y - h.anchor.y, h.pos.x - h.anchor.x),
        ux: len > 1e-4 ? dx / len : 1,
        uy: len > 1e-4 ? dy / len : 0,
        armPx: len,
      };
    }

    const vx = h.pos.x - h.anchor.x;
    const vy = h.pos.y - h.anchor.y;
    const worldLen = Math.hypot(vx, vy);
    const angWorld = worldLen > 1e-6 ? Math.atan2(vy, vx) : (h.baseAngleRad ?? 0);
    const ux = Math.cos(angWorld);
    const uy = -Math.sin(angWorld);
    let armPx: number;
    if (h.kind === 'angle') {
      armPx = clamp(worldLen * cam.scale, 36, 92);
    } else if (h.dormant) {
      armPx = clamp(worldLen * cam.scale, 28, 56);
    } else {
      armPx = clamp(worldLen * cam.scale, 26, 130);
    }
    return {
      ax,
      ay,
      tipX: ax + ux * armPx,
      tipY: ay + uy * armPx,
      angWorld,
      ux,
      uy,
      armPx,
    };
  }

  // --- Layer Renderers ---
  function renderGrid(): void {
    if (!overlays.grid) {
      gridLayer.replaceChildren();
      return;
    }

    const nodes: SVGElement[] = [];
    const worldStep = pickNiceStep(48 / cam.scale);
    const majorStep = worldStep * 5;

    const leftMm = screenToWorld(0, vpH).x;
    const rightMm = screenToWorld(vpW, 0).x;
    const bottomMm = screenToWorld(0, vpH).y;
    const topMm = screenToWorld(vpW, 0).y;

    const startX = Math.floor(leftMm / worldStep) * worldStep;
    const startY = Math.floor(bottomMm / worldStep) * worldStep;

    let guard = 0;
    for (let x = startX; x <= rightMm && guard < 180; x += worldStep, guard++) {
      const sx = worldToScreenX(x);
      const isAxis = Math.abs(x) < worldStep * 0.01;
      const isMajor = !isAxis && Math.abs(Math.round(x / majorStep) * majorStep - x) < worldStep * 0.01;
      nodes.push(
        svgEl('line', {
          x1: sx.toFixed(1),
          y1: 0,
          x2: sx.toFixed(1),
          y2: vpH,
          stroke: isAxis ? '#D2D2CA' : isMajor ? '#EAEAE4' : '#F3F3EF',
          'stroke-width': isAxis ? 1.2 : 1,
          ...(isAxis ? { 'stroke-dasharray': '5 4' } : {}),
        }),
      );
    }

    guard = 0;
    for (let y = startY; y <= topMm && guard < 180; y += worldStep, guard++) {
      const sy = worldToScreenY(y);
      const isAxis = Math.abs(y) < worldStep * 0.01;
      const isMajor = !isAxis && Math.abs(Math.round(y / majorStep) * majorStep - y) < worldStep * 0.01;
      nodes.push(
        svgEl('line', {
          x1: 0,
          y1: sy.toFixed(1),
          x2: vpW,
          y2: sy.toFixed(1),
          stroke: isAxis ? '#D2D2CA' : isMajor ? '#EAEAE4' : '#F3F3EF',
          'stroke-width': isAxis ? 1.2 : 1,
          ...(isAxis ? { 'stroke-dasharray': '5 4' } : {}),
        }),
      );
    }

    const ox = worldToScreenX(0);
    const oy = worldToScreenY(0);
    if (ox >= -20 && ox <= vpW + 20 && oy >= -20 && oy <= vpH + 20) {
      nodes.push(
        svgEl(
          'text',
          {
            x: (ox - 8).toFixed(1),
            y: (oy + 16).toFixed(1),
            'text-anchor': 'end',
            'font-size': 12,
            'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fill: '#8E9199',
          },
          '0,0',
        ),
      );
    }

    gridLayer.replaceChildren(...nodes);
  }

  function renderScaleBar(): void {
    const targetPx = 84;
    const rawMm = targetPx / cam.scale;
    const mm = pickNiceStep(rawMm * 0.72);
    const barPx = clamp(mm * cam.scale, 28, 160);
    scaleBracket.style.width = `${Math.round(barPx)}px`;
    scaleLabel.textContent = mm < 1 ? `${mm.toFixed(1)} mm` : `${mm} mm`;
    scaleZoom.textContent = `${cam.scale.toFixed(1)} px/mm`;
  }

  function renderCurvatureComb(): void {
    const tel = result.telemetry;
    if (!overlays.curvatureComb || tel.length < 2) {
      combLayer.replaceChildren();
      return;
    }

    const targetMaxPx = clamp(Math.min(vpW, vpH) * 0.14, 24, 68);
    const peakK = Math.max(0.015, result.maxAbsKappa);
    const combScalePx = targetMaxPx / peakK;

    const nodes: SVGElement[] = [];
    const needleStride = Math.max(1, Math.round(tel.length / 56));

    const tipPts: Array<{ sx: number; sy: number; tx: number; ty: number; k: number }> = tel.map((pt) => {
      const sx = worldToScreenX(pt.x);
      const sy = worldToScreenY(pt.y);
      const nxScreen = -Math.sin(pt.thetaRad);
      const nyScreen = -Math.cos(pt.thetaRad);
      const lenPx = clamp(pt.kappa * combScalePx, -targetMaxPx * 1.45, targetMaxPx * 1.45);
      return {
        sx,
        sy,
        tx: sx + nxScreen * lenPx,
        ty: sy + nyScreen * lenPx,
        k: pt.kappa,
      };
    });

    for (let i = 0; i < tipPts.length; i += needleStride) {
      const p = tipPts[i];
      if (Math.abs(p.k) < 1e-4) continue;
      const color = p.k >= 0 ? '#1D4ED8' : '#BE123C';
      nodes.push(
        svgEl('line', {
          x1: p.sx.toFixed(1),
          y1: p.sy.toFixed(1),
          x2: p.tx.toFixed(1),
          y2: p.ty.toFixed(1),
          stroke: color,
          'stroke-width': 1,
          opacity: 0.45,
        }),
      );
    }

    let runSign = 0;
    let runSpine: Array<{ x: number; y: number }> = [];
    let runTips: Array<{ x: number; y: number }> = [];

    const flushRun = () => {
      if (runTips.length < 2 || runSign === 0) return;
      const color = runSign > 0 ? '#1D4ED8' : '#BE123C';
      const fill = runSign > 0 ? 'rgba(29, 78, 216, 0.08)' : 'rgba(190, 18, 60, 0.075)';
      let envD = '';
      for (let i = 0; i < runTips.length; i++) {
        envD += `${i === 0 ? 'M' : 'L'}${runTips[i].x.toFixed(1)} ${runTips[i].y.toFixed(1)}`;
      }
      let polyD = envD;
      for (let i = runSpine.length - 1; i >= 0; i--) {
        polyD += `L${runSpine[i].x.toFixed(1)} ${runSpine[i].y.toFixed(1)}`;
      }
      polyD += 'Z';
      nodes.push(
        svgEl('path', { d: polyD, fill, stroke: 'none' }),
        svgEl('path', {
          d: envD,
          fill: 'none',
          stroke: color,
          'stroke-width': 1.4,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        }),
      );
    };

    for (let i = 0; i < tipPts.length; i++) {
      const p = tipPts[i];
      const sgn = p.k > 1e-4 ? 1 : p.k < -1e-4 ? -1 : 0;
      const prev = i > 0 ? tipPts[i - 1] : null;
      const bigJump =
        prev !== null &&
        (Math.abs(p.k - prev.k) > peakK * 0.45 || Math.hypot(p.sx - prev.sx, p.sy - prev.sy) > 40);

      if (sgn === 0 || (runSign !== 0 && sgn !== runSign) || bigJump) {
        if (prev && runSign !== 0 && sgn === -runSign && !bigJump) {
          const f = Math.abs(prev.k) / Math.max(1e-9, Math.abs(prev.k) + Math.abs(p.k));
          const zx = prev.sx + (p.sx - prev.sx) * f;
          const zy = prev.sy + (p.sy - prev.sy) * f;
          runSpine.push({ x: zx, y: zy });
          runTips.push({ x: zx, y: zy });
          flushRun();
          runSign = sgn;
          runSpine = [{ x: zx, y: zy }, { x: p.sx, y: p.sy }];
          runTips = [{ x: zx, y: zy }, { x: p.tx, y: p.ty }];
          continue;
        }
        flushRun();
        runSign = sgn;
        runSpine = sgn !== 0 ? [{ x: p.sx, y: p.sy }] : [];
        runTips = sgn !== 0 ? [{ x: p.tx, y: p.ty }] : [];
      } else {
        if (runSign === 0) runSign = sgn;
        runSpine.push({ x: p.sx, y: p.sy });
        runTips.push({ x: p.tx, y: p.ty });
      }
    }
    flushRun();

    combLayer.replaceChildren(...nodes);
  }

  function renderDkappaComb(): void {
    const tel = result.telemetry;
    if (!overlays.dkappaComb || tel.length < 2) {
      dkappaLayer.replaceChildren();
      return;
    }

    const dkVals = tel.map((t) => t.dkappaDs);
    const peakDk = robustPeak(dkVals, 0.001);
    const targetMaxPx = clamp(Math.min(vpW, vpH) * 0.11, 18, 52);
    const scalePx = targetMaxPx / peakDk;

    const nodes: SVGElement[] = [];
    const stride = Math.max(1, Math.round(tel.length / 48));
    let envD = '';
    let penDown = false;

    for (let i = 0; i < tel.length; i++) {
      const pt = tel[i];
      const dk = Number.isFinite(pt.dkappaDs) ? pt.dkappaDs : 0;
      const sx = worldToScreenX(pt.x);
      const sy = worldToScreenY(pt.y);
      const nx = -Math.sin(pt.thetaRad);
      const ny = -Math.cos(pt.thetaRad);
      const lenPx = clamp(dk * scalePx, -targetMaxPx * 1.35, targetMaxPx * 1.35);
      const tx = sx + nx * lenPx;
      const ty = sy + ny * lenPx;

      const prev = i > 0 ? tel[i - 1] : null;
      const jump = prev !== null && Math.abs(dk - prev.dkappaDs) > peakDk * 2.5;
      if (!penDown || jump) {
        envD += `M${tx.toFixed(1)} ${ty.toFixed(1)}`;
        penDown = true;
      } else {
        envD += `L${tx.toFixed(1)} ${ty.toFixed(1)}`;
      }

      if (i % stride === 0 && Math.abs(lenPx) > 1.5) {
        nodes.push(
          svgEl('line', {
            x1: sx.toFixed(1),
            y1: sy.toFixed(1),
            x2: tx.toFixed(1),
            y2: ty.toFixed(1),
            stroke: '#0E7490',
            'stroke-width': 0.9,
            opacity: 0.4,
          }),
        );
      }
    }

    if (envD) {
      nodes.push(
        svgEl('path', {
          d: envD,
          fill: 'none',
          stroke: '#0E7490',
          'stroke-width': 1.4,
          'stroke-dasharray': '4 2.5',
          'stroke-linejoin': 'round',
        }),
      );
    }

    dkappaLayer.replaceChildren(...nodes);
  }

  function renderActiveLinkAndHits(): void {
    if (result.paradigmId !== 'derivative-graph-chain') {
      activeLinkHaloLayer.replaceChildren();
      linkHitLayer.replaceChildren();
      return;
    }

    const groups = new Map<number, SpineTelemetryPoint[]>();
    for (const pt of result.telemetry) {
      const idx = typeof pt.linkIndex === 'number' ? pt.linkIndex : 0;
      let arr = groups.get(idx);
      if (!arr) {
        arr = [];
        groups.set(idx, arr);
      }
      arr.push(pt);
    }

    if (groups.size <= 1) {
      activeLinkHaloLayer.replaceChildren();
      linkHitLayer.replaceChildren();
      return;
    }

    const haloNodes: SVGElement[] = [];
    const hitNodes: SVGElement[] = [];

    for (const [idx, pts] of groups) {
      if (pts.length < 2) continue;
      const stride = Math.max(1, Math.floor(pts.length / 120));
      const d = buildPolylinePathD(pts, worldToScreenX, worldToScreenY, stride);
      if (!d) continue;

      if (idx === selectedLinkIndex) {
        haloNodes.push(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: 'rgba(29, 78, 216, 0.18)',
            'stroke-width': 9,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        );
      } else if (idx === hoveredLinkIndex) {
        haloNodes.push(
          svgEl('path', {
            d,
            fill: 'none',
            stroke: 'rgba(29, 78, 216, 0.08)',
            'stroke-width': 8,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
          }),
        );
      }

      const hitPath = svgEl('path', {
        d,
        fill: 'none',
        stroke: 'transparent',
        'stroke-width': 18,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        class: 'spine-link-hit',
        'data-link-index': idx,
      });
      hitPath.style.cursor = 'pointer';
      hitNodes.push(hitPath);
    }

    activeLinkHaloLayer.replaceChildren(...haloNodes);
    linkHitLayer.replaceChildren(...hitNodes);
  }

  function renderSpine(): void {
    const d = buildCubicPathD(result.spine, worldToScreenX, worldToScreenY);
    if (!d) {
      spineLayer.replaceChildren();
      return;
    }
    spineLayer.replaceChildren(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: '#111214',
        'stroke-width': 2.6,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  }

  function renderInflections(): void {
    if (!overlays.inflections || result.inflections.length === 0) {
      inflectionLayer.replaceChildren();
      return;
    }

    const nodes: SVGElement[] = [];
    for (const inf of result.inflections) {
      const sx = worldToScreenX(inf.pos.x);
      const sy = worldToScreenY(inf.pos.y);

      const g = svgEl('g', { transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})` });
      g.append(
        svgEl('circle', {
          r: 5.5,
          fill: '#FFFFFF',
          stroke: '#111214',
          'stroke-width': 2,
        }),
        svgEl('circle', {
          r: 1.7,
          fill: '#111214',
        }),
        svgEl('rect', {
          x: -17,
          y: 10,
          width: 34,
          height: 19,
          rx: 4,
          fill: 'rgba(255, 255, 255, 0.94)',
          stroke: '#E4E4E0',
          'stroke-width': 1,
        }),
        svgEl(
          'text',
          {
            x: 0,
            y: 23,
            'text-anchor': 'middle',
            'font-size': 12,
            'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
            'font-weight': 600,
            fill: '#111214',
          },
          'κ=0',
        ),
      );
      nodes.push(g);
    }

    inflectionLayer.replaceChildren(...nodes);
  }

  const SANS_FONT_STACK =
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', system-ui, sans-serif";

  interface ScreenRect {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  function estimateSansPillWidth(text: string): number {
    let w = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ' ') w += 3.6;
      else if ('ijlI1.,·′'.includes(ch)) w += 3.6;
      else if ('frt()-+'.includes(ch)) w += 4.8;
      else if ('mwMW@'.includes(ch)) w += 9.6;
      else if (ch >= 'A' && ch <= 'Z') w += 7.8;
      else w += 6.6;
    }
    return Math.max(42, Math.ceil(w + 14));
  }

  function pointToRectDist(px: number, py: number, r: ScreenRect): number {
    const dx = px < r.x ? r.x - px : px > r.x + r.w ? px - (r.x + r.w) : 0;
    const dy = py < r.y ? r.y - py : py > r.y + r.h ? py - (r.y + r.h) : 0;
    return Math.hypot(dx, dy);
  }

  function rectOverlapArea(a: ScreenRect, b: ScreenRect, pad = 0): number {
    const ox = Math.min(a.x + a.w + pad, b.x + b.w) - Math.max(a.x - pad, b.x);
    if (ox <= 0) return 0;
    const oy = Math.min(a.y + a.h + pad, b.y + b.h) - Math.max(a.y - pad, b.y);
    return oy > 0 ? ox * oy : 0;
  }

  function sampleSpineScreenPoints(): Vec2[] {
    const tel = result.telemetry;
    const n = tel.length;
    if (n === 0) return [];
    const maxPts = 56;
    const stride = Math.max(1, Math.floor(n / maxPts));
    const pts: Vec2[] = [];
    for (let i = 0; i < n; i += stride) {
      pts.push({ x: worldToScreenX(tel[i].x), y: worldToScreenY(tel[i].y) });
    }
    if ((n - 1) % stride !== 0) {
      pts.push({ x: worldToScreenX(tel[n - 1].x), y: worldToScreenY(tel[n - 1].y) });
    }
    return pts;
  }

  function placeRestHandleLabel(
    h: ResolvedHandle,
    geom: HandleScreenGeom,
    pillW: number,
    pillH: number,
    spinePts: Vec2[],
    allEntries: Array<{ handle: ResolvedHandle; geom: HandleScreenGeom }>,
    junctionPts: Vec2[],
    placedRects: ScreenRect[],
    chromeBoxes: ScreenRect[],
  ): ScreenRect {
    const gap = 14;
    const hw = pillW * 0.5;
    const hh = pillH * 0.5;
    const normDir = (x: number, y: number): Vec2 => {
      const len = Math.hypot(x, y);
      return len > 1e-4 ? { x: x / len, y: y / len } : { x: 1, y: 0 };
    };

    const dirs: Vec2[] = [];
    if (h.guideKind === 'ray') {
      const u = normDir(geom.ux, geom.uy);
      const pL: Vec2 = { x: -u.y, y: u.x };
      const pR: Vec2 = { x: u.y, y: -u.x };
      dirs.push(
        u,
        normDir(u.x + pL.x * 1.15, u.y + pL.y * 1.15),
        normDir(u.x + pR.x * 1.15, u.y + pR.y * 1.15),
        pL,
        pR,
        { x: -u.x, y: -u.y },
      );
    } else if (h.kind === 'scalar') {
      const originWorld = h.railOrigin ?? h.anchor;
      const ox = worldToScreenX(originWorld.x);
      const oy = worldToScreenY(originWorld.y);
      const vx = geom.tipX - ox;
      const vy = geom.tipY - oy;
      const vLen = Math.hypot(vx, vy);
      const axisWorld = unitVec2(h.railAxis, { x: 1, y: 0 });
      const d0 =
        vLen > 4 ? { x: vx / vLen, y: vy / vLen } : normDir(axisWorld.x, -axisWorld.y);
      const pL: Vec2 = { x: -d0.y, y: d0.x };
      const pR: Vec2 = { x: d0.y, y: -d0.x };
      dirs.push(
        d0,
        normDir(d0.x + pL.x * 0.85, d0.y + pL.y * 0.85),
        normDir(d0.x + pR.x * 0.85, d0.y + pR.y * 0.85),
        pL,
        pR,
        { x: -d0.x, y: -d0.y },
      );
    } else {
      dirs.push(
        { x: 1, y: 0 },
        { x: 0, y: -1 },
        normDir(1, -1),
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        normDir(-1, -1),
        normDir(1, 1),
        normDir(-1, 1),
      );
    }

    const minX = 8;
    const maxX = Math.max(8, vpW - pillW - 8);
    const minY = 8;
    const maxY = Math.max(8, vpH - pillH - 8);
    const shaftMidX = 0.5 * (geom.ax + geom.tipX);
    const shaftMidY = 0.5 * (geom.ay + geom.tipY);

    let bestRect: ScreenRect = {
      x: clamp(geom.tipX + gap, minX, maxX),
      y: clamp(geom.tipY - hh, minY, maxY),
      w: pillW,
      h: pillH,
    };
    let bestScore = Infinity;

    for (let idx = 0; idx < dirs.length; idx++) {
      const d = dirs[idx];
      const ax = Math.abs(d.x);
      const ay = Math.abs(d.y);
      const t = Math.min(
        ax > 1e-4 ? (hw + gap) / ax : Infinity,
        ay > 1e-4 ? (hh + gap) / ay : Infinity,
      );
      const rawX = geom.tipX + d.x * t - hw;
      const rawY = geom.tipY + d.y * t - hh;
      const rect: ScreenRect = {
        x: clamp(rawX, minX, maxX),
        y: clamp(rawY, minY, maxY),
        w: pillW,
        h: pillH,
      };

      let score = idx * 2.5;

      // Penalize clamping that pushed the pill back onto its own handle grip
      const dSelf = pointToRectDist(geom.tipX, geom.tipY, rect);
      if (dSelf < 10) {
        score += 500 + (10 - dSelf) * 20;
      }

      // Avoid sitting over the handle's own arrow shaft
      if (h.guideKind === 'ray') {
        const dShaft = pointToRectDist(shaftMidX, shaftMidY, rect);
        if (dShaft < 10) {
          score += (10 - dShaft) * 5;
        }
      }

      // Strongly avoid sitting on top of the black spine curve
      let minSpineDist = Infinity;
      for (let i = 0; i < spinePts.length; i++) {
        const ds = pointToRectDist(spinePts[i].x, spinePts[i].y, rect);
        if (ds < minSpineDist) minSpineDist = ds;
      }
      if (minSpineDist < 11) {
        score += (11 - minSpineDist) * 32;
      }

      // Avoid colliding with other handle grips
      for (let i = 0; i < allEntries.length; i++) {
        const other = allEntries[i];
        if (other.handle.id === h.id) continue;
        const dg = pointToRectDist(other.geom.tipX, other.geom.tipY, rect);
        if (dg < 14) {
          score += (14 - dg) * 24;
        }
      }

      // Avoid G0–G3 junction pills
      for (let i = 0; i < junctionPts.length; i++) {
        const dj = pointToRectDist(junctionPts[i].x, junctionPts[i].y, rect);
        if (dj < 22) {
          score += (22 - dj) * 14;
        }
      }

      // Avoid overlapping previously placed rest micro-labels
      for (let i = 0; i < placedRects.length; i++) {
        const overlap = rectOverlapArea(rect, placedRects[i], 4);
        if (overlap > 0) {
          score += 240 + overlap * 0.6;
        }
      }

      // Avoid viewport chrome (HUD, camera controls, scale bar)
      for (let i = 0; i < chromeBoxes.length; i++) {
        if (rectOverlapArea(rect, chromeBoxes[i], 4) > 0) {
          score += 180;
        }
      }

      if (score < bestScore) {
        bestScore = score;
        bestRect = rect;
      }
    }

    placedRects.push(bestRect);
    return bestRect;
  }

  function createRestHandleLabel(
    rect: ScreenRect,
    text: string,
    handleId: string,
    opacity: number,
  ): SVGGElement {
    const g = svgEl('g', {
      class: 'spine-handle-rest-label',
      'data-handle-label-for': handleId,
      transform: `translate(${rect.x.toFixed(1)} ${rect.y.toFixed(1)})`,
      'pointer-events': 'none',
      opacity,
    });
    g.append(
      svgEl('rect', {
        x: 0,
        y: 0,
        width: rect.w,
        height: rect.h,
        rx: 5,
        fill: 'rgba(255, 255, 255, 0.9)',
        stroke: '#E4E4E0',
        'stroke-width': 1,
      }),
      svgEl(
        'text',
        {
          x: (rect.w * 0.5).toFixed(1),
          y: 14,
          'text-anchor': 'middle',
          'font-size': 12,
          'font-family': SANS_FONT_STACK,
          'font-weight': 500,
          fill: '#3F434D',
        },
        text,
      ),
    );
    return g;
  }

  function createFloatingValuePill(
    anchorX: number,
    anchorY: number,
    text: string,
    color: string,
  ): SVGGElement {
    const estW = Math.max(54, Math.ceil(text.length * 7.3 + 26));
    const pillH = 22;
    const rawX = anchorX + 18;
    const rawY = anchorY - 26;
    const px = clamp(rawX + estW > vpW - 8 ? anchorX - estW - 18 : rawX, 8, Math.max(8, vpW - estW - 8));
    const py = clamp(rawY, 44, Math.max(44, vpH - pillH - 42));

    const g = svgEl('g', {
      transform: `translate(${px.toFixed(1)} ${py.toFixed(1)})`,
      class: 'spine-handle-pill',
    });
    g.append(
      svgEl('rect', {
        x: 0,
        y: 0,
        width: estW,
        height: pillH,
        rx: 5,
        fill: 'rgba(255, 255, 255, 0.96)',
        stroke: color,
        'stroke-width': 1.25,
      }),
      svgEl('circle', {
        cx: 9,
        cy: pillH * 0.5,
        r: 2.8,
        fill: color,
      }),
      svgEl(
        'text',
        {
          x: 17,
          y: 15,
          'font-size': 12,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          'font-weight': 600,
          fill: '#111214',
        },
        text,
      ),
    );
    return g;
  }

  function findJunctionExteriorOffset(pos: Vec2, linkIndex?: number): Vec2 {
    const tel = result.telemetry;
    let chosen: SpineTelemetryPoint | null = null;
    if (typeof linkIndex === 'number') {
      for (let i = 0; i < tel.length; i++) {
        if (tel[i].linkIndex === linkIndex) {
          chosen = tel[i];
          break;
        }
      }
    }
    if (!chosen && tel.length > 0) {
      let bestD = Infinity;
      for (let i = 0; i < tel.length; i++) {
        const d = Math.hypot(tel[i].x - pos.x, tel[i].y - pos.y);
        if (d < bestD) {
          bestD = d;
          chosen = tel[i];
        }
      }
    }
    if (!chosen) return { x: 10, y: -14 };
    // Exterior normal in screen space (opposite curvature side when curving, else left normal)
    const dirSign = chosen.kappa > 1e-4 ? -1 : 1;
    const nxScreen = -Math.sin(chosen.thetaRad) * dirSign;
    const nyScreen = -Math.cos(chosen.thetaRad) * dirSign;
    return { x: nxScreen * 16, y: nyScreen * 16 };
  }

  function renderGuides(): void {
    const backNodes: SVGElement[] = [];
    const frontNodes: SVGElement[] = [];

    if (overlays.guides && result.guides.length > 0) {
      // Subtle shaded corridor fill when exactly 2 wall polylines exist
      const walls = result.guides.filter(
        (g): g is Extract<SpineConstructionGuide, { kind: 'polyline' }> =>
          g.kind === 'polyline' && g.role === 'wall' && g.points.length >= 2,
      );
      if (walls.length === 2) {
        let d = '';
        walls[0].points.forEach((p, idx) => {
          d += `${idx === 0 ? 'M' : 'L'}${worldToScreenX(p.x).toFixed(1)} ${worldToScreenY(p.y).toFixed(1)}`;
        });
        for (let i = walls[1].points.length - 1; i >= 0; i--) {
          const p = walls[1].points[i];
          d += `L${worldToScreenX(p.x).toFixed(1)} ${worldToScreenY(p.y).toFixed(1)}`;
        }
        d += 'Z';
        backNodes.push(
          svgEl('path', {
            d,
            fill: 'rgba(14, 116, 144, 0.045)',
            stroke: 'none',
          }),
        );
      }

      for (const g of result.guides) {
        if (g.kind === 'polyline') {
          if (g.points.length < 2) continue;
          let d = '';
          g.points.forEach((p, idx) => {
            d += `${idx === 0 ? 'M' : 'L'}${worldToScreenX(p.x).toFixed(1)} ${worldToScreenY(p.y).toFixed(1)}`;
          });
          const stroke =
            g.role === 'wall' ? '#0E7490' : g.role === 'axis' ? '#9C9FA8' : '#8A8D96';
          const dash = g.dashed ? (g.role === 'wall' ? '6 4' : '4 4') : '';
          backNodes.push(
            svgEl('path', {
              d,
              fill: 'none',
              stroke,
              'stroke-width': g.role === 'wall' ? 1.5 : 1.1,
              ...(dash ? { 'stroke-dasharray': dash } : {}),
            }),
          );
        } else if (g.kind === 'circle') {
          const cx = worldToScreenX(g.center.x);
          const cy = worldToScreenY(g.center.y);
          const r = Math.max(2, g.radiusMm * cam.scale);
          const isOrbit = g.role === 'orbit';
          backNodes.push(
            svgEl('circle', {
              cx: cx.toFixed(1),
              cy: cy.toFixed(1),
              r: r.toFixed(1),
              fill: isOrbit ? 'none' : 'rgba(4, 120, 87, 0.05)',
              stroke: isOrbit ? '#7C3AED' : '#047857',
              'stroke-width': isOrbit ? 1.1 : 1.2,
              'stroke-dasharray': isOrbit ? '4 4' : '3.5 3',
              opacity: isOrbit ? 0.45 : 0.9,
            }),
          );
        } else if (g.kind === 'ray' && !g.handle && !g.draggableId) {
          // Static non-draggable construction ray
          const x1 = worldToScreenX(g.from.x);
          const y1 = worldToScreenY(g.from.y);
          const x2 = worldToScreenX(g.to.x);
          const y2 = worldToScreenY(g.to.y);
          const color =
            g.role === 'force' ? '#B45309' : g.role === 'end' ? '#4338CA' : '#1D4ED8';
          const markerId =
            g.role === 'force' ? mForceId : g.role === 'end' ? mEndId : mStartId;

          frontNodes.push(
            svgEl('line', {
              x1: x1.toFixed(1),
              y1: y1.toFixed(1),
              x2: x2.toFixed(1),
              y2: y2.toFixed(1),
              stroke: color,
              'stroke-width': 1.8,
              'marker-end': `url(#${markerId})`,
            }),
          );
        } else if (g.kind === 'point' && !g.handle && !g.draggableId && g.role !== 'junction') {
          const sx = worldToScreenX(g.pos.x);
          const sy = worldToScreenY(g.pos.y);
          if (g.role === 'apex') {
            const aG = svgEl('g', { transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})` });
            aG.append(
              svgEl('polygon', {
                points: '0,-5.5 5.5,0 0,5.5 -5.5,0',
                fill: '#FFFFFF',
                stroke: '#7C3AED',
                'stroke-width': 1.8,
              }),
            );
            frontNodes.push(aG);
          } else {
            const ptColor = g.role === 'start' ? '#111214' : '#52555E';
            const pG = svgEl('g', { transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})` });
            pG.append(
              svgEl('circle', {
                r: g.role === 'start' ? 4.4 : 3.6,
                fill: '#FFFFFF',
                stroke: ptColor,
                'stroke-width': 2,
              }),
            );
            frontNodes.push(pG);
          }
        }
      }
    }

    // Clickable G0/G1/G2/G3 junction badges (shown whenever guides OR handles are active)
    if (overlays.guides || overlays.handles) {
      let autoJIdx = 1;
      for (const g of result.guides) {
        if (g.kind !== 'point' || g.role !== 'junction') continue;
        const jLinkIdx = typeof g.junctionLinkIndex === 'number' ? g.junctionLinkIndex : autoJIdx;
        autoJIdx++;
        const sx = worldToScreenX(g.pos.x);
        const sy = worldToScreenY(g.pos.y);
        const badgeColor = junctionColorForLabel(g.label);
        const isOpen = openJunctionLinkIndex === jLinkIdx;
        const isHovered = hoveredJunctionLinkIndex === jLinkIdx;
        const ext = findJunctionExteriorOffset(g.pos, jLinkIdx);

        const anchorGlyph =
          g.junctionAnchored === true ? ' ⚓' : g.junctionAnchored === false ? ' ≠' : '';
        // When the line does less than the label asks, the pill says what it got (list 145).
        const gotLess = g.junctionAchieved && g.label && g.junctionAchieved !== g.label ? ` → ${g.junctionAchieved}` : '';
        const pillText = `${g.label || 'G2'}${gotLess}${anchorGlyph}`;
        const pillW = Math.max(38, Math.round(pillText.length * 7.4 + 14));
        const pillH = 22;

        // Place pill center along exterior offset so it clears the curve
        const pillCx = ext.x * 1.45;
        const pillCy = ext.y * 1.45;
        const pillX = pillCx - pillW * 0.5;
        const pillY = pillCy - pillH * 0.5;

        const jG = svgEl('g', {
          class: `spine-junction-pill${isOpen ? ' is-open' : ''}${isHovered ? ' is-hovered' : ''}`,
          transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`,
          'data-junction-link': jLinkIdx,
        });
        jG.style.cursor = 'pointer';

        jG.append(
          // Generous touch/pointer hit zone on the joint itself
          svgEl('circle', { r: 16, fill: 'transparent' }),
          // Delicate leader line to badge
          svgEl('line', {
            x1: 0,
            y1: 0,
            x2: (pillCx * 0.65).toFixed(1),
            y2: (pillCy * 0.65).toFixed(1),
            stroke: badgeColor,
            'stroke-width': 1,
            opacity: 0.45,
          }),
          // Joint node halo when open/hovered
          ...(isOpen || isHovered
            ? [
                svgEl('circle', {
                  r: 10,
                  fill: hexToRgba(badgeColor, isOpen ? 0.18 : 0.11),
                }),
              ]
            : []),
          svgEl('circle', {
            r: 5,
            fill: isOpen ? badgeColor : '#FFFFFF',
            stroke: badgeColor,
            'stroke-width': 2.2,
          }),
          // Clickable rounded pill (rx=10)
          svgEl('rect', {
            x: pillX.toFixed(1),
            y: pillY.toFixed(1),
            width: pillW,
            height: pillH,
            rx: 10,
            fill: isOpen ? badgeColor : 'rgba(255, 255, 255, 0.96)',
            stroke: badgeColor,
            'stroke-width': isOpen || isHovered ? 1.8 : 1.25,
          }),
          svgEl(
            'text',
            {
              x: pillCx.toFixed(1),
              y: (pillCy + 4.2).toFixed(1),
              'text-anchor': 'middle',
              'font-size': 12,
              'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
              'font-weight': 700,
              fill: isOpen ? '#FFFFFF' : badgeColor,
            },
            pillText,
          ),
        );

        frontNodes.push(jG);
      }
    }

    guideBackLayer.replaceChildren(...backNodes);
    guideFrontLayer.replaceChildren(...frontNodes);
  }

  function renderProtractorFeedback(
    h: ResolvedHandle,
    geom: HandleScreenGeom,
    isDragging: boolean,
  ): SVGElement[] {
    const nodes: SVGElement[] = [];
    const r = 24;
    const baseRad =
      isDragging && interaction?.kind === 'handle' && interaction.id === h.id
        ? (interaction.frozenBaseAngleRad ?? h.baseAngleRad ?? 0)
        : (h.baseAngleRad ?? 0);
    const curRad = geom.angWorld;
    const dAng = wrapAngle(curRad - baseRad);

    // Subtle full dashed protractor ring or cone limits
    if (typeof h.coneHalfAngleDeg === 'number' && h.coneHalfAngleDeg > 0 && h.coneHalfAngleDeg < 180) {
      const coneRad = h.coneHalfAngleDeg * DEG;
      const aMin = baseRad - coneRad;
      const aMax = baseRad + coneRad;
      const xMin = geom.ax + Math.cos(aMin) * r;
      const yMin = geom.ay - Math.sin(aMin) * r;
      const xMax = geom.ax + Math.cos(aMax) * r;
      const yMax = geom.ay - Math.sin(aMax) * r;
      const largeCone = coneRad * 2 > Math.PI ? 1 : 0;
      nodes.push(
        svgEl('path', {
          d: `M${xMin.toFixed(1)} ${yMin.toFixed(1)} A${r} ${r} 0 ${largeCone} 0 ${xMax.toFixed(1)} ${yMax.toFixed(1)}`,
          fill: 'none',
          stroke: 'rgba(17, 18, 20, 0.28)',
          'stroke-width': 1.2,
          'stroke-dasharray': '3 3',
        }),
        svgEl('line', {
          x1: (geom.ax + Math.cos(aMin) * (r - 4)).toFixed(1),
          y1: (geom.ay - Math.sin(aMin) * (r - 4)).toFixed(1),
          x2: (geom.ax + Math.cos(aMin) * (r + 5)).toFixed(1),
          y2: (geom.ay - Math.sin(aMin) * (r + 5)).toFixed(1),
          stroke: '#8A8D96',
          'stroke-width': 1.2,
        }),
        svgEl('line', {
          x1: (geom.ax + Math.cos(aMax) * (r - 4)).toFixed(1),
          y1: (geom.ay - Math.sin(aMax) * (r - 4)).toFixed(1),
          x2: (geom.ax + Math.cos(aMax) * (r + 5)).toFixed(1),
          y2: (geom.ay - Math.sin(aMax) * (r + 5)).toFixed(1),
          stroke: '#8A8D96',
          'stroke-width': 1.2,
        }),
      );
    } else {
      nodes.push(
        svgEl('circle', {
          cx: geom.ax.toFixed(1),
          cy: geom.ay.toFixed(1),
          r,
          fill: 'none',
          stroke: 'rgba(17, 18, 20, 0.22)',
          'stroke-width': 1.1,
          'stroke-dasharray': '3 3',
        }),
      );
    }

    // 0-degree reference tick along baseRad
    const rx0 = geom.ax + Math.cos(baseRad) * (r - 6);
    const ry0 = geom.ay - Math.sin(baseRad) * (r - 6);
    const rx1 = geom.ax + Math.cos(baseRad) * (r + 6);
    const ry1 = geom.ay - Math.sin(baseRad) * (r + 6);
    nodes.push(
      svgEl('line', {
        x1: rx0.toFixed(1),
        y1: ry0.toFixed(1),
        x2: rx1.toFixed(1),
        y2: ry1.toFixed(1),
        stroke: '#8A8D96',
        'stroke-width': 1.3,
      }),
    );

    // Tinted sector wedge + dashed arc from baseRad to curRad
    if (Math.abs(dAng) > 0.015) {
      const xStart = geom.ax + Math.cos(baseRad) * r;
      const yStart = geom.ay - Math.sin(baseRad) * r;
      const xEnd = geom.ax + Math.cos(curRad) * r;
      const yEnd = geom.ay - Math.sin(curRad) * r;
      // In screen y-down space, +dAng (math CCW) is SVG sweep=0
      const sweep = dAng >= 0 ? 0 : 1;
      const largeArc = Math.abs(dAng) > Math.PI ? 1 : 0;

      nodes.push(
        svgEl('path', {
          d: `M${geom.ax.toFixed(1)} ${geom.ay.toFixed(1)} L${xStart.toFixed(1)} ${yStart.toFixed(1)} A${r} ${r} 0 ${largeArc} ${sweep} ${xEnd.toFixed(1)} ${yEnd.toFixed(1)} Z`,
          fill: hexToRgba(h.color, 0.08),
          stroke: 'none',
        }),
        svgEl('path', {
          d: `M${xStart.toFixed(1)} ${yStart.toFixed(1)} A${r} ${r} 0 ${largeArc} ${sweep} ${xEnd.toFixed(1)} ${yEnd.toFixed(1)}`,
          fill: 'none',
          stroke: h.color,
          'stroke-width': 1.5,
          'stroke-dasharray': '3.5 2.5',
        }),
      );
    }

    return nodes;
  }

  function renderScalarRailFeedback(
    h: ResolvedHandle,
    geom: HandleScreenGeom,
    isDragging: boolean,
  ): SVGElement[] {
    const nodes: SVGElement[] = [];
    const activeDrag =
      isDragging && interaction?.kind === 'handle' && interaction.id === h.id ? interaction : null;
    const originWorld = activeDrag ? activeDrag.frozenAnchor : (h.railOrigin ?? h.anchor);
    const axisWorld = activeDrag
      ? unitVec2(activeDrag.frozenRailAxis, h.railAxis ?? { x: 1, y: 0 })
      : unitVec2(h.railAxis, { x: 1, y: 0 });

    const ox = worldToScreenX(originWorld.x);
    const oy = worldToScreenY(originWorld.y);
    // Screen unit axis (remember y-flip)
    const rx = axisWorld.x;
    const ry = -axisWorld.y;
    const px = -ry;
    const py = rx;

    const halfPx = clamp((h.railHalfSpanMm ?? 22) * cam.scale, 28, 128);
    const isOneSidedForce = h.kind === 'vector';
    const xA = isOneSidedForce ? ox : ox - rx * halfPx;
    const yA = isOneSidedForce ? oy : oy - ry * halfPx;
    const xB = ox + rx * halfPx;
    const yB = oy + ry * halfPx;

    nodes.push(
      // Dashed guide rail
      svgEl('line', {
        x1: xA.toFixed(1),
        y1: yA.toFixed(1),
        x2: xB.toFixed(1),
        y2: yB.toFixed(1),
        stroke: h.color,
        'stroke-width': 1.35,
        'stroke-dasharray': '4 3',
        opacity: 0.72,
      }),
      // End caps
      svgEl('line', {
        x1: (xA - px * 4).toFixed(1),
        y1: (yA - py * 4).toFixed(1),
        x2: (xA + px * 4).toFixed(1),
        y2: (yA + py * 4).toFixed(1),
        stroke: h.color,
        'stroke-width': 1.35,
        opacity: 0.72,
      }),
      svgEl('line', {
        x1: (xB - px * 4).toFixed(1),
        y1: (yB - py * 4).toFixed(1),
        x2: (xB + px * 4).toFixed(1),
        y2: (yB + py * 4).toFixed(1),
        stroke: h.color,
        'stroke-width': 1.35,
        opacity: 0.72,
      }),
      // Neutral origin tick (0 mark)
      svgEl('line', {
        x1: (ox - px * 5.5).toFixed(1),
        y1: (oy - py * 5.5).toFixed(1),
        x2: (ox + px * 5.5).toFixed(1),
        y2: (oy + py * 5.5).toFixed(1),
        stroke: '#111214',
        'stroke-width': 1.5,
        opacity: 0.55,
      }),
      svgEl('circle', {
        cx: ox.toFixed(1),
        cy: oy.toFixed(1),
        r: 2.5,
        fill: '#FFFFFF',
        stroke: h.color,
        'stroke-width': 1.3,
      }),
    );

    // Connecting line from rail origin to current diamond position
    if (!isOneSidedForce && Math.hypot(geom.tipX - ox, geom.tipY - oy) > 2) {
      nodes.push(
        svgEl('line', {
          x1: ox.toFixed(1),
          y1: oy.toFixed(1),
          x2: geom.tipX.toFixed(1),
          y2: geom.tipY.toFixed(1),
          stroke: h.color,
          'stroke-width': 1.7,
          opacity: 0.45,
        }),
      );
    }

    return nodes;
  }

  function renderHandles(): void {
    if (!overlays.handles || resolvedHandles.length === 0) {
      handleLayer.replaceChildren();
      handleFeedbackLayer.replaceChildren();
      return;
    }

    const activeId = interaction?.kind === 'handle' ? interaction.id : null;
    const engagedId = activeId ?? hoveredHandleId;
    const handleNodes: SVGElement[] = [];
    const restLabelNodes: SVGElement[] = [];
    const feedbackNodes: SVGElement[] = [];

    // Order rays before point handles so rings/diamonds sit cleanly on top of ray stems
    const ordered = [...resolvedHandles].sort((a, b) => {
      const rank = (h: ResolvedHandle) => (h.guideKind === 'ray' ? 0 : h.kind === 'scalar' ? 1 : 2);
      return rank(a) - rank(b);
    });

    const entries = ordered.map((handle) => ({
      handle,
      geom: getHandleScreenGeom(handle),
    }));

    for (const { handle: h, geom } of entries) {
      const isDragging = activeId === h.id;
      const isHovered = hoveredHandleId === h.id && activeId === null;
      const isEngaged = isDragging || isHovered;
      const handleOpacity = isEngaged
        ? 1
        : engagedId !== null
          ? h.dormant
            ? 0.28
            : 0.45
          : h.dormant
            ? 0.55
            : 1;

      if (h.kind === 'position') {
        const g = svgEl('g', {
          class: `spine-draggable-handle spine-handle-position${isDragging ? ' is-dragging' : ''}${isHovered ? ' is-hovered' : ''}`,
          transform: `translate(${geom.tipX.toFixed(1)} ${geom.tipY.toFixed(1)})`,
          'data-draggable-id': h.id,
          'data-handle-kind': h.kind,
          opacity: handleOpacity,
        });

        g.append(
          svgEl('circle', { r: 20, fill: 'transparent' }),
          svgEl('circle', {
            r: isEngaged ? 15 : 12,
            fill: hexToRgba(h.color, isDragging ? 0.2 : isHovered ? 0.14 : 0.08),
            stroke: 'none',
          }),
          svgEl('circle', {
            class: 'spine-handle-ring',
            r: 7,
            fill: '#FFFFFF',
            stroke: h.color,
            'stroke-width': isEngaged ? 2.8 : 2.2,
          }),
          svgEl('circle', {
            r: 2.5,
            fill: h.color,
          }),
        );
        handleNodes.push(g);

        if (isEngaged) {
          // Crosshair ticks + subtle reference drop-line + floating value pill
          const cx = geom.tipX;
          const cy = geom.tipY;
          const tickIn = 10;
          const tickOut = 15;
          feedbackNodes.push(
            svgEl('line', { x1: cx - tickOut, y1: cy, x2: cx - tickIn, y2: cy, stroke: h.color, 'stroke-width': 1.25, opacity: 0.7 }),
            svgEl('line', { x1: cx + tickIn, y1: cy, x2: cx + tickOut, y2: cy, stroke: h.color, 'stroke-width': 1.25, opacity: 0.7 }),
            svgEl('line', { x1: cx, y1: cy - tickOut, x2: cx, y2: cy - tickIn, stroke: h.color, 'stroke-width': 1.25, opacity: 0.7 }),
            svgEl('line', { x1: cx, y1: cy + tickIn, x2: cx, y2: cy + tickOut, stroke: h.color, 'stroke-width': 1.25, opacity: 0.7 }),
          );

          if (h.railOrigin) {
            const ox = worldToScreenX(h.railOrigin.x);
            const oy = worldToScreenY(h.railOrigin.y);
            feedbackNodes.push(
              svgEl('line', {
                x1: ox.toFixed(1),
                y1: oy.toFixed(1),
                x2: cx.toFixed(1),
                y2: cy.toFixed(1),
                stroke: 'rgba(17, 18, 20, 0.26)',
                'stroke-width': 1.15,
                'stroke-dasharray': '3.5 3',
              }),
            );
          } else if (Math.abs(h.pos.y) > 2) {
            const baseY = worldToScreenY(0);
            feedbackNodes.push(
              svgEl('line', {
                x1: cx.toFixed(1),
                y1: cy.toFixed(1),
                x2: cx.toFixed(1),
                y2: baseY.toFixed(1),
                stroke: 'rgba(17, 18, 20, 0.24)',
                'stroke-width': 1.15,
                'stroke-dasharray': '3.5 3',
              }),
            );
          }

          const liveText = h.valueText ?? h.shortLabel;
          if (liveText) {
            const pillText =
              isDragging && interaction?.kind === 'handle' && interaction.shiftKey && h.id === 'corridor-bend-length'
                ? `${liveText} · L bloccata`
                : liveText;
            feedbackNodes.push(createFloatingValuePill(cx, cy, pillText, h.color));
          }
        }
      } else if (h.kind === 'angle' || h.kind === 'vector') {
        const g = svgEl('g', {
          class: `spine-draggable-handle spine-handle-${h.kind}${h.dormant ? ' is-dormant' : ''}${isDragging ? ' is-dragging' : ''}${isHovered ? ' is-hovered' : ''}`,
          'data-draggable-id': h.id,
          'data-handle-kind': h.kind,
          opacity: handleOpacity,
        });

        const shaftEndX = geom.tipX - geom.ux * 7;
        const shaftEndY = geom.tipY - geom.uy * 7;
        const rotDeg = Math.atan2(geom.uy, geom.ux) * RAD_TO_DEG;

        // Shaft from anchor to kite notch
        g.append(
          svgEl('line', {
            x1: geom.ax.toFixed(1),
            y1: geom.ay.toFixed(1),
            x2: shaftEndX.toFixed(1),
            y2: shaftEndY.toFixed(1),
            stroke: h.color,
            'stroke-width': isEngaged ? 2.2 : 1.8,
            ...(h.dormant ? { 'stroke-dasharray': '4 3' } : {}),
            'pointer-events': 'none',
          }),
        );

        // Tip grip assembly (halo + 12x10 kite arrowhead + r=20 hit zone)
        const tipG = svgEl('g', {
          transform: `translate(${geom.tipX.toFixed(1)} ${geom.tipY.toFixed(1)})`,
        });
        tipG.append(
          svgEl('circle', { r: 20, fill: 'transparent' }),
          svgEl('circle', {
            r: isEngaged ? 15 : 12,
            fill: hexToRgba(h.color, isDragging ? 0.18 : isHovered ? 0.13 : 0.07),
            stroke: 'none',
          }),
          svgEl('path', {
            class: 'spine-handle-ring',
            d: 'M0,0 L-12,-5 L-9,0 L-12,5 Z',
            transform: `rotate(${rotDeg.toFixed(1)})`,
            fill: h.dormant ? '#FFFFFF' : h.color,
            stroke: h.dormant ? h.color : '#FFFFFF',
            'stroke-width': h.dormant ? 1.8 : 1.1,
            'stroke-linejoin': 'round',
          }),
        );
        g.append(tipG);
        handleNodes.push(g);

        if (isEngaged) {
          if (h.kind === 'vector' && h.railAxis) {
            feedbackNodes.push(...renderScalarRailFeedback(h, geom, isDragging));
          } else {
            feedbackNodes.push(...renderProtractorFeedback(h, geom, isDragging));
          }

          const liveText = h.valueText ?? h.shortLabel;
          if (liveText) {
            const snapTag =
              isDragging && interaction?.kind === 'handle' && interaction.shiftKey
                ? h.railAxis
                  ? ' · fine'
                  : ' · 5°'
                : '';
            feedbackNodes.push(
              createFloatingValuePill(geom.tipX, geom.tipY, `${liveText}${snapTag}`, h.color),
            );
          }
        }
      } else {
        // scalar diamond (◇)
        const axisWorld = unitVec2(h.railAxis, { x: 1, y: 0 });
        const rx = axisWorld.x;
        const ry = -axisWorld.y;
        const px = -ry;
        const py = rx;

        const g = svgEl('g', {
          class: `spine-draggable-handle spine-handle-scalar${isDragging ? ' is-dragging' : ''}${isHovered ? ' is-hovered' : ''}`,
          transform: `translate(${geom.tipX.toFixed(1)} ${geom.tipY.toFixed(1)})`,
          'data-draggable-id': h.id,
          'data-handle-kind': h.kind,
          opacity: handleOpacity,
        });

        g.append(
          svgEl('circle', { r: 20, fill: 'transparent' }),
          // Faint 16px axis tick-stub hinting slide direction at rest
          svgEl('line', {
            x1: (-rx * 9).toFixed(1),
            y1: (-ry * 9).toFixed(1),
            x2: (rx * 9).toFixed(1),
            y2: (ry * 9).toFixed(1),
            stroke: h.color,
            'stroke-width': 1.35,
            opacity: isEngaged ? 0.65 : 0.35,
          }),
          svgEl('line', {
            x1: (-rx * 9 - px * 2.5).toFixed(1),
            y1: (-ry * 9 - py * 2.5).toFixed(1),
            x2: (-rx * 9 + px * 2.5).toFixed(1),
            y2: (-ry * 9 + py * 2.5).toFixed(1),
            stroke: h.color,
            'stroke-width': 1.2,
            opacity: isEngaged ? 0.65 : 0.35,
          }),
          svgEl('line', {
            x1: (rx * 9 - px * 2.5).toFixed(1),
            y1: (ry * 9 - py * 2.5).toFixed(1),
            x2: (rx * 9 + px * 2.5).toFixed(1),
            y2: (ry * 9 + py * 2.5).toFixed(1),
            stroke: h.color,
            'stroke-width': 1.2,
            opacity: isEngaged ? 0.65 : 0.35,
          }),
          svgEl('circle', {
            r: isEngaged ? 15 : 12,
            fill: hexToRgba(h.color, isDragging ? 0.18 : isHovered ? 0.12 : 0.06),
            stroke: 'none',
          }),
          svgEl('polygon', {
            class: 'spine-handle-ring',
            points: '0,-6.5 6.5,0 0,6.5 -6.5,0',
            fill: '#FFFFFF',
            stroke: h.color,
            'stroke-width': isEngaged ? 2.6 : 2,
            'stroke-linejoin': 'round',
          }),
          svgEl('circle', {
            r: 1.8,
            fill: h.color,
          }),
        );
        handleNodes.push(g);

        if (isEngaged) {
          feedbackNodes.push(...renderScalarRailFeedback(h, geom, isDragging));
          const liveText = h.valueText ?? h.shortLabel;
          if (liveText) {
            const fineTag =
              isDragging && interaction?.kind === 'handle' && interaction.shiftKey
                ? ' · fine'
                : '';
            feedbackNodes.push(
              createFloatingValuePill(geom.tipX, geom.tipY, `${liveText}${fineTag}`, h.color),
            );
          }
        }
      }
    }

    // Whisper-quiet self-explanatory micro-labels for all handles at rest (active first, then dormant)
    const spinePts = sampleSpineScreenPoints();
    const junctionPts: Vec2[] = [];
    if (overlays.guides || overlays.handles) {
      for (const g of result.guides) {
        if (g.kind === 'point' && g.role === 'junction') {
          const sx = worldToScreenX(g.pos.x);
          const sy = worldToScreenY(g.pos.y);
          const ext = findJunctionExteriorOffset(g.pos, g.junctionLinkIndex);
          junctionPts.push({ x: sx + ext.x * 1.45, y: sy + ext.y * 1.45 });
        }
      }
    }
    const chromeBoxes: ScreenRect[] = [
      {
        x: 0,
        y: 0,
        w: overlays.curvatureComb || overlays.dkappaComb ? 280 : 108,
        h: 44,
      },
      { x: Math.max(0, vpW - 124), y: 0, w: 124, h: 46 },
      { x: 0, y: Math.max(0, vpH - 40), w: 175, h: 40 },
    ];
    const placedRects: ScreenRect[] = [];
    const labelOrder = [
      ...entries.filter((e) => !e.handle.dormant),
      ...entries.filter((e) => e.handle.dormant),
    ];

    for (const { handle: h, geom } of labelOrder) {
      // Hide static rest micro-label on the currently hovered/dragged handle (live value pill takes over)
      if (h.id === engagedId) continue;
      const rawLabel = h.shortLabel?.trim();
      if (!rawLabel) continue;
      const labelText = h.dormant ? `+ ${rawLabel}` : rawLabel;
      const pillW = estimateSansPillWidth(labelText);
      const pillH = 20;
      const rect = placeRestHandleLabel(
        h,
        geom,
        pillW,
        pillH,
        spinePts,
        entries,
        junctionPts,
        placedRects,
        chromeBoxes,
      );
      const labelOpacity =
        engagedId !== null ? (h.dormant ? 0.28 : 0.45) : h.dormant ? 0.55 : 1;
      restLabelNodes.push(createRestHandleLabel(rect, labelText, h.id, labelOpacity));
    }

    handleLayer.replaceChildren(...handleNodes, ...restLabelNodes);
    handleFeedbackLayer.replaceChildren(...feedbackNodes);
  }

  function renderHintBar(): void {
    let text = '';
    let isActiveHint = false;

    if (interaction?.kind === 'handle') {
      const h = handleMap.get(interaction.id);
      if (h) {
        isActiveHint = true;
        const valPrefix = h.valueText ? `${h.valueText} · ` : '';
        if (h.kind === 'scalar') {
          text = `${valPrefix}Shift: fine 0.3×${h.resetValue !== undefined ? ' · 2×clic: ripristina' : ''}`;
        } else if (h.kind === 'angle' && !h.railAxis) {
          text = `${valPrefix}Shift: scatti 5°${h.resetValue !== undefined ? ' · 2×clic: azzera' : ''}`;
        } else {
          text = `${valPrefix}${h.hint}`;
        }
      }
    } else if (hoveredHandleId !== null) {
      const h = handleMap.get(hoveredHandleId);
      if (h) {
        isActiveHint = true;
        text = h.hint;
      }
    } else if (hoveredJunctionLinkIndex !== null) {
      isActiveHint = true;
      text = `Clicca per modificare la giunzione del tratto ${hoveredJunctionLinkIndex + 1} (G0–G3 / aggancio)`;
    } else if (hoveredLinkIndex !== null && hoveredLinkIndex !== selectedLinkIndex) {
      isActiveHint = true;
      text = `Clicca sul tratto ${hoveredLinkIndex + 1} per selezionarlo`;
    }

    hintBar.hidden = !isActiveHint;
    hintBar.classList.toggle('is-active-hint', isActiveHint);
    hintTextEl.classList.toggle('is-active', isActiveHint);
    hintTextEl.classList.toggle('is-idle', !isActiveHint);
    hintTextEl.textContent = text;
  }

  function resolveFallbackPopoverState(linkIndex: number): SpineJunctionPopoverState | null {
    const boundaries = result.metadata.linkBoundaries as
      | Array<{
          linkIndex: number;
          label?: string;
          joinContinuity: 'G0' | 'G1' | 'G2' | 'G3';
          anchoredToJoin?: boolean;
          prevThetaRad?: number;
          prevKappaRadMm?: number;
          prevDkappaDsRadMm2?: number;
        }>
      | undefined;
    if (!Array.isArray(boundaries)) return null;
    const b = boundaries.find((item) => item.linkIndex === linkIndex);
    if (!b) return null;
    const prevSummary =
      typeof b.prevThetaRad === 'number' && typeof b.prevKappaRadMm === 'number'
        ? `θ ${formatSigned(b.prevThetaRad * RAD_TO_DEG, 1)}° · κ ${formatSigned(b.prevKappaRadMm * RAD_MM_TO_DEG_PER_CM, 1)} °/cm`
        : undefined;
    return {
      linkIndex,
      linkLabel: b.label || `Tratto ${linkIndex + 1}`,
      prevLinkLabel: `Tratto ${linkIndex}`,
      joinContinuity: b.joinContinuity,
      anchorGraphToJoin: Boolean(b.anchoredToJoin),
      cornerTurnDeg: 0,
      incomingSummary: prevSummary,
    };
  }

  function findJunctionWorldPos(linkIndex: number): Vec2 | null {
    for (const g of result.guides) {
      if (g.kind === 'point' && g.role === 'junction' && g.junctionLinkIndex === linkIndex) {
        return g.pos;
      }
    }
    const boundaries = result.metadata.linkBoundaries as
      | Array<{ linkIndex: number; pos: Vec2 }>
      | undefined;
    if (Array.isArray(boundaries)) {
      const b = boundaries.find((item) => item.linkIndex === linkIndex);
      if (b) return b.pos;
    }
    return null;
  }

  function closeJunctionPopover(): void {
    if (openJunctionLinkIndex === null) return;
    openJunctionLinkIndex = null;
    popoverEl.hidden = true;
    renderGuides();
  }

  function renderJunctionPopover(): void {
    if (openJunctionLinkIndex === null) {
      popoverEl.hidden = true;
      return;
    }

    const state =
      getJunctionPopoverState?.(openJunctionLinkIndex) ??
      resolveFallbackPopoverState(openJunctionLinkIndex);
    const jWorld = findJunctionWorldPos(openJunctionLinkIndex);

    if (!state || !jWorld) {
      openJunctionLinkIndex = null;
      popoverEl.hidden = true;
      return;
    }

    const canEdit = typeof onUpdateJunction === 'function';
    popTitleEl.textContent = `Giunzione T${state.linkIndex} → T${state.linkIndex + 1}`;
    popSubEl.textContent = `${state.prevLinkLabel} → ${state.linkLabel}`;

    for (const [lvl, btn] of popContBtns) {
      const active = state.joinContinuity === lvl;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.disabled = !canEdit;
    }

    const isG0 = state.joinContinuity === 'G0';
    popCornerWrap.hidden = !isG0;
    if (isG0) {
      if (document.activeElement !== popCornerSlider) {
        popCornerSlider.value = String(Math.round(state.cornerTurnDeg));
      }
      popCornerVal.textContent = `${formatSigned(state.cornerTurnDeg, 0)}°`;
      popCornerSlider.disabled = !canEdit;
    }

    popAnchorBtn.classList.toggle('is-active', state.anchorGraphToJoin);
    popAnchorBtn.setAttribute('aria-pressed', String(state.anchorGraphToJoin));
    popAnchorBtn.disabled = !canEdit;

    popFreeBtn.classList.toggle('is-active', !state.anchorGraphToJoin);
    popFreeBtn.setAttribute('aria-pressed', String(!state.anchorGraphToJoin));
    popFreeBtn.disabled = !canEdit;

    if (state.incomingSummary) {
      popTelemetryEl.hidden = false;
      popTelemetryEl.textContent = state.incomingSummary;
    } else {
      popTelemetryEl.hidden = true;
      popTelemetryEl.textContent = '';
    }

    popSelectLinkBtn.disabled = !canEdit && typeof onSelectLink !== 'function';
    popoverEl.hidden = false;

    // Edge-clamp popover strictly inside .spine-viewport-frame
    const jx = worldToScreenX(jWorld.x);
    const jy = worldToScreenY(jWorld.y);
    const popW = popoverEl.offsetWidth || 240;
    const popH = popoverEl.offsetHeight || 210;
    let left = jx + 18;
    if (left + popW > vpW - 10) {
      left = jx - popW - 18;
    }
    left = clamp(left, 10, Math.max(10, vpW - popW - 10));
    const top = clamp(jy - 28, 44, Math.max(44, vpH - popH - 46));
    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
  }

  function renderHud(hoverPt: SpineTelemetryPoint | null): void {
    const items: Array<{ key: string; val: string; cls?: string }> = [];
    const showFullSummary = overlays.curvatureComb || overlays.dkappaComb;

    if (hoverPt) {
      const thDeg = hoverPt.thetaRad * RAD_TO_DEG;
      const kDegCm = hoverPt.kappa * RAD_MM_TO_DEG_PER_CM;
      const dkDegCm2 = hoverPt.dkappaDs * RAD_MM2_TO_DEG_PER_CM2;
      const absK = Math.abs(hoverPt.kappa);
      const rText = absK > 1e-4 && 1 / absK < 999.5 ? `${(1 / absK).toFixed(1)} mm` : '∞';
      items.push(
        { key: 's', val: `${hoverPt.sMm.toFixed(1)} mm` },
        { key: 'θ', val: `${formatSigned(thDeg, 1)}°` },
        {
          key: 'κ',
          val: `${formatSigned(kDegCm, 1)} °/cm`,
          cls: hoverPt.kappa > 1e-4 ? 'is-pos' : hoverPt.kappa < -1e-4 ? 'is-neg' : '',
        },
        { key: 'κ′', val: `${formatSigned(dkDegCm2, 1)} °/cm²`, cls: 'is-teal' },
        { key: 'R', val: rText },
      );
    } else if (showFullSummary) {
      const maxKDegCm = result.maxAbsKappa * RAD_MM_TO_DEG_PER_CM;
      items.push(
        { key: 'L', val: `${result.arcLengthMm.toFixed(1)} mm` },
        { key: 'Δθ', val: `${formatSigned(result.totalTurningDeg, 1)}°` },
        { key: '|κ|max', val: `${maxKDegCm.toFixed(1)} °/cm` },
        { key: 'flessi', val: `${result.inflections.length}` },
      );
    } else {
      const lenStr =
        result.arcLengthMm < 10
          ? result.arcLengthMm.toFixed(1)
          : String(Math.round(result.arcLengthMm));
      items.push({ key: 'L', val: `${lenStr} mm` });
    }

    hudEl.classList.toggle('is-calm', !hoverPt && !showFullSummary);

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const span = document.createElement('span');
      span.className = 'spine-hud-item';
      const kEl = document.createElement('span');
      kEl.className = 'spine-hud-key';
      kEl.textContent = item.key;
      const vEl = document.createElement('span');
      vEl.className = `spine-hud-val${item.cls ? ` ${item.cls}` : ''}`;
      vEl.textContent = item.val;
      span.append(kEl, vEl);
      frag.append(span);
    }
    hudEl.replaceChildren(frag);
  }

  function renderOsculating(hoverPt: SpineTelemetryPoint | null): void {
    if (!overlays.osculating || !hoverPt) {
      osculatingLayer.replaceChildren();
      return;
    }

    const sx = worldToScreenX(hoverPt.x);
    const sy = worldToScreenY(hoverPt.y);
    const nodes: SVGElement[] = [];

    const absK = Math.abs(hoverPt.kappa);
    if (absK > 1e-4) {
      const radiusMm = 1 / absK;
      const radiusPx = radiusMm * cam.scale;
      const nx = -Math.sin(hoverPt.thetaRad);
      const ny = Math.cos(hoverPt.thetaRad);
      const cxWorld = hoverPt.x + (1 / hoverPt.kappa) * nx;
      const cyWorld = hoverPt.y + (1 / hoverPt.kappa) * ny;
      const cx = worldToScreenX(cxWorld);
      const cy = worldToScreenY(cyWorld);
      const oscColor = hoverPt.kappa >= 0 ? '#1D4ED8' : '#BE123C';
      const oscFill =
        hoverPt.kappa >= 0 ? 'rgba(29, 78, 216, 0.045)' : 'rgba(190, 18, 60, 0.045)';

      if (radiusPx <= 1600) {
        nodes.push(
          svgEl('circle', {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            r: radiusPx.toFixed(1),
            fill: oscFill,
            stroke: oscColor,
            'stroke-width': 1.35,
            'stroke-dasharray': '5 3.5',
          }),
          svgEl('line', {
            x1: sx.toFixed(1),
            y1: sy.toFixed(1),
            x2: cx.toFixed(1),
            y2: cy.toFixed(1),
            stroke: oscColor,
            'stroke-width': 1.1,
            'stroke-dasharray': '3 3',
            opacity: 0.75,
          }),
          svgEl('circle', {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            r: 2.8,
            fill: oscColor,
          }),
        );
      } else {
        const dirSign = hoverPt.kappa >= 0 ? 1 : -1;
        const capLen = 56;
        const rx = sx + -Math.sin(hoverPt.thetaRad) * dirSign * capLen;
        const ry = sy + -Math.cos(hoverPt.thetaRad) * dirSign * capLen;
        nodes.push(
          svgEl('line', {
            x1: sx.toFixed(1),
            y1: sy.toFixed(1),
            x2: rx.toFixed(1),
            y2: ry.toFixed(1),
            stroke: oscColor,
            'stroke-width': 1.1,
            'stroke-dasharray': '3 3',
            opacity: 0.55,
          }),
        );
      }
    }

    const tanLen = 30;
    const tx = sx + Math.cos(hoverPt.thetaRad) * tanLen;
    const ty = sy - Math.sin(hoverPt.thetaRad) * tanLen;
    nodes.push(
      svgEl('line', {
        x1: sx.toFixed(1),
        y1: sy.toFixed(1),
        x2: tx.toFixed(1),
        y2: ty.toFixed(1),
        stroke: '#111214',
        'stroke-width': 1.8,
        'marker-end': `url(#${mTanId})`,
      }),
      svgEl('circle', {
        cx: sx.toFixed(1),
        cy: sy.toFixed(1),
        r: 5.2,
        fill: '#111214',
        stroke: '#FFFFFF',
        'stroke-width': 2,
      }),
    );

    osculatingLayer.replaceChildren(...nodes);
  }

  function renderHoverElements(): void {
    const hu = effectiveHoverU();
    const hoverPt = hu !== null ? interpolateTelemetry(result.telemetry, hu) : null;
    renderOsculating(hoverPt);
    renderHud(hoverPt);
    thetaStrip?.strip.renderHover(hu, result.telemetry, thetaDegSeries);
    kappaStrip?.strip.renderHover(hu, result.telemetry, kappaDegCmSeries);
    dkappaStrip?.strip.renderHover(hu, result.telemetry, dkappaDegCm2Series);
  }

  function renderTelemetryData(): void {
    if (!showTelemetryStrips) return;
    const inflectionUs = result.inflections.map((inf) => inf.u);
    thetaStrip?.strip.renderData(result.telemetry, thetaDegSeries, 'ink', []);
    kappaStrip?.strip.renderData(result.telemetry, kappaDegCmSeries, 'signed-kappa', inflectionUs);
    dkappaStrip?.strip.renderData(result.telemetry, dkappaDegCm2Series, 'teal', []);
  }

  function renderViewport(): void {
    svg.setAttribute('viewBox', `0 0 ${vpW} ${vpH}`);
    renderGrid();
    renderDkappaComb();
    renderCurvatureComb();
    renderActiveLinkAndHits();
    renderSpine();
    renderInflections();
    renderGuides();
    renderHandles();
    renderScaleBar();
    renderHintBar();
    renderJunctionPopover();
    renderHoverElements();
  }

  // --- Closest Spine Point Lookup for Canvas Hover ---
  function findNearestHoverU(px: number, py: number): number | null {
    const tel = result.telemetry;
    if (tel.length < 2) return null;
    const hitRadiusSq = 28 * 28;
    let bestDistSq = hitRadiusSq;
    let bestU: number | null = null;

    for (let i = 0; i < tel.length - 1; i++) {
      const ax = worldToScreenX(tel[i].x);
      const ay = worldToScreenY(tel[i].y);
      const bx = worldToScreenX(tel[i + 1].x);
      const by = worldToScreenY(tel[i + 1].y);
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 1e-6 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
      const projX = ax + dx * t;
      const projY = ay + dy * t;
      const dSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestU = tel[i].u + (tel[i + 1].u - tel[i].u) * t;
      }
    }
    return bestU;
  }

  // --- Pointer, Double-Click, Keyboard & Wheel Events ---
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    const target = ev.target as Element | null;

    // 1. Check clickable G0-G3 junction pills first
    const junctionEl = target?.closest('[data-junction-link]');
    if (junctionEl && svg.contains(junctionEl)) {
      const idx = Number(junctionEl.getAttribute('data-junction-link'));
      if (Number.isFinite(idx)) {
        ev.preventDefault();
        ev.stopPropagation();
        openJunctionLinkIndex = openJunctionLinkIndex === idx ? null : idx;
        renderGuides();
        renderJunctionPopover();
        return;
      }
    }

    // Clicking anywhere else on the canvas closes open junction popover
    if (openJunctionLinkIndex !== null) {
      closeJunctionPopover();
    }

    // 2. Check direct-on-sign draggable handles
    const handleEl = target?.closest('[data-draggable-id]');
    if (overlays.handles && handleEl && svg.contains(handleEl)) {
      const id = handleEl.getAttribute('data-draggable-id');
      const h = id ? handleMap.get(id) : undefined;
      if (id && h) {
        ev.preventDefault();
        ev.stopPropagation();
        const local = clientToLocalPx(ev);
        const startWorldPos = screenToWorld(local.x, local.y);

        // Lock camera during & after handle drag (never auto-refit on drag or release)
        cameraUserMoved = true;

        // Suppress osculating circle immediately
        if (localHoverU !== null) {
          localHoverU = null;
          onHoverU?.(null);
        }

        const drag: HandleDragInteraction = {
          kind: 'handle',
          id,
          handleKind: h.kind,
          pointerId: ev.pointerId,
          startWorldPos,
          lastRawWorld: startWorldPos,
          accumDelta: { x: 0, y: 0 },
          lastEffectiveWorld: startWorldPos,
          frozenAnchor: { ...h.anchor },
          frozenRailAxis: h.railAxis ? { ...h.railAxis } : undefined,
          initialValue: h.initialValue,
          frozenBaseAngleRad: h.baseAngleRad,
          paramKeys: h.paramKeys,
          shiftKey: ev.shiftKey,
          altKey: ev.altKey,
          moved: false,
        };
        interaction = drag;
        svg.setPointerCapture(ev.pointerId);
        svg.classList.add('is-dragging-handle');
        notifyActiveHandle({ id, paramKeys: h.paramKeys, dragging: true });

        onDragHandle?.(id, startWorldPos, {
          id,
          phase: 'start',
          worldPos: startWorldPos,
          startWorldPos,
          deltaWorld: { x: 0, y: 0 },
          frozenAnchor: drag.frozenAnchor,
          frozenRailAxis: drag.frozenRailAxis,
          initialValue: drag.initialValue,
          frozenBaseAngleRad: drag.frozenBaseAngleRad,
          shiftKey: ev.shiftKey,
          altKey: ev.altKey,
        });

        renderHandles();
        renderHintBar();
        renderHoverElements();
        return;
      }
    }

    // 3. Check clickable link segments (click selects link, drag pans canvas seamlessly)
    const linkEl = target?.closest('[data-link-index]');
    const pendingLinkIndex =
      linkEl && svg.contains(linkEl) ? Number(linkEl.getAttribute('data-link-index')) : null;

    ev.preventDefault();
    interaction = {
      kind: 'pan',
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      startCx: cam.cx,
      startCy: cam.cy,
      pendingLinkIndex:
        pendingLinkIndex !== null && Number.isFinite(pendingLinkIndex) ? pendingLinkIndex : null,
      moved: false,
    };
    svg.setPointerCapture(ev.pointerId);
    svg.classList.add('is-panning');
  };

  const onPointerMove = (ev: PointerEvent) => {
    const local = clientToLocalPx(ev);

    if (interaction && ev.pointerId === interaction.pointerId) {
      ev.preventDefault();
      if (interaction.kind === 'handle') {
        const rawWorld = screenToWorld(local.x, local.y);
        const stepX = rawWorld.x - interaction.lastRawWorld.x;
        const stepY = rawWorld.y - interaction.lastRawWorld.y;
        interaction.lastRawWorld = rawWorld;
        interaction.shiftKey = ev.shiftKey;
        interaction.altKey = ev.altKey;

        if (
          Math.hypot(rawWorld.x - interaction.startWorldPos.x, rawWorld.y - interaction.startWorldPos.y) *
            cam.scale >
          1.5
        ) {
          interaction.moved = true;
        }

        let effectiveWorld: Vec2;
        let deltaWorld: Vec2;

        if (
          interaction.handleKind === 'scalar' ||
          (interaction.handleKind === 'vector' && interaction.frozenRailAxis)
        ) {
          // Incremental Shift 0.3x fine precision (zero jump when toggling Shift mid-drag)
          const mult = ev.shiftKey ? 0.3 : 1;
          interaction.accumDelta.x += stepX * mult;
          interaction.accumDelta.y += stepY * mult;
          deltaWorld = { x: interaction.accumDelta.x, y: interaction.accumDelta.y };
          effectiveWorld = {
            x: interaction.startWorldPos.x + deltaWorld.x,
            y: interaction.startWorldPos.y + deltaWorld.y,
          };
        } else if (
          (interaction.handleKind === 'angle' || interaction.handleKind === 'vector') &&
          !interaction.frozenRailAxis &&
          ev.shiftKey
        ) {
          // Shift snaps rotational angle / vector direction to clean 5-degree steps
          const baseRad = interaction.frozenBaseAngleRad ?? 0;
          const dx = rawWorld.x - interaction.frozenAnchor.x;
          const dy = rawWorld.y - interaction.frozenAnchor.y;
          const r = Math.max(1e-3, Math.hypot(dx, dy));
          const relDeg = wrapAngle(Math.atan2(dy, dx) - baseRad) * RAD_TO_DEG;
          const snappedRad = baseRad + Math.round(relDeg / 5) * 5 * DEG;
          effectiveWorld = {
            x: interaction.frozenAnchor.x + Math.cos(snappedRad) * r,
            y: interaction.frozenAnchor.y + Math.sin(snappedRad) * r,
          };
          deltaWorld = {
            x: effectiveWorld.x - interaction.startWorldPos.x,
            y: effectiveWorld.y - interaction.startWorldPos.y,
          };
        } else {
          effectiveWorld = {
            x: Math.round(rawWorld.x * 100) / 100,
            y: Math.round(rawWorld.y * 100) / 100,
          };
          deltaWorld = {
            x: effectiveWorld.x - interaction.startWorldPos.x,
            y: effectiveWorld.y - interaction.startWorldPos.y,
          };
        }

        interaction.lastEffectiveWorld = effectiveWorld;

        onDragHandle?.(interaction.id, effectiveWorld, {
          id: interaction.id,
          phase: 'move',
          worldPos: effectiveWorld,
          startWorldPos: interaction.startWorldPos,
          deltaWorld,
          frozenAnchor: interaction.frozenAnchor,
          frozenRailAxis: interaction.frozenRailAxis,
          initialValue: interaction.initialValue,
          frozenBaseAngleRad: interaction.frozenBaseAngleRad,
          shiftKey: ev.shiftKey,
          altKey: ev.altKey,
        });

        renderHandles();
        renderHintBar();
        return;
      }

      if (interaction.kind === 'pan') {
        const dx = ev.clientX - interaction.startClientX;
        const dy = ev.clientY - interaction.startClientY;
        if (Math.hypot(dx, dy) > 4) {
          interaction.moved = true;
          cameraUserMoved = true;
        }
        if (interaction.moved) {
          cam.cx = interaction.startCx - dx / cam.scale;
          cam.cy = interaction.startCy + dy / cam.scale;
          renderViewport();
        }
        return;
      }
    }

    // Idle hover hit-testing: handles -> junctions -> links -> spine osculating hover
    const target = ev.target as Element | null;
    const handleEl = overlays.handles ? target?.closest('[data-draggable-id]') : null;
    const nextHandleId =
      handleEl && svg.contains(handleEl) ? handleEl.getAttribute('data-draggable-id') : null;

    const junctionEl = nextHandleId ? null : target?.closest('[data-junction-link]');
    const rawJIdx =
      junctionEl && svg.contains(junctionEl)
        ? Number(junctionEl.getAttribute('data-junction-link'))
        : null;
    const nextJunctionIdx = rawJIdx !== null && Number.isFinite(rawJIdx) ? rawJIdx : null;

    const linkEl =
      nextHandleId || nextJunctionIdx !== null ? null : target?.closest('[data-link-index]');
    const rawLIdx =
      linkEl && svg.contains(linkEl) ? Number(linkEl.getAttribute('data-link-index')) : null;
    const nextLinkIdx = rawLIdx !== null && Number.isFinite(rawLIdx) ? rawLIdx : null;

    const handleChanged = nextHandleId !== hoveredHandleId;
    const junctionChanged = nextJunctionIdx !== hoveredJunctionLinkIndex;
    const linkChanged = nextLinkIdx !== hoveredLinkIndex;

    hoveredHandleId = nextHandleId;
    hoveredJunctionLinkIndex = nextJunctionIdx;
    hoveredLinkIndex = nextLinkIdx;

    if (handleChanged) {
      const h = nextHandleId ? handleMap.get(nextHandleId) : undefined;
      notifyActiveHandle(h ? { id: h.id, paramKeys: h.paramKeys, dragging: false } : null);
      renderHandles();
    }
    if (junctionChanged) {
      renderGuides();
    }
    if (linkChanged) {
      renderActiveLinkAndHits();
    }
    if (handleChanged || junctionChanged || linkChanged) {
      renderHintBar();
    }

    if (hoveredHandleId !== null || hoveredJunctionLinkIndex !== null) {
      if (localHoverU !== null) {
        localHoverU = null;
        renderHoverElements();
        onHoverU?.(null);
      } else if (handleChanged || junctionChanged) {
        renderHoverElements();
      }
      return;
    }

    const nextHover = findNearestHoverU(local.x, local.y);
    if (nextHover !== localHoverU) {
      localHoverU = nextHover;
      renderHoverElements();
      onHoverU?.(nextHover);
    } else if (handleChanged || junctionChanged) {
      renderHoverElements();
    }
  };

  const endInteraction = (ev: PointerEvent) => {
    if (!interaction || ev.pointerId !== interaction.pointerId) return;
    if (svg.hasPointerCapture(ev.pointerId)) {
      svg.releasePointerCapture(ev.pointerId);
    }
    const prev = interaction;
    interaction = null;
    svg.classList.remove('is-panning', 'is-dragging-handle');

    if (prev.kind === 'handle') {
      const deltaWorld: Vec2 = {
        x: prev.lastEffectiveWorld.x - prev.startWorldPos.x,
        y: prev.lastEffectiveWorld.y - prev.startWorldPos.y,
      };
      onDragHandle?.(prev.id, prev.lastEffectiveWorld, {
        id: prev.id,
        phase: 'end',
        worldPos: prev.lastEffectiveWorld,
        startWorldPos: prev.startWorldPos,
        deltaWorld,
        frozenAnchor: prev.frozenAnchor,
        frozenRailAxis: prev.frozenRailAxis,
        initialValue: prev.initialValue,
        frozenBaseAngleRad: prev.frozenBaseAngleRad,
        shiftKey: ev.shiftKey,
        altKey: ev.altKey,
      });
      notifyActiveHandle(null);
      if (typeof document.elementFromPoint === 'function') {
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        const hEl = overlays.handles ? under?.closest('[data-draggable-id]') : null;
        hoveredHandleId = hEl && svg.contains(hEl) ? hEl.getAttribute('data-draggable-id') : null;
      } else {
        hoveredHandleId = null;
      }
      renderHandles();
      renderHintBar();
      renderHoverElements();
      return;
    }

    if (prev.kind === 'pan' && !prev.moved && prev.pendingLinkIndex !== null) {
      selectedLinkIndex = prev.pendingLinkIndex;
      onSelectLink?.(prev.pendingLinkIndex);
      renderActiveLinkAndHits();
      renderHintBar();
    }
  };

  const onDoubleClick = (ev: MouseEvent) => {
    if (!overlays.handles) return;
    const target = ev.target as Element | null;
    const handleEl = target?.closest('[data-draggable-id]');
    if (!handleEl || !svg.contains(handleEl)) return;
    const id = handleEl.getAttribute('data-draggable-id');
    const h = id ? handleMap.get(id) : undefined;
    if (h && h.resetValue !== undefined) {
      ev.preventDefault();
      ev.stopPropagation();
      cameraUserMoved = true;
      onResetHandle?.(h.id, h.resetValue);
    }
  };

  const onPointerLeave = () => {
    if (interaction) return;
    let changed = false;
    if (hoveredHandleId !== null) {
      hoveredHandleId = null;
      notifyActiveHandle(null);
      renderHandles();
      changed = true;
    }
    if (hoveredJunctionLinkIndex !== null) {
      hoveredJunctionLinkIndex = null;
      renderGuides();
      changed = true;
    }
    if (hoveredLinkIndex !== null) {
      hoveredLinkIndex = null;
      renderActiveLinkAndHits();
      changed = true;
    }
    if (changed) {
      renderHintBar();
    }
    if (localHoverU !== null) {
      localHoverU = null;
      renderHoverElements();
      onHoverU?.(null);
    }
  };

  const onDocumentPointerDown = (ev: PointerEvent) => {
    if (openJunctionLinkIndex === null) return;
    const target = ev.target as Node | null;
    if (!target) return;
    if (popoverEl.contains(target)) return;
    if (target instanceof Element && target.closest('[data-junction-link]') && svg.contains(target)) {
      return;
    }
    closeJunctionPopover();
  };

  const onWindowKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && openJunctionLinkIndex !== null) {
      closeJunctionPopover();
    }
  };

  const zoomAt = (factor: number, anchorPx: Vec2) => {
    const before = screenToWorld(anchorPx.x, anchorPx.y);
    const nextScale = clamp(cam.scale * factor, 0.35, 80);
    if (Math.abs(nextScale - cam.scale) < 1e-6) return;
    cameraUserMoved = true;
    cam.scale = nextScale;
    const after = screenToWorld(anchorPx.x, anchorPx.y);
    cam.cx += before.x - after.x;
    cam.cy += before.y - after.y;
    renderViewport();
  };

  const onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    const local = clientToLocalPx(ev);
    const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
    zoomAt(factor, local);
  };

  const onZoomIn = () => zoomAt(1.25, { x: vpW * 0.5, y: vpH * 0.5 });
  const onZoomOut = () => zoomAt(1 / 1.25, { x: vpW * 0.5, y: vpH * 0.5 });
  const onFitClick = () => {
    cameraUserMoved = false;
    fitCamera();
    renderViewport();
  };

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', endInteraction);
  svg.addEventListener('pointercancel', endInteraction);
  svg.addEventListener('pointerleave', onPointerLeave);
  svg.addEventListener('dblclick', onDoubleClick);
  svg.addEventListener('wheel', onWheel, { passive: false });
  zoomInBtn.addEventListener('click', onZoomIn);
  zoomOutBtn.addEventListener('click', onZoomOut);
  fitBtn.addEventListener('click', onFitClick);
  popCloseBtn.addEventListener('click', closeJunctionPopover);
  document.addEventListener('pointerdown', onDocumentPointerDown);
  window.addEventListener('keydown', onWindowKeyDown);

  // Responsive viewport sizing
  const measureViewport = () => {
    const rect = frame.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width));
    const nextH = Math.max(240, Math.round(rect.height));
    if (nextW !== vpW || nextH !== vpH) {
      vpW = nextW;
      vpH = nextH;
      if (!cameraUserMoved && interaction?.kind !== 'handle') {
        fitCamera();
      }
      renderViewport();
    }
  };

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => measureViewport());
    resizeObserver.observe(frame);
  }

  // Initial measurement & render
  const initialRect = frame.getBoundingClientRect();
  if (initialRect.width > 0 && initialRect.height > 0) {
    vpW = Math.max(240, Math.round(initialRect.width));
    vpH = Math.max(240, Math.round(initialRect.height));
  }
  refreshHandleCache();
  recomputeTelemetrySeries();
  fitCamera();
  renderTelemetryData();
  renderViewport();

  return {
    update(patch: SpineCanvasViewUpdatePatch): void {
      const onlyHover =
        patch.hoverU !== undefined &&
        patch.result === undefined &&
        patch.overlays === undefined &&
        patch.selectedLinkIndex === undefined &&
        patch.autoFit !== true;

      if (patch.hoverU !== undefined) {
        externalHoverU = patch.hoverU;
      }
      if (onlyHover) {
        renderHoverElements();
        return;
      }

      let paradigmChanged = false;
      if (patch.overlays !== undefined) {
        overlays = { ...overlays, ...patch.overlays };
      }
      if (patch.selectedLinkIndex !== undefined) {
        selectedLinkIndex = patch.selectedLinkIndex;
      }
      if (patch.result !== undefined) {
        paradigmChanged = patch.result.paradigmId !== result.paradigmId;
        result = patch.result;
        if (
          patch.selectedLinkIndex === undefined &&
          typeof result.metadata.selectedLinkIndex === 'number'
        ) {
          selectedLinkIndex = result.metadata.selectedLinkIndex as number;
        }
        refreshHandleCache();
        recomputeTelemetrySeries();
        renderTelemetryData();
      }

      if (paradigmChanged) {
        openJunctionLinkIndex = null;
        popoverEl.hidden = true;
        hoveredHandleId = null;
        hoveredJunctionLinkIndex = null;
        hoveredLinkIndex = null;
        notifyActiveHandle(null);
      }

      // Strictly refit ONLY on explicit autoFit or paradigm change — NEVER on handle drag/release!
      if (patch.autoFit === true || paradigmChanged) {
        cameraUserMoved = false;
        fitCamera();
      }

      renderViewport();
    },

    fitToBounds(): void {
      cameraUserMoved = false;
      fitCamera();
      renderViewport();
    },

    getOverlays(): SpineOverlayFlags {
      return { ...overlays };
    },

    destroy(): void {
      resizeObserver?.disconnect();
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('pointermove', onPointerMove);
      svg.removeEventListener('pointerup', endInteraction);
      svg.removeEventListener('pointercancel', endInteraction);
      svg.removeEventListener('pointerleave', onPointerLeave);
      svg.removeEventListener('dblclick', onDoubleClick);
      svg.removeEventListener('wheel', onWheel);
      zoomInBtn.removeEventListener('click', onZoomIn);
      zoomOutBtn.removeEventListener('click', onZoomOut);
      fitBtn.removeEventListener('click', onFitClick);
      popCloseBtn.removeEventListener('click', closeJunctionPopover);
      document.removeEventListener('pointerdown', onDocumentPointerDown);
      window.removeEventListener('keydown', onWindowKeyDown);
      thetaStrip?.destroy();
      kappaStrip?.destroy();
      dkappaStrip?.destroy();
      container.replaceChildren();
    },
  };
}
