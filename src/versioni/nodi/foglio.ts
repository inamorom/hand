/**
 * Il foglio: il disegno grande e vivo accanto alla mappa. Mostra il vettore
 * subito (anche mentre si trascina) e, se si sceglie una penna vera, il tratto
 * raster della penna sulla carta quando ci si ferma. Il pezzo del nodo scelto
 * si accende; un clic su una linea dice alla mappa quale nodo l'ha fatta.
 */

import { grammatica as G, type CompositionScene, type PaperKind, type PaperSheetTone, type PenStrategyId } from '../../core';
import { evaluateScene, renderSceneToCanvas } from '../../pen/renderer';
import { simplePenPathD, type SimplePenParams } from '../../prove/penna';
import { h, s } from '../../prove/kit';
import { riquadro, type Riquadro } from './miniature';

export interface Carta {
  kind: PaperKind;
  tone: PaperSheetTone;
}

export interface Evidenza {
  percorsi: string[];
  colore: string;
  /** Un gruppo scelto: i suoi pallini numerati. */
  aperture?: { etichetta: string; dentro: string[] };
  /** Una regola o un giunto scelti: i rombi dove attacca. */
  giunti?: { regola: string; padri: string[]; cosa?: string | null };
}

export interface Maniglia {
  pos: G.Punto;
  /** Direzione in cui si tira, radianti (y in su). */
  dir: number;
  nome: string;
  colore: string;
  /** Quanto cambia il valore per 1 mm tirato lungo `dir`. */
  perMm: number;
  leggi: () => number;
  scrivi: (v: number, fine: boolean) => void;
}

export interface DatiFoglio {
  ris: G.Risultato;
  /** Le altre copie affiancate (scena), coi loro semi. */
  varianti: Array<{ seme: string; ris: G.Risultato }>;
  penna: SimplePenParams;
  pennaVera: PenStrategyId | null;
  carta: Carta;
  evidenza: Evidenza | null;
  maniglie: Maniglia[];
}

export interface Foglio {
  el: HTMLElement;
  aggiorna: (d: DatiFoglio) => void;
  /** Un disegno fantasma sopra il vero: l'anteprima di una scelta prima del clic. */
  fantasma: (ris: G.Risultato | null) => void;
  /** Fa lampeggiare un pezzo. */
  lampeggia: (percorsi: string[]) => void;
  zoomTutto: () => void;
  zoomPer: (k: number) => void;
  esportaSvg: () => string;
  esportaPng: () => Promise<Blob | null>;
}

const percorsoD = (punti: G.Punto[], dx = 0): string => punti.map((p, i) => `${i === 0 ? 'M' : 'L'}${(p.x + dx).toFixed(2)} ${(-p.y).toFixed(2)}`).join('');

