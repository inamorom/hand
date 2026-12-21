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
  MAX_ZONE_COUNT,
  addSingleObjectToSpec,
  buildRibbonSpineCurve,
  createRibbonZoneSpec,
  getElementArchetype,
  hitTestSolvedScene,
  worldMmToZoneNorm,
  zoneNormToWorldMm,
  type ComputedPartBounds,
  type ElementManualOverride,
  type ScenePopulationSpec,
  type SolvedElementInstance,
  type SolvedPart,
  type SolvedRibbonSpine,
  type SolvedScenePopulation,
  type SolvedSpawnZone,
  type SpawnZone,
  type SpawnZoneShape,
  type ZoneHandlePositions,
} from '../core/scenePopulation';
import {
  moveInstance,
  moveInstanceRoot,
  setInstanceSpine,
  setZoneCount,
  translatePointsWithinSheet,
  translateZone,
} from '../core/sceneEdits';
import type { CubicBezier, Vec2 } from '../core/types';
import type {
  CanvasHighlightLayer,
  ComposerFlowStageId,
  ComposerToolId,
  ComposerViewCallbacks,
  ComposerViewContext,
} from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEG = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TOUCH_HALO_RADIUS_PX = 22;

const COLORS = {
  ink: '#111214',
  paper: '#FFFFFF',
  margin: '#CFCFC8',
  sheetBorder: '#D4D4CD',
  blue: '#1D4ED8',
  indigo: '#4338CA',
  emerald: '#047857',
  teal: '#0E7490',
  ribbonTeal: '#0F766E',
  violet: '#7C3AED',
  amber: '#B45309',
  crimson: '#BE123C',
  muted: '#52555E',
};

export interface ComposerCanvasCamera {
  zoom: number;
  panX: number;
  panY: number;
}

export interface ComposerCanvasOptions {
  initialContext: ComposerViewContext;
  callbacks: ComposerViewCallbacks;
  showHintPill?: boolean;
  hintText?: string;
  showCamControls?: boolean;
  showScaleBar?: boolean;
  testId?: string;
  activeTool?: ComposerToolId;
  onPendingRibbonChange?: (count: number) => void;
}

