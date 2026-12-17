/**
 * Interactive Pure-White Atelier Spine Viewport, Differential Overlays,
 * 3-Strip Synchronized Differential Telemetry, and Thumbnail Renderer.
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
  type SpineTelemetryPoint,
} from '../core/spineRules';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RAD_TO_DEG = 180 / Math.PI;
/** 1 rad/mm^2 in deg/cm^2 = (180 / pi) * 100. */
const RAD_MM2_TO_DEG_PER_CM2 = RAD_TO_DEG * 100;

export interface SpineOverlayFlags {
  curvatureComb: boolean;
  dkappaComb: boolean;
  inflections: boolean;
  osculating: boolean;
  guides: boolean;
  grid: boolean;
}

export const DEFAULT_SPINE_OVERLAY_FLAGS: SpineOverlayFlags = {
  curvatureComb: true,
  dkappaComb: false,
  inflections: true,
  osculating: true,
  guides: true,
  grid: true,
};

export interface SpineCanvasViewOptions {
  result: PureSpineResult;
  overlays?: Partial<SpineOverlayFlags>;
  hoverU?: number | null;
  onDragHandle?: (id: string, worldPos: Vec2) => void;
  onHoverU?: (u: number | null) => void;
}

export interface SpineCanvasViewUpdatePatch {
  result?: PureSpineResult;
  overlays?: Partial<SpineOverlayFlags>;
  hoverU?: number | null;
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

type InteractionState =
  | { kind: 'handle'; id: string; pointerId: number }
  | {
      kind: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startCx: number;
      startCy: number;
    };

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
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

  // Binary search for segment containing u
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
  const startPt = result.spine[0]?.p0 ?? (result.telemetry[0] ? { x: result.telemetry[0].x, y: result.telemetry[0].y } : null);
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
// Interactive Spine Canvas View + 3-Strip Synchronized Telemetry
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
        // Calm range summary when not hovering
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
  let onDragHandle = initialOpts.onDragHandle;
  let onHoverU = initialOpts.onHoverU;

  // Camera state (world mm center + screen px per mm)
  let vpW = 760;
  let vpH = 480;
  let cam = { cx: 35, cy: 20, scale: 4.5 };
  let cameraUserMoved = false;
  let interaction: InteractionState | null = null;

  // Cached telemetry arrays for synchronized 3-strip readout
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

  // Reusable arrowhead markers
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
  const combLayer = svgEl('g', { class: 'spine-layer-comb' });
  const dkappaLayer = svgEl('g', { class: 'spine-layer-dkappa' });
  const spineLayer = svgEl('g', { class: 'spine-layer-spine' });
  const inflectionLayer = svgEl('g', { class: 'spine-layer-inflections' });
  const osculatingLayer = svgEl('g', { class: 'spine-layer-osculating', 'pointer-events': 'none' });
  const guideFrontLayer = svgEl('g', { class: 'spine-layer-guides-front' });

  svg.append(
    defs,
    gridLayer,
    guideBackLayer,
    dkappaLayer,
    combLayer,
    spineLayer,
    inflectionLayer,
    osculatingLayer,
    guideFrontLayer,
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

  frame.append(svg, hudEl, camBar, scaleBar);

  // 3-Strip Synchronized Differential Telemetry Panel
  const telemetryGrid = document.createElement('div');
  telemetryGrid.className = 'spine-telemetry-grid';

  const handleStripHover = (u: number | null) => {
    if (localHoverU === u) return;
    localHoverU = u;
    renderHoverElements();
    onHoverU?.(u);
  };

  const thetaStrip = createTelemetryStrip('Angolo θ(u)', '°', handleStripHover);
  const kappaStrip = createTelemetryStrip('Curvatura κ(u)', '°/cm', handleStripHover);
  const dkappaStrip = createTelemetryStrip('Variazione κ′(u)', '°/cm²', handleStripHover);
  telemetryGrid.append(thetaStrip.card, kappaStrip.card, dkappaStrip.card);

  root.append(frame, telemetryGrid);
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
    return localHoverU !== null ? localHoverU : externalHoverU;
  }

