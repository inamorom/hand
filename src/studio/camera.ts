import type { CompositionScene } from '../core/index';
import {
  computeSceneProjection,
  type CanvasCamera,
} from '../pen/index';
import { MACRO_ZOOM_PROVENANCE, provAttrs } from './provenance';

export const MIN_CAMERA_ZOOM = 0.75;
export const MAX_CAMERA_ZOOM = 12.0;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Computes a crisp macro raster resolution (up to 48 px/mm, ~1220 DPI) for the
 * current microscope zoom while keeping `max(boundsMm.width, boundsMm.height) * pxPerMm <= 3600`
 * so oversized multi-panel atlases never allocate excessive offscreen buffers.
 */
export function computeMacroPxPerMm(
  zoom: number,
  boundsMm?: { width: number; height: number },
  basePxPerMm = 14,
): number {
  const safeBase = Math.max(6, Math.round(basePxPerMm));
  const raw = Math.min(
    48,
    Math.max(safeBase, Math.round(safeBase * Math.max(1, zoom))),
  );
  if (!boundsMm) return raw;
  const maxDim = Math.max(1, boundsMm.width, boundsMm.height);
  const maxSafe = Math.max(safeBase, Math.floor(3600 / maxDim));
  return Math.min(raw, maxSafe);
}

export interface AttachedCanvasTarget {
  canvas: HTMLCanvasElement;
  getScene: () => CompositionScene | null;
  getPaddingMm?: () => number;
  /**
   * Return true if pointer drag should pan the camera.
   * Defaults to true for primary (0), middle (1), and right (2) mouse buttons.
   */
  isPanAllowed?: (evt: PointerEvent, spacePressed: boolean) => boolean;
  /**
   * Return true if double-click should toggle smart 4x / Fit 1x zoom.
   * Defaults to true.
   */
  isDoubleClickZoomAllowed?: () => boolean;
}

export interface CanvasCameraControllerOptions {
  basePxPerMm?: () => number;
  getBoundsMm?: () => { width: number; height: number } | undefined;
  debounceMs?: number;
  onCameraChange: (camera: CanvasCamera) => void;
  onMacroReEval?: (targetPxPerMm: number, camera: CanvasCamera) => void;
}

export interface CanvasCameraController {
  getCamera(): CanvasCamera;
  getTargetPxPerMm(
    boundsMm?: { width: number; height: number },
    basePxPerMm?: number,
  ): number;
  isSpacePressed(): boolean;
  setCamera(
    zoom: number,
    panXMm?: number,
    panYMm?: number,
    opts?: { immediateReEval?: boolean; silent?: boolean },
  ): void;
  zoomByFactor(factor: number, opts?: { immediateReEval?: boolean }): void;
  reset(opts?: { immediateReEval?: boolean }): void;
  attachCanvas(target: AttachedCanvasTarget): void;
  syncToolbars(): void;
  /** Sync internal lastMacroPxPerMm after an external evaluation pass. */
  noteEvaluatedPxPerMm(pxPerMm: number): void;
  destroy(): void;
}

interface MountedToolbarRefs {
  presetBtns: HTMLButtonElement[];
  readoutEl: HTMLElement;
  resetBtn: HTMLButtonElement;
  zoomOutBtn: HTMLButtonElement;
  zoomInBtn: HTMLButtonElement;
}

