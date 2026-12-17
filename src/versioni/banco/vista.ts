/**
 * Il foglio grande in mezzo al banco: un SVG in millimetri (y in su, come
 * tutto hand) con zoom (rotella) e spostamento (trascina il vuoto, o tieni lo
 * spazio). Sotto l'SVG può stare un canvas con l'inchiostro vero della penna,
 * allineato al millimetro.
 */

import { h, s } from '../../prove/kit';
import type { Inquadro } from './comune';

export interface Vista {
  el: HTMLElement;
  svg: SVGSVGElement;
  /** Strati, dal basso: aloni, inchiostro, fantasma, segni (aperture, giunti), maniglie. */
  strato: { sotto: SVGGElement; inchiostro: SVGGElement; fantasma: SVGGElement; segni: SVGGElement; maniglie: SVGGElement };
  tela: HTMLCanvasElement;
  /** Millimetri per pixel dello schermo: per fare tratti e pallini sempre della stessa misura. */
  px(): number;
  /** Il riquadro in mm che si vede adesso. */
  visibile(): Inquadro;
  /** Inquadra questo riquadro (tutto il disegno); `forza` anche se l'utente ha già spostato la vista. */
  inquadra(b: Inquadro, forza?: boolean): void;
  /** Il punto del foglio sotto il puntatore, in mm (y in su). */
  mm(ev: { clientX: number; clientY: number }): { x: number; y: number };
  /** Si chiama quando la vista cambia (zoom, spostamento, misura). */
  quandoCambia(f: () => void): void;
  zoom(per: number): void;
  tutto(): void;
  misura(): { w: number; h: number };
  /** Toglie gli ascoltatori dalla finestra (quando si cambia versione). */
  chiudi(): void;
}

export function creaVista(classe: string): Vista {
  const svg = s('svg', { class: 'banco-foglio-svg' });
  const g = () => s('g', {});
  const strato = { sotto: g(), inchiostro: g(), fantasma: g(), segni: g(), maniglie: g() };
  svg.append(strato.sotto, strato.inchiostro, strato.fantasma, strato.segni, strato.maniglie);
  const tela = h('canvas', { class: 'banco-tela' });
  const scala = h('div', { class: 'banco-scala' });
  const el = h('div', { class: `banco-foglio ${classe}` }, tela, svg, scala);

  let base: Inquadro = { x: -50, y: -50, width: 100, height: 100 };
  // Camera: centro in mm e zoom rispetto al "tutto".
  let cam = { cx: 0, cy: 0, z: 1 };
  let mosso = false;
  const ascolta: Array<() => void> = [];
  let ultimaMisura = { w: 0, h: 0 };

  const misura = () => {
    const r = el.getBoundingClientRect();
    return { w: Math.max(50, r.width), h: Math.max(50, r.height) };
  };
  const k = () => {
    const m = misura();
    return Math.min(m.w / base.width, m.h / base.height) * cam.z;
  };
  const visibile = (): Inquadro => {
    const m = misura();
    const kk = k();
    return { x: cam.cx - m.w / 2 / kk, y: cam.cy - m.h / 2 / kk, width: m.w / kk, height: m.h / kk };
  };
  const applica = () => {
    const m = misura();
    ultimaMisura = m;
    const v = visibile();
    svg.setAttribute('width', String(m.w));
    svg.setAttribute('height', String(m.h));
    svg.setAttribute('viewBox', `${v.x} ${-(v.y + v.height)} ${v.width} ${v.height}`);
    // Un righello: la misura più tonda che sta in 60–140 px.
    const kk = k();
    const passi = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];
    const mmR = passi.find((p) => p * kk >= 60) ?? 200;
    scala.replaceChildren(h('span', { class: 'banco-scala-barra', style: `width:${Math.round(mmR * kk)}px` }), h('span', {}, `${String(mmR).replace('.', ',')} mm`));
    ascolta.forEach((f) => f());
  };

  const vista: Vista = {
    el,
    svg,
    strato,
    tela,
    px: () => 1 / k(),
    visibile,
    inquadra(b, forza = false) {
      base = b;
      if (!mosso || forza) {
        cam = { cx: b.x + b.width / 2, cy: b.y + b.height / 2, z: 1 };
        mosso = false;
      }
      applica();
    },
    mm(ev) {
      const r = svg.getBoundingClientRect();
      const v = visibile();
      return { x: v.x + ((ev.clientX - r.left) / r.width) * v.width, y: v.y + v.height - ((ev.clientY - r.top) / r.height) * v.height };
    },
    quandoCambia(f) {
      ascolta.push(f);
    },
    chiudi: () => undefined,
    zoom(per) {
      cam.z = Math.max(0.2, Math.min(40, cam.z * per));
      mosso = true;
      applica();
    },
    tutto() {
      cam = { cx: base.x + base.width / 2, cy: base.y + base.height / 2, z: 1 };
      mosso = false;
      applica();
    },
    misura: () => ultimaMisura,
  };

  // Rotella: zoom attorno al puntatore.
  el.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      const prima = vista.mm(ev);
      const per = Math.exp(-ev.deltaY * 0.0015);
      cam.z = Math.max(0.2, Math.min(40, cam.z * per));
      const dopo = vista.mm(ev);
      cam.cx += prima.x - dopo.x;
      cam.cy += prima.y - dopo.y;
      mosso = true;
      applica();
    },
    { passive: false },
  );
  // Trascinare il vuoto (o con il tasto centrale, o tenendo lo spazio) sposta il foglio.
  let spazio = false;
  const giu = (ev: KeyboardEvent) => {
    if (ev.code === 'Space' && !(document.activeElement instanceof HTMLInputElement)) spazio = true;
  };
  const su = (ev: KeyboardEvent) => {
    if (ev.code === 'Space') spazio = false;
  };
  window.addEventListener('keydown', giu);
  window.addEventListener('keyup', su);
  let presa: { x: number; y: number; cx: number; cy: number } | null = null;
  svg.addEventListener('pointerdown', (ev) => {
    const vuoto = ev.target === svg;
    if (!(ev.button === 1 || spazio || (ev.button === 0 && vuoto))) return;
    presa = { x: ev.clientX, y: ev.clientY, cx: cam.cx, cy: cam.cy };
    svg.setPointerCapture(ev.pointerId);
    svg.classList.add('sposta');
  });
  svg.addEventListener('pointermove', (ev) => {
    if (!presa) return;
    const kk = k();
    cam.cx = presa.cx - (ev.clientX - presa.x) / kk;
    cam.cy = presa.cy + (ev.clientY - presa.y) / kk;
    if (Math.abs(ev.clientX - presa.x) + Math.abs(ev.clientY - presa.y) > 3) mosso = true;
    applica();
  });
  const fine = () => {
    presa = null;
    svg.classList.remove('sposta');
  };
  svg.addEventListener('pointerup', fine);
  svg.addEventListener('pointercancel', fine);
  const ro = new ResizeObserver(() => {
    const m = misura();
    if (m.w !== ultimaMisura.w || m.h !== ultimaMisura.h) applica();
  });
  ro.observe(el);
  vista.chiudi = () => {
    window.removeEventListener('keydown', giu);
    window.removeEventListener('keyup', su);
    ro.disconnect();
  };
  return vista;
}
