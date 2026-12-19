/**
 * Shared Interactive Pure White Atelier SVG Canvas Viewport for Compositore.
 *
 * Coordinate contract:
 * - World coordinates are right-handed y-up millimeters (`+x` right, `+y` UP),
 *   sheet bounds `[0, sheet.widthMm] × [0, sheet.heightMm]`.
 * - Screen SVG coordinates are pixel-exact (`+x` right, `+y` down), performing
 *   the single y-flip so strokes, labels, handles, and collision X-Rays stay crisp.
 * - Static export (`renderCompositionSvg`) emits exact mm coordinates with
 *   `width="${W}mm" height="${H}mm"` and y-flipped cubic paths directly.
 */

import {
  getElementArchetype,
  hitTestSolvedScene,
  worldMmToZoneNorm,
  zoneNormToWorldMm,
  type ComputedPartBounds,
  type ElementManualOverride,
  type ScenePopulationSpec,
  type SolvedElementInstance,
  type SolvedPart,
  type SolvedScenePopulation,
  type SolvedSpawnZone,
  type SpawnZone,
  type ZoneHandlePositions,
} from '../core/scenePopulation';
import type { CubicBezier, Vec2 } from '../core/types';
import type {
  CanvasHighlightLayer,
  ComposerFlowStageId,
  ComposerViewCallbacks,
  ComposerViewContext,
} from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const COLORS = {
  ink: '#111214',
  paper: '#FFFFFF',
  margin: '#CFCFC8',
  sheetBorder: '#D4D4CD',
  blue: '#1D4ED8',
  indigo: '#4338CA',
  emerald: '#047857',
  teal: '#0E7490',
  violet: '#7C3AED',
  amber: '#B45309',
  crimson: '#BE123C',
  muted: '#52555E',
};

export interface ComposerCanvasOptions {
  initialContext: ComposerViewContext;
  callbacks: ComposerViewCallbacks;
  showHintPill?: boolean;
  hintText?: string;
  showCamControls?: boolean;
  showScaleBar?: boolean;
  testId?: string;
}

export interface ComposerCanvasHandle {
  update(ctx: ComposerViewContext): void;
  fitToBounds(): void;
  zoomBy(factor: number): void;
  getZoomPercent(): number;
  getSvgElement(): SVGSVGElement;
  destroy(): void;
}

export interface RenderCompositionSvgOptions {
  monochromeBlack?: boolean;
  strokeWidthMm?: number;
  includeBackground?: boolean;
  includeMargins?: boolean;
}

export interface RenderMiniCompositionSvgOptions {
  lens?: 'final' | 'solver' | 'zones' | 'rigidity' | 'fields';
  monochromeBlack?: boolean;
  dimFinishedInk?: boolean;
}

interface CameraState {
  cxMm: number;
  cyMm: number;
  pxPerMm: number;
  fitPxPerMm: number;
}

type DragState =
  | {
      kind: 'pan';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startCx: number;
      startCy: number;
      moved: boolean;
    }
  | {
      kind: 'instance-body';
      pointerId: number;
      instanceId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startHeadOffset: Vec2;
      startRotationDeg: number;
      startSuspendRepulsion: boolean;
      anchorPos: Vec2;
      finalHeadPos: Vec2;
      rotateMode: boolean;
      startedHistory: boolean;
      prevHighlight: CanvasHighlightLayer | null;
    }
  | {
      kind: 'instance-rotate';
      pointerId: number;
      instanceId: string;
      startClientX: number;
      startClientY: number;
      pivot: Vec2;
      startPointerAngleRad: number;
      startRotationDeg: number;
      startedHistory: boolean;
      prevHighlight: CanvasHighlightLayer | null;
    }
  | {
      kind: 'instance-anchor';
      pointerId: number;
      instanceId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startAnchorOffset: Vec2;
      startedHistory: boolean;
      prevHighlight: CanvasHighlightLayer | null;
    }
  | {
      kind: 'zone-body';
      pointerId: number;
      zoneId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startOrigin: Vec2;
      startEnd?: Vec2;
      startedHistory: boolean;
    }
  | {
      kind: 'zone-handle';
      pointerId: number;
      zoneId: string;
      handle: keyof ZoneHandlePositions;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startZone: SpawnZone;
      scrubDir: Vec2;
      startedHistory: boolean;
    };

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmt(n: number): string {
  return Number.isFinite(n) ? (Math.round(n * 100) / 100).toString() : '0';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number | undefined>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined) el.setAttribute(k, String(v));
    }
  }
  return el;
}

function spinesToSvgPath(
  spines: CubicBezier[][],
  mapPt: (pt: Vec2) => Vec2,
): string {
  const parts: string[] = [];
  for (const chain of spines) {
    if (!chain.length) continue;
    const p0 = mapPt(chain[0].p0);
    parts.push(`M ${fmt(p0.x)} ${fmt(p0.y)}`);
    for (const seg of chain) {
      const p1 = mapPt(seg.p1);
      const p2 = mapPt(seg.p2);
      const p3 = mapPt(seg.p3);
      parts.push(
        `C ${fmt(p1.x)} ${fmt(p1.y)} ${fmt(p2.x)} ${fmt(p2.y)} ${fmt(p3.x)} ${fmt(p3.y)}`,
      );
    }
  }
  return parts.join(' ');
}

function polylineToSvgPath(points: Vec2[], mapPt: (pt: Vec2) => Vec2, closed = true): string {
  if (!points.length) return '';
  const cmds: string[] = [];
  const p0 = mapPt(points[0]);
  cmds.push(`M ${fmt(p0.x)} ${fmt(p0.y)}`);
  for (let i = 1; i < points.length; i++) {
    const p = mapPt(points[i]);
    cmds.push(`L ${fmt(p.x)} ${fmt(p.y)}`);
  }
  if (closed) cmds.push('Z');
  return cmds.join(' ');
}

function capsuleToSvgPath(
  segA: Vec2,
  segB: Vec2,
  radius: number,
  mapPt: (pt: Vec2) => Vec2,
): string {
  const a = mapPt(segA);
  const b = mapPt(segB);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const ra = mapPt({ x: segA.x + radius, y: segA.y });
  const r = Math.max(0.5, Math.hypot(ra.x - a.x, ra.y - a.y));
  if (len < 0.25) {
    return `M ${fmt(a.x - r)} ${fmt(a.y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(a.x + r)} ${fmt(a.y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(a.x - r)} ${fmt(a.y)} Z`;
  }
  const nx = (-dy / len) * r;
  const ny = (dx / len) * r;
  return [
    `M ${fmt(a.x + nx)} ${fmt(a.y + ny)}`,
    `L ${fmt(b.x + nx)} ${fmt(b.y + ny)}`,
    `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(b.x - nx)} ${fmt(b.y - ny)}`,
    `L ${fmt(a.x - nx)} ${fmt(a.y - ny)}`,
    `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(a.x + nx)} ${fmt(a.y + ny)}`,
    'Z',
  ].join(' ');
}

function obbToSvgPath(
  center: Vec2,
  halfExtents: Vec2,
  angleRad: number,
  mapPt: (pt: Vec2) => Vec2,
): string {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const hx = halfExtents.x;
  const hy = halfExtents.y;
  const corners: Vec2[] = [
    { x: center.x + c * -hx - s * -hy, y: center.y + s * -hx + c * -hy },
    { x: center.x + c * hx - s * -hy, y: center.y + s * hx + c * -hy },
    { x: center.x + c * hx - s * hy, y: center.y + s * hx + c * hy },
    { x: center.x + c * -hx - s * hy, y: center.y + s * -hx + c * hy },
  ];
  return polylineToSvgPath(corners, mapPt, true);
}

function niceScaleMm(pxPerMm: number): { mm: number; px: number } {
  const targetPx = 68;
  const rawMm = targetPx / Math.max(0.05, pxPerMm);
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200];
  let best = steps[0];
  for (const s of steps) {
    if (s <= rawMm * 1.35) best = s;
  }
  return { mm: best, px: best * pxPerMm };
}

function getManualOverride(
  spec: ScenePopulationSpec,
  instanceId: string,
): ElementManualOverride {
  return spec.manualOverrides[instanceId] ?? { instanceId };
}

function updateOverrideInSpec(
  spec: ScenePopulationSpec,
  instanceId: string,
  patch: Partial<ElementManualOverride>,
): ScenePopulationSpec {
  const prev = spec.manualOverrides[instanceId] ?? { instanceId };
  const nextOverride: ElementManualOverride = {
    ...prev,
    ...patch,
    instanceId,
  };
  return {
    ...spec,
    manualOverrides: {
      ...spec.manualOverrides,
      [instanceId]: nextOverride,
    },
  };
}

function partColorForRigidity(
  part: SolvedPart,
  elem: SolvedElementInstance,
): { stroke: string; width: number } {
  const rig = part.rigidity.rigidity;
  if (rig === 'rigid') {
    return {
      stroke: elem.locked ? COLORS.crimson : COLORS.blue,
      width: elem.locked ? 2.15 : 1.95,
    };
  }
  if (rig === 'semi') {
    return {
      stroke: elem.locked ? COLORS.crimson : COLORS.indigo,
      width: 1.8,
    };
  }
  return { stroke: COLORS.teal, width: 1.45 };
}