export function createCanvasCameraController(
  opts: CanvasCameraControllerOptions,
): CanvasCameraController {
  const camera: CanvasCamera = { zoom: 1, panXMm: 0, panYMm: 0 };
  const debounceMs = opts.debounceMs ?? 140;
  let lastMacroPxPerMm = opts.basePxPerMm ? opts.basePxPerMm() : 14;
  let macroTimer: number | null = null;
  let spacePressed = false;
  const toolbars: MountedToolbarRefs[] = [];
  const cleanups: Array<() => void> = [];

  const getBasePx = (): number => (opts.basePxPerMm ? opts.basePxPerMm() : 14);
  const getBounds = (): { width: number; height: number } | undefined =>
    opts.getBoundsMm ? opts.getBoundsMm() : undefined;

  function clampPanToBounds(scene?: CompositionScene | null): void {
    const b = scene?.boundsMm ?? getBounds();
    if (!b) return;
    const maxPanX = Math.max(20, b.width * 0.9);
    const maxPanY = Math.max(20, b.height * 0.9);
    camera.panXMm = clamp(camera.panXMm, -maxPanX, maxPanX);
    camera.panYMm = clamp(camera.panYMm, -maxPanY, maxPanY);
  }

  function syncToolbars(): void {
    const zText = `${camera.zoom.toFixed(1)}×`;
    const isFit =
      Math.abs(camera.zoom - 1) < 0.03 &&
      Math.abs(camera.panXMm) < 0.25 &&
      Math.abs(camera.panYMm) < 0.25;

    for (const tb of toolbars) {
      tb.readoutEl.textContent = zText;
      tb.zoomOutBtn.disabled = camera.zoom <= MIN_CAMERA_ZOOM + 1e-3;
      tb.zoomInBtn.disabled = camera.zoom >= MAX_CAMERA_ZOOM - 1e-3;
      tb.resetBtn.classList.toggle('is-active', isFit);
      for (const btn of tb.presetBtns) {
        const p = parseFloat(btn.dataset.zoomPreset ?? '1');
        const active = Math.abs(camera.zoom - p) < 0.06;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    }
  }

  function triggerMacroReEval(immediate: boolean): void {
    if (!opts.onMacroReEval) return;
    if (macroTimer !== null) {
      window.clearTimeout(macroTimer);
      macroTimer = null;
    }

    const run = () => {
      const targetPx = computeMacroPxPerMm(camera.zoom, getBounds(), getBasePx());
      if (targetPx !== lastMacroPxPerMm) {
        lastMacroPxPerMm = targetPx;
        opts.onMacroReEval?.(targetPx, { ...camera });
      }
    };

    if (immediate) {
      run();
    } else {
      macroTimer = window.setTimeout(() => {
        macroTimer = null;
        run();
      }, debounceMs);
    }
  }

  function emitChange(immediateReEval = false, silent = false): void {
    syncToolbars();
    if (!silent) {
      opts.onCameraChange({ ...camera });
      triggerMacroReEval(immediateReEval);
    }
  }

  function setCamera(
    zoom: number,
    panXMm?: number,
    panYMm?: number,
    setOpts?: { immediateReEval?: boolean; silent?: boolean },
  ): void {
    camera.zoom = clamp(
      Number.isFinite(zoom) ? zoom : 1,
      MIN_CAMERA_ZOOM,
      MAX_CAMERA_ZOOM,
    );
    if (panXMm !== undefined && Number.isFinite(panXMm)) {
      camera.panXMm = panXMm;
    }
    if (panYMm !== undefined && Number.isFinite(panYMm)) {
      camera.panYMm = panYMm;
    }
    clampPanToBounds();
    emitChange(Boolean(setOpts?.immediateReEval), Boolean(setOpts?.silent));
  }

  function zoomByFactor(
    factor: number,
    zoomOpts?: { immediateReEval?: boolean },
  ): void {
    const nextZoom = clamp(
      camera.zoom * factor,
      MIN_CAMERA_ZOOM,
      MAX_CAMERA_ZOOM,
    );
    if (Math.abs(nextZoom - camera.zoom) < 1e-4) return;
    camera.zoom = nextZoom;
    emitChange(Boolean(zoomOpts?.immediateReEval), false);
  }

  function reset(resetOpts?: { immediateReEval?: boolean }): void {
    camera.zoom = 1;
    camera.panXMm = 0;
    camera.panYMm = 0;
    emitChange(Boolean(resetOpts?.immediateReEval), false);
  }

  // Track Spacebar for hand-pan override when Freehand Draw is active
  const isTextTarget = (el: EventTarget | null): boolean => {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      el.isContentEditable
    );
  };

  const onKeyDown = (evt: KeyboardEvent) => {
    if (evt.code === 'Space' && !isTextTarget(evt.target)) {
      spacePressed = true;
    }
  };
  const onKeyUp = (evt: KeyboardEvent) => {
    if (evt.code === 'Space') {
      spacePressed = false;
    }
  };
  const onWindowBlur = () => {
    spacePressed = false;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  cleanups.push(() => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
  });

  function attachCanvas(target: AttachedCanvasTarget): void {
    const { canvas, getScene } = target;
    let isPanning = false;
    let panPointerId: number | null = null;
    let lastClientX = 0;
    let lastClientY = 0;
    let suppressNextContextMenu = false;

    const getPad = (): number => (target.getPaddingMm ? target.getPaddingMm() : 6);
    const defaultPanAllowed = (evt: PointerEvent): boolean =>
      evt.button === 0 || evt.button === 1 || evt.button === 2;

    const onWheel = (evt: WheelEvent) => {
      const scene = getScene();
      if (!scene) return;
      evt.preventDefault();

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const px = evt.clientX - rect.left;
      const py = evt.clientY - rect.top;
      const pad = getPad();

      const proj = computeSceneProjection(scene, cssW, cssH, pad, camera);
      const deltaPx =
        evt.deltaMode === 1
          ? evt.deltaY * 16
          : evt.deltaMode === 2
            ? evt.deltaY * 240
            : evt.deltaY;
      // Trackpad pinch sets ctrlKey=true with smaller deltaY magnitudes
      const sensitivity = evt.ctrlKey ? 0.01 : 0.0022;
      const factor = Math.exp(-clamp(deltaPx, -240, 240) * sensitivity);
      const nextZoom = clamp(
        camera.zoom * factor,
        MIN_CAMERA_ZOOM,
        MAX_CAMERA_ZOOM,
      );
      if (Math.abs(nextZoom - camera.zoom) < 1e-4) return;

      // Exact cursor-centered zoom: keep world mm coordinate under (px, py) stationary
      const nextScale = proj.baseScale * nextZoom;
      const invDiff = 1 / proj.scale - 1 / nextScale;
      camera.zoom = nextZoom;
      camera.panXMm += (px - cssW * 0.5) * invDiff;
      camera.panYMm -= (py - cssH * 0.5) * invDiff;
      clampPanToBounds(scene);
      emitChange(false, false);
    };

    const onPointerDown = (evt: PointerEvent) => {
      const scene = getScene();
      if (!scene) return;
      const allowed = target.isPanAllowed
        ? target.isPanAllowed(evt, spacePressed)
        : defaultPanAllowed(evt);
      if (!allowed) return;

      evt.preventDefault();
      isPanning = true;
      panPointerId = evt.pointerId;
      lastClientX = evt.clientX;
      lastClientY = evt.clientY;
      suppressNextContextMenu = evt.button === 2;
      canvas.classList.add('is-panning');
      if (typeof canvas.setPointerCapture === 'function') {
        try {
          canvas.setPointerCapture(evt.pointerId);
        } catch {
          // Ignore synthetic PointerEvents without active browser capture
        }
      }
    };

    const onPointerMove = (evt: PointerEvent) => {
      if (!isPanning) return;
      const scene = getScene();
      if (!scene) return;
      evt.preventDefault();

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const proj = computeSceneProjection(scene, cssW, cssH, getPad(), camera);

      const dPx = evt.clientX - lastClientX;
      const dPy = evt.clientY - lastClientY;
      lastClientX = evt.clientX;
      lastClientY = evt.clientY;

      camera.panXMm -= dPx / proj.scale;
      camera.panYMm += dPy / proj.scale;
      clampPanToBounds(scene);
      emitChange(false, false);
    };

    const endPan = () => {
      if (!isPanning) return;
      if (
        panPointerId !== null &&
        typeof canvas.releasePointerCapture === 'function'
      ) {
        try {
          canvas.releasePointerCapture(panPointerId);
        } catch {
          // Ignore
        }
      }
      isPanning = false;
      panPointerId = null;
      canvas.classList.remove('is-panning');
    };

    const onDblClick = (evt: MouseEvent) => {
      const allowed = target.isDoubleClickZoomAllowed
        ? target.isDoubleClickZoomAllowed()
        : true;
      if (!allowed) return;
      const scene = getScene();
      if (!scene) return;

      evt.preventDefault();
      if (camera.zoom > 1.4) {
        reset({ immediateReEval: false });
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const px = evt.clientX - rect.left;
      const py = evt.clientY - rect.top;
      const pad = getPad();

      const projBase = computeSceneProjection(scene, cssW, cssH, pad);
      const projCurr = computeSceneProjection(scene, cssW, cssH, pad, camera);
      const clickedWorld = projCurr.fromScreenPx(px, py);

      camera.zoom = 4.0;
      camera.panXMm = clickedWorld.x - projBase.centerWorldX;
      camera.panYMm = clickedWorld.y - projBase.centerWorldY;
      clampPanToBounds(scene);
      emitChange(false, false);
    };

    const onContextMenu = (evt: MouseEvent) => {
      if (suppressNextContextMenu) {
        evt.preventDefault();
        suppressNextContextMenu = false;
      }
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', endPan);
    canvas.addEventListener('pointercancel', endPan);
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('contextmenu', onContextMenu);

    cleanups.push(() => {
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endPan);
      canvas.removeEventListener('pointercancel', endPan);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('contextmenu', onContextMenu);
    });
  }

  // Internal registration hook for mountZoomToolbar
  const registerToolbar = (refs: MountedToolbarRefs) => {
    toolbars.push(refs);
    syncToolbars();
  };

  const controller: CanvasCameraController & {
    _registerToolbar?: (refs: MountedToolbarRefs) => void;
  } = {
    getCamera: () => ({ ...camera }),
    getTargetPxPerMm: (boundsMm, basePx) =>
      computeMacroPxPerMm(
        camera.zoom,
        boundsMm ?? getBounds(),
        basePx ?? getBasePx(),
      ),
    isSpacePressed: () => spacePressed,
    setCamera,
    zoomByFactor,
    reset,
    attachCanvas,
    syncToolbars,
    noteEvaluatedPxPerMm: (pxPerMm) => {
      lastMacroPxPerMm = pxPerMm;
    },
    destroy: () => {
      if (macroTimer !== null) {
        window.clearTimeout(macroTimer);
        macroTimer = null;
      }
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      toolbars.length = 0;
    },
    _registerToolbar: registerToolbar,
  };

  return controller;
}

/**
 * Mounts the compact >=12px Macro Microscope Zoom Toolbar:
 * `− | 1× | 2× | 4× | 8× | + | Fit` + live zoom readout, tagged `U1` (`user-explicit`).
 */
export function mountZoomToolbar(
  host: HTMLElement,
  controller: CanvasCameraController,
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'zoom-toolbar';
  wrapper.setAttribute('role', 'group');
  wrapper.setAttribute('aria-label', 'Macro Microscope Zoom');
  // Apply U1 provenance directly on the toolbar element
  const tmp = document.createElement('div');
  tmp.innerHTML = `<div ${provAttrs(MACRO_ZOOM_PROVENANCE.id, MACRO_ZOOM_PROVENANCE.reason, true)}></div>`;
  const provProto = tmp.firstElementChild;
  if (provProto) {
    for (const attr of Array.from(provProto.attributes)) {
      wrapper.setAttribute(attr.name, attr.value);
    }
  }

  wrapper.innerHTML = `
    <button type="button" class="zoom-btn" data-testid="zoom-out" title="Zoom Out (−)" aria-label="Zoom Out">−</button>
    <button type="button" class="zoom-btn is-active" data-testid="zoom-preset-1" data-zoom-preset="1" aria-pressed="true">1×</button>
    <button type="button" class="zoom-btn" data-testid="zoom-preset-2" data-zoom-preset="2" aria-pressed="false">2×</button>
    <button type="button" class="zoom-btn" data-testid="zoom-preset-4" data-zoom-preset="4" aria-pressed="false">4×</button>
    <button type="button" class="zoom-btn" data-testid="zoom-preset-8" data-zoom-preset="8" aria-pressed="false">8×</button>
    <button type="button" class="zoom-btn" data-testid="zoom-in" title="Zoom In (+)" aria-label="Zoom In">+</button>
    <button type="button" class="zoom-btn zoom-fit-btn is-active" data-testid="zoom-reset" title="Reset Fit 1×">Fit</button>
    <span class="zoom-readout" data-testid="zoom-readout">1.0×</span>
  `;

  const zoomOutBtn = wrapper.querySelector<HTMLButtonElement>('[data-testid="zoom-out"]')!;
  const zoomInBtn = wrapper.querySelector<HTMLButtonElement>('[data-testid="zoom-in"]')!;
  const resetBtn = wrapper.querySelector<HTMLButtonElement>('[data-testid="zoom-reset"]')!;
  const readoutEl = wrapper.querySelector<HTMLElement>('[data-testid="zoom-readout"]')!;
  const presetBtns = Array.from(
    wrapper.querySelectorAll<HTMLButtonElement>('[data-zoom-preset]'),
  );

  zoomOutBtn.addEventListener('click', () => {
    controller.zoomByFactor(1 / 1.35);
  });
  zoomInBtn.addEventListener('click', () => {
    controller.zoomByFactor(1.35);
  });
  resetBtn.addEventListener('click', () => {
    controller.reset();
  });

  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      const targetZoom = parseFloat(btn.dataset.zoomPreset ?? '1');
      if (Math.abs(targetZoom - 1) < 1e-3) {
        controller.reset();
      } else {
        controller.setCamera(targetZoom);
      }
    });
  }

  host.appendChild(wrapper);

  const internal = controller as CanvasCameraController & {
    _registerToolbar?: (refs: MountedToolbarRefs) => void;
  };
  internal._registerToolbar?.({
    presetBtns,
    readoutEl,
    resetBtn,
    zoomOutBtn,
    zoomInBtn,
  });

  return wrapper;
}