export function creaFoglio(az: {
  scegli: (percorso: string | null) => void;
  entra: (percorso: string) => void;
  adottaSeme: (seme: string) => void;
}): Foglio {
  const canvas = h('canvas', { class: 'nodi-foglio-canvas' });
  const svg = s('svg', { class: 'nodi-foglio-svg', preserveAspectRatio: 'xMidYMid meet' });
  const stato = h('span', { class: 'nodi-foglio-stato', role: 'status' });
  const tela = h('div', { class: 'nodi-foglio-tela', 'data-testid': 'foglio' }, canvas, svg);
  const el = h('section', { class: 'nodi-foglio', 'aria-label': 'Il disegno' }, tela, stato);

  let dati: DatiFoglio | null = null;
  let ghost: G.Risultato | null = null;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let vista: Riquadro = { x0: 0, y0: 0, x1: 10, y1: 10 };
  let timerRaster = 0;
  let ultimoRasterMs = 0;
  let rasterFirma = '';
  let trascinando = false;
  let lampo: { percorsi: string[]; fino: number } | null = null;
  const numeroRis = new WeakMap<G.Risultato, number>();
  let contaRis = 0;

  const misure = () => {
    const r = tela.getBoundingClientRect();
    return { w: Math.max(50, r.width), h: Math.max(50, r.height) };
  };
  const pxPerMm = () => misure().w / Math.max(1e-6, vista.x1 - vista.x0);

  /**
   * Dove va ogni copia affiancata: una griglia di celle uguali (la più grande delle copie),
   * una colonna se le copie sono due, due colonne se sono di più. La prima cella è il disegno tenuto.
   */
  function posti(d: DatiFoglio): { celle: Array<{ dx: number; dy: number; r: ReturnType<typeof riquadro> }>; tutto: ReturnType<typeof riquadro> } {
    const r0 = riquadro(d.ris.tratti.flatMap((t) => t.punti), 6);
    if (d.varianti.length === 0) return { celle: [], tutto: r0 };
    const rv = d.varianti.map((v) => riquadro(v.ris.tratti.flatMap((t) => t.punti), 6));
    const tutti = [r0, ...rv];
    const gap = 6;
    const cw = Math.max(...tutti.map((r) => r.x1 - r.x0)) + gap;
    const ch = Math.max(...tutti.map((r) => r.y1 - r.y0)) + gap;
    const colonne = tutti.length <= 2 ? 1 : 2;
    const righe = Math.ceil(tutti.length / colonne);
    const celle = rv.map((r, k) => {
      const i = k + 1;
      const c = i % colonne;
      const g = Math.floor(i / colonne);
      return { dx: r0.x0 + c * cw - r.x0, dy: r0.y1 - g * ch - r.y1, r };
    });
    return { celle, tutto: { x0: r0.x0, x1: r0.x0 + colonne * cw - gap, y0: r0.y1 - righe * ch + gap, y1: r0.y1 } };
  }

  /** L'inquadratura: tutto il disegno (e le varianti) con un margine, poi zoom e pan. */
  function inquadra(d: DatiFoglio): void {
    const r = { ...posti(d).tutto };
    const { w, h: hh } = misure();
    // Stesso rapporto della tela, così raster e vettore coincidono al millimetro.
    let lw = r.x1 - r.x0;
    let lh = r.y1 - r.y0;
    const cx = (r.x0 + r.x1) / 2 + pan.x;
    const cy = (r.y0 + r.y1) / 2 + pan.y;
    if (lw / lh > w / hh) lh = (lw * hh) / w;
    else lw = (lh * w) / hh;
    lw /= zoom;
    lh /= zoom;
    vista = { x0: cx - lw / 2, x1: cx + lw / 2, y0: cy - lh / 2, y1: cy + lh / 2 };
  }

  const firmaRaster = (d: DatiFoglio) => {
    if (!numeroRis.has(d.ris)) numeroRis.set(d.ris, ++contaRis);
    return `${d.pennaVera}|${d.carta.kind}|${d.carta.tone}|${vista.x0.toFixed(3)}|${vista.y0.toFixed(3)}|${vista.x1.toFixed(3)}|${numeroRis.get(d.ris)}`;
  };

  function disegnaVettore(): void {
    if (!dati) return;
    const d = dati;
    const { w, h: hh } = misure();
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(hh));
    svg.setAttribute('viewBox', `${vista.x0} ${-vista.y1} ${vista.x1 - vista.x0} ${vista.y1 - vista.y0}`);
    const px = 1 / pxPerMm();
    const conRaster = d.pennaVera !== null && d.varianti.length === 0 && !trascinando && rasterFirma === firmaRaster(d);
    const figli: SVGElement[] = [];
    const ev = d.evidenza;
    const dentro = (p: string, lista: string[]) => lista.some((c) => p === c || p.startsWith(`${c}/`));
    const acceso = (p: string) => !!ev && dentro(p, ev.percorsi);
    const lampeggia = (p: string) => !!lampo && lampo.fino > Date.now() && dentro(p, lampo.percorsi);
    if (!conRaster) figli.push(s('rect', { x: vista.x0, y: -vista.y1, width: vista.x1 - vista.x0, height: vista.y1 - vista.y0, fill: '#ffffff' }));

    // Gli aloni sotto l'inchiostro.
    for (const t of d.ris.tratti) {
      if (lampeggia(t.percorso)) figli.push(s('path', { d: percorsoD(t.punti), class: 'nodi-alone-lampo', 'stroke-width': 18 * px }));
      if (acceso(t.percorso)) figli.push(s('path', { d: percorsoD(t.punti), class: 'nodi-alone', stroke: ev!.colore, 'stroke-width': 10 * px }));
    }
    // L'inchiostro vettoriale (sotto il raster non serve). Il resto si fa da parte: più chiaro, non nascosto.
    const scelto = !!ev && ev.percorsi.length > 0;
    const inchiostra = (ris: G.Risultato, dx: number, principale: boolean) => {
      for (const t of ris.tratti) {
        if (t.costruzione) {
          figli.push(s('path', { d: percorsoD(t.punti, dx), class: 'nodi-costruzione', 'stroke-width': 1 * px, 'stroke-dasharray': `${4 * px} ${3 * px}` }));
          continue;
        }
        if (!t.stroke || (conRaster && principale)) continue;
        const chiaro = principale && scelto && !acceso(t.percorso);
        figli.push(s('path', { d: simplePenPathD(t.stroke, d.penna), fill: chiaro ? '#a3a8b0' : t.stroke.inkColor || '#111214', transform: dx ? `translate(${dx} 0)` : undefined }));
      }
    };
    inchiostra(d.ris, 0, true);
    const { celle } = posti(d);
    d.varianti.forEach((v, k) => {
      const { dx, dy, r: rv } = celle[k];
      for (const t of v.ris.tratti) {
        if (!t.stroke || t.costruzione) continue;
        figli.push(s('path', { d: simplePenPathD(t.stroke, d.penna), fill: t.stroke.inkColor || '#111214', transform: `translate(${dx} ${-dy})` }));
      }
      const r = { x0: rv.x0 + 2, x1: rv.x1 - 2, y0: rv.y0 + 2, y1: rv.y1 - 2 };
      const box = s('rect', { x: r.x0 + dx, y: -(r.y1 + dy), width: r.x1 - r.x0, height: r.y1 - r.y0, class: 'nodi-variante', 'stroke-width': px, 'data-seme': v.seme }, s('title', {}, `seme «${v.seme}»: clic per tenerlo`));
      box.addEventListener('click', (e) => {
        e.stopPropagation();
        az.adottaSeme(v.seme);
      });
      figli.push(box);
      figli.push(s('text', { x: r.x0 + dx + 3 * px, y: -(r.y1 + dy) + 15 * px, 'font-size': 12 * px, class: 'nodi-variante-testo' }, `seme ${v.seme}`));
    });
    if (d.varianti.length > 0) {
      const r = riquadro(d.ris.tratti.flatMap((t) => t.punti), 4);
      figli.push(s('rect', { x: r.x0, y: -r.y1, width: r.x1 - r.x0, height: r.y1 - r.y0, class: 'nodi-variante tenuta', 'stroke-width': 2 * px }));
    }
    // Il fantasma: l'anteprima di una scelta, sopra, in colore.
    if (ghost) {
      for (const t of ghost.tratti) {
        if (t.costruzione) continue;
        figli.push(s('path', { d: percorsoD(t.punti), class: 'nodi-fantasma', 'stroke-width': 1.8 * px }));
      }
    }
    // Le aperture del gruppo scelto, numerate, ognuna dalla parte dove guarda.
    if (ev?.aperture) {
      const mie = d.ris.aperture.filter((a) => a.etichetta === ev.aperture!.etichetta && dentro(a.percorso, ev.aperture!.dentro));
      // Tante aperture nello stesso punto (una corona su un puntino): i numeri si aprono ad anello, ognuno dalla parte dove guarda.
      const mucchi: Array<{ x: number; y: number; chi: G.AperturaPosata[] }> = [];
      for (const a of mie) {
        const m = mucchi.find((q) => Math.hypot(q.x - a.pos.x, q.y - a.pos.y) < 12 * px);
        if (m) m.chi.push(a);
        else mucchi.push({ x: a.pos.x, y: a.pos.y, chi: [a] });
      }
      for (const m of mucchi) {
        const raggio = (m.chi.length > 1 ? Math.max(22, (m.chi.length * 18) / (2 * Math.PI)) : 13) * px;
        for (const a of m.chi) {
          const fx = m.x + Math.cos(a.dir) * raggio;
          const fy = m.y + Math.sin(a.dir) * raggio;
          figli.push(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: fx, y2: -fy, stroke: '#0e8f83', 'stroke-width': 1 * px, opacity: 0.6 }));
          figli.push(s('circle', { cx: fx, cy: -fy, r: 8 * px, class: `nodi-ap${a.usate >= a.capienza ? ' piena' : ''}`, 'stroke-width': 1.2 * px }));
          figli.push(s('text', { x: fx, y: -fy + 4.2 * px, 'font-size': 12 * px, class: 'nodi-ap-n', 'text-anchor': 'middle' }, String(a.numero)));
        }
      }
    }
    // I giunti della regola scelta: un rombo dove attacca.
    if (ev?.giunti) {
      for (const g of d.ris.giunti) {
        if (g.regola !== ev.giunti.regola || !ev.giunti.padri.includes(g.padre)) continue;
        if (ev.giunti.cosa !== undefined && (g.cosa || null) !== ev.giunti.cosa) continue;
        const r = 5 * px;
        figli.push(s('path', { d: `M${g.pos.x - r} ${-g.pos.y}L${g.pos.x} ${-g.pos.y - r}L${g.pos.x + r} ${-g.pos.y}L${g.pos.x} ${-g.pos.y + r}Z`, class: `nodi-giunto-segno${g.stacco ? ' stacco' : ''}`, 'stroke-width': 1.3 * px }));
      }
    }
    // Le prese invisibili: clic per scegliere, doppio clic per entrare.
    for (const t of d.ris.tratti) {
      const presa = s('path', { d: percorsoD(t.punti), class: 'nodi-presa', 'stroke-width': Math.max(10 * px, 0.8), 'data-percorso': t.percorso });
      presa.addEventListener('click', (e) => {
        e.stopPropagation();
        az.scegli(t.percorso);
      });
      presa.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        az.entra(t.percorso);
      });
      figli.push(presa);
    }
    for (const m of d.maniglie) figli.push(maniglia(m, px));
    svg.replaceChildren(...figli);
    canvas.style.visibility = conRaster ? 'visible' : 'hidden';
    const problemi = d.ris.problemi.length;
    stato.textContent = d.pennaVera
      ? conRaster
        ? `penna vera · ${Math.round(ultimoRasterMs)} ms`
        : d.varianti.length > 0
          ? 'copie affiancate: vettore'
          : 'vettore… la penna arriva quando ti fermi'
      : 'vettore';
    if (problemi > 0) stato.textContent += ` · ⚠ ${problemi}`;
    stato.title = d.ris.problemi.map((p) => `${p.dove}: ${p.testo}`).join('\n');
    stato.classList.toggle('problemi', problemi > 0);
  }

  function maniglia(m: Maniglia, px: number): SVGElement {
    const g = s('g', { class: 'nodi-maniglia', style: `--c:${m.colore}`, 'data-maniglia': m.nome });
    const L = 22 * px;
    const ex = m.pos.x + Math.cos(m.dir) * L;
    const ey = m.pos.y + Math.sin(m.dir) * L;
    g.append(s('line', { x1: m.pos.x, y1: -m.pos.y, x2: ex, y2: -ey, 'stroke-width': 1.2 * px, 'stroke-dasharray': `${2 * px} ${2 * px}` }));
    // La freccia dice da che parte si tira.
    const a = Math.atan2(-Math.sin(m.dir), Math.cos(m.dir));
    const presa = s('path', {
      d: `M${ex + Math.cos(a) * 9 * px} ${-ey + Math.sin(a) * 9 * px}L${ex + Math.cos(a + 2.3) * 7 * px} ${-ey + Math.sin(a + 2.3) * 7 * px}L${ex + Math.cos(a - 2.3) * 7 * px} ${-ey + Math.sin(a - 2.3) * 7 * px}Z`,
      'stroke-width': 1.4 * px,
    }, s('title', {}, m.nome));
    g.append(s('circle', { cx: ex, cy: -ey, r: 9 * px, class: 'nodi-maniglia-fondo' }), presa);
    g.append(s('text', { x: ex + Math.cos(m.dir) * 16 * px, y: -ey - Math.sin(m.dir) * 16 * px + 4 * px, 'font-size': 12 * px, 'text-anchor': Math.cos(m.dir) > 0.3 ? 'start' : Math.cos(m.dir) < -0.3 ? 'end' : 'middle' }, m.nome));
    g.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const ev0 = e as PointerEvent;
      g.setPointerCapture(ev0.pointerId);
      const v0 = m.leggi();
      const x0 = ev0.clientX;
      const y0 = ev0.clientY;
      const ppm = pxPerMm();
      trascinando = true;
      const lungo = (p: PointerEvent) => ((p.clientX - x0) / ppm) * Math.cos(m.dir) + (-(p.clientY - y0) / ppm) * Math.sin(m.dir);
      const muovi = (x: Event) => m.scrivi(v0 + lungo(x as PointerEvent) * m.perMm, false);
      const su = (x: Event) => {
        g.removeEventListener('pointermove', muovi);
        g.removeEventListener('pointerup', su);
        trascinando = false;
        m.scrivi(v0 + lungo(x as PointerEvent) * m.perMm, true);
      };
      g.addEventListener('pointermove', muovi);
      g.addEventListener('pointerup', su);
    });
    return g;
  }

  function raster(): void {
    if (!dati || !dati.pennaVera || dati.varianti.length > 0) return;
    const d = dati;
    const f = firmaRaster(d);
    if (f === rasterFirma) return;
    const { w, h: hh } = misure();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hh * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${hh}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const t0 = performance.now();
    const scena = scenaDi(d, vista);
    const paperConfig = { kind: d.carta.kind, sheetTone: d.carta.tone };
    try {
      // La penna di tutte le linee che non ne hanno una loro: il primo gradino della precedenza.
      const ev = evaluateScene(scena, undefined, undefined, { paperConfig, monochromeBlack: true, rasterPxPerMm: Math.min(20, Math.max(10, pxPerMm() * dpr)) });
      renderSceneToCanvas(ctx, scena, ev, { widthPx: w, heightPx: hh, dpr, sheetTone: d.carta.tone, paperConfig, paddingMm: 0 });
    } catch (errore) {
      stato.textContent = `la penna non ce la fa: ${(errore as Error).message}`;
      return;
    }
    ultimoRasterMs = performance.now() - t0;
    rasterFirma = f;
    disegnaVettore();
  }

  function pianificaRaster(): void {
    window.clearTimeout(timerRaster);
    if (!dati?.pennaVera) return;
    timerRaster = window.setTimeout(() => {
      if (trascinando || document.body.dataset.nodiTrascina === '1') return pianificaRaster();
      raster();
    }, 280);
  }

  // Zoom con la rotella attorno al mouse, pan trascinando il vuoto.
  tela.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = tela.getBoundingClientRect();
    const mx = vista.x0 + ((e.clientX - r.left) / r.width) * (vista.x1 - vista.x0);
    const my = vista.y1 - ((e.clientY - r.top) / r.height) * (vista.y1 - vista.y0);
    const nuovo = Math.max(0.3, Math.min(40, zoom * Math.exp(-e.deltaY * 0.0015)));
    const k = zoom / nuovo;
    const cx = (vista.x0 + vista.x1) / 2;
    const cy = (vista.y0 + vista.y1) / 2;
    pan.x += (mx - cx) * (1 - k);
    pan.y += (my - cy) * (1 - k);
    zoom = nuovo;
    rifai();
  }, { passive: false });
  let presa: { x: number; y: number; px: number; py: number; mosso: boolean } | null = null;
  tela.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('.nodi-presa, .nodi-maniglia, .nodi-variante')) return;
    presa = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, mosso: false };
    tela.setPointerCapture(e.pointerId);
  });
  tela.addEventListener('pointermove', (e) => {
    if (!presa) return;
    const ppm = pxPerMm();
    if (Math.hypot(e.clientX - presa.x, e.clientY - presa.y) > 3) presa.mosso = true;
    if (!presa.mosso) return;
    pan.x = presa.px - (e.clientX - presa.x) / ppm;
    pan.y = presa.py + (e.clientY - presa.y) / ppm;
    rifai(true);
  });
  tela.addEventListener('pointerup', () => {
    if (presa && !presa.mosso) az.scegli(null);
    if (presa?.mosso) rifai();
    presa = null;
  });
  const osserva = new ResizeObserver(() => rifai());
  osserva.observe(tela);

  function rifai(veloce = false): void {
    if (!dati) return;
    inquadra(dati);
    disegnaVettore();
    if (!veloce) pianificaRaster();
  }

  function scenaDi(d: DatiFoglio, r: Riquadro): CompositionScene {
    return {
      id: 'nodi',
      title: 'nodi',
      subtitle: '',
      boundsMm: { x: r.x0, y: r.y0, width: r.x1 - r.x0, height: r.y1 - r.y0 },
      strokes: d.ris.strokes,
      metadata: { sheetTone: d.carta.tone },
    };
  }

  return {
    el,
    aggiorna(d) {
      dati = d;
      inquadra(d);
      disegnaVettore();
      pianificaRaster();
    },
    fantasma(r) {
      ghost = r;
      disegnaVettore();
    },
    lampeggia(percorsi) {
      lampo = { percorsi, fino: Date.now() + 900 };
      disegnaVettore();
      window.setTimeout(() => disegnaVettore(), 950);
    },
    zoomTutto() {
      zoom = 1;
      pan = { x: 0, y: 0 };
      rifai();
    },
    zoomPer(k) {
      zoom = Math.max(0.3, Math.min(40, zoom * k));
      rifai();
    },
    esportaSvg() {
      if (!dati) return '';
      const r = riquadro(dati.ris.tratti.flatMap((t) => t.punti), 5);
      const w = r.x1 - r.x0;
      const hh = r.y1 - r.y0;
      const paths = dati.ris.strokes.map((st) => `  <path d="${simplePenPathD(st, dati!.penna)}" fill="${st.inkColor || '#111214'}"/>`).join('\n');
      return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${hh.toFixed(2)}mm" viewBox="${r.x0.toFixed(3)} ${(-r.y1).toFixed(3)} ${w.toFixed(3)} ${hh.toFixed(3)}">\n  <rect x="${r.x0.toFixed(3)}" y="${(-r.y1).toFixed(3)}" width="${w.toFixed(3)}" height="${hh.toFixed(3)}" fill="#ffffff"/>\n${paths}\n</svg>\n`;
    },
    async esportaPng() {
      if (!dati) return null;
      const r = riquadro(dati.ris.tratti.flatMap((t) => t.punti), 5);
      const pxmm = 14;
      const w = Math.round((r.x1 - r.x0) * pxmm);
      const hh = Math.round((r.y1 - r.y0) * pxmm);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = hh;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      const scena = scenaDi(dati, r);
      const paperConfig = { kind: dati.carta.kind, sheetTone: dati.carta.tone };
      const ev = evaluateScene(scena, undefined, undefined, { paperConfig, monochromeBlack: true, rasterPxPerMm: pxmm });
      renderSceneToCanvas(ctx, scena, ev, { widthPx: w, heightPx: hh, dpr: 1, sheetTone: dati.carta.tone, paperConfig, paddingMm: 0 });
      return new Promise((ok) => c.toBlob((b) => ok(b), 'image/png'));
    },
  };
}