function formatFieldReadout(elem: SolvedElementInstance, target: string): string | null {
  switch (target) {
    case 'scale':
      return `${elem.scale.toFixed(2)}×`;
    case 'leanDeg': {
      const deg = Math.round(((elem.restHeadAngleRad - elem.launchAngleRad) * RAD_TO_DEG));
      return `${deg >= 0 ? '+' : ''}${deg}°`;
    }
    case 'aspectRatio':
      return `AR ${elem.aspectRatio.toFixed(1)}`;
    case 'reachMm':
      return `${Math.round(elem.reachMm)}mm`;
    case 'loopCount':
      return `${Math.round(elem.loopCount)} loop`;
    case 'rigidity':
      return elem.evaluatedFields.rigidity !== undefined
        ? `${Math.round(elem.evaluatedFields.rigidity * 100)}%`
        : null;
    default:
      return null;
  }
}

function cloneHighlight(h: CanvasHighlightLayer | null): CanvasHighlightLayer | null {
  return h ? { ...h } : null;
}

/**
 * Pure SVG string exporter (exact millimeter dimensions for plotter/Illustrator).
 */
export function renderCompositionSvg(
  solved: SolvedScenePopulation,
  opts: RenderCompositionSvgOptions = {},
): string {
  const W = solved.sheet.widthMm;
  const H = solved.sheet.heightMm;
  const monochrome = opts.monochromeBlack ?? true;
  const strokeWidth = opts.strokeWidthMm ?? 0.45;
  const mapPt = (pt: Vec2): Vec2 => ({ x: pt.x, y: H - pt.y });
  const lines: string[] = [];

  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(W)}mm" height="${fmt(H)}mm" viewBox="0 0 ${fmt(W)} ${fmt(H)}">`,
  );
  if (opts.includeBackground !== false) {
    lines.push(`  <rect x="0" y="0" width="${fmt(W)}" height="${fmt(H)}" fill="${COLORS.paper}" />`);
  }
  if (opts.includeMargins) {
    const m = solved.marginRectMm;
    lines.push(
      `  <rect x="${fmt(m.minX)}" y="${fmt(H - m.maxY)}" width="${fmt(m.maxX - m.minX)}" height="${fmt(m.maxY - m.minY)}" fill="none" stroke="${COLORS.margin}" stroke-width="0.35" stroke-dasharray="2.5 2" />`,
    );
  }
  for (const zone of solved.zones) {
    if (!zone.enabled || !zone.groundRibbonSpines.length) continue;
    const d = spinesToSvgPath(zone.groundRibbonSpines, mapPt);
    if (d) {
      lines.push(
        `  <path d="${d}" fill="none" stroke="${COLORS.ink}" stroke-width="${fmt(strokeWidth * 0.9)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.88" />`,
      );
    }
  }
  for (const elem of solved.elements) {
    for (const part of elem.parts) {
      const d = spinesToSvgPath(part.spines, mapPt);
      if (!d) continue;
      const stroke = monochrome ? COLORS.ink : part.inkColor || COLORS.ink;
      lines.push(
        `  <path d="${d}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${fmt(strokeWidth)}" stroke-linecap="round" stroke-linejoin="round" />`,
      );
    }
  }
  lines.push('</svg>');
  return lines.join('\n');
}

/**
 * Lightweight preview SVG string for Confronta 3 mini-cards & thumbnails.
 */
export function renderMiniCompositionSvg(
  solved: SolvedScenePopulation,
  opts: RenderMiniCompositionSvgOptions = {},
): string {
  const W = solved.sheet.widthMm;
  const H = solved.sheet.heightMm;
  const lens = opts.lens ?? 'final';
  const monochrome = opts.monochromeBlack ?? true;
  const mapPt = (pt: Vec2): Vec2 => ({ x: pt.x, y: H - pt.y });
  const pad = Math.max(8, Math.min(W, H) * 0.04);
  const strokeW = Math.max(0.45, Math.min(W, H) * 0.004);
  const parts: string[] = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${fmt(-pad)} ${fmt(-pad)} ${fmt(W + pad * 2)} ${fmt(H + pad * 2)}" preserveAspectRatio="xMidYMid meet">`,
  );
  parts.push(
    `  <rect x="0" y="0" width="${fmt(W)}" height="${fmt(H)}" fill="${COLORS.paper}" stroke="${COLORS.sheetBorder}" stroke-width="${fmt(strokeW * 1.4)}" rx="2" />`,
  );

  if (lens === 'zones') {
    for (const z of solved.zones) {
      if (!z.enabled || !z.worldBoundaryMm.length) continue;
      const d = polylineToSvgPath(z.worldBoundaryMm, mapPt, z.shape !== 'line' && z.shape !== 'arc-curve');
      parts.push(
        `  <path d="${d}" fill="${z.shape === 'line' || z.shape === 'arc-curve' ? 'none' : 'rgba(4,120,87,0.08)'}" stroke="${COLORS.emerald}" stroke-width="${fmt(strokeW * 1.8)}" stroke-dasharray="4 3" />`,
      );
    }
  }

  if (lens === 'fields') {
    for (const s of solved.fieldSamples) {
      const p = mapPt(s.posMm);
      const r = Math.max(0.9, Math.min(W, H) * 0.009) * (0.6 + 0.6 * clamp(s.u, 0, 1));
      parts.push(
        `  <circle cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(r)}" fill="${COLORS.violet}" fill-opacity="0.35" />`,
      );
    }
  }

  if (lens === 'solver') {
    for (const elem of solved.elements) {
      for (const p of elem.parts) {
        if (p.bounds.boundsKind === 'none') continue;
        const color = p.bounds.exceedsBudget
          ? COLORS.crimson
          : p.bounds.collided
            ? COLORS.amber
            : p.rigidity.rigidity === 'soft'
              ? COLORS.teal
              : COLORS.blue;
        const b = p.bounds;
        if (b.boundsKind === 'circle' && b.radiusMm) {
          const c = mapPt(b.center);
          parts.push(
            `  <circle cx="${fmt(c.x)}" cy="${fmt(c.y)}" r="${fmt(b.radiusMm)}" fill="${color}" fill-opacity="${b.exceedsBudget ? '0.16' : '0.05'}" stroke="${color}" stroke-width="${fmt(strokeW * 1.1)}" stroke-opacity="0.7" />`,
          );
        } else if (b.boundsKind === 'capsule' && b.segmentA && b.segmentB && b.radiusMm) {
          const d = capsuleToSvgPath(b.segmentA, b.segmentB, b.radiusMm, mapPt);
          parts.push(
            `  <path d="${d}" fill="${color}" fill-opacity="${b.exceedsBudget ? '0.16' : '0.05'}" stroke="${color}" stroke-width="${fmt(strokeW * 1.1)}" stroke-opacity="0.7" />`,
          );
        } else if (b.boundsKind === 'obb' && b.halfExtents) {
          const d = obbToSvgPath(b.center, b.halfExtents, b.angleRad ?? 0, mapPt);
          parts.push(
            `  <path d="${d}" fill="${color}" fill-opacity="${b.exceedsBudget ? '0.16' : '0.05'}" stroke="${color}" stroke-width="${fmt(strokeW * 1.1)}" stroke-opacity="0.7" />`,
          );
        }
      }
    }
  }

  const inkOpacity = opts.dimFinishedInk ? 0.25 : 1;
  for (const z of solved.zones) {
    if (!z.enabled || !z.groundRibbonSpines.length) continue;
    const d = spinesToSvgPath(z.groundRibbonSpines, mapPt);
    if (d) {
      parts.push(
        `  <path d="${d}" fill="none" stroke="${COLORS.ink}" stroke-width="${fmt(strokeW * 0.9)}" stroke-linecap="round" stroke-opacity="${fmt(inkOpacity * 0.8)}" />`,
      );
    }
  }

  for (const elem of solved.elements) {
    for (const part of elem.parts) {
      const d = spinesToSvgPath(part.spines, mapPt);
      if (!d) continue;
      let stroke = monochrome ? COLORS.ink : part.inkColor || COLORS.ink;
      let w = strokeW;
      if (lens === 'rigidity') {
        const rig = partColorForRigidity(part, elem);
        stroke = rig.stroke;
        w = strokeW * (rig.width / 1.35);
      }
      parts.push(
        `  <path d="${d}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${fmt(w)}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${fmt(inkOpacity)}" />`,
      );
    }
  }

  if (lens === 'solver') {
    for (const pt of solved.telemetry.softCrossingPoints) {
      const c = mapPt(pt);
      parts.push(
        `  <circle cx="${fmt(c.x)}" cy="${fmt(c.y)}" r="${fmt(strokeW * 4.5)}" fill="none" stroke="${COLORS.teal}" stroke-width="${fmt(strokeW * 1.4)}" />`,
      );
    }
    for (const col of solved.telemetry.rigidCollisions) {
      const c = mapPt(col.contactPoint);
      const color = col.exceedsBudget ? COLORS.crimson : COLORS.amber;
      parts.push(
        `  <circle cx="${fmt(c.x)}" cy="${fmt(c.y)}" r="${fmt(strokeW * 5.2)}" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="${fmt(strokeW * 1.4)}" />`,
      );
    }
  }

  parts.push('</svg>');
  return parts.join('\n');
}

