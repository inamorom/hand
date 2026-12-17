/**
 * La lente: dove guarda (centro in mm) e quanto è vicina (px per mm).
 * Le transizioni sono animate: lo zoom si interpola in scala logaritmica,
 * così scendere di un livello si sente come un movimento solo.
 */

import type { Box } from './geo';

export interface Vista {
  cx: number;
  cy: number;
  /** Pixel per millimetro. */
  k: number;
}

export const K_MIN = 0.15;
export const K_MAX = 160;

export interface Camera {
  get(): Vista;
  /** Larghezza e altezza dell'area utile (senza la scheda). */
  area(): { w: number; h: number; sx: number };
  imposta(v: Vista): void;
  vai(v: Vista, ms?: number): Promise<void>;
  inquadra(b: Box, margine?: number, ms?: number, kMax?: number): Promise<void>;
  zoomVerso(px: number, py: number, fattore: number): void;
  sposta(dxPx: number, dyPx: number): void;
  aSchermo(x: number, y: number): { x: number; y: number };
  aFoglio(px: number, py: number): { x: number; y: number };
  ascolta(fn: () => void): void;
  inMoto(): boolean;
}

export function creaCamera(misura: () => { w: number; h: number; destra: number }): Camera {
  let v: Vista = { cx: 0, cy: 0, k: 1 };
  let anim: { da: Vista; a: Vista; t0: number; ms: number; fatto: () => void } | null = null;
  const ascolta: Array<() => void> = [];
  const avvisa = () => ascolta.forEach((f) => f());
  const limita = (x: Vista): Vista => ({ ...x, k: Math.max(K_MIN, Math.min(K_MAX, x.k)) });

  const passo = (t: number) => {
    if (!anim) return;
    const f = Math.min(1, (t - anim.t0) / anim.ms);
    const e = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
    const lk = Math.log(anim.da.k) + (Math.log(anim.a.k) - Math.log(anim.da.k)) * e;
    // Il centro si muove in proporzione allo zoom, per non "volare" lontano.
    const da = anim.da;
    const a = anim.a;
    const k = Math.exp(lk);
    const w = Math.abs(1 / k - 1 / da.k) + Math.abs(1 / a.k - 1 / k);
    const g = Math.abs(1 / a.k - 1 / da.k) < 1e-9 ? e : Math.abs(1 / k - 1 / da.k) / Math.max(1e-9, w);
    v = { k, cx: da.cx + (a.cx - da.cx) * g, cy: da.cy + (a.cy - da.cy) * g };
    avvisa();
    if (f < 1) requestAnimationFrame(passo);
    else {
      const fatto = anim.fatto;
      v = a;
      anim = null;
      avvisa();
      fatto();
    }
  };

  const area = () => {
    const m = misura();
    return { w: m.w - m.destra, h: m.h, sx: (m.w - m.destra) / 2 };
  };

  const cam: Camera = {
    get: () => v,
    area,
    imposta(x) {
      anim = null;
      v = limita(x);
      avvisa();
    },
    vai(x, ms = 520) {
      const a = limita(x);
      return new Promise((ok) => {
        if (ms <= 0) {
          cam.imposta(a);
          ok();
          return;
        }
        anim = { da: v, a, t0: performance.now(), ms, fatto: ok };
        requestAnimationFrame(passo);
      });
    },
    inquadra(b, margine = 0.12, ms = 520, kMax = K_MAX) {
      const { w, h } = area();
      const bw = Math.max(0.5, b.x1 - b.x0);
      const bh = Math.max(0.5, b.y1 - b.y0);
      const k = Math.min(kMax, Math.min((w * (1 - 2 * margine)) / bw, (h * (1 - 2 * margine)) / bh));
      return cam.vai({ cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, k }, ms);
    },
    zoomVerso(px, py, fattore) {
      anim = null;
      const p = cam.aFoglio(px, py);
      const k = Math.max(K_MIN, Math.min(K_MAX, v.k * fattore));
      const { sx } = area();
      const h = misura().h;
      v = { k, cx: p.x - (px - sx) / k, cy: p.y + (py - h / 2) / k };
      avvisa();
    },
    sposta(dx, dy) {
      anim = null;
      v = { ...v, cx: v.cx - dx / v.k, cy: v.cy + dy / v.k };
      avvisa();
    },
    aSchermo(x, y) {
      const { sx } = area();
      const h = misura().h;
      return { x: sx + (x - v.cx) * v.k, y: h / 2 - (y - v.cy) * v.k };
    },
    aFoglio(px, py) {
      const { sx } = area();
      const h = misura().h;
      return { x: v.cx + (px - sx) / v.k, y: v.cy - (py - h / 2) / v.k };
    },
    ascolta(fn) {
      ascolta.push(fn);
    },
    inMoto: () => anim !== null,
  };
  return cam;
}
