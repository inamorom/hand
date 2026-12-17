/**
 * Albero · le penne vere (le 30 del Tratto) sullo stesso disegno: il campione
 * di ogni penna (una piccola onda, disegnata quando c'è tempo) e l'inchiostro
 * di tutto il foglio, calcolato quando si lascia il mouse (mentre si trascina
 * si vede il segno veloce).
 */

import { type CompositionScene, type EvaluatedStroke, type PenStrategyId, type Stroke } from '../../core';
import { renderSceneToCanvas } from '../../pen';
import { inchiostra, scenaDa, type Carta } from './ponte';

// ---------------------------------------------------------------------------
// Campioni
// ---------------------------------------------------------------------------

const CAMPIONI = new Map<string, ImageBitmap | HTMLCanvasElement>();
const CODA: Array<() => void> = [];
let lavoro = false;

function prossimo(): void {
  if (lavoro) return;
  const f = CODA.shift();
  if (!f) return;
  lavoro = true;
  const via = () => {
    try {
      f();
    } finally {
      lavoro = false;
      prossimo();
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(via, { timeout: 400 });
  else setTimeout(via, 16);
}

function ondaStroke(pen: PenStrategyId): Stroke {
  // Un'onda di 22 mm: abbastanza lunga e bassa perché anche le penne larghe (Woody, gessi) ci stiano.
  const y = 5;
  return {
    id: 'campione',
    spine: [
      { p0: { x: 4, y: y - 0.6 }, p1: { x: 8, y: y + 2.2 }, p2: { x: 11, y: y + 2.2 }, p3: { x: 15, y: y } },
      { p0: { x: 15, y }, p1: { x: 19, y: y - 2.2 }, p2: { x: 22, y: y - 2.2 }, p3: { x: 26, y: y + 0.6 } },
    ],
    direction: 1,
    order: 0,
    seed: 7,
    penId: pen,
    inkColor: '#111214',
  };
}

/** Disegna (appena c'è tempo) il campione di una penna in una piccola tela. */
export function campione(tela: HTMLCanvasElement, pen: PenStrategyId, carta: Carta): void {
  const chiave = `${pen}|${carta.sheetTone}|${carta.paper.kind}|${carta.monocromo}`;
  const copia = (sorgente: ImageBitmap | HTMLCanvasElement) => {
    const c = tela.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, tela.width, tela.height);
    c.drawImage(sorgente, 0, 0, tela.width, tela.height);
  };
  const gia = CAMPIONI.get(chiave);
  if (gia) return copia(gia);
  CODA.push(() => {
    const fatto = CAMPIONI.get(chiave);
    if (fatto) return copia(fatto);
    const off = document.createElement('canvas');
    off.width = tela.width * 2;
    off.height = tela.height * 2;
    const scene: CompositionScene = { id: 'c', title: '', subtitle: '', boundsMm: { x: 1, y: 5 - 14 * (tela.height / tela.width), width: 28, height: 28 * (tela.height / tela.width) }, strokes: [ondaStroke(pen)] };
    try {
      const ev = inchiostra(scene, carta, pen, undefined, 12);
      const c = off.getContext('2d');
      if (c) renderSceneToCanvas(c, scene, ev, { widthPx: tela.width, heightPx: tela.height, dpr: 2, sheetTone: carta.sheetTone, paperConfig: carta.paper, paddingMm: 0 });
    } catch {
      /* una penna che non riesce: resta vuota */
    }
    CAMPIONI.set(chiave, off);
    if (tela.isConnected) copia(off);
  });
  prossimo();
}

// ---------------------------------------------------------------------------
// L'inchiostro di tutto il foglio
// ---------------------------------------------------------------------------

export interface Inchiostro {
  chiave: string;
  scene: CompositionScene;
  ev: EvaluatedStroke[];
  ms: number;
}

/** Calcola l'inchiostro vero di tutti i tratti (può volerci un secondo con le penne fisiche). */
export function calcolaInchiostro(strokes: Stroke[], carta: Carta, penna: PenStrategyId | null, pxPerMm: number, chiave: string): Inchiostro {
  const t0 = performance.now();
  const scene = scenaDa(strokes, 'albero');
  const ev = inchiostra(scene, carta, penna ?? undefined, undefined, pxPerMm);
  return { chiave, scene, ev, ms: performance.now() - t0 };
}

/** Disegna l'inchiostro calcolato nella tela, con la stessa inquadratura del disegno (mm visibili). */
export function disegnaInchiostro(tela: HTMLCanvasElement, ink: Inchiostro, vista: { x: number; y: number; w: number; h: number }, carta: Carta): void {
  const W = tela.clientWidth;
  const H = tela.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  if (tela.width !== Math.round(W * dpr)) tela.width = Math.round(W * dpr);
  if (tela.height !== Math.round(H * dpr)) tela.height = Math.round(H * dpr);
  const c = tela.getContext('2d');
  if (!c) return;
  // La scena con i confini uguali a ciò che si vede: così tela e disegno combaciano al millimetro.
  const scene: CompositionScene = { ...ink.scene, boundsMm: { x: vista.x, y: vista.y, width: vista.w, height: vista.h } };
  renderSceneToCanvas(c, scene, ink.ev, { widthPx: W, heightPx: H, dpr, sheetTone: carta.sheetTone, paperConfig: carta.paper, paddingMm: 0 });
}