/**
 * Mounts the shared interactive Pure White SVG large-sheet viewport.
 */
export function mountComposerCanvas(
  container: HTMLElement,
  opts: ComposerCanvasOptions,
): ComposerCanvasHandle {
  const { callbacks } = opts;
  let ctx = opts.initialContext;
  let hoveredZoneId: string | null = null;
  let hoveredInstanceId: string | null = null;
  let drag: DragState | null = null;
  let readoutText: string | null = null;
  let readoutScreen: Vec2 | null = null;

  const frame = document.createElement('div');
  frame.className = 'comp-viewport-frame';

  const svg = svgEl('svg', {
    class: 'comp-canvas-svg',
    'data-testid': opts.testId ?? 'composer-canvas-svg',
    role: 'img',
    'aria-label': 'Foglio compositivo interattivo',
  });
  frame.appendChild(svg);

  // Camera controls (top-right)
  let zoomLabelEl: HTMLSpanElement | null = null;
  if (opts.showCamControls !== false) {
    const camBox = document.createElement('div');
    camBox.className = 'comp-cam-controls';
    const zoomOut = document.createElement('button');
    zoomOut.type = 'button';
    zoomOut.className = 'comp-cam-btn';
    zoomOut.textContent = '−';
    zoomOut.title = 'Riduci zoom';
    zoomOut.dataset.testid = 'btn-cam-zoom-out';
    zoomOut.addEventListener('click', () => zoomBy(1 / 1.25));

    zoomLabelEl = document.createElement('span');
    zoomLabelEl.className = 'comp-cam-zoom';
    zoomLabelEl.textContent = '100%';

    const zoomIn = document.createElement('button');
    zoomIn.type = 'button';
    zoomIn.className = 'comp-cam-btn';
    zoomIn.textContent = '+';
    zoomIn.title = 'Aumenta zoom';
    zoomIn.dataset.testid = 'btn-cam-zoom-in';
    zoomIn.addEventListener('click', () => zoomBy(1.25));

    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.className = 'comp-cam-btn';
    fitBtn.textContent = 'Fit';
    fitBtn.title = 'Adatta foglio alla vista';
    fitBtn.dataset.testid = 'btn-cam-fit';
    fitBtn.addEventListener('click', () => fitToBounds());

    camBox.append(zoomOut, zoomLabelEl, zoomIn, fitBtn);
    frame.appendChild(camBox);
  }

  // Metric scale bar (bottom-left)
  let scaleLineEl: HTMLDivElement | null = null;
  let scaleTextEl: HTMLSpanElement | null = null;
  if (opts.showScaleBar !== false) {
    const scaleBox = document.createElement('div');
    scaleBox.className = 'comp-scale-bar';
    scaleLineEl = document.createElement('div');
    scaleLineEl.className = 'comp-scale-line';
    scaleTextEl = document.createElement('span');
    scaleTextEl.textContent = '20 mm';
    scaleBox.append(scaleLineEl, scaleTextEl);
    frame.appendChild(scaleBox);
  }

  // Whisper hint pill (bottom-right)
  if (opts.showHintPill !== false) {
    const hint = document.createElement('div');
    hint.className = 'comp-hint-pill';
    hint.textContent =
      opts.hintText ?? 'Trascina una zona o una testa · Shift ruota · Alt libera · Doppio clic reset';
    frame.appendChild(hint);
  }

  // Floating drag readout pill
  const readoutEl = document.createElement('div');
  readoutEl.className = 'comp-drag-readout';
  readoutEl.hidden = true;
  frame.appendChild(readoutEl);

  container.appendChild(frame);

  // Defs for subtle paper drop shadow & arrow markers
  const defs = svgEl('defs');
  const shadow = svgEl('filter', {
    id: 'comp-paper-shadow',
    x: '-10%',
    y: '-10%',
    width: '124%',
    height: '128%',
  });
  const drop = svgEl('feDropShadow', {
    dx: '0',
    dy: '3',
    stdDeviation: '6',
    'flood-color': '#111214',
    'flood-opacity': '0.07',
  });
  shadow.appendChild(drop);

  const markerDisp = svgEl('marker', {
    id: 'comp-arrow-disp',
    viewBox: '0 0 8 8',
    refX: '6.5',
    refY: '4',
    markerWidth: '6',
    markerHeight: '6',
    orient: 'auto-start-reverse',
  });
  markerDisp.appendChild(
    svgEl('path', { d: 'M 0 1 L 7 4 L 0 7 z', fill: COLORS.blue }),
  );

  const markerField = svgEl('marker', {
    id: 'comp-arrow-field',
    viewBox: '0 0 8 8',
    refX: '6.5',
    refY: '4',
    markerWidth: '5.5',
    markerHeight: '5.5',
    orient: 'auto',
  });
  markerField.appendChild(
    svgEl('path', { d: 'M 0 1.2 L 7 4 L 0 6.8 z', fill: COLORS.violet }),
  );

  defs.append(shadow, markerDisp, markerField);
  svg.appendChild(defs);

  // Ordered layers
  const layerPaper = svgEl('g', { 'data-layer': 'paper' });
  const layerGround = svgEl('g', { 'data-layer': 'ground-ribbons' });
  const layerFields = svgEl('g', { 'data-layer': 'fields' });
  const layerZones = svgEl('g', { 'data-layer': 'zones' });
  const layerBounds = svgEl('g', { 'data-layer': 'bounds' });
  const layerInk = svgEl('g', { 'data-layer': 'ink' });
  const layerDisp = svgEl('g', { 'data-layer': 'displacement' });
  const layerAnchors = svgEl('g', { 'data-layer': 'anchors' });
  const layerBadges = svgEl('g', { 'data-layer': 'badges' });
  const layerHandles = svgEl('g', { 'data-layer': 'hit-handles' });

  svg.append(
    layerPaper,
    layerGround,
    layerFields,
    layerZones,
    layerBounds,
    layerInk,
    layerDisp,
    layerAnchors,
    layerBadges,
    layerHandles,
  );

  let vw = 800;
  let vh = 600;
  const cam: CameraState = {
    cxMm: ctx.solved.sheet.widthMm / 2,
    cyMm: ctx.solved.sheet.heightMm / 2,
    pxPerMm: 2,
    fitPxPerMm: 2,
  };
  let lastSheetW = ctx.solved.sheet.widthMm;
  let lastSheetH = ctx.solved.sheet.heightMm;
  let hasFitted = false;

  function worldToScreen(pt: Vec2): Vec2 {
    return {
      x: vw / 2 + (pt.x - cam.cxMm) * cam.pxPerMm,
      y: vh / 2 - (pt.y - cam.cyMm) * cam.pxPerMm,
    };
  }

  function screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: cam.cxMm + (sx - vw / 2) / cam.pxPerMm,
      y: cam.cyMm - (sy - vh / 2) / cam.pxPerMm,
    };
  }

  function clientToSvgLocal(clientX: number, clientY: number): Vec2 {
    const rect = svg.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function measure(): void {
    const rect = frame.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20) {
      vw = Math.round(rect.width);
      vh = Math.round(rect.height);
      svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    }
  }

  function fitToBounds(): void {
    measure();
    const W = ctx.solved.sheet.widthMm;
    const H = ctx.solved.sheet.heightMm;
    const padPx = Math.min(vw, vh) < 420 ? 22 : 34;
    const availW = Math.max(80, vw - padPx * 2);
    const availH = Math.max(80, vh - padPx * 2);
    const px = Math.min(availW / Math.max(1, W), availH / Math.max(1, H));
    cam.fitPxPerMm = px;
    cam.pxPerMm = px;
    cam.cxMm = W / 2;
    cam.cyMm = H / 2;
    lastSheetW = W;
    lastSheetH = H;
    hasFitted = true;
    render();
  }

  function zoomBy(factor: number, anchorScreen?: Vec2): void {
    const prevPx = cam.pxPerMm;
    const minPx = cam.fitPxPerMm * 0.25;
    const maxPx = cam.fitPxPerMm * 12;
    const nextPx = clamp(prevPx * factor, minPx, maxPx);
    if (Math.abs(nextPx - prevPx) < 1e-6) return;
    if (anchorScreen) {
      const worldBefore = screenToWorld(anchorScreen.x, anchorScreen.y);
      cam.pxPerMm = nextPx;
      cam.cxMm = worldBefore.x - (anchorScreen.x - vw / 2) / nextPx;
      cam.cyMm = worldBefore.y + (anchorScreen.y - vh / 2) / nextPx;
    } else {
      cam.pxPerMm = nextPx;
    }
    render();
  }

  function clearLayer(g: SVGGElement): void {
    while (g.firstChild) g.removeChild(g.firstChild);
  }

  function renderBoundsShape(
    parent: SVGGElement,
    b: ComputedPartBounds,
    stroke: string,
    fillOpacity: number,
    dash?: string,
  ): void {
    if (b.boundsKind === 'none') return;
    if (b.boundsKind === 'circle' && b.radiusMm !== undefined) {
      const c = worldToScreen(b.center);
      parent.appendChild(
        svgEl('circle', {
          cx: fmt(c.x),
          cy: fmt(c.y),
          r: fmt(Math.max(1, b.radiusMm * cam.pxPerMm)),
          fill: stroke,
          'fill-opacity': fillOpacity,
          stroke,
          'stroke-width': b.exceedsBudget ? 1.8 : 1.15,
          'stroke-dasharray': dash,
        }),
      );
    } else if (
      b.boundsKind === 'capsule' &&
      b.segmentA &&
      b.segmentB &&
      b.radiusMm !== undefined
    ) {
      const d = capsuleToSvgPath(b.segmentA, b.segmentB, b.radiusMm, worldToScreen);
      parent.appendChild(
        svgEl('path', {
          d,
          fill: stroke,
          'fill-opacity': fillOpacity,
          stroke,
          'stroke-width': b.exceedsBudget ? 1.8 : 1.15,
          'stroke-dasharray': dash,
        }),
      );
    } else if (b.boundsKind === 'obb' && b.halfExtents) {
      const d = obbToSvgPath(b.center, b.halfExtents, b.angleRad ?? 0, worldToScreen);
      parent.appendChild(
        svgEl('path', {
          d,
          fill: stroke,
          'fill-opacity': fillOpacity,
          stroke,
          'stroke-width': b.exceedsBudget ? 1.8 : 1.15,
          'stroke-dasharray': dash,
        }),
      );
    }
  }

  function render(): void {
    const { solved, spec, overlays, selection, highlight } = ctx;
    const stage: ComposerFlowStageId | null = highlight?.activeStage ?? null;
    const isFinal = stage === 'final';
    const dimInk = Boolean(highlight?.dimFinishedInk && stage && !isFinal);

    const showZones =
      !isFinal && (overlays.zones || stage === 'zones');
    const showBounds =
      !isFinal && (overlays.bounds || Boolean(highlight?.transientBounds) || stage === 'solver');
    const showRigidity =
      !isFinal && (overlays.rigidity || Boolean(highlight?.transientRigidity) || stage === 'rigidity');
    const showDisp =
      !isFinal && (overlays.displacement || Boolean(highlight?.transientBounds) || stage === 'solver');
    const showMargins =
      overlays.margins || stage === 'solver';
    const showFields =
      !isFinal && (overlays.fields || stage === 'fields');
    const showAnchors =
      !isFinal &&
      (overlays.anchors ||
        overlays.zones ||
        Boolean(highlight?.transientBounds) ||
        stage === 'distribution' ||
        stage === 'zones');

    // Update zoom readout & scale bar
    if (zoomLabelEl) {
      const pct = Math.round((cam.pxPerMm / Math.max(0.01, cam.fitPxPerMm)) * 100);
      zoomLabelEl.textContent = `${pct}%`;
    }
    if (scaleLineEl && scaleTextEl) {
      const sc = niceScaleMm(cam.pxPerMm);
      scaleLineEl.style.width = `${Math.round(sc.px)}px`;
      scaleTextEl.textContent = `${sc.mm} mm`;
    }

    // Update drag readout
    if (readoutText && readoutScreen) {
      readoutEl.hidden = false;
      readoutEl.textContent = readoutText;
      const rx = clamp(readoutScreen.x + 14, 8, Math.max(8, vw - 140));
      const ry = clamp(readoutScreen.y - 32, 8, Math.max(8, vh - 36));
      readoutEl.style.left = `${Math.round(rx)}px`;
      readoutEl.style.top = `${Math.round(ry)}px`;
    } else {
      readoutEl.hidden = true;
    }

    // Clear all layers
    clearLayer(layerPaper);
    clearLayer(layerGround);
    clearLayer(layerFields);
    clearLayer(layerZones);
    clearLayer(layerBounds);
    clearLayer(layerInk);
    clearLayer(layerDisp);
    clearLayer(layerAnchors);
    clearLayer(layerBadges);
    clearLayer(layerHandles);

    // 1. Paper sheet + optional margin dashed rect
    const pTopLeft = worldToScreen({ x: 0, y: solved.sheet.heightMm });
    const pBotRight = worldToScreen({ x: solved.sheet.widthMm, y: 0 });
    layerPaper.appendChild(
      svgEl('rect', {
        x: fmt(pTopLeft.x),
        y: fmt(pTopLeft.y),
        width: fmt(pBotRight.x - pTopLeft.x),
        height: fmt(pBotRight.y - pTopLeft.y),
        fill: COLORS.paper,
        stroke: COLORS.sheetBorder,
        'stroke-width': 1,
        rx: 2,
        filter: 'url(#comp-paper-shadow)',
        'data-paper-sheet': 'true',
      }),
    );

    if (showMargins) {
      const m = solved.marginRectMm;
      const mTL = worldToScreen({ x: m.minX, y: m.maxY });
      const mBR = worldToScreen({ x: m.maxX, y: m.minY });
      layerPaper.appendChild(
        svgEl('rect', {
          x: fmt(mTL.x),
          y: fmt(mTL.y),
          width: fmt(Math.max(0, mBR.x - mTL.x)),
          height: fmt(Math.max(0, mBR.y - mTL.y)),
          fill: 'none',
          stroke: stage === 'solver' ? COLORS.amber : COLORS.margin,
          'stroke-width': stage === 'solver' ? 1.25 : 0.9,
          'stroke-dasharray': '5 4',
          'pointer-events': 'none',
        }),
      );
    }

    // 2. Ground ribbons
    for (const z of solved.zones) {
      if (!z.enabled || !z.groundRibbonSpines.length) continue;
      const d = spinesToSvgPath(z.groundRibbonSpines, worldToScreen);
      if (!d) continue;
      const stroke = stage === 'zones' ? COLORS.emerald : COLORS.ink;
      const op = stage === 'zones' ? 0.95 : dimInk ? 0.18 : 0.9;
      layerGround.appendChild(
        svgEl('path', {
          d,
          fill: 'none',
          stroke,
          'stroke-width': stage === 'zones' ? 1.6 : 1.25,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'stroke-opacity': op,
          'pointer-events': 'none',
        }),
      );
    }

    // 3. Spatial Field overlay (violet dots + directional arrows)
    const activeField =
      highlight?.focusFieldId
        ? spec.spatialFields.find((f) => f.id === highlight.focusFieldId)
        : spec.spatialFields.find((f) => f.enabled);

    if (showFields && solved.fieldSamples.length) {
      const targetFilter = highlight?.focusFieldId ?? null;
      const samples = targetFilter
        ? solved.fieldSamples.filter((s) => s.fieldId === targetFilter)
        : solved.fieldSamples;
      const showSamples = samples.length ? samples : solved.fieldSamples;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (const s of showSamples) {
        if (s.value < vMin) vMin = s.value;
        if (s.value > vMax) vMax = s.value;
      }
      const span = Math.max(1e-4, vMax - vMin);
      const axis = activeField?.axis ?? 'x';
      const diagRad = (activeField?.axisAngleDeg ?? 0) * DEG;

      for (const s of showSamples) {
        const pt = worldToScreen(s.posMm);
        const norm = clamp((s.value - vMin) / span, 0, 1);
        const r = 2.5 + norm * 4.5;
        layerFields.appendChild(
          svgEl('circle', {
            cx: fmt(pt.x),
            cy: fmt(pt.y),
            r: fmt(r),
            fill: COLORS.violet,
            'fill-opacity': fmt(0.1 + norm * 0.28),
            stroke: COLORS.violet,
            'stroke-width': 0.8,
            'stroke-opacity': 0.45,
            'pointer-events': 'none',
          }),
        );
        if (stage === 'fields') {
          let dirX = 1;
          let dirY = 0;
          if (axis === 'y') {
            dirX = 0;
            dirY = -1;
          } else if (axis === 'radial') {
            const cx = solved.sheet.widthMm / 2;
            const cy = solved.sheet.heightMm / 2;
            const dx = s.posMm.x - cx;
            const dy = -(s.posMm.y - cy);
            const l = Math.hypot(dx, dy) || 1;
            dirX = dx / l;
            dirY = dy / l;
          } else if (activeField?.axisAngleDeg) {
            dirX = Math.cos(diagRad);
            dirY = -Math.sin(diagRad);
          }
          const len = 6 + norm * 10;
          layerFields.appendChild(
            svgEl('line', {
              x1: fmt(pt.x),
              y1: fmt(pt.y),
              x2: fmt(pt.x + dirX * len),
              y2: fmt(pt.y + dirY * len),
              stroke: COLORS.violet,
              'stroke-width': 1.1,
              'stroke-opacity': fmt(0.32 + norm * 0.45),
              'marker-end': 'url(#comp-arrow-field)',
              'pointer-events': 'none',
            }),
          );
        }
      }
    }

    // 4. Spawn zones (always hover-interactive; visually quiet when overlays.zones === false)
    for (const z of solved.zones) {
      if (!z.enabled) continue;
      const isSelected = selection.kind === 'zone' && selection.zoneId === z.zoneId;
      const isHovered = hoveredZoneId === z.zoneId;
      const isFocused = highlight?.focusZoneId === z.zoneId;
      const activeVisual = isSelected || isHovered || isFocused || stage === 'zones';
      const isLinear = z.shape === 'line' || z.shape === 'arc-curve';

      const boundaryD = polylineToSvgPath(z.worldBoundaryMm, worldToScreen, !isLinear);
      if (boundaryD) {
        // Hit zone (subtle/transparent) so hovering/dragging works even at calm load
        layerZones.appendChild(
          svgEl('path', {
            d: boundaryD,
            fill: isLinear ? 'none' : 'transparent',
            stroke: 'transparent',
            'stroke-width': isLinear ? 14 : 8,
            class: 'comp-hit-zone',
            'data-zone-id': z.zoneId,
          }),
        );

        const strokeOpacity = activeVisual ? 0.92 : showZones ? 0.38 : 0;
        const fillOpacity = isLinear ? 0 : activeVisual ? 0.09 : showZones ? 0.03 : 0;
        if (strokeOpacity > 0 || fillOpacity > 0) {
          layerZones.appendChild(
            svgEl('path', {
              d: boundaryD,
              fill: COLORS.emerald,
              'fill-opacity': fmt(fillOpacity),
              stroke: COLORS.emerald,
              'stroke-width': activeVisual ? 1.8 : 1.25,
              'stroke-opacity': fmt(strokeOpacity),
              'stroke-dasharray': isSelected || stage === 'zones' ? undefined : '6 4',
              'pointer-events': 'none',
            }),
          );
        }
      }

      // Zone handles on top layer when visible
      if (showZones || isSelected || isHovered || isFocused) {
        const h = z.handles;
        const drawCircleHandle = (
          key: keyof ZoneHandlePositions,
          pt: Vec2 | undefined,
          r: number,
          fill: string,
          title: string,
        ) => {
          if (!pt) return;
          const sc = worldToScreen(pt);
          const el = svgEl('circle', {
            cx: fmt(sc.x),
            cy: fmt(sc.y),
            r,
            fill,
            stroke: COLORS.emerald,
            'stroke-width': 1.8,
            class: 'comp-zone-handle',
            'data-zone-id': z.zoneId,
            'data-handle': String(key),
          });
          el.appendChild(svgEl('title')).textContent = title;
          layerHandles.appendChild(el);
        };

        if (isLinear) {
          drawCircleHandle('p0', h.p0, 5.5, '#FFFFFF', 'Estremo iniziale zona');
          drawCircleHandle('p1', h.p1, 5.5, '#FFFFFF', 'Estremo finale zona');
          drawCircleHandle('arcBulge', h.arcBulge, 5.5, COLORS.emerald, 'Curvatura arco');
        } else {
          drawCircleHandle('resizeRx', h.resizeRx, 5, '#FFFFFF', 'Larghezza zona');
          drawCircleHandle('resizeRy', h.resizeRy, 5, '#FFFFFF', 'Altezza zona');
        }
        drawCircleHandle('center', h.center, 5.5, '#FFFFFF', 'Sposta area di partenza');

        // Diamond density handle
        const dh = worldToScreen(h.densityHandle);
        const s = 6.5;
        const diamond = svgEl('polygon', {
          points: `${fmt(dh.x)},${fmt(dh.y - s)} ${fmt(dh.x + s)},${fmt(dh.y)} ${fmt(dh.x)},${fmt(dh.y + s)} ${fmt(dh.x - s)},${fmt(dh.y)}`,
          fill: COLORS.emerald,
          stroke: '#FFFFFF',
          'stroke-width': 1.5,
          class: 'comp-zone-handle',
          'data-zone-id': z.zoneId,
          'data-handle': 'densityHandle',
        });
        diamond.appendChild(svgEl('title')).textContent = 'Trascina per variare la densità (conteggio)';
        layerHandles.appendChild(diamond);
      }
    }

    // 5. Bounding boxes & collision X-Ray
    if (showBounds) {
      for (const elem of solved.elements) {
        const isDragged = highlight?.focusInstanceId === elem.instanceId;
        for (const p of elem.parts) {
          if (p.bounds.boundsKind === 'none') continue;
          const isSoft = p.rigidity.rigidity === 'soft';
          if (isSoft && !overlays.bounds && stage !== 'solver') continue;
          let color = COLORS.blue;
          let fillOp = 0.04;
          let dash: string | undefined;
          if (p.bounds.exceedsBudget) {
            color = COLORS.crimson;
            fillOp = 0.14;
          } else if (p.bounds.collided) {
            color = COLORS.amber;
            fillOp = 0.1;
          } else if (isSoft) {
            color = COLORS.teal;
            fillOp = 0.025;
            dash = '3 3';
          } else if (isDragged) {
            color = COLORS.blue;
            fillOp = 0.09;
          }
          renderBoundsShape(layerBounds, p.bounds, color, fillOp, dash);
        }
      }

      // Allowed soft crossing rings
      for (const pt of solved.telemetry.softCrossingPoints) {
        const sc = worldToScreen(pt);
        layerBounds.appendChild(
          svgEl('circle', {
            cx: fmt(sc.x),
            cy: fmt(sc.y),
            r: 5.5,
            fill: COLORS.teal,
            'fill-opacity': 0.12,
            stroke: COLORS.teal,
            'stroke-width': 1.4,
            'pointer-events': 'none',
          }),
        );
      }

      // Rigid collision contacts
      for (const col of solved.telemetry.rigidCollisions) {
        const sc = worldToScreen(col.contactPoint);
        const color = col.exceedsBudget ? COLORS.crimson : COLORS.amber;
        layerBounds.appendChild(
          svgEl('circle', {
            cx: fmt(sc.x),
            cy: fmt(sc.y),
            r: col.exceedsBudget ? 7 : 5.5,
            fill: color,
            'fill-opacity': 0.24,
            stroke: color,
            'stroke-width': 1.6,
            'pointer-events': 'none',
          }),
        );
        if (col.exceedsBudget) {
          layerBounds.appendChild(
            svgEl('path', {
              d: `M ${fmt(sc.x - 3)} ${fmt(sc.y - 3)} L ${fmt(sc.x + 3)} ${fmt(sc.y + 3)} M ${fmt(sc.x + 3)} ${fmt(sc.y - 3)} L ${fmt(sc.x - 3)} ${fmt(sc.y + 3)}`,
              stroke: color,
              'stroke-width': 1.5,
              'pointer-events': 'none',
            }),
          );
        }
      }
    }

    // 6. Elements ink strokes + generous hit areas
    for (const elem of solved.elements) {
      const isSelected =
        selection.kind === 'instance' && selection.instanceId === elem.instanceId;
      const isHovered = hoveredInstanceId === elem.instanceId;
      const isFocused = highlight?.focusInstanceId === elem.instanceId;

      for (const part of elem.parts) {
        const d = spinesToSvgPath(part.spines, worldToScreen);
        if (!d) continue;

        let stroke = spec.monochromeBlack ? COLORS.ink : part.inkColor || COLORS.ink;
        let width = 1.35;
        let opacity = dimInk ? 0.18 : 1;

        if (showRigidity) {
          const rigStyle = partColorForRigidity(part, elem);
          stroke = rigStyle.stroke;
          width = rigStyle.width;
          opacity = dimInk && stage !== 'rigidity' ? 0.35 : 1;
        } else if (isFocused || isSelected) {
          opacity = 1;
          width = part.rigidity.rigidity === 'soft' ? 1.5 : 1.75;
        }

        // Subtle halo on selected/hovered instance
        if ((isSelected || isHovered) && part.rigidity.rigidity !== 'soft') {
          layerInk.appendChild(
            svgEl('path', {
              d,
              fill: 'none',
              stroke: elem.locked ? COLORS.crimson : COLORS.blue,
              'stroke-width': 6,
              'stroke-opacity': isSelected ? 0.18 : 0.1,
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
              'pointer-events': 'none',
            }),
          );
        }

        // Visible crisp ink path
        layerInk.appendChild(
          svgEl('path', {
            d,
            fill: 'none',
            stroke,
            'stroke-width': width,
            'stroke-opacity': fmt(opacity),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'data-instance-id': elem.instanceId,
            'data-part-id': part.partId,
            'data-part-role': part.role,
            'data-rigidity': part.rigidity.rigidity,
            'pointer-events': 'none',
          }),
        );

        // Generous pointer hit target for non-soft parts (rigid/semi bodies)
        if (part.role !== 'connector' && part.rigidity.rigidity !== 'soft') {
          layerInk.appendChild(
            svgEl('path', {
              d,
              fill: 'none',
              stroke: 'transparent',
              'stroke-width': 14,
              'stroke-linecap': 'round',
              class: 'comp-hit-body',
              'data-instance-id': elem.instanceId,
              'data-part-id': part.partId,
            }),
          );
        }
      }

      // Also add an invisible circle hit pad centered on rigid body for easy grabbing on hollow rings/rosettes
      const headScreen = worldToScreen(elem.finalHeadPos);
      const bodyPart = elem.parts.find((p) => p.role === 'body' || p.role === 'crown');
      const padRadius =
        bodyPart?.bounds.radiusMm
          ? clamp(bodyPart.bounds.radiusMm * cam.pxPerMm * 0.82, 10, 44)
          : 14;
      layerInk.appendChild(
        svgEl('circle', {
          cx: fmt(headScreen.x),
          cy: fmt(headScreen.y),
          r: fmt(padRadius),
          fill: 'transparent',
          class: 'comp-hit-body',
          'data-instance-id': elem.instanceId,
          'data-part-id': bodyPart?.partId ?? '',
        }),
      );
    }

    // 7. Displacement vectors & anchor tether during drag
    if (showDisp) {
      for (const elem of solved.elements) {
        if (elem.displacement.lengthMm > 0.3) {
          const from = worldToScreen(elem.displacement.from);
          const to = worldToScreen(elem.displacement.to);
          layerDisp.appendChild(
            svgEl('line', {
              x1: fmt(from.x),
              y1: fmt(from.y),
              x2: fmt(to.x),
              y2: fmt(to.y),
              stroke: COLORS.blue,
              'stroke-width': 1.25,
              'stroke-dasharray': '3.5 3',
              'marker-end': 'url(#comp-arrow-disp)',
              'pointer-events': 'none',
            }),
          );
        }
        if (highlight?.transientBounds && highlight.focusInstanceId === elem.instanceId) {
          const a = worldToScreen(elem.anchorPos);
          const h = worldToScreen(elem.finalHeadPos);
          layerDisp.appendChild(
            svgEl('line', {
              x1: fmt(a.x),
              y1: fmt(a.y),
              x2: fmt(h.x),
              y2: fmt(h.y),
              stroke: COLORS.teal,
              'stroke-width': 1.1,
              'stroke-dasharray': '4 3',
              'stroke-opacity': 0.75,
              'pointer-events': 'none',
            }),
          );
        }
      }
    }

    // 8. Anchor dots + distribution indices (#1..#N)
    for (const elem of solved.elements) {
      const isSelected =
        selection.kind === 'instance' && selection.instanceId === elem.instanceId;
      const isHovered = hoveredInstanceId === elem.instanceId;
      if (!showAnchors && !isSelected && !isHovered) continue;

      const a = worldToScreen(elem.anchorPos);
      if (stage === 'distribution') {
        layerAnchors.appendChild(
          svgEl('circle', {
            cx: fmt(a.x),
            cy: fmt(a.y),
            r: 12,
            fill: COLORS.indigo,
            'fill-opacity': 0.08,
            stroke: COLORS.indigo,
            'stroke-width': 1,
            'stroke-opacity': 0.4,
            'stroke-dasharray': '3 3',
            'pointer-events': 'none',
          }),
        );
        const lbl = svgEl('text', {
          x: fmt(a.x + 8),
          y: fmt(a.y - 7),
          fill: COLORS.indigo,
          'font-size': 12,
          'font-weight': 700,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          'pointer-events': 'none',
        });
        lbl.textContent = `#${elem.globalIndex + 1}`;
        layerBadges.appendChild(lbl);
      }

      const dot = svgEl('circle', {
        cx: fmt(a.x),
        cy: fmt(a.y),
        r: isSelected || stage === 'distribution' ? 5 : 4,
        fill: stage === 'distribution' ? COLORS.indigo : COLORS.emerald,
        stroke: '#FFFFFF',
        'stroke-width': 1.6,
        class: 'comp-hit-anchor',
        'data-anchor-instance-id': elem.instanceId,
      });
      dot.appendChild(svgEl('title')).textContent = 'Trascina punto di ancoraggio';
      layerHandles.appendChild(dot);
    }

    // 9. Stage badges (archetypes / fields) + selected rotation bead & lock pin
    if (stage === 'archetypes') {
      for (const elem of solved.elements) {
        let short = elem.archetypeId;
        try {
          short = getElementArchetype(elem.archetypeId).shortLabel;
        } catch {
          // keep id
        }
        const pt = worldToScreen(elem.finalHeadPos);
        const approxW = Math.max(46, short.length * 7.2 + 12);
        layerBadges.appendChild(
          svgEl('rect', {
            x: fmt(pt.x - approxW / 2),
            y: fmt(pt.y - 26),
            width: fmt(approxW),
            height: 20,
            rx: 5,
            fill: 'rgba(255,255,255,0.95)',
            stroke: COLORS.blue,
            'stroke-width': 1.2,
            'pointer-events': 'none',
          }),
        );
        const txt = svgEl('text', {
          x: fmt(pt.x),
          y: fmt(pt.y - 12),
          fill: COLORS.blue,
          'font-size': 12,
          'font-weight': 600,
          'text-anchor': 'middle',
          'pointer-events': 'none',
        });
        txt.textContent = short;
        layerBadges.appendChild(txt);
      }
    }

    if (stage === 'fields' && activeField) {
      for (const elem of solved.elements) {
        const text = formatFieldReadout(elem, activeField.target);
        if (!text) continue;
        const pt = worldToScreen(elem.finalHeadPos);
        const approxW = Math.max(38, text.length * 7.4 + 10);
        layerBadges.appendChild(
          svgEl('rect', {
            x: fmt(pt.x - approxW / 2),
            y: fmt(pt.y - 26),
            width: fmt(approxW),
            height: 19,
            rx: 4,
            fill: 'rgba(255,255,255,0.94)',
            stroke: COLORS.violet,
            'stroke-width': 1.1,
            'pointer-events': 'none',
          }),
        );
        const txt = svgEl('text', {
          x: fmt(pt.x),
          y: fmt(pt.y - 12.5),
          fill: COLORS.violet,
          'font-size': 12,
          'font-weight': 600,
          'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
          'text-anchor': 'middle',
          'pointer-events': 'none',
        });
        txt.textContent = text;
        layerBadges.appendChild(txt);
      }
    }

    for (const elem of solved.elements) {
      const isSelected =
        selection.kind === 'instance' && selection.instanceId === elem.instanceId;
      const head = worldToScreen(elem.finalHeadPos);

      if (elem.locked && !isFinal) {
        layerBadges.appendChild(
          svgEl('circle', {
            cx: fmt(head.x + 12),
            cy: fmt(head.y - 12),
            r: 8,
            fill: COLORS.paper,
            stroke: COLORS.crimson,
            'stroke-width': 1.4,
            'pointer-events': 'none',
          }),
        );
        const lockTxt = svgEl('text', {
          x: fmt(head.x + 12),
          y: fmt(head.y - 8),
          fill: COLORS.crimson,
          'font-size': 12,
          'font-weight': 700,
          'text-anchor': 'middle',
          'pointer-events': 'none',
        });
        lockTxt.textContent = 'P';
        layerBadges.appendChild(lockTxt);
      }

      if (isSelected && !isFinal) {
        const bodyPart = elem.parts.find((p) => p.role === 'body' || p.role === 'crown');
        const distPx = (bodyPart?.bounds.radiusMm ?? 12) * cam.pxPerMm + 16;
        const beadX = head.x + Math.cos(elem.finalHeadAngleRad) * distPx;
        const beadY = head.y - Math.sin(elem.finalHeadAngleRad) * distPx;
        layerBadges.appendChild(
          svgEl('line', {
            x1: fmt(head.x),
            y1: fmt(head.y),
            x2: fmt(beadX),
            y2: fmt(beadY),
            stroke: COLORS.blue,
            'stroke-width': 1.2,
            'stroke-dasharray': '3 2',
            'pointer-events': 'none',
          }),
        );
        const bead = svgEl('circle', {
          cx: fmt(beadX),
          cy: fmt(beadY),
          r: 5.5,
          fill: '#FFFFFF',
          stroke: COLORS.blue,
          'stroke-width': 2,
          class: 'comp-rot-handle',
          'data-rotate-instance-id': elem.instanceId,
        });
        bead.appendChild(svgEl('title')).textContent = 'Trascina per ruotare';
        layerHandles.appendChild(bead);
      }
    }
  }

  function findZone(spec: ScenePopulationSpec, zoneId: string): SpawnZone | undefined {
    return spec.zones.find((z) => z.id === zoneId);
  }

  function findSolvedZone(
    solved: SolvedScenePopulation,
    zoneId: string,
  ): SolvedSpawnZone | undefined {
    return solved.zones.find((z) => z.zoneId === zoneId);
  }

  function findInstance(
    solved: SolvedScenePopulation,
    instanceId: string,
  ): SolvedElementInstance | undefined {
    return solved.elements.find((e) => e.instanceId === instanceId);
  }

  function onPointerDown(evt: PointerEvent): void {
    if (evt.button !== 0) return;
    const local = clientToSvgLocal(evt.clientX, evt.clientY);
    const world = screenToWorld(local.x, local.y);
    const target = evt.target as Element | null;

    // 1. Rotation bead
    const rotInstId = target?.getAttribute?.('data-rotate-instance-id');
    if (rotInstId) {
      const elem = findInstance(ctx.solved, rotInstId);
      if (elem) {
        evt.preventDefault();
        svg.setPointerCapture(evt.pointerId);
        const ov = getManualOverride(ctx.spec, rotInstId);
        drag = {
          kind: 'instance-rotate',
          pointerId: evt.pointerId,
          instanceId: rotInstId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          pivot: { ...elem.finalHeadPos },
          startPointerAngleRad: Math.atan2(world.y - elem.finalHeadPos.y, world.x - elem.finalHeadPos.x),
          startRotationDeg: ov.rotationDeg ?? 0,
          startedHistory: false,
          prevHighlight: cloneHighlight(ctx.highlight),
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 2. Anchor dot
    const anchorInstId = target?.getAttribute?.('data-anchor-instance-id');
    if (anchorInstId) {
      const elem = findInstance(ctx.solved, anchorInstId);
      if (elem) {
        evt.preventDefault();
        svg.setPointerCapture(evt.pointerId);
        callbacks.onSelect({ kind: 'instance', instanceId: anchorInstId });
        const ov = getManualOverride(ctx.spec, anchorInstId);
        drag = {
          kind: 'instance-anchor',
          pointerId: evt.pointerId,
          instanceId: anchorInstId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startAnchorOffset: { ...(ov.anchorOffsetMm ?? { x: 0, y: 0 }) },
          startedHistory: false,
          prevHighlight: cloneHighlight(ctx.highlight),
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 3. Zone handle
    const handleKey = target?.getAttribute?.('data-handle') as keyof ZoneHandlePositions | null;
    const handleZoneId = target?.getAttribute?.('data-zone-id');
    if (handleKey && handleZoneId) {
      const zone = findZone(ctx.spec, handleZoneId);
      const sz = findSolvedZone(ctx.solved, handleZoneId);
      if (zone && sz) {
        evt.preventDefault();
        svg.setPointerCapture(evt.pointerId);
        callbacks.onSelect({ kind: 'zone', zoneId: handleZoneId });
        const dx = sz.handles.densityHandle.x - sz.worldCenterMm.x;
        const dy = sz.handles.densityHandle.y - sz.worldCenterMm.y;
        const dl = Math.hypot(dx, dy);
        drag = {
          kind: 'zone-handle',
          pointerId: evt.pointerId,
          zoneId: handleZoneId,
          handle: handleKey,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startZone: structuredClone(zone),
          scrubDir: dl > 1 ? { x: dx / dl, y: dy / dl } : { x: 1, y: 0 },
          startedHistory: false,
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 4. Instance body (via DOM attr or core hit-test fallback)
    let hitInstId = target?.getAttribute?.('data-instance-id') ?? null;
    let hitPartId = target?.getAttribute?.('data-part-id') ?? undefined;
    let hitZoneId = !hitInstId ? (target?.getAttribute?.('data-zone-id') ?? null) : null;

    if (!hitInstId && !hitZoneId) {
      const hit = hitTestSolvedScene(ctx.solved, world, 8 / Math.max(0.4, cam.pxPerMm));
      if (hit?.kind === 'instance-body') {
        hitInstId = hit.instanceId;
        hitPartId = hit.partId;
      } else if (hit?.kind === 'zone-body') {
        hitZoneId = hit.zoneId;
      }
    }

    if (hitInstId) {
      const elem = findInstance(ctx.solved, hitInstId);
      if (elem) {
        evt.preventDefault();
        svg.setPointerCapture(evt.pointerId);
        callbacks.onSelect({ kind: 'instance', instanceId: hitInstId, partId: hitPartId });
        const ov = getManualOverride(ctx.spec, hitInstId);
        drag = {
          kind: 'instance-body',
          pointerId: evt.pointerId,
          instanceId: hitInstId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startHeadOffset: { ...(ov.headOffsetMm ?? { x: 0, y: 0 }) },
          startRotationDeg: ov.rotationDeg ?? 0,
          startSuspendRepulsion: Boolean(ov.suspendRepulsion),
          anchorPos: { ...elem.anchorPos },
          finalHeadPos: { ...elem.finalHeadPos },
          rotateMode: evt.shiftKey,
          startedHistory: false,
          prevHighlight: cloneHighlight(ctx.highlight),
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 5. Zone interior drag
    if (hitZoneId) {
      const zone = findZone(ctx.spec, hitZoneId);
      if (zone) {
        evt.preventDefault();
        svg.setPointerCapture(evt.pointerId);
        callbacks.onSelect({ kind: 'zone', zoneId: hitZoneId });
        drag = {
          kind: 'zone-body',
          pointerId: evt.pointerId,
          zoneId: hitZoneId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startOrigin: { ...zone.origin },
          startEnd: zone.end ? { ...zone.end } : undefined,
          startedHistory: false,
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 6. Empty sheet pan / click to deselect
    evt.preventDefault();
    svg.setPointerCapture(evt.pointerId);
    drag = {
      kind: 'pan',
      pointerId: evt.pointerId,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      startCx: cam.cxMm,
      startCy: cam.cyMm,
      moved: false,
    };
    svg.classList.add('is-panning');
  }

  function ensureHistoryStarted(d: Exclude<DragState, { kind: 'pan' }>, label: string): void {
    if (!d.startedHistory) {
      d.startedHistory = true;
      callbacks.onBeginDrag(label);
    }
  }

  function onPointerMove(evt: PointerEvent): void {
    const local = clientToSvgLocal(evt.clientX, evt.clientY);
    const world = screenToWorld(local.x, local.y);

    if (!drag) {
      // Quiet hover tracking for calm discoverable zone/element outlines
      const target = evt.target as Element | null;
      const nextInst = target?.getAttribute?.('data-instance-id') ?? null;
      const nextZone = !nextInst ? (target?.getAttribute?.('data-zone-id') ?? null) : null;
      if (nextInst !== hoveredInstanceId || nextZone !== hoveredZoneId) {
        hoveredInstanceId = nextInst;
        hoveredZoneId = nextZone;
        render();
      }
      return;
    }

    if (evt.pointerId !== drag.pointerId) return;
    const distPx = Math.hypot(evt.clientX - drag.startClientX, evt.clientY - drag.startClientY);

    if (drag.kind === 'pan') {
      if (distPx > 3) drag.moved = true;
      const dxMm = (evt.clientX - drag.startClientX) / cam.pxPerMm;
      const dyMm = (evt.clientY - drag.startClientY) / cam.pxPerMm;
      cam.cxMm = drag.startCx - dxMm;
      cam.cyMm = drag.startCy + dyMm;
      render();
      return;
    }

    if (!drag.startedHistory && distPx < 2.5) return;
    readoutScreen = local;

    if (drag.kind === 'instance-rotate') {
      const firstMove = !drag.startedHistory;
      ensureHistoryStarted(drag, 'Ruota elemento');
      const d = drag;
      const curAngle = Math.atan2(world.y - d.pivot.y, world.x - d.pivot.x);
      const nextDeg = Math.round(d.startRotationDeg + (curAngle - d.startPointerAngleRad) * RAD_TO_DEG);
      readoutText = `${nextDeg >= 0 ? '+' : ''}${nextDeg}°`;
      if (firstMove) {
        callbacks.onSetHighlight({
          activeStage: d.prevHighlight?.activeStage ?? null,
          dimFinishedInk: d.prevHighlight?.dimFinishedInk ?? false,
          focusZoneId: d.prevHighlight?.focusZoneId ?? null,
          focusInstanceId: d.instanceId,
          focusFieldId: d.prevHighlight?.focusFieldId ?? null,
          transientBounds: true,
          transientRigidity: d.prevHighlight?.transientRigidity,
        });
      }
      callbacks.onSpecChange(
        (prev) => updateOverrideInSpec(prev, d.instanceId, { rotationDeg: nextDeg }),
        { recordHistory: false },
      );
      return;
    }

    const deltaWorld = {
      x: world.x - drag.startWorld.x,
      y: world.y - drag.startWorld.y,
    };

    if (drag.kind === 'instance-body') {
      const firstMove = !drag.startedHistory;
      ensureHistoryStarted(drag, 'Sposta elemento');
      const d = drag;
      const isRotate = evt.shiftKey || d.rotateMode;
      const suspendRepulsion = evt.altKey ? true : d.startSuspendRepulsion;
      if (firstMove) {
        callbacks.onSetHighlight({
          activeStage: d.prevHighlight?.activeStage ?? null,
          dimFinishedInk: d.prevHighlight?.dimFinishedInk ?? false,
          focusZoneId: d.prevHighlight?.focusZoneId ?? null,
          focusInstanceId: d.instanceId,
          focusFieldId: d.prevHighlight?.focusFieldId ?? null,
          transientBounds: true,
          transientRigidity: d.prevHighlight?.transientRigidity,
        });
      }

      if (isRotate) {
        const nextDeg = Math.round(d.startRotationDeg + (evt.clientX - d.startClientX) * 0.65);
        readoutText = `${nextDeg >= 0 ? '+' : ''}${nextDeg}°`;
        callbacks.onSpecChange(
          (prev) =>
            updateOverrideInSpec(prev, d.instanceId, {
              rotationDeg: nextDeg,
              suspendRepulsion,
            }),
          { recordHistory: false },
        );
      } else {
        const nextOff = {
          x: Math.round((d.startHeadOffset.x + deltaWorld.x) * 10) / 10,
          y: Math.round((d.startHeadOffset.y + deltaWorld.y) * 10) / 10,
        };
        readoutText = evt.altKey
          ? `Δ ${nextOff.x >= 0 ? '+' : ''}${nextOff.x}, ${nextOff.y >= 0 ? '+' : ''}${nextOff.y} mm · Libero (Alt)`
          : `Δ ${nextOff.x >= 0 ? '+' : ''}${nextOff.x}, ${nextOff.y >= 0 ? '+' : ''}${nextOff.y} mm`;
        callbacks.onSpecChange(
          (prev) =>
            updateOverrideInSpec(prev, d.instanceId, {
              headOffsetMm: nextOff,
              suspendRepulsion,
            }),
          { recordHistory: false },
        );
      }
      return;
    }

    if (drag.kind === 'instance-anchor') {
      ensureHistoryStarted(drag, 'Sposta ancoraggio');
      const d = drag;
      const nextOff = {
        x: Math.round((d.startAnchorOffset.x + deltaWorld.x) * 10) / 10,
        y: Math.round((d.startAnchorOffset.y + deltaWorld.y) * 10) / 10,
      };
      readoutText = `Ancora ${nextOff.x >= 0 ? '+' : ''}${nextOff.x}, ${nextOff.y >= 0 ? '+' : ''}${nextOff.y} mm`;
      callbacks.onSpecChange(
        (prev) => updateOverrideInSpec(prev, d.instanceId, { anchorOffsetMm: nextOff }),
        { recordHistory: false },
      );
      return;
    }

    if (drag.kind === 'zone-body') {
      ensureHistoryStarted(drag, 'Sposta area di partenza');
      const d = drag;
      const sheet = ctx.solved.sheet;
      const dxNorm = deltaWorld.x / Math.max(1, sheet.widthMm);
      const dyNorm = deltaWorld.y / Math.max(1, sheet.heightMm);
      readoutText = 'Sposta area';
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          zones: prev.zones.map((z) => {
            if (z.id !== d.zoneId) return z;
            return {
              ...z,
              origin: {
                x: clamp(d.startOrigin.x + dxNorm, 0, 1),
                y: clamp(d.startOrigin.y + dyNorm, 0, 1),
              },
              end: d.startEnd
                ? {
                    x: clamp(d.startEnd.x + dxNorm, 0, 1),
                    y: clamp(d.startEnd.y + dyNorm, 0, 1),
                  }
                : z.end,
            };
          }),
        }),
        { recordHistory: false },
      );
      return;
    }

    if (drag.kind === 'zone-handle') {
      ensureHistoryStarted(
        drag,
        drag.handle === 'densityHandle' ? 'Densità area' : 'Ridimensiona area',
      );
      const d = drag;
      const sheet = ctx.solved.sheet;
      const z0 = d.startZone;
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          zones: prev.zones.map((z) => {
            if (z.id !== d.zoneId) return z;
            if (d.handle === 'densityHandle') {
              const proj =
                deltaWorld.x * d.scrubDir.x + deltaWorld.y * d.scrubDir.y;
              const nextCount = Math.round(clamp(z0.count + proj / 3.5, 0, 80));
              readoutText = `${nextCount} elem.`;
              return { ...z, count: nextCount };
            }
            if (d.handle === 'center') {
              const dxN = deltaWorld.x / Math.max(1, sheet.widthMm);
              const dyN = deltaWorld.y / Math.max(1, sheet.heightMm);
              readoutText = 'Centro area';
              return {
                ...z,
                origin: {
                  x: clamp(z0.origin.x + dxN, 0, 1),
                  y: clamp(z0.origin.y + dyN, 0, 1),
                },
                end: z0.end
                  ? {
                      x: clamp(z0.end.x + dxN, 0, 1),
                      y: clamp(z0.end.y + dyN, 0, 1),
                    }
                  : z.end,
              };
            }
            if (d.handle === 'p0') {
              const n = worldMmToZoneNorm(world, sheet);
              readoutText = 'Punto iniziale';
              return { ...z, origin: { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) } };
            }
            if (d.handle === 'p1') {
              const n = worldMmToZoneNorm(world, sheet);
              readoutText = 'Punto finale';
              return { ...z, end: { x: clamp(n.x, 0, 1), y: clamp(n.y, 0, 1) } };
            }
            if (d.handle === 'resizeRx' || d.handle === 'resizeRy') {
              const centerMm = zoneNormToWorldMm(z0.origin, sheet);
              const rot = z0.rotationDeg * DEG;
              const relX = world.x - centerMm.x;
              const relY = world.y - centerMm.y;
              const lx = relX * Math.cos(-rot) - relY * Math.sin(-rot);
              const ly = relX * Math.sin(-rot) + relY * Math.cos(-rot);
              if (d.handle === 'resizeRx') {
                const nextW = clamp((Math.abs(lx) * 2) / Math.max(1, sheet.widthMm), 0.04, 1);
                readoutText = `${Math.round(nextW * sheet.widthMm)} mm`;
                return { ...z, size: { x: nextW, y: z.size.y } };
              }
              const nextH = clamp((Math.abs(ly) * 2) / Math.max(1, sheet.heightMm), 0.04, 1);
              readoutText = `${Math.round(nextH * sheet.heightMm)} mm`;
              return { ...z, size: { x: z.size.x, y: nextH } };
            }
            if (d.handle === 'arcBulge' && z0.end) {
              const p0 = zoneNormToWorldMm(z0.origin, sheet);
              const p1 = zoneNormToWorldMm(z0.end, sheet);
              const chordX = p1.x - p0.x;
              const chordY = p1.y - p0.y;
              const chordLen = Math.hypot(chordX, chordY) || 1;
              const nx = -chordY / chordLen;
              const ny = chordX / chordLen;
              const midX = (p0.x + p1.x) / 2;
              const midY = (p0.y + p1.y) / 2;
              const signed = (world.x - midX) * nx + (world.y - midY) * ny;
              const bulge = clamp(signed / (chordLen * 0.5), -1, 1);
              readoutText = `Arco ${Math.round(bulge * 100)}%`;
              return { ...z, arcBulge: Math.round(bulge * 100) / 100 };
            }
            return z;
          }),
        }),
        { recordHistory: false },
      );
    }
  }

  function finishDrag(evt: PointerEvent): void {
    if (!drag || evt.pointerId !== drag.pointerId) return;
    const ended = drag;
    drag = null;
    readoutText = null;
    readoutScreen = null;
    svg.classList.remove('is-panning', 'is-dragging');
    try {
      svg.releasePointerCapture(evt.pointerId);
    } catch {
      // ignore if already released
    }

    if (ended.kind === 'pan') {
      if (!ended.moved) {
        callbacks.onSelect({ kind: 'none' });
      }
      return;
    }

    if (
      (ended.kind === 'instance-body' ||
        ended.kind === 'instance-rotate' ||
        ended.kind === 'instance-anchor') &&
      ended.startedHistory
    ) {
      callbacks.onSetHighlight(ended.prevHighlight);
    }

    if (ended.startedHistory) {
      callbacks.onEndDrag();
    } else {
      render();
    }
  }

  function onDoubleClick(evt: MouseEvent): void {
    const target = evt.target as Element | null;
    let instId = target?.getAttribute?.('data-instance-id') ?? null;
    if (!instId) {
      const local = clientToSvgLocal(evt.clientX, evt.clientY);
      const world = screenToWorld(local.x, local.y);
      const hit = hitTestSolvedScene(ctx.solved, world, 8 / Math.max(0.4, cam.pxPerMm));
      if (hit?.kind === 'instance-body') {
        instId = hit.instanceId;
      }
    }
    if (instId) {
      evt.preventDefault();
      evt.stopPropagation();
      callbacks.onResetInstanceOverride(instId);
    } else {
      fitToBounds();
    }
  }

  function onWheel(evt: WheelEvent): void {
    evt.preventDefault();
    const local = clientToSvgLocal(evt.clientX, evt.clientY);
    const factor = evt.deltaY < 0 ? 1.14 : 1 / 1.14;
    zoomBy(factor, local);
  }

  function onPointerLeave(): void {
    if (!drag && (hoveredZoneId || hoveredInstanceId)) {
      hoveredZoneId = null;
      hoveredInstanceId = null;
      render();
    }
  }

  svg.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
  svg.addEventListener('dblclick', onDoubleClick);
  svg.addEventListener('wheel', onWheel, { passive: false });
  svg.addEventListener('pointerleave', onPointerLeave);

  const resizeObserver = new ResizeObserver(() => {
    const prevW = vw;
    const prevH = vh;
    measure();
    if (!hasFitted) {
      fitToBounds();
    } else if (prevW !== vw || prevH !== vh) {
      render();
    }
  });
  resizeObserver.observe(frame);

  // Initial fit on next paint so flex layout dimensions are known
  measure();
  fitToBounds();

  return {
    update(nextCtx: ComposerViewContext): void {
      ctx = nextCtx;
      const w = ctx.solved.sheet.widthMm;
      const h = ctx.solved.sheet.heightMm;
      if (w !== lastSheetW || h !== lastSheetH) {
        fitToBounds();
        return;
      }
      render();
    },
    fitToBounds,
    zoomBy: (factor: number) => zoomBy(factor),
    getZoomPercent: () => Math.round((cam.pxPerMm / Math.max(0.01, cam.fitPxPerMm)) * 100),
    getSvgElement: () => svg,
    destroy(): void {
      resizeObserver.disconnect();
      svg.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      svg.removeEventListener('dblclick', onDoubleClick);
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('pointerleave', onPointerLeave);
      frame.remove();
    },
  };
}