export interface ComposerCanvasHandle {
  update(ctx: ComposerViewContext): void;
  fitToBounds(): void;
  zoomBy(factor: number): void;
  getZoomPercent(): number;
  getCamera(): ComposerCanvasCamera;
  setTool(tool: ComposerToolId): void;
  getTool(): ComposerToolId;
  commitPendingRibbon(): boolean;
  cancelPendingRibbon(): void;
  getPendingRibbonCount(): number;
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
      pointerType: string;
      startClientX: number;
      startClientY: number;
      startCx: number;
      startCy: number;
      moved: boolean;
      deselectOnTap: boolean;
    }
  | {
      kind: 'instance-body';
      pointerId: number;
      pointerType: string;
      instanceId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startSpec: ScenePopulationSpec;
      startSolved: SolvedScenePopulation;
      startRotationDeg: number;
      startSuspendRepulsion: boolean;
      finalHeadPos: Vec2;
      rotateMode: boolean;
      startedHistory: boolean;
      prevHighlight: CanvasHighlightLayer | null;
    }
  | {
      kind: 'instance-rotate';
      pointerId: number;
      pointerType: string;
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
      pointerType: string;
      instanceId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startSpec: ScenePopulationSpec;
      startSolved: SolvedScenePopulation;
      anchorPos: Vec2;
      startedHistory: boolean;
      prevHighlight: CanvasHighlightLayer | null;
    }
  | {
      kind: 'zone-body';
      pointerId: number;
      pointerType: string;
      zoneId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startZone: SpawnZone;
      startedHistory: boolean;
    }
  | {
      kind: 'zone-handle';
      pointerId: number;
      pointerType: string;
      zoneId: string;
      handle: keyof ZoneHandlePositions;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startZone: SpawnZone;
      startSpec: ScenePopulationSpec;
      startSolved: SolvedScenePopulation;
      scrubDir: Vec2;
      startedHistory: boolean;
    }
  | {
      kind: 'ribbon-spine-handle';
      pointerId: number;
      pointerType: string;
      ownerKind: 'zone' | 'instance';
      ownerId: string;
      pointIndex: number;
      startClientX: number;
      startClientY: number;
      startControlPointsNorm: Vec2[];
      lastNormPos: Vec2;
      startedMove: boolean;
      startedHistory: boolean;
    }
  | {
      kind: 'ribbon-spine-insert';
      pointerId: number;
      pointerType: string;
      ownerKind: 'zone' | 'instance';
      ownerId: string;
      insertAfterIndex: number;
      startClientX: number;
      startClientY: number;
      normPos: Vec2;
      startControlPointsNorm: Vec2[];
      moved: boolean;
    }
  | {
      kind: 'ribbon-spine-body';
      pointerId: number;
      pointerType: string;
      ownerKind: 'zone' | 'instance';
      ownerId: string;
      startClientX: number;
      startClientY: number;
      startWorld: Vec2;
      startControlPointsNorm: Vec2[];
      startOrigin?: Vec2;
      startEnd?: Vec2;
      startedHistory: boolean;
    }
  | {
      kind: 'place-object';
      pointerId: number;
      pointerType: string;
      startClientX: number;
      startClientY: number;
      anchorWorld: Vec2;
      anchorNorm: Vec2;
      currentWorld: Vec2;
      moved: boolean;
    }
  | {
      kind: 'draw-zone';
      pointerId: number;
      pointerType: string;
      startClientX: number;
      startClientY: number;
      shape: SpawnZoneShape;
      startWorld: Vec2;
      startNorm: Vec2;
      currentWorld: Vec2;
      moved: boolean;
    }
  | {
      kind: 'ribbon-tap';
      pointerId: number;
      pointerType: string;
      startClientX: number;
      startClientY: number;
      world: Vec2;
      normPos: Vec2;
      moved: boolean;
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

function niceScaleMm(pxPerMm: number, targetPx = 68): { mm: number; px: number } {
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

function clampNorm01(pt: Vec2): Vec2 {
  return {
    x: Math.round(clamp(pt.x, 0, 1) * 10000) / 10000,
    y: Math.round(clamp(pt.y, 0, 1) * 10000) / 10000,
  };
}

function dragDeadzonePx(pointerType?: string): number {
  return pointerType === 'touch' ? 5 : 2.5;
}

function isTypingElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el.isContentEditable;
}

function safeSetPointerCapture(svg: SVGSVGElement, pointerId: number): void {
  try {
    svg.setPointerCapture(pointerId);
  } catch {
    // Synthetic PointerEvents (e.g. Playwright touch/pinch simulations) may not hold OS capture.
  }
}

function safeReleasePointerCapture(svg: SVGSVGElement, pointerId: number): void {
  try {
    svg.releasePointerCapture(pointerId);
  } catch {
    // Ignore if capture was never acquired or already released.
  }
}

function createTouchHalo(cx: number, cy: number): SVGCircleElement {
  return svgEl('circle', {
    cx: fmt(cx),
    cy: fmt(cy),
    r: TOUCH_HALO_RADIUS_PX,
    fill: 'transparent',
    stroke: 'none',
    class: 'comp-hit-halo',
  });
}

function setRibbonControlPointsInSpec(
  spec: ScenePopulationSpec,
  solved: SolvedScenePopulation,
  ownerKind: 'zone' | 'instance',
  ownerId: string,
  nextPts: Vec2[],
): ScenePopulationSpec {
  const clampedPts = nextPts.map(clampNorm01);
  if (ownerKind === 'zone') {
    return {
      ...spec,
      zones: spec.zones.map((z) => {
        if (z.id !== ownerId || !z.groundRibbon) return z;
        const isPureRibbon = z.count === 0;
        return {
          ...z,
          ...(isPureRibbon && clampedPts.length >= 2
            ? { origin: clampedPts[0], end: clampedPts[clampedPts.length - 1] }
            : {}),
          groundRibbon: {
            ...z.groundRibbon,
            spineControlPoints: clampedPts,
            showSpineGuide: true,
          },
        };
      }),
    };
  }
  return setInstanceSpine(spec, solved, ownerId, clampedPts);
}

/** Prende dal risultato di un gesto solo ciò che riguarda quell'oggetto. */
function withGestureResult(
  prev: ScenePopulationSpec,
  result: ScenePopulationSpec,
  instanceId: string,
): ScenePopulationSpec {
  return {
    ...prev,
    settled: result.settled,
    manualOverrides: {
      ...prev.manualOverrides,
      [instanceId]: result.manualOverrides[instanceId],
    },
  };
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
  let localTool: ComposerToolId = opts.activeTool ?? opts.initialContext.activeTool ?? 'select';
  let lastCtxActiveTool: ComposerToolId | undefined = opts.initialContext.activeTool;
  let hoveredZoneId: string | null = null;
  let hoveredInstanceId: string | null = null;
  let hoveredRibbonKey: string | null = null;
  let isTouchInput =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  let drag: DragState | null = null;
  let readoutText: string | null = null;
  let lastTap: { instanceId: string; at: number; x: number; y: number } | null = null;
  let readoutScreen: Vec2 | null = null;
  let pendingRibbonPts: Vec2[] = [];
  let ribbonHoverWorld: Vec2 | null = null;

  // Multi-touch pinch-to-zoom & 2-finger pan state
  const activePointers = new Map<number, Vec2>();
  let pinchState: { prevMid: Vec2; prevDist: number } | null = null;
  let pinchCooldown = false;

  const frame = document.createElement('div');
  frame.className = 'comp-viewport-frame';

  const svg = svgEl('svg', {
    class: 'comp-canvas-svg',
    'data-testid': opts.testId ?? 'composer-canvas-svg',
    'data-tool': localTool,
    role: 'img',
    'aria-label': 'Foglio compositivo interattivo',
  });
  svg.style.touchAction = 'none';
  frame.appendChild(svg);

  function syncToolCursor(): void {
    svg.setAttribute('data-tool', localTool);
    if (localTool === 'place-object' || localTool === 'draw-zone' || localTool === 'draw-ribbon') {
      svg.style.cursor = 'crosshair';
    } else if (localTool === 'pan') {
      svg.style.cursor = drag?.kind === 'pan' ? 'grabbing' : 'grab';
    } else {
      svg.style.cursor = '';
    }
  }
  syncToolCursor();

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
      opts.hintText ?? 'Trascina una zona o una testa · Shift ruota · Alt libera · Doppio clic rimette a posto';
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
  const layerRibbonSpines = svgEl('g', { 'data-layer': 'ribbon-spines' });
  const layerDisp = svgEl('g', { 'data-layer': 'displacement' });
  const layerAnchors = svgEl('g', { 'data-layer': 'anchors' });
  const layerBadges = svgEl('g', { 'data-layer': 'badges' });
  const layerToolPreview = svgEl('g', { 'data-layer': 'tool-preview' });
  const layerHandles = svgEl('g', { 'data-layer': 'hit-handles' });

  svg.append(
    layerPaper,
    layerGround,
    layerFields,
    layerZones,
    layerBounds,
    layerInk,
    layerRibbonSpines,
    layerDisp,
    layerAnchors,
    layerBadges,
    layerToolPreview,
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

  function measure(): boolean {
    const rect = frame.getBoundingClientRect();
    if (rect.width > 20 && rect.height > 20) {
      vw = Math.round(rect.width);
      vh = Math.round(rect.height);
      svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
      return true;
    }
    return false;
  }

  function fitToBounds(): void {
    const measured = measure();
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
    if (measured) {
      hasFitted = true;
    }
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
    const showRibbonSpines = !isFinal && overlays.ribbonSpines !== false;
    const bodyHitWidth = isTouchInput ? 24 : 14;
    const spineVisR = isTouchInput ? 7 : 5.5;

    // Update zoom readout & scale bar
    if (zoomLabelEl) {
      const pct = Math.round((cam.pxPerMm / Math.max(0.01, cam.fitPxPerMm)) * 100);
      zoomLabelEl.textContent = `${pct}%`;
    }
    if (scaleLineEl && scaleTextEl) {
      const targetPx = vw < 500 ? 34 : 68;
      const sc = niceScaleMm(cam.pxPerMm, targetPx);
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
    clearLayer(layerRibbonSpines);
    clearLayer(layerDisp);
    clearLayer(layerAnchors);
    clearLayer(layerBadges);
    clearLayer(layerToolPreview);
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
      // Pure custom ribbon zones use their teal ribbon-spine guide & vertex handles exclusively.
      const isPureCustomRibbon = Boolean(z.ribbonSpine?.isCustomSpine && z.anchorsMm.length === 0);
      // Un oggetto singolo si prende dal suo disegno: l'area che lo tiene non si vede.
      if (isPureCustomRibbon || z.isSingleObject) continue;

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
            'stroke-width': isLinear ? bodyHitWidth : 8,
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

      // Zone handles on top layer when visible (each wrapped in >=44x44px touch hit halo)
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
          const g = svgEl('g', {
            class: 'comp-zone-handle',
            'data-zone-id': z.zoneId,
            'data-handle': String(key),
          });
          g.style.cursor = 'grab';
          g.appendChild(createTouchHalo(sc.x, sc.y));
          g.appendChild(
            svgEl('circle', {
              cx: fmt(sc.x),
              cy: fmt(sc.y),
              r: isTouchInput ? Math.max(r, 6.5) : r,
              fill,
              stroke: COLORS.emerald,
              'stroke-width': 1.8,
              'pointer-events': 'none',
            }),
          );
          g.appendChild(svgEl('title')).textContent = title;
          layerHandles.appendChild(g);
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

        // Diamond density handle with concentric touch hit halo
        const dh = worldToScreen(h.densityHandle);
        const s = isTouchInput ? 7.5 : 6.5;
        const dg = svgEl('g', {
          class: 'comp-zone-handle',
          'data-zone-id': z.zoneId,
          'data-handle': 'densityHandle',
        });
        dg.style.cursor = 'grab';
        dg.appendChild(createTouchHalo(dh.x, dh.y));
        dg.appendChild(
          svgEl('polygon', {
            points: `${fmt(dh.x)},${fmt(dh.y - s)} ${fmt(dh.x + s)},${fmt(dh.y)} ${fmt(dh.x)},${fmt(dh.y + s)} ${fmt(dh.x - s)},${fmt(dh.y)}`,
            fill: COLORS.emerald,
            stroke: '#FFFFFF',
            'stroke-width': 1.5,
            'pointer-events': 'none',
          }),
        );
        dg.appendChild(svgEl('title')).textContent = 'Trascina per variare la densità (conteggio)';
        layerHandles.appendChild(dg);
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
              'stroke-width': bodyHitWidth,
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
          ? clamp(bodyPart.bounds.radiusMm * cam.pxPerMm * 0.82, isTouchInput ? 18 : 10, 44)
          : isTouchInput
            ? 20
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

    // 6b. Ribbon-on-Spine guides, body hit targets, draggable vertices & midpoint insert beads
    if (showRibbonSpines) {
      const renderRibbonSpineOverlay = (
        rs: SolvedRibbonSpine,
        ownerKind: 'zone' | 'instance',
        ownerId: string,
        isSelected: boolean,
        isHovered: boolean,
        isFocused: boolean,
        selectedPointIndex: number | undefined,
        isPureCustomRibbon: boolean,
      ) => {
        const ribbonKey = `${ownerKind}:${ownerId}`;
        const shouldShow =
          rs.showGuide || isSelected || isHovered || isFocused || hoveredRibbonKey === ribbonKey;
        const guideD = spinesToSvgPath([rs.guideCurve], worldToScreen);
        if (!guideD) return;

        // Generous body hit target along the ribbon curve (visible only to pointer hit-testing)
        if (shouldShow || isPureCustomRibbon) {
          const hitStroke = svgEl('path', {
            d: guideD,
            fill: 'none',
            stroke: 'transparent',
            'stroke-width': Math.max(
              isTouchInput ? 24 : 14,
              (rs.amplitudeMm ?? 0) * cam.pxPerMm * 0.85,
            ),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            class: 'comp-hit-ribbon-body',
            'data-hit-kind': 'ribbon-spine-body',
            'data-owner-kind': ownerKind,
            'data-owner-id': ownerId,
          });
          hitStroke.style.cursor = 'pointer';
          layerRibbonSpines.appendChild(hitStroke);
        }

        if (!shouldShow) return;

        // Subtle dashed teal guide curve
        layerRibbonSpines.appendChild(
          svgEl('path', {
            d: guideD,
            fill: 'none',
            stroke: COLORS.ribbonTeal,
            'stroke-width': isSelected ? 1.85 : 1.4,
            'stroke-opacity': isSelected ? 0.92 : 0.68,
            'stroke-dasharray': isSelected ? '6 3.5' : '5 4',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            class: 'comp-ribbon-spine-guide',
            'pointer-events': 'none',
          }),
        );

        // Midpoint '+' insert beads when this ribbon is selected
        if (isSelected) {
          const insR = isTouchInput ? 7.5 : 6;
          for (let mi = 0; mi < rs.insertMidpointsMm.length; mi++) {
            const sc = worldToScreen(rs.insertMidpointsMm[mi]);
            const ig = svgEl('g', {
              class: 'comp-ribbon-spine-insert',
              'data-hit-kind': 'ribbon-spine-insert',
              'data-owner-kind': ownerKind,
              'data-owner-id': ownerId,
              'data-insert-after-index': mi,
            });
            ig.style.cursor = 'copy';
            ig.appendChild(createTouchHalo(sc.x, sc.y));
            ig.appendChild(
              svgEl('circle', {
                cx: fmt(sc.x),
                cy: fmt(sc.y),
                r: insR,
                fill: COLORS.paper,
                'fill-opacity': 0.96,
                stroke: COLORS.ribbonTeal,
                'stroke-width': 1.4,
                'pointer-events': 'none',
              }),
            );
            ig.appendChild(
              svgEl('path', {
                d: `M ${fmt(sc.x - 2.8)} ${fmt(sc.y)} L ${fmt(sc.x + 2.8)} ${fmt(sc.y)} M ${fmt(sc.x)} ${fmt(sc.y - 2.8)} L ${fmt(sc.x)} ${fmt(sc.y + 2.8)}`,
                stroke: COLORS.ribbonTeal,
                'stroke-width': 1.45,
                'stroke-linecap': 'round',
                'pointer-events': 'none',
              }),
            );
            ig.appendChild(svgEl('title')).textContent = 'Inserisci punto di piega';
            layerHandles.appendChild(ig);
          }
        }

        // Draggable spine control vertices with >=44x44px invisible touch hit halos
        for (let pi = 0; pi < rs.controlPointsMm.length; pi++) {
          const sc = worldToScreen(rs.controlPointsMm[pi]);
          const isPtSelected = isSelected && selectedPointIndex === pi;
          const vg = svgEl('g', {
            class: 'comp-ribbon-spine-handle',
            'data-hit-kind': 'ribbon-spine-handle',
            'data-owner-kind': ownerKind,
            'data-owner-id': ownerId,
            'data-point-index': pi,
          });
          vg.style.cursor = 'grab';
          vg.appendChild(createTouchHalo(sc.x, sc.y));
          if (isPtSelected) {
            vg.appendChild(
              svgEl('circle', {
                cx: fmt(sc.x),
                cy: fmt(sc.y),
                r: spineVisR + 4,
                fill: 'none',
                stroke: COLORS.ribbonTeal,
                'stroke-width': 1.4,
                'stroke-opacity': 0.45,
                'pointer-events': 'none',
              }),
            );
          }
          vg.appendChild(
            svgEl('circle', {
              cx: fmt(sc.x),
              cy: fmt(sc.y),
              r: spineVisR,
              fill: isPtSelected ? COLORS.ribbonTeal : COLORS.paper,
              stroke: COLORS.ribbonTeal,
              'stroke-width': isPtSelected ? 2.2 : 1.9,
              'pointer-events': 'none',
            }),
          );
          vg.appendChild(svgEl('title')).textContent = `Trascina punto ${pi + 1} della spina`;
          layerHandles.appendChild(vg);
        }
      };

      for (const z of solved.zones) {
        if (!z.enabled || !z.ribbonSpine) continue;
        const isSelected = selection.kind === 'zone' && selection.zoneId === z.zoneId;
        const isHovered = hoveredZoneId === z.zoneId;
        const isFocused = highlight?.focusZoneId === z.zoneId;
        const isPureCustomRibbon = Boolean(z.ribbonSpine.isCustomSpine && z.anchorsMm.length === 0);
        renderRibbonSpineOverlay(
          z.ribbonSpine,
          'zone',
          z.zoneId,
          isSelected,
          isHovered,
          isFocused,
          selection.kind === 'zone' ? selection.spinePointIndex : undefined,
          isPureCustomRibbon,
        );
      }

      for (const elem of solved.elements) {
        if (!elem.ribbonSpine) continue;
        const isSelected =
          selection.kind === 'instance' && selection.instanceId === elem.instanceId;
        const isHovered = hoveredInstanceId === elem.instanceId;
        const isFocused = highlight?.focusInstanceId === elem.instanceId;
        renderRibbonSpineOverlay(
          elem.ribbonSpine,
          'instance',
          elem.instanceId,
          isSelected,
          isHovered,
          isFocused,
          selection.kind === 'instance' ? selection.spinePointIndex : undefined,
          false,
        );
      }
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

      const ag = svgEl('g', {
        class: 'comp-hit-anchor',
        'data-anchor-instance-id': elem.instanceId,
      });
      ag.style.cursor = 'grab';
      ag.appendChild(createTouchHalo(a.x, a.y));
      ag.appendChild(
        svgEl('circle', {
          cx: fmt(a.x),
          cy: fmt(a.y),
          r: isTouchInput
            ? isSelected || stage === 'distribution'
              ? 6.5
              : 5.5
            : isSelected || stage === 'distribution'
              ? 5
              : 4,
          fill: stage === 'distribution' ? COLORS.indigo : COLORS.emerald,
          stroke: '#FFFFFF',
          'stroke-width': 1.6,
          'pointer-events': 'none',
        }),
      );
      ag.appendChild(svgEl('title')).textContent = 'Trascina punto di ancoraggio';
      layerHandles.appendChild(ag);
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
        const rg = svgEl('g', {
          class: 'comp-rot-handle',
          'data-rotate-instance-id': elem.instanceId,
        });
        rg.style.cursor = 'grab';
        rg.appendChild(createTouchHalo(beadX, beadY));
        rg.appendChild(
          svgEl('circle', {
            cx: fmt(beadX),
            cy: fmt(beadY),
            r: isTouchInput ? 7 : 5.5,
            fill: '#FFFFFF',
            stroke: COLORS.blue,
            'stroke-width': 2,
            'pointer-events': 'none',
          }),
        );
        rg.appendChild(svgEl('title')).textContent = 'Trascina per ruotare';
        layerHandles.appendChild(rg);
      }
    }

    // 10. Live Illustrator tool preview ghosts (place-object, draw-zone, draw-ribbon)
    if (drag?.kind === 'place-object') {
      const a = worldToScreen(drag.anchorWorld);
      const h = worldToScreen(drag.currentWorld);
      const distMm = Math.hypot(
        drag.currentWorld.x - drag.anchorWorld.x,
        drag.currentWorld.y - drag.anchorWorld.y,
      );
      if (drag.moved && distMm >= 4) {
        layerToolPreview.appendChild(
          svgEl('line', {
            x1: fmt(a.x),
            y1: fmt(a.y),
            x2: fmt(h.x),
            y2: fmt(h.y),
            stroke: COLORS.teal,
            'stroke-width': 1.8,
            'stroke-dasharray': '5 4',
            'stroke-linecap': 'round',
            'pointer-events': 'none',
          }),
        );
        layerToolPreview.appendChild(
          svgEl('circle', {
            cx: fmt(h.x),
            cy: fmt(h.y),
            r: 13,
            fill: COLORS.teal,
            'fill-opacity': 0.1,
            stroke: COLORS.teal,
            'stroke-width': 1.6,
            'stroke-dasharray': '4 3',
            'pointer-events': 'none',
          }),
        );
      }
      layerToolPreview.appendChild(
        svgEl('circle', {
          cx: fmt(a.x),
          cy: fmt(a.y),
          r: drag.moved ? 4.5 : 10,
          fill: drag.moved ? COLORS.teal : COLORS.blue,
          'fill-opacity': drag.moved ? 0.95 : 0.12,
          stroke: drag.moved ? '#FFFFFF' : COLORS.blue,
          'stroke-width': 1.6,
          'pointer-events': 'none',
        }),
      );
    } else if (drag?.kind === 'draw-zone' && drag.moved) {
      const a = worldToScreen(drag.startWorld);
      const b = worldToScreen(drag.currentWorld);
      const x0 = Math.min(a.x, b.x);
      const y0 = Math.min(a.y, b.y);
      const w = Math.max(1, Math.abs(b.x - a.x));
      const h = Math.max(1, Math.abs(b.y - a.y));
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;

      if (drag.shape === 'line') {
        layerToolPreview.appendChild(
          svgEl('line', {
            x1: fmt(a.x),
            y1: fmt(a.y),
            x2: fmt(b.x),
            y2: fmt(b.y),
            stroke: COLORS.emerald,
            'stroke-width': 2.2,
            'stroke-dasharray': '6 4',
            'stroke-linecap': 'round',
            'pointer-events': 'none',
          }),
        );
      } else if (drag.shape === 'arc-curve') {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const bow = len * 0.22;
        const ctrlX = cx - (dy / len) * bow;
        const ctrlY = cy + (dx / len) * bow;
        layerToolPreview.appendChild(
          svgEl('path', {
            d: `M ${fmt(a.x)} ${fmt(a.y)} Q ${fmt(ctrlX)} ${fmt(ctrlY)} ${fmt(b.x)} ${fmt(b.y)}`,
            fill: 'none',
            stroke: COLORS.emerald,
            'stroke-width': 2.2,
            'stroke-dasharray': '6 4',
            'stroke-linecap': 'round',
            'pointer-events': 'none',
          }),
        );
      } else if (drag.shape === 'ellipse') {
        layerToolPreview.appendChild(
          svgEl('ellipse', {
            cx: fmt(cx),
            cy: fmt(cy),
            rx: fmt(w / 2),
            ry: fmt(h / 2),
            fill: COLORS.emerald,
            'fill-opacity': 0.08,
            stroke: COLORS.emerald,
            'stroke-width': 1.8,
            'stroke-dasharray': '6 4',
            'pointer-events': 'none',
          }),
        );
      } else if (drag.shape === 'cluster') {
        const r = Math.max(4, Math.hypot(b.x - a.x, b.y - a.y) / 2);
        layerToolPreview.appendChild(
          svgEl('circle', {
            cx: fmt(cx),
            cy: fmt(cy),
            r: fmt(r),
            fill: COLORS.emerald,
            'fill-opacity': 0.08,
            stroke: COLORS.emerald,
            'stroke-width': 1.8,
            'stroke-dasharray': '6 4',
            'pointer-events': 'none',
          }),
        );
      } else {
        // 'rect' or 'band'
        layerToolPreview.appendChild(
          svgEl('rect', {
            x: fmt(x0),
            y: fmt(y0),
            width: fmt(w),
            height: fmt(h),
            rx: drag.shape === 'band' ? 4 : 2,
            fill: COLORS.emerald,
            'fill-opacity': drag.shape === 'band' ? 0.1 : 0.08,
            stroke: COLORS.emerald,
            'stroke-width': drag.shape === 'band' ? 2 : 1.8,
            'stroke-dasharray': '6 4',
            'pointer-events': 'none',
          }),
        );
      }
      for (const endPt of [a, b]) {
        layerToolPreview.appendChild(
          svgEl('circle', {
            cx: fmt(endPt.x),
            cy: fmt(endPt.y),
            r: 4.5,
            fill: COLORS.paper,
            stroke: COLORS.emerald,
            'stroke-width': 1.8,
            'pointer-events': 'none',
          }),
        );
      }
    }

    // Pending draw-ribbon spine preview (works both from internal tool state and external ctx.pendingRibbonPoints)
    const previewRibbonNorm =
      pendingRibbonPts.length > 0
        ? pendingRibbonPts
        : localTool === 'draw-ribbon' && ctx.pendingRibbonPoints?.length
          ? ctx.pendingRibbonPoints
          : [];
    if (previewRibbonNorm.length > 0 && !isFinal) {
      const ptsMm = previewRibbonNorm.map((p) => zoneNormToWorldMm(p, solved.sheet));
      if (ptsMm.length >= 2) {
        const previewCurve = buildRibbonSpineCurve(ptsMm, ctx.activeRibbonContinuity ?? 'G2');
        const d = spinesToSvgPath([previewCurve], worldToScreen);
        if (d) {
          layerToolPreview.appendChild(
            svgEl('path', {
              d,
              fill: 'none',
              stroke: COLORS.ribbonTeal,
              'stroke-width': 2.2,
              'stroke-dasharray': '6 4',
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
              class: 'comp-tool-ghost',
              'data-testid': 'ribbon-draw-preview',
              'pointer-events': 'none',
            }),
          );
        }
      }
      if (localTool === 'draw-ribbon' && ribbonHoverWorld && !drag && !isTouchInput) {
        const lastSc = worldToScreen(ptsMm[ptsMm.length - 1]);
        const hoverSc = worldToScreen(ribbonHoverWorld);
        layerToolPreview.appendChild(
          svgEl('line', {
            x1: fmt(lastSc.x),
            y1: fmt(lastSc.y),
            x2: fmt(hoverSc.x),
            y2: fmt(hoverSc.y),
            stroke: COLORS.ribbonTeal,
            'stroke-width': 1.35,
            'stroke-opacity': 0.55,
            'stroke-dasharray': '4 4',
            'pointer-events': 'none',
          }),
        );
      }
      for (let i = 0; i < ptsMm.length; i++) {
        const sc = worldToScreen(ptsMm[i]);
        layerToolPreview.appendChild(
          svgEl('circle', {
            cx: fmt(sc.x),
            cy: fmt(sc.y),
            r: spineVisR + 0.5,
            fill: i === 0 ? COLORS.ribbonTeal : COLORS.paper,
            stroke: COLORS.ribbonTeal,
            'stroke-width': 2,
            'pointer-events': 'none',
          }),
        );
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

  function findRibbonSpine(
    solved: SolvedScenePopulation,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
  ): SolvedRibbonSpine | undefined {
    if (ownerKind === 'zone') return findSolvedZone(solved, ownerId)?.ribbonSpine;
    return findInstance(solved, ownerId)?.ribbonSpine;
  }

  function controlPointsToNorm(rs: SolvedRibbonSpine): Vec2[] {
    return rs.controlPointsMm.map((p) => clampNorm01(worldMmToZoneNorm(p, ctx.solved.sheet)));
  }

  function setPendingRibbonPts(next: Vec2[]): void {
    pendingRibbonPts = next;
    opts.onPendingRibbonChange?.(pendingRibbonPts.length);
    render();
  }

  function commitPendingRibbon(): boolean {
    if (pendingRibbonPts.length < 2) return false;
    const pts = pendingRibbonPts.map(clampNorm01);
    const drawOpts = {
      ...(ctx.activeRibbonStyle ? { style: ctx.activeRibbonStyle } : {}),
      ...(ctx.activeRibbonContinuity ? { continuity: ctx.activeRibbonContinuity } : {}),
    };
    ribbonHoverWorld = null;
    setPendingRibbonPts([]);

    if (callbacks.onCreateRibbon) {
      callbacks.onCreateRibbon(pts, drawOpts);
    } else {
      const zone = createRibbonZoneSpec(pts, {
        ...(drawOpts.style ? { ribbonFoldStyle: drawOpts.style } : {}),
        ...(drawOpts.continuity ? { spineContinuity: drawOpts.continuity } : {}),
      });
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          zones: [...prev.zones, zone],
        }),
        { historyLabel: 'Crea spina nastro', recordHistory: true },
      );
      callbacks.onSelect({ kind: 'zone', zoneId: zone.id });
    }
    return true;
  }

  function cancelPendingRibbon(): void {
    ribbonHoverWorld = null;
    if (pendingRibbonPts.length > 0) {
      setPendingRibbonPts([]);
    } else {
      render();
    }
  }

  function setTool(nextTool: ComposerToolId): void {
    if (nextTool === localTool) {
      syncToolCursor();
      return;
    }
    cancelActiveDrag(false);
    if (localTool === 'draw-ribbon' && nextTool !== 'draw-ribbon') {
      ribbonHoverWorld = null;
      if (pendingRibbonPts.length > 0) {
        pendingRibbonPts = [];
        opts.onPendingRibbonChange?.(0);
      }
    }
    localTool = nextTool;
    syncToolCursor();
    render();
  }

  function startRibbonHandleDrag(
    evt: PointerEvent,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
    pointIndex: number,
  ): boolean {
    const rs = findRibbonSpine(ctx.solved, ownerKind, ownerId);
    if (!rs || pointIndex < 0 || pointIndex >= rs.controlPointsMm.length) return false;
    evt.preventDefault();
    safeSetPointerCapture(svg, evt.pointerId);
    const startNormPts = controlPointsToNorm(rs);
    callbacks.onSelect(
      ownerKind === 'zone'
        ? { kind: 'zone', zoneId: ownerId, spinePointIndex: pointIndex }
        : { kind: 'instance', instanceId: ownerId, spinePointIndex: pointIndex },
    );
    drag = {
      kind: 'ribbon-spine-handle',
      pointerId: evt.pointerId,
      pointerType: evt.pointerType || 'mouse',
      ownerKind,
      ownerId,
      pointIndex,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      startControlPointsNorm: startNormPts,
      lastNormPos: startNormPts[pointIndex],
      startedMove: false,
      startedHistory: false,
    };
    svg.classList.add('is-dragging');
    return true;
  }

  function startRibbonInsertTap(
    evt: PointerEvent,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
    insertAfterIndex: number,
  ): boolean {
    const rs = findRibbonSpine(ctx.solved, ownerKind, ownerId);
    if (!rs || insertAfterIndex < 0 || insertAfterIndex >= rs.insertMidpointsMm.length) return false;
    evt.preventDefault();
    safeSetPointerCapture(svg, evt.pointerId);
    const normPos = clampNorm01(worldMmToZoneNorm(rs.insertMidpointsMm[insertAfterIndex], ctx.solved.sheet));
    drag = {
      kind: 'ribbon-spine-insert',
      pointerId: evt.pointerId,
      pointerType: evt.pointerType || 'mouse',
      ownerKind,
      ownerId,
      insertAfterIndex,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      normPos,
      startControlPointsNorm: controlPointsToNorm(rs),
      moved: false,
    };
    return true;
  }

  function startRibbonBodyDrag(
    evt: PointerEvent,
    world: Vec2,
    ownerKind: 'zone' | 'instance',
    ownerId: string,
  ): boolean {
    if (ownerKind === 'instance') {
      const elem = findInstance(ctx.solved, ownerId);
      if (!elem) return false;
      evt.preventDefault();
      safeSetPointerCapture(svg, evt.pointerId);
      callbacks.onSelect({ kind: 'instance', instanceId: ownerId });
      const ov = getManualOverride(ctx.spec, ownerId);
      drag = {
        kind: 'instance-body',
        pointerId: evt.pointerId,
        pointerType: evt.pointerType || 'mouse',
        instanceId: ownerId,
        startClientX: evt.clientX,
        startClientY: evt.clientY,
        startWorld: world,
        startSpec: ctx.spec,
        startSolved: ctx.solved,
        startRotationDeg: ov.rotationDeg ?? 0,
        startSuspendRepulsion: Boolean(ov.suspendRepulsion),
        finalHeadPos: { ...elem.finalHeadPos },
        rotateMode: evt.shiftKey,
        startedHistory: false,
        prevHighlight: cloneHighlight(ctx.highlight),
      };
      svg.classList.add('is-dragging');
      return true;
    }

    const rs = findRibbonSpine(ctx.solved, 'zone', ownerId);
    const zone = findZone(ctx.spec, ownerId);
    if (!rs || !zone) return false;
    evt.preventDefault();
    safeSetPointerCapture(svg, evt.pointerId);
    callbacks.onSelect({ kind: 'zone', zoneId: ownerId });
    if (zone.count > 0 && !(zone.groundRibbon?.spineControlPoints?.length)) {
      drag = {
        kind: 'zone-body',
        pointerId: evt.pointerId,
        pointerType: evt.pointerType || 'mouse',
        zoneId: ownerId,
        startClientX: evt.clientX,
        startClientY: evt.clientY,
        startWorld: world,
        startZone: zone,
        startedHistory: false,
      };
      svg.classList.add('is-dragging');
      return true;
    }
    drag = {
      kind: 'ribbon-spine-body',
      pointerId: evt.pointerId,
      pointerType: evt.pointerType || 'mouse',
      ownerKind: 'zone',
      ownerId,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      startWorld: world,
      startControlPointsNorm: controlPointsToNorm(rs),
      startOrigin: { ...zone.origin },
      startEnd: zone.end ? { ...zone.end } : undefined,
      startedHistory: false,
    };
    svg.classList.add('is-dragging');
    return true;
  }

  function cancelActiveDrag(commitRibbonMove = true): void {
    if (!drag) return;
    const ended = drag;
    drag = null;
    readoutText = null;
    readoutScreen = null;
    svg.classList.remove('is-panning', 'is-dragging');
    safeReleasePointerCapture(svg, ended.pointerId);
    syncToolCursor();

    if (
      (ended.kind === 'instance-body' ||
        ended.kind === 'instance-rotate' ||
        ended.kind === 'instance-anchor') &&
      ended.startedHistory
    ) {
      callbacks.onSetHighlight(ended.prevHighlight);
      callbacks.onEndDrag();
      return;
    }
    if (ended.kind === 'zone-body' || ended.kind === 'zone-handle' || ended.kind === 'ribbon-spine-body') {
      if (ended.startedHistory) {
        callbacks.onEndDrag();
        return;
      }
    }
    if (ended.kind === 'ribbon-spine-handle') {
      if (commitRibbonMove && ended.startedMove && callbacks.onUpdateRibbonSpinePoint) {
        callbacks.onUpdateRibbonSpinePoint(
          ended.ownerKind,
          ended.ownerId,
          ended.pointIndex,
          ended.lastNormPos,
          'commit',
        );
      } else if (ended.startedHistory) {
        callbacks.onEndDrag();
        return;
      }
    }
    render();
  }

  function onPointerDown(evt: PointerEvent): void {
    const pType = evt.pointerType || 'mouse';
    if (pType === 'mouse' && evt.button !== 0) return;
    const nextTouch = pType === 'touch';
    if (nextTouch !== isTouchInput) {
      isTouchInput = nextTouch;
    }

    const local = clientToSvgLocal(evt.clientX, evt.clientY);
    activePointers.set(evt.pointerId, { x: local.x, y: local.y });

    // Real 2-finger pinch-to-zoom & pan: cancel any 1-finger drag cleanly
    if (activePointers.size >= 2) {
      evt.preventDefault();
      cancelActiveDrag(true);
      pinchCooldown = true;
      const pts = Array.from(activePointers.values());
      pinchState = {
        prevMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
        prevDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      };
      return;
    }

    // Fresh single pointer contact resets any lingering cooldown
    if (activePointers.size === 1) {
      pinchCooldown = false;
      pinchState = null;
    }

    const world = screenToWorld(local.x, local.y);
    const sheet = ctx.solved.sheet;
    const normWorld = clampNorm01(worldMmToZoneNorm(world, sheet));

    // Tool-specific primary pointer interactions
    if (localTool === 'pan') {
      evt.preventDefault();
      safeSetPointerCapture(svg, evt.pointerId);
      drag = {
        kind: 'pan',
        pointerId: evt.pointerId,
        pointerType: pType,
        startClientX: evt.clientX,
        startClientY: evt.clientY,
        startCx: cam.cxMm,
        startCy: cam.cyMm,
        moved: false,
        deselectOnTap: false,
      };
      svg.classList.add('is-panning');
      syncToolCursor();
      return;
    }

    if (localTool === 'place-object') {
      evt.preventDefault();
      safeSetPointerCapture(svg, evt.pointerId);
      drag = {
        kind: 'place-object',
        pointerId: evt.pointerId,
        pointerType: pType,
        startClientX: evt.clientX,
        startClientY: evt.clientY,
        anchorWorld: world,
        anchorNorm: normWorld,
        currentWorld: world,
        moved: false,
      };
      render();
      return;
    }

    if (localTool === 'draw-zone') {
      evt.preventDefault();
      safeSetPointerCapture(svg, evt.pointerId);
      drag = {
        kind: 'draw-zone',
        pointerId: evt.pointerId,
        pointerType: pType,
        startClientX: evt.clientX,
        startClientY: evt.clientY,
        shape: ctx.activeDrawZoneShape ?? 'rect',
        startWorld: world,
        startNorm: normWorld,
        currentWorld: world,
        moved: false,
      };
      render();
      return;
    }

    if (localTool === 'draw-ribbon') {
      evt.preventDefault();
      safeSetPointerCapture(svg, evt.pointerId);
      drag = {
        kind: 'ribbon-tap',
        pointerId: evt.pointerId,
        pointerType: pType,
        startClientX: evt.clientX,
        startClientY: evt.clientY,
        world,
        normPos: normWorld,
        moved: false,
      };
      return;
    }

    // 'select' tool mode: direct manipulation hit precedence
    const target = evt.target as Element | null;

    // 1. Rotation bead
    const rotEl = target?.closest?.('[data-rotate-instance-id]') ?? null;
    const rotInstId = rotEl?.getAttribute('data-rotate-instance-id') ?? null;
    if (rotInstId) {
      const elem = findInstance(ctx.solved, rotInstId);
      if (elem) {
        evt.preventDefault();
        safeSetPointerCapture(svg, evt.pointerId);
        const ov = getManualOverride(ctx.spec, rotInstId);
        drag = {
          kind: 'instance-rotate',
          pointerId: evt.pointerId,
          pointerType: pType,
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

    // 2. Ribbon spine control vertex handle
    const spineHandleEl = target?.closest?.('[data-hit-kind="ribbon-spine-handle"]') ?? null;
    if (spineHandleEl) {
      const ownerKind = spineHandleEl.getAttribute('data-owner-kind') as 'zone' | 'instance' | null;
      const ownerId = spineHandleEl.getAttribute('data-owner-id');
      const idx = Number(spineHandleEl.getAttribute('data-point-index'));
      if (ownerKind && ownerId && Number.isInteger(idx)) {
        if (startRibbonHandleDrag(evt, ownerKind, ownerId, idx)) return;
      }
    }

    // 3. Ribbon spine midpoint '+' insert bead
    const spineInsertEl = target?.closest?.('[data-hit-kind="ribbon-spine-insert"]') ?? null;
    if (spineInsertEl) {
      const ownerKind = spineInsertEl.getAttribute('data-owner-kind') as 'zone' | 'instance' | null;
      const ownerId = spineInsertEl.getAttribute('data-owner-id');
      const afterIdx = Number(spineInsertEl.getAttribute('data-insert-after-index'));
      if (ownerKind && ownerId && Number.isInteger(afterIdx)) {
        if (startRibbonInsertTap(evt, ownerKind, ownerId, afterIdx)) return;
      }
    }

    // 4. Anchor dot
    const anchorEl = target?.closest?.('[data-anchor-instance-id]') ?? null;
    const anchorInstId = anchorEl?.getAttribute('data-anchor-instance-id') ?? null;
    if (anchorInstId) {
      const elem = findInstance(ctx.solved, anchorInstId);
      if (elem) {
        evt.preventDefault();
        safeSetPointerCapture(svg, evt.pointerId);
        callbacks.onSelect({ kind: 'instance', instanceId: anchorInstId });
        drag = {
          kind: 'instance-anchor',
          pointerId: evt.pointerId,
          pointerType: pType,
          instanceId: anchorInstId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startSpec: ctx.spec,
          startSolved: ctx.solved,
          anchorPos: { ...elem.anchorPos },
          startedHistory: false,
          prevHighlight: cloneHighlight(ctx.highlight),
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 5. Zone handle
    const zoneHandleEl = target?.closest?.('[data-handle][data-zone-id]') ?? null;
    const handleKey = zoneHandleEl?.getAttribute('data-handle') as keyof ZoneHandlePositions | null;
    const handleZoneId = zoneHandleEl?.getAttribute('data-zone-id') ?? null;
    if (handleKey && handleZoneId) {
      const zone = findZone(ctx.spec, handleZoneId);
      const sz = findSolvedZone(ctx.solved, handleZoneId);
      if (zone && sz) {
        evt.preventDefault();
        safeSetPointerCapture(svg, evt.pointerId);
        callbacks.onSelect({ kind: 'zone', zoneId: handleZoneId });
        const dx = sz.handles.densityHandle.x - sz.worldCenterMm.x;
        const dy = sz.handles.densityHandle.y - sz.worldCenterMm.y;
        const dl = Math.hypot(dx, dy);
        drag = {
          kind: 'zone-handle',
          pointerId: evt.pointerId,
          pointerType: pType,
          zoneId: handleZoneId,
          handle: handleKey,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startZone: zone,
          startSpec: ctx.spec,
          startSolved: ctx.solved,
          scrubDir: dl > 1 ? { x: dx / dl, y: dy / dl } : { x: 1, y: 0 },
          startedHistory: false,
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 6. Instance body / ribbon spine body / zone interior (DOM attrs + core hit-test fallback)
    const instEl = target?.closest?.('[data-instance-id]') ?? null;
    let hitInstId = instEl?.getAttribute('data-instance-id') ?? null;
    let hitPartId = instEl?.getAttribute('data-part-id') ?? undefined;
    const ribbonBodyEl = !hitInstId ? (target?.closest?.('[data-hit-kind="ribbon-spine-body"]') ?? null) : null;
    let hitRibbonBody: { ownerKind: 'zone' | 'instance'; ownerId: string } | null = null;
    if (ribbonBodyEl) {
      const ok = ribbonBodyEl.getAttribute('data-owner-kind') as 'zone' | 'instance' | null;
      const oid = ribbonBodyEl.getAttribute('data-owner-id');
      if (ok && oid) hitRibbonBody = { ownerKind: ok, ownerId: oid };
    }
    const zoneBodyEl = !hitInstId && !hitRibbonBody ? (target?.closest?.('[data-zone-id]') ?? null) : null;
    let hitZoneId = zoneBodyEl?.getAttribute('data-zone-id') ?? null;

    if (!hitInstId && !hitRibbonBody && !hitZoneId) {
      const tolPx = pType === 'touch' ? 14 : 8;
      const hit = hitTestSolvedScene(ctx.solved, world, tolPx / Math.max(0.4, cam.pxPerMm));
      if (hit?.kind === 'ribbon-spine-handle') {
        if (startRibbonHandleDrag(evt, hit.ownerKind, hit.ownerId, hit.pointIndex)) return;
      } else if (hit?.kind === 'ribbon-spine-insert') {
        if (startRibbonInsertTap(evt, hit.ownerKind, hit.ownerId, hit.insertAfterIndex)) return;
      } else if (hit?.kind === 'instance-body') {
        hitInstId = hit.instanceId;
        hitPartId = hit.partId;
      } else if (hit?.kind === 'ribbon-spine-body') {
        hitRibbonBody = { ownerKind: hit.ownerKind, ownerId: hit.ownerId };
      } else if (hit?.kind === 'zone-body') {
        hitZoneId = hit.zoneId;
      }
    }

    if (hitInstId) {
      const elem = findInstance(ctx.solved, hitInstId);
      if (elem) {
        evt.preventDefault();
        safeSetPointerCapture(svg, evt.pointerId);
        callbacks.onSelect({ kind: 'instance', instanceId: hitInstId, partId: hitPartId });
        const ov = getManualOverride(ctx.spec, hitInstId);
        drag = {
          kind: 'instance-body',
          pointerId: evt.pointerId,
          pointerType: pType,
          instanceId: hitInstId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startSpec: ctx.spec,
          startSolved: ctx.solved,
          startRotationDeg: ov.rotationDeg ?? 0,
          startSuspendRepulsion: Boolean(ov.suspendRepulsion),
          finalHeadPos: { ...elem.finalHeadPos },
          rotateMode: evt.shiftKey,
          startedHistory: false,
          prevHighlight: cloneHighlight(ctx.highlight),
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    if (hitRibbonBody) {
      if (startRibbonBodyDrag(evt, world, hitRibbonBody.ownerKind, hitRibbonBody.ownerId)) return;
    }

    if (hitZoneId) {
      const zone = findZone(ctx.spec, hitZoneId);
      if (zone) {
        evt.preventDefault();
        safeSetPointerCapture(svg, evt.pointerId);
        callbacks.onSelect({ kind: 'zone', zoneId: hitZoneId });
        drag = {
          kind: 'zone-body',
          pointerId: evt.pointerId,
          pointerType: pType,
          zoneId: hitZoneId,
          startClientX: evt.clientX,
          startClientY: evt.clientY,
          startWorld: world,
          startZone: zone,
          startedHistory: false,
        };
        svg.classList.add('is-dragging');
        return;
      }
    }

    // 7. Empty sheet pan / click to deselect
    evt.preventDefault();
    safeSetPointerCapture(svg, evt.pointerId);
    drag = {
      kind: 'pan',
      pointerId: evt.pointerId,
      pointerType: pType,
      startClientX: evt.clientX,
      startClientY: evt.clientY,
      startCx: cam.cxMm,
      startCy: cam.cyMm,
      moved: false,
      deselectOnTap: true,
    };
    svg.classList.add('is-panning');
  }

  type HistoryDragState = Extract<DragState, { startedHistory: boolean }>;

  function ensureHistoryStarted(d: HistoryDragState, label: string): void {
    if (!d.startedHistory) {
      d.startedHistory = true;
      callbacks.onBeginDrag(label);
    }
  }

  function showMoveReadout(instanceId: string, delta: Vec2, free: boolean): void {
    const fmtMm = (v: number): string => `${v >= 0 ? '+' : ''}${Math.round(v * 10) / 10}`;
    const stopped = findInstance(ctx.solved, instanceId)?.stoppedBy === 'margine';
    readoutText =
      `Δ ${fmtMm(delta.x)}, ${fmtMm(delta.y)} mm` +
      (free ? ' · Libero (Alt)' : '') +
      (stopped ? ' · fermo al margine' : '');
    render();
  }

  function onPointerMove(evt: PointerEvent): void {
    const local = clientToSvgLocal(evt.clientX, evt.clientY);

    if (activePointers.has(evt.pointerId)) {
      activePointers.set(evt.pointerId, { x: local.x, y: local.y });
    }

    // Smooth 2-finger pinch-to-zoom around midpoint + midpoint translation pan
    if (activePointers.size >= 2) {
      evt.preventDefault();
      const pts = Array.from(activePointers.values());
      const mid: Vec2 = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (!pinchState) {
        pinchState = { prevMid: mid, prevDist: dist };
        return;
      }
      const worldUnderPrevMid = screenToWorld(pinchState.prevMid.x, pinchState.prevMid.y);
      const factor = pinchState.prevDist > 4 && dist > 4 ? dist / pinchState.prevDist : 1;
      const nextPx = clamp(cam.pxPerMm * factor, cam.fitPxPerMm * 0.25, cam.fitPxPerMm * 12);
      cam.pxPerMm = nextPx;
      cam.cxMm = worldUnderPrevMid.x - (mid.x - vw / 2) / nextPx;
      cam.cyMm = worldUnderPrevMid.y + (mid.y - vh / 2) / nextPx;
      pinchState = { prevMid: mid, prevDist: dist };
      render();
      return;
    }

    // Never jump camera or start stray drags while 1 finger lingers after lifting the other finger of a pinch
    if (pinchCooldown) return;

    const world = screenToWorld(local.x, local.y);

    if (!drag) {
      if (localTool === 'draw-ribbon' && evt.pointerType !== 'touch') {
        ribbonHoverWorld = world;
        if (pendingRibbonPts.length > 0 || (ctx.pendingRibbonPoints?.length ?? 0) > 0) {
          render();
        }
        return;
      }
      if (localTool !== 'select') return;

      // Quiet hover tracking for calm discoverable zone/element/ribbon outlines
      const target = evt.target as Element | null;
      const spineEl = target?.closest?.('[data-owner-kind][data-owner-id]') ?? null;
      let nextInst: string | null = null;
      let nextZone: string | null = null;
      let nextRibbonKey: string | null = null;
      if (spineEl) {
        const ok = spineEl.getAttribute('data-owner-kind');
        const oid = spineEl.getAttribute('data-owner-id');
        if (ok && oid) {
          nextRibbonKey = `${ok}:${oid}`;
          if (ok === 'instance') nextInst = oid;
          if (ok === 'zone') nextZone = oid;
        }
      } else {
        nextInst = target?.closest?.('[data-instance-id]')?.getAttribute('data-instance-id') ?? null;
        nextZone = !nextInst
          ? (target?.closest?.('[data-zone-id]')?.getAttribute('data-zone-id') ?? null)
          : null;
      }
      if (
        nextInst !== hoveredInstanceId ||
        nextZone !== hoveredZoneId ||
        nextRibbonKey !== hoveredRibbonKey
      ) {
        hoveredInstanceId = nextInst;
        hoveredZoneId = nextZone;
        hoveredRibbonKey = nextRibbonKey;
        render();
      }
      return;
    }

    if (evt.pointerId !== drag.pointerId) return;
    const distPx = Math.hypot(evt.clientX - drag.startClientX, evt.clientY - drag.startClientY);
    const deadzone = dragDeadzonePx(drag.pointerType);

    if (drag.kind === 'pan') {
      if (distPx > deadzone) drag.moved = true;
      const dxMm = (evt.clientX - drag.startClientX) / cam.pxPerMm;
      const dyMm = (evt.clientY - drag.startClientY) / cam.pxPerMm;
      cam.cxMm = drag.startCx - dxMm;
      cam.cyMm = drag.startCy + dyMm;
      render();
      return;
    }

    if (drag.kind === 'ribbon-spine-insert') {
      if (distPx > deadzone) drag.moved = true;
      return;
    }

    if (drag.kind === 'ribbon-tap') {
      const tapDeadzone = evt.pointerType === 'touch' || drag.pointerType === 'touch' ? 12 : deadzone;
      if (distPx > tapDeadzone) drag.moved = true;
      return;
    }

    if (drag.kind === 'place-object') {
      drag.currentWorld = world;
      if (distPx >= deadzone) drag.moved = true;
      readoutScreen = local;
      const reach = Math.round(
        Math.hypot(world.x - drag.anchorWorld.x, world.y - drag.anchorWorld.y),
      );
      readoutText = drag.moved && reach >= 4 ? `Posiziona · stelo ${reach} mm` : 'Posiziona oggetto';
      render();
      return;
    }

    if (drag.kind === 'draw-zone') {
      drag.currentWorld = world;
      if (distPx >= deadzone) drag.moved = true;
      if (drag.moved) {
        readoutScreen = local;
        const dx = Math.abs(world.x - drag.startWorld.x);
        const dy = Math.abs(world.y - drag.startWorld.y);
        const len = Math.hypot(dx, dy);
        readoutText =
          drag.shape === 'line' || drag.shape === 'arc-curve'
            ? `Area ${Math.round(len)} mm`
            : `Area ${Math.round(dx)} × ${Math.round(dy)} mm`;
      }
      render();
      return;
    }

    if (drag.kind === 'ribbon-spine-handle') {
      const d = drag;
      if (!d.startedMove && distPx < deadzone) return;
      const normPos = clampNorm01(worldMmToZoneNorm(world, ctx.solved.sheet));
      d.lastNormPos = normPos;
      d.startedMove = true;
      readoutScreen = local;
      readoutText = `Spina #${d.pointIndex + 1} · ${Math.round(world.x)}, ${Math.round(world.y)} mm`;
      if (callbacks.onUpdateRibbonSpinePoint) {
        callbacks.onUpdateRibbonSpinePoint(
          d.ownerKind,
          d.ownerId,
          d.pointIndex,
          normPos,
          'move',
        );
      } else {
        ensureHistoryStarted(d, 'Piega spina nastro');
        const nextPts = d.startControlPointsNorm.map((p, idx) =>
          idx === d.pointIndex ? normPos : p,
        );
        callbacks.onSpecChange(
          (prev) => setRibbonControlPointsInSpec(prev, ctx.solved, d.ownerKind, d.ownerId, nextPts),
          { recordHistory: false },
        );
      }
      return;
    }

    if (!drag.startedHistory && distPx < deadzone) return;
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

    if (drag.kind === 'ribbon-spine-body') {
      ensureHistoryStarted(drag, 'Sposta nastro');
      const d = drag;
      const sheet = ctx.solved.sheet;
      const dxNorm = deltaWorld.x / Math.max(1, sheet.widthMm);
      const dyNorm = deltaWorld.y / Math.max(1, sheet.heightMm);
      readoutText = 'Sposta nastro';
      const nextPts = translatePointsWithinSheet(d.startControlPointsNorm, {
        x: dxNorm,
        y: dyNorm,
      });
      callbacks.onSpecChange(
        (prev) => setRibbonControlPointsInSpec(prev, ctx.solved, d.ownerKind, d.ownerId, nextPts),
        { recordHistory: false },
      );
      return;
    }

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
        const target = {
          x: d.finalHeadPos.x + deltaWorld.x,
          y: d.finalHeadPos.y + deltaWorld.y,
        };
        const moved = moveInstance(d.startSpec, d.startSolved, d.instanceId, target);
        callbacks.onSpecChange(
          (prev) =>
            updateOverrideInSpec(
              withGestureResult(prev, moved, d.instanceId),
              d.instanceId,
              { suspendRepulsion: suspendRepulsion || undefined },
            ),
          { recordHistory: false },
        );
        showMoveReadout(d.instanceId, deltaWorld, evt.altKey);
      }
      return;
    }

    if (drag.kind === 'instance-anchor') {
      ensureHistoryStarted(drag, 'Sposta ancoraggio');
      const d = drag;
      const moved = moveInstanceRoot(d.startSpec, d.startSolved, d.instanceId, {
        x: d.anchorPos.x + deltaWorld.x,
        y: d.anchorPos.y + deltaWorld.y,
      });
      callbacks.onSpecChange((prev) => withGestureResult(prev, moved, d.instanceId), {
        recordHistory: false,
      });
      showMoveReadout(d.instanceId, deltaWorld, false);
      return;
    }

    if (drag.kind === 'zone-body') {
      ensureHistoryStarted(drag, 'Sposta area di partenza');
      const d = drag;
      const sheet = ctx.solved.sheet;
      readoutText = 'Sposta area';
      const moved = translateZone(d.startZone, worldMmToZoneNorm(deltaWorld, sheet));
      callbacks.onSpecChange(
        (prev) => ({ ...prev, zones: prev.zones.map((z) => (z.id === d.zoneId ? moved : z)) }),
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
      if (d.handle === 'densityHandle') {
        const proj = deltaWorld.x * d.scrubDir.x + deltaWorld.y * d.scrubDir.y;
        const nextCount = Math.round(clamp(z0.count + proj / 3.5, 0, MAX_ZONE_COUNT));
        readoutText = `${nextCount} elem.`;
        const resized = setZoneCount(d.startSpec, d.zoneId, nextCount, d.startSolved);
        callbacks.onSpecChange(() => resized, { recordHistory: false });
        return;
      }
      callbacks.onSpecChange(
        (prev) => ({
          ...prev,
          zones: prev.zones.map((z) => {
            if (z.id !== d.zoneId) return z;
            if (d.handle === 'center') {
              readoutText = 'Centro area';
              return translateZone(z0, worldMmToZoneNorm(deltaWorld, sheet));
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
    const isCancel = evt.type === 'pointercancel';
    activePointers.delete(evt.pointerId);
    if (activePointers.size < 2) {
      pinchState = null;
    }
    const wasPinchCooldown = pinchCooldown;
    if (activePointers.size === 0) {
      pinchCooldown = false;
    }

    if (!drag || evt.pointerId !== drag.pointerId) return;
    const ended = drag;
    drag = null;
    readoutText = null;
    readoutScreen = null;
    svg.classList.remove('is-panning', 'is-dragging');
    safeReleasePointerCapture(svg, evt.pointerId);
    syncToolCursor();

    if (ended.kind === 'pan') {
      if (!isCancel && !wasPinchCooldown && ended.deselectOnTap && !ended.moved) {
        callbacks.onSelect({ kind: 'none' });
      }
      return;
    }

    if (ended.kind === 'ribbon-spine-insert') {
      if (!isCancel && !wasPinchCooldown && !ended.moved) {
        if (callbacks.onInsertRibbonSpinePoint) {
          callbacks.onInsertRibbonSpinePoint(
            ended.ownerKind,
            ended.ownerId,
            ended.insertAfterIndex,
            ended.normPos,
          );
        } else {
          const nextPts = [
            ...ended.startControlPointsNorm.slice(0, ended.insertAfterIndex + 1),
            ended.normPos,
            ...ended.startControlPointsNorm.slice(ended.insertAfterIndex + 1),
          ];
          callbacks.onSpecChange(
            (prev) => setRibbonControlPointsInSpec(prev, ctx.solved, ended.ownerKind, ended.ownerId, nextPts),
            { historyLabel: 'Inserisci punto spina', recordHistory: true },
          );
        }
        callbacks.onSelect(
          ended.ownerKind === 'zone'
            ? { kind: 'zone', zoneId: ended.ownerId, spinePointIndex: ended.insertAfterIndex + 1 }
            : {
                kind: 'instance',
                instanceId: ended.ownerId,
                spinePointIndex: ended.insertAfterIndex + 1,
              },
        );
      }
      render();
      return;
    }

    if (ended.kind === 'place-object') {
      if (!isCancel && !wasPinchCooldown) {
        const distMm = Math.hypot(
          ended.currentWorld.x - ended.anchorWorld.x,
          ended.currentWorld.y - ended.anchorWorld.y,
        );
        const headNorm =
          ended.moved && distMm >= 4
            ? clampNorm01(worldMmToZoneNorm(ended.currentWorld, ctx.solved.sheet))
            : undefined;
        const archetypeId =
          ctx.activeArchetypeId ?? ctx.spec.typeMix.singleArchetypeId ?? 'rosetta-stelo';
        if (callbacks.onPlaceSingleObject) {
          callbacks.onPlaceSingleObject(archetypeId, ended.anchorNorm, headNorm);
        } else {
          const res = addSingleObjectToSpec(ctx.spec, archetypeId, ended.anchorNorm, headNorm);
          callbacks.onSpecChange(
            (prev) => addSingleObjectToSpec(prev, archetypeId, ended.anchorNorm, headNorm).spec,
            { historyLabel: 'Posiziona oggetto', recordHistory: true },
          );
          callbacks.onSelect({ kind: 'instance', instanceId: res.instanceId });
        }
      }
      render();
      return;
    }

    if (ended.kind === 'draw-zone') {
      if (!isCancel && !wasPinchCooldown) {
        const distPx = Math.hypot(
          evt.clientX - ended.startClientX,
          evt.clientY - ended.startClientY,
        );
        if (ended.moved && distPx >= 6) {
          const endNorm = clampNorm01(worldMmToZoneNorm(ended.currentWorld, ctx.solved.sheet));
          callbacks.onDrawZoneComplete?.(ended.shape, ended.startNorm, endNorm);
        }
      }
      render();
      return;
    }

    if (ended.kind === 'ribbon-tap') {
      if (!isCancel && !wasPinchCooldown && !ended.moved) {
        const last = pendingRibbonPts[pendingRibbonPts.length - 1];
        if (last) {
          const lastSc = worldToScreen(zoneNormToWorldMm(last, ctx.solved.sheet));
          const curSc = worldToScreen(ended.world);
          if (Math.hypot(curSc.x - lastSc.x, curSc.y - lastSc.y) < 4) {
            render();
            return;
          }
        }
        setPendingRibbonPts([...pendingRibbonPts, ended.normPos]);
        return;
      }
      render();
      return;
    }

    if (ended.kind === 'ribbon-spine-handle') {
      if (ended.startedMove && callbacks.onUpdateRibbonSpinePoint) {
        callbacks.onUpdateRibbonSpinePoint(
          ended.ownerKind,
          ended.ownerId,
          ended.pointIndex,
          ended.lastNormPos,
          'commit',
        );
      } else if (ended.startedHistory) {
        callbacks.onEndDrag();
      } else {
        render();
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

    // Il primo clic ridisegna il foglio, e il doppio clic del browser si perde:
    // due tocchi fermi sullo stesso oggetto si riconoscono qui.
    if (isCancel || wasPinchCooldown) return;
    const tapped =
      ended.kind === 'instance-body' && !ended.startedHistory ? ended.instanceId : null;
    const again =
      tapped !== null &&
      lastTap?.instanceId === tapped &&
      evt.timeStamp - lastTap.at < 400 &&
      Math.hypot(evt.clientX - lastTap.x, evt.clientY - lastTap.y) < 10;
    lastTap = again || !tapped
      ? null
      : { instanceId: tapped, at: evt.timeStamp, x: evt.clientX, y: evt.clientY };
    if (again) callbacks.onResetInstanceOverride(tapped);
  }

  function onDoubleClick(evt: MouseEvent): void {
    if (localTool === 'draw-ribbon') {
      if (pendingRibbonPts.length >= 2) {
        evt.preventDefault();
        evt.stopPropagation();
        commitPendingRibbon();
      }
      return;
    }
    if (localTool === 'place-object' || localTool === 'draw-zone') {
      return;
    }

    // Sugli oggetti ci pensa `finishDrag`; sul foglio vuoto si inquadra tutto.
    const local = clientToSvgLocal(evt.clientX, evt.clientY);
    const hit = hitTestSolvedScene(
      ctx.solved,
      screenToWorld(local.x, local.y),
      8 / Math.max(0.4, cam.pxPerMm),
    );
    if (hit?.kind !== 'instance-body') fitToBounds();
  }

  function onKeyDown(evt: KeyboardEvent): void {
    if (isTypingElement(evt.target)) return;
    if (localTool === 'draw-ribbon') {
      if (evt.key === 'Enter' && pendingRibbonPts.length >= 2) {
        evt.preventDefault();
        commitPendingRibbon();
      } else if (evt.key === 'Escape' && pendingRibbonPts.length > 0) {
        evt.preventDefault();
        cancelPendingRibbon();
      } else if (
        (evt.key === 'Backspace' || evt.key === 'Delete') &&
        pendingRibbonPts.length > 0
      ) {
        evt.preventDefault();
        setPendingRibbonPts(pendingRibbonPts.slice(0, -1));
      }
    }
  }

  function onWindowBlur(): void {
    activePointers.clear();
    pinchState = null;
    pinchCooldown = false;
    if (drag) cancelActiveDrag(true);
  }

  function onWheel(evt: WheelEvent): void {
    evt.preventDefault();
    const local = clientToSvgLocal(evt.clientX, evt.clientY);
    const factor = evt.deltaY < 0 ? 1.14 : 1 / 1.14;
    zoomBy(factor, local);
  }

  function onPointerLeave(): void {
    let dirty = false;
    if (ribbonHoverWorld) {
      ribbonHoverWorld = null;
      dirty = true;
    }
    if (!drag && (hoveredZoneId || hoveredInstanceId || hoveredRibbonKey)) {
      hoveredZoneId = null;
      hoveredInstanceId = null;
      hoveredRibbonKey = null;
      dirty = true;
    }
    if (dirty) render();
  }

  svg.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', onWindowBlur);
  svg.addEventListener('dblclick', onDoubleClick);
  svg.addEventListener('wheel', onWheel, { passive: false });
  svg.addEventListener('pointerleave', onPointerLeave);

  const resizeObserver = new ResizeObserver(() => {
    const prevW = vw;
    const prevH = vh;
    const measured = measure();
    if (!hasFitted) {
      if (measured) fitToBounds();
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
      if (nextCtx.activeTool !== undefined && nextCtx.activeTool !== lastCtxActiveTool) {
        if (localTool === 'draw-ribbon' && nextCtx.activeTool !== 'draw-ribbon') {
          ribbonHoverWorld = null;
          if (pendingRibbonPts.length > 0) {
            pendingRibbonPts = [];
            opts.onPendingRibbonChange?.(0);
          }
        }
        localTool = nextCtx.activeTool;
        syncToolCursor();
      }
      lastCtxActiveTool = nextCtx.activeTool;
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
    getCamera: (): ComposerCanvasCamera => ({
      zoom: cam.pxPerMm / Math.max(0.01, cam.fitPxPerMm),
      panX: cam.cxMm,
      panY: cam.cyMm,
    }),
    setTool,
    getTool: () => localTool,
    commitPendingRibbon,
    cancelPendingRibbon,
    getPendingRibbonCount: () => pendingRibbonPts.length,
    getSvgElement: () => svg,
    destroy(): void {
      resizeObserver.disconnect();
      svg.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onWindowBlur);
      svg.removeEventListener('dblclick', onDoubleClick);
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('pointerleave', onPointerLeave);
      frame.remove();
    },
  };
}