  function recomputeTelemetrySeries(): void {
    thetaDegSeries = unwrapAnglesDeg(result.telemetry);
    kappaDegCmSeries = result.telemetry.map((t) => t.kappa * RAD_MM_TO_DEG_PER_CM);
    dkappaDegCm2Series = result.telemetry.map((t) => t.dkappaDs * RAD_MM2_TO_DEG_PER_CM2);
  }

  function fitCamera(): void {
    const bounds = computeResultBounds(result, overlays.guides);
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

    // Subtle origin indicator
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

    // Precompute spine and tip positions in screen coordinates
    const tipPts: Array<{ sx: number; sy: number; tx: number; ty: number; k: number }> = tel.map((pt) => {
      const sx = worldToScreenX(pt.x);
      const sy = worldToScreenY(pt.y);
      // Left normal in world y-up is (-sin θ, cos θ) -> in screen y-down is (-sin θ, -cos θ)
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

    // Draw perpendicular needles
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

    // Build sign-separated comb envelope polylines + delicate fill ribbons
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
        'stroke-width': 2.2,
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

  function createPillLabel(x: number, y: number, text: string, color: string): SVGGElement {
    const estW = Math.max(30, text.length * 7.2 + 12);
    const g = svgEl('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
    g.append(
      svgEl('rect', {
        x: 0,
        y: -10,
        width: estW.toFixed(1),
        height: 20,
        rx: 4,
        fill: 'rgba(255, 255, 255, 0.94)',
        stroke: color,
        'stroke-width': 1,
      }),
      svgEl(
        'text',
        {
          x: (estW * 0.5).toFixed(1),
          y: 4,
          'text-anchor': 'middle',
          'font-size': 12,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          'font-weight': 600,
          fill: color,
        },
        text,
      ),
    );
    return g;
  }

  function renderGuides(): void {
    if (!overlays.guides || result.guides.length === 0) {
      guideBackLayer.replaceChildren();
      guideFrontLayer.replaceChildren();
      return;
    }

    const backNodes: SVGElement[] = [];
    const frontNodes: SVGElement[] = [];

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
        backNodes.push(
          svgEl('circle', {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            r: r.toFixed(1),
            fill: 'rgba(4, 120, 87, 0.05)',
            stroke: '#047857',
            'stroke-width': 1.2,
            'stroke-dasharray': '3.5 3',
          }),
        );
      } else if (g.kind === 'ray') {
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
        if (g.label) {
          frontNodes.push(
            svgEl(
              'text',
              {
                x: (x2 + 6).toFixed(1),
                y: (y2 + 4).toFixed(1),
                'font-size': 12,
                'font-family': 'var(--spine-font-sans, system-ui, sans-serif)',
                'font-weight': 600,
                fill: color,
              },
              g.label,
            ),
          );
        }
      } else if (g.kind === 'point') {
        const sx = worldToScreenX(g.pos.x);
        const sy = worldToScreenY(g.pos.y);

        if (g.draggableId) {
          const isActive = interaction?.kind === 'handle' && interaction.id === g.draggableId;
          const handleG = svgEl('g', {
            class: 'spine-draggable-handle',
            transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`,
            'data-draggable-id': g.draggableId,
          });
          handleG.append(
            svgEl('circle', { r: 19, fill: 'transparent' }),
            svgEl('circle', {
              r: isActive ? 15 : 13,
              fill: isActive ? 'rgba(29, 78, 216, 0.18)' : 'rgba(29, 78, 216, 0.1)',
              stroke: 'none',
            }),
            svgEl('circle', {
              class: 'spine-handle-ring',
              r: 7.2,
              fill: '#FFFFFF',
              stroke: '#1D4ED8',
              'stroke-width': isActive ? 2.8 : 2.2,
            }),
            svgEl('circle', {
              r: 2.6,
              fill: '#1D4ED8',
            }),
          );
          if (g.label) {
            handleG.append(createPillLabel(13, -10, g.label, '#1D4ED8'));
          }
          frontNodes.push(handleG);
        } else if (g.role === 'junction') {
          const badgeColor = junctionColorForLabel(g.label);
          const jG = svgEl('g', {
            transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`,
          });
          jG.append(
            svgEl('circle', {
              r: 4.8,
              fill: '#FFFFFF',
              stroke: badgeColor,
              'stroke-width': 2.2,
            }),
          );
          if (g.label) {
            jG.append(createPillLabel(9, -12, g.label, badgeColor));
          }
          frontNodes.push(jG);
        } else if (g.role === 'apex') {
          const aG = svgEl('g', { transform: `translate(${sx.toFixed(1)} ${sy.toFixed(1)})` });
          aG.append(
            svgEl('polygon', {
              points: '0,-5.5 5.5,0 0,5.5 -5.5,0',
              fill: '#FFFFFF',
              stroke: '#7C3AED',
              'stroke-width': 1.8,
            }),
          );
          if (g.label) {
            aG.append(
              svgEl(
                'text',
                {
                  x: 9,
                  y: 4,
                  'font-size': 12,
                  fill: '#7C3AED',
                  'font-weight': 600,
                },
                g.label,
              ),
            );
          }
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
          if (g.label) {
            pG.append(
              svgEl(
                'text',
                {
                  x: 8,
                  y: 14,
                  'font-size': 12,
                  fill: '#52555E',
                },
                g.label,
              ),
            );
          }
          frontNodes.push(pG);
        }
      }
    }

    guideBackLayer.replaceChildren(...backNodes);
    guideFrontLayer.replaceChildren(...frontNodes);
  }

  function renderHud(hoverPt: SpineTelemetryPoint | null): void {
    const items: Array<{ key: string; val: string; cls?: string }> = [];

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
    } else {
      const maxKDegCm = result.maxAbsKappa * RAD_MM_TO_DEG_PER_CM;
      items.push(
        { key: 'L', val: `${result.arcLengthMm.toFixed(1)} mm` },
        { key: 'Δθ', val: `${formatSigned(result.totalTurningDeg, 1)}°` },
        { key: '|κ|max', val: `${maxKDegCm.toFixed(1)} °/cm` },
        { key: 'flessi', val: `${result.inflections.length}` },
      );
    }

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
      // Left normal in world y-up: (-sin θ, cos θ). Center = P + (1/kappa) * normal.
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
        // Nearly straight: draw short local normal ray capped gracefully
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

    // Live tangent arrow at hover point (world (cos θ, sin θ) -> screen (cos θ, -sin θ))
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
    thetaStrip.strip.renderHover(hu, result.telemetry, thetaDegSeries);
    kappaStrip.strip.renderHover(hu, result.telemetry, kappaDegCmSeries);
    dkappaStrip.strip.renderHover(hu, result.telemetry, dkappaDegCm2Series);
  }

  function renderTelemetryData(): void {
    const inflectionUs = result.inflections.map((inf) => inf.u);
    thetaStrip.strip.renderData(result.telemetry, thetaDegSeries, 'ink', []);
    kappaStrip.strip.renderData(result.telemetry, kappaDegCmSeries, 'signed-kappa', inflectionUs);
    dkappaStrip.strip.renderData(result.telemetry, dkappaDegCm2Series, 'teal', []);
  }

  function renderViewport(): void {
    svg.setAttribute('viewBox', `0 0 ${vpW} ${vpH}`);
    renderGrid();
    renderDkappaComb();
    renderCurvatureComb();
    renderSpine();
    renderInflections();
    renderGuides();
    renderScaleBar();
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

  // --- Pointer & Wheel Events ---
  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    const target = ev.target as Element | null;
    const handleEl = target?.closest('[data-draggable-id]');
    if (handleEl && svg.contains(handleEl)) {
      const id = handleEl.getAttribute('data-draggable-id');
      if (id) {
        ev.preventDefault();
        ev.stopPropagation();
        interaction = { kind: 'handle', id, pointerId: ev.pointerId };
        svg.setPointerCapture(ev.pointerId);
        svg.classList.add('is-dragging-handle');
        renderGuides();
        return;
      }
    }

    ev.preventDefault();
    interaction = {
      kind: 'pan',
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      startCx: cam.cx,
      startCy: cam.cy,
    };
    svg.setPointerCapture(ev.pointerId);
    svg.classList.add('is-panning');
  };

  const onPointerMove = (ev: PointerEvent) => {
    const local = clientToLocalPx(ev);

    if (interaction && ev.pointerId === interaction.pointerId) {
      ev.preventDefault();
      if (interaction.kind === 'handle') {
        const w = screenToWorld(local.x, local.y);
        const snapped: Vec2 = {
          x: Math.round(w.x * 10) / 10,
          y: Math.round(w.y * 10) / 10,
        };
        onDragHandle?.(interaction.id, snapped);
        return;
      }
      if (interaction.kind === 'pan') {
        const dx = ev.clientX - interaction.startClientX;
        const dy = ev.clientY - interaction.startClientY;
        if (Math.hypot(dx, dy) > 2) {
          cameraUserMoved = true;
        }
        cam.cx = interaction.startCx - dx / cam.scale;
        cam.cy = interaction.startCy + dy / cam.scale;
        renderViewport();
        return;
      }
    }

    const nextHover = findNearestHoverU(local.x, local.y);
    if (nextHover !== localHoverU) {
      localHoverU = nextHover;
      renderHoverElements();
      onHoverU?.(nextHover);
    }
  };

  const endInteraction = (ev: PointerEvent) => {
    if (!interaction || ev.pointerId !== interaction.pointerId) return;
    if (svg.hasPointerCapture(ev.pointerId)) {
      svg.releasePointerCapture(ev.pointerId);
    }
    const wasHandle = interaction.kind === 'handle';
    interaction = null;
    svg.classList.remove('is-panning', 'is-dragging-handle');
    if (wasHandle) {
      renderGuides();
    }
  };

  const onPointerLeave = () => {
    if (interaction) return;
    if (localHoverU !== null) {
      localHoverU = null;
      renderHoverElements();
      onHoverU?.(null);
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
  svg.addEventListener('wheel', onWheel, { passive: false });
  zoomInBtn.addEventListener('click', onZoomIn);
  zoomOutBtn.addEventListener('click', onZoomOut);
  fitBtn.addEventListener('click', onFitClick);

  // Responsive viewport sizing
  const measureViewport = () => {
    const rect = frame.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width));
    const nextH = Math.max(280, Math.round(rect.height));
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
    vpH = Math.max(280, Math.round(initialRect.height));
  }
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
      if (patch.result !== undefined) {
        paradigmChanged = patch.result.paradigmId !== result.paradigmId;
        result = patch.result;
        recomputeTelemetrySeries();
        renderTelemetryData();
      }

      if (patch.autoFit || paradigmChanged) {
        cameraUserMoved = false;
        fitCamera();
      } else if (!cameraUserMoved && interaction?.kind !== 'handle' && patch.result !== undefined) {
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
      svg.removeEventListener('wheel', onWheel);
      zoomInBtn.removeEventListener('click', onZoomIn);
      zoomOutBtn.removeEventListener('click', onZoomOut);
      fitBtn.removeEventListener('click', onFitClick);
      thetaStrip.destroy();
      kappaStrip.destroy();
      dkappaStrip.destroy();
      container.replaceChildren();
    },
  };
}
