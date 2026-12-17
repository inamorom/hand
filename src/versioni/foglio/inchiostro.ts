/**
 * Inchiostro vero: la penna del Tratto sullo stesso disegno, sotto il vettore.
 *
 * Ogni tratto si calcola con `evaluateStrokeGeometry` (la penna vera e la carta)
 * e si tiene in cache per penna + carta + forma del tratto, così cambiando una
 * linea si ricalcolano solo i suoi tratti. Le penne fisiche costano fino a un
 * secondo e mezzo per tratto: il calcolo va a pezzi, un tratto per volta, e
 * mentre si trascina si vede il vettore veloce.
 *
 * Il disegno sulla tela è fatto qui (contorni e strati raster) perché
 * `renderSceneToCanvas` aggiunge sempre una cornice e una griglia: il foglio
 * del Foglio resta pulito.
 */

import type { EvaluatedStroke, PaperKind, PaperSheetTone, PenStrategyId, RasterStampLayer, Stroke } from '../../core/types';
import { evaluateStrokeGeometry } from '../../pen/renderer';
import type { Vista } from './vista';

const cache = new Map<string, EvaluatedStroke>();
const tele = new WeakMap<RasterStampLayer, HTMLCanvasElement>();

function firma(s: Stroke, penna: PenStrategyId, carta: PaperKind, pxPerMm: number): string {
  let h = 0;
  const aggiungi = (n: number) => {
    h = (Math.imul(h ^ Math.round(n * 1000), 2654435761) + 0x9e3779b9) | 0;
  };
  for (const b of s.spine) for (const p of [b.p0, b.p1, b.p2, b.p3]) {
    aggiungi(p.x);
    aggiungi(p.y);
  }
  const env = JSON.stringify([s.envelopes ?? null, s.solvedEnvelopeSplines ? Object.keys(s.solvedEnvelopeSplines) : null, s.wobble ?? null, s.inkColor, s.direction]);
  return `${penna}|${carta}|${pxPerMm}|${s.id}|${s.seed}|${h}|${env.length}|${env.slice(0, 200)}`;
}

function telaDi(layer: RasterStampLayer): HTMLCanvasElement | null {
  let c = tele.get(layer);
  if (c) return c;
  if (layer.widthPx <= 0 || layer.heightPx <= 0) return null;
  c = document.createElement('canvas');
  c.width = layer.widthPx;
  c.height = layer.heightPx;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(layer.rgba), layer.widthPx, layer.heightPx), 0, 0);
  tele.set(layer, c);
  return c;
}

/** Disegna tratti già calcolati su un contesto, con un passaggio mm → px. */
export function disegnaValutati(ctx: CanvasRenderingContext2D, ev: EvaluatedStroke[], toX: (x: number) => number, toY: (y: number) => number, scala: number): void {
  for (const e of ev) {
    for (const layer of e.rasterLayers) {
      const tela = telaDi(layer);
      if (!tela) continue;
      ctx.save();
      ctx.globalCompositeOperation = layer.blendMode === 'normal' ? 'source-over' : 'multiply';
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tela, toX(layer.boundsMm.x), toY(layer.boundsMm.y + layer.boundsMm.height), layer.boundsMm.width * scala, layer.boundsMm.height * scala);
      ctx.restore();
    }
    for (const c of e.contours) {
      if (c.rings.length === 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, c.opacity));
      ctx.globalCompositeOperation = c.blendMode === 'multiply' ? 'multiply' : 'source-over';
      ctx.fillStyle = c.fill;
      ctx.beginPath();
      for (const ring of c.rings) {
        if (ring.length < 3) continue;
        ctx.moveTo(toX(ring[0].x), toY(ring[0].y));
        for (let i = 1; i < ring.length; i++) ctx.lineTo(toX(ring[i].x), toY(ring[i].y));
        ctx.closePath();
      }
      ctx.fill('nonzero');
      ctx.restore();
    }
  }
}

export interface Inchiostro {
  tela: HTMLCanvasElement;
  /** Ricalcola (a pezzi) e ridisegna. */
  aggiorna(strokes: Stroke[], penna: PenStrategyId, carta: PaperKind, tono: PaperSheetTone, vista: Vista): void;
  /** Solo ridisegna (pan e zoom), con quello che c'è in cache. */
  ridisegna(vista: Vista): void;
  spegni(): void;
  /** Quanti tratti mancano ancora. */
  mancano(): number;
  /** Tutti i tratti valutati, per l'uscita PNG. */
  valutati(): EvaluatedStroke[];
  /** Avvisato quando cambia lo stato del calcolo (per la spia "sto inchiostrando"). */
  quando(fn: (mancano: number, ms: number) => void): void;
}

export function creaInchiostro(): Inchiostro {
  const tela = document.createElement('canvas');
  tela.className = 'foglio-inchiostro';
  let giro = 0;
  let pronti: EvaluatedStroke[] = [];
  let attesa = 0;
  let ultimaVista: Vista | null = null;
  let avvisa: (mancano: number, ms: number) => void = () => {};
  let ms = 0;

  const ridisegna = (vista: Vista) => {
    ultimaVista = vista;
    const dpr = window.devicePixelRatio || 1;
    const w = vista.larghezza;
    const hh = vista.altezza;
    if (tela.width !== Math.round(w * dpr) || tela.height !== Math.round(hh * dpr)) {
      tela.width = Math.round(w * dpr);
      tela.height = Math.round(hh * dpr);
      tela.style.width = `${w}px`;
      tela.style.height = `${hh}px`;
    }
    const ctx = tela.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, tela.width, tela.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    disegnaValutati(ctx, pronti, (x) => vista.sx(x), (y) => vista.sy(y), vista.scala);
  };

  return {
    tela,
    ridisegna,
    spegni() {
      giro++;
      pronti = [];
      attesa = 0;
      const ctx = tela.getContext('2d');
      ctx?.clearRect(0, 0, tela.width, tela.height);
    },
    mancano: () => attesa,
    valutati: () => pronti,
    quando(fn) {
      avvisa = fn;
    },
    aggiorna(strokes, penna, carta, _tono, vista) {
      const mio = ++giro;
      ultimaVista = vista;
      const pxPerMm = 14;
      const chiavi = strokes.map((s) => firma(s, penna, carta, pxPerMm));
      const daFare = strokes.map((s, i) => ({ s, k: chiavi[i] })).filter((x) => !cache.has(x.k));
      const mostra = () => {
        pronti = chiavi.map((k) => cache.get(k)).filter((x): x is EvaluatedStroke => !!x);
        if (ultimaVista) ridisegna(ultimaVista);
      };
      mostra();
      attesa = daFare.length;
      avvisa(attesa, ms);
      if (daFare.length === 0) return;
      const t0 = performance.now();
      let i = 0;
      const passo = () => {
        if (mio !== giro) return;
        const inizio = performance.now();
        // Un pezzo di lavoro alla volta: la pagina resta viva.
        while (i < daFare.length && performance.now() - inizio < 40) {
          const { s, k } = daFare[i++];
          try {
            cache.set(k, evaluateStrokeGeometry({ ...s, penId: penna }, undefined, { rasterPxPerMm: pxPerMm, paperConfig: { kind: carta }, monochromeBlack: true }));
          } catch {
            // Una penna che non riesce su un tratto lo salta: il vettore resta sotto.
          }
        }
        attesa = daFare.length - i;
        ms = performance.now() - t0;
        mostra();
        avvisa(attesa, ms);
        if (i < daFare.length) setTimeout(passo, 0);
      };
      setTimeout(passo, 0);
      if (cache.size > 4000) cache.clear();
    },
  };
}
