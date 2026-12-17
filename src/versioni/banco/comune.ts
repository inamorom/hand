/**
 * Pezzi comuni ai cinque banchi: la valutazione (ricordata), il "bersaglio"
 * che si accende sul disegno quando passi sopra un comando, l'anteprima
 * fantasma, e il disegno vettoriale (inchiostro semplice, aperture, giunti).
 */

import { grammatica as G } from '../../core';
import '../../core/spineRules';
import '../../core/spineChains';
import { s } from '../../prove/kit';
import { coloreDi } from '../../prove/modello';
import { simplePenPathD } from '../../prove/penna';
import type { Stato } from './stato';

type Libreria = G.Libreria;

// ---------------------------------------------------------------------------
// Valutare, ricordando gli ultimi risultati per ogni libreria
// ---------------------------------------------------------------------------

const VUOTO = (testo: string, dove: string): G.Risultato => ({
  strokes: [],
  tratti: [],
  aperture: [],
  giunti: [],
  ingombri: [],
  valori: [],
  copie: [],
  problemi: [{ dove, testo }],
});

const memo = new WeakMap<Libreria, Map<string, G.Risultato>>();

export function valuta(lib: Libreria, radice: string, seme: string): G.Risultato {
  let m = memo.get(lib);
  if (!m) memo.set(lib, (m = new Map()));
  const chiave = `${radice}|${seme}`;
  const fatto = m.get(chiave);
  if (fatto) return fatto;
  let ris: G.Risultato;
  try {
    ris = lib[radice] ? G.valuta(lib, radice, { seme, spiega: true }) : VUOTO('Questa cosa non c\'è.', radice);
  } catch (e) {
    ris = VUOTO(`Non riesco a disegnarlo: ${(e as Error).message}`, radice);
  }
  // Limite noto del motore (parere architettura): i grafici della catena non passano dalla grammatica. Lo diciamo.
  const def = lib[radice];
  if (def?.tipo === 'linea' && 'famiglia' in def.forma && def.forma.famiglia === 'derivative-graph-chain' && def.forma.parametri && 'links' in def.forma.parametri) {
    ris = { ...ris, problemi: [...ris.problemi, { dove: radice, testo: 'I grafici della catena (links) non passano ancora dalla grammatica: si vede la catena del preset.' }] };
  }
  if (m.size > 60) m.clear();
  m.set(chiave, ris);
  return ris;
}

// ---------------------------------------------------------------------------
// Il bersaglio: che cosa si accende sul disegno
// ---------------------------------------------------------------------------

export type Bersaglio =
  | { t: 'linea'; id: string }
  | { t: 'gruppo'; id: string; etichetta: string; numeri?: number[] }
  | { t: 'regola'; oggetto: string; nome: string }
  | { t: 'parte'; oggetto: string; parte: string }
  | { t: 'oggetto'; id: string }
  | { t: 'maniglia'; chiave: string };

type Ascolta = (b: Bersaglio | null) => void;
const ascoltaBersaglio = new Set<Ascolta>();
let bersaglioOra: Bersaglio | null = null;

export function accendi(b: Bersaglio | null): void {
  if (JSON.stringify(b) === JSON.stringify(bersaglioOra)) return;
  bersaglioOra = b;
  ascoltaBersaglio.forEach((f) => f(b));
}
export const bersaglio = (): Bersaglio | null => bersaglioOra;
export function suBersaglio(f: Ascolta): () => void {
  ascoltaBersaglio.add(f);
  return () => ascoltaBersaglio.delete(f);
}

/** Collega un elemento della pagina a un bersaglio: passandoci sopra, la sua parte si accende sul disegno. */
export function punta<E extends Element>(el: E, b: Bersaglio | (() => Bersaglio | null)): E {
  const prendi = () => (typeof b === 'function' ? b() : b);
  el.addEventListener('pointerenter', () => accendi(prendi()));
  el.addEventListener('pointerleave', () => accendi(null));
  return el;
}

// ---------------------------------------------------------------------------
// L'anteprima fantasma: una libreria "come sarebbe"
// ---------------------------------------------------------------------------

type AscoltaFantasma = (lib: Libreria | null) => void;
const ascoltaFantasma = new Set<AscoltaFantasma>();
export function fantasma(lib: Libreria | null): void {
  ascoltaFantasma.forEach((f) => f(lib));
}
export function suFantasma(f: AscoltaFantasma): () => void {
  ascoltaFantasma.add(f);
  return () => ascoltaFantasma.delete(f);
}
/** Passando sopra, il disegno mostra come sarebbe con questa modifica; uscendo, sparisce. */
export function fantasmaSu<E extends Element>(el: E, come: () => Libreria | null): E {
  el.addEventListener('pointerenter', () => fantasma(come()));
  el.addEventListener('pointerleave', () => fantasma(null));
  el.addEventListener('click', () => fantasma(null));
  return el;
}

// ---------------------------------------------------------------------------
// Che cosa del risultato corrisponde a un bersaglio
// ---------------------------------------------------------------------------

const idDiNome = (lib: Libreria, nome: string, tipo: 'linea' | 'oggetto'): string | undefined =>
  Object.keys(lib).find((k) => lib[k].tipo === tipo && lib[k].nome === nome);

const dentro = (p: string, radici: string[]) => radici.some((r) => p === r || p.startsWith(`${r}/`));

export function trattiDi(lib: Libreria, ris: G.Risultato, b: Bersaglio): G.Tratto[] {
  if (b.t === 'linea') {
    const nome = lib[b.id]?.nome;
    return ris.tratti.filter((t) => t.linea === nome);
  }
  if (b.t === 'oggetto') {
    const radici = ris.copie.filter((c) => c.id === b.id).map((c) => c.percorso);
    return ris.tratti.filter((t) => dentro(t.percorso, radici));
  }
  if (b.t === 'regola') {
    const nome = lib[b.oggetto]?.nome;
    const radici = ris.giunti.filter((g) => g.regola === b.nome && g.oggetto === nome).map((g) => g.percorso);
    return ris.tratti.filter((t) => dentro(t.percorso, radici));
  }
  if (b.t === 'parte') {
    const radici = ris.copie.filter((c) => c.id === b.oggetto).map((c) => `${c.percorso}/${b.parte}`);
    return ris.tratti.filter((t) => dentro(t.percorso, radici));
  }
  return [];
}

export function apertureDi(lib: Libreria, ris: G.Risultato, b: Bersaglio): G.AperturaPosata[] {
  if (b.t === 'gruppo') {
    const nome = lib[b.id]?.nome;
    return ris.aperture.filter((a) => a.etichetta === b.etichetta && a.tratto?.linea === nome && (!b.numeri || b.numeri.includes(a.numero)));
  }
  return [];
}

export function giuntiDi(lib: Libreria, ris: G.Risultato, b: Bersaglio): G.GiuntoPosato[] {
  if (b.t !== 'regola') return [];
  const nome = lib[b.oggetto]?.nome;
  return ris.giunti.filter((g) => g.regola === b.nome && g.oggetto === nome);
}

export function coloreBersaglio(lib: Libreria, b: Bersaglio): string {
  if (b.t === 'linea') return '#f08c00';
  if (b.t === 'gruppo') return coloreDi('gruppo');
  if (b.t === 'regola') return coloreDi('regola');
  if (b.t === 'parte') return coloreDi(lib[b.oggetto]?.tipo === 'linea' ? 'linea' : 'oggetto');
  if (b.t === 'oggetto') return coloreDi('oggetto');
  return '#f08c00';
}

// ---------------------------------------------------------------------------
// Disegno vettoriale
// ---------------------------------------------------------------------------

export const dPolilinea = (p: G.Punto[]): string => p.map((q, i) => `${i === 0 ? 'M' : 'L'}${q.x.toFixed(2)} ${(-q.y).toFixed(2)}`).join('');

/** L'inchiostro semplice (contorno di prova, veloce): serve mentre si costruisce e si trascina. */
export function inchiostro(st: Stato, ris: G.Risultato, px: number, sbiadito?: (t: G.Tratto) => boolean): SVGElement[] {
  const fuori: SVGElement[] = [];
  for (const t of ris.tratti) {
    if (t.costruzione) {
      if (st.mostraCostruzione) fuori.push(s('path', { d: dPolilinea(t.punti), class: 'banco-costruzione', 'stroke-width': 1.1 * px, 'stroke-dasharray': `${4 * px} ${3 * px}` }));
      continue;
    }
    if (t.stroke) fuori.push(s('path', { d: simplePenPathD(t.stroke, st.penna), class: `banco-ink${sbiadito?.(t) ? ' sbiadito' : ''}` }));
  }
  return fuori;
}

/** Le prese invisibili per toccare una linea sul disegno. */
export function prese(ris: G.Risultato, px: number, quando: (t: G.Tratto, ev: MouseEvent) => void, titolo: (t: G.Tratto) => string): SVGElement[] {
  return ris.tratti
    .filter((t) => !t.costruzione)
    .map((t) => {
      const p = s('path', { d: dPolilinea(t.punti), class: 'banco-presa', 'stroke-width': Math.max(2, 10 * px), 'data-linea': t.linea }, s('title', {}, titolo(t)));
      p.addEventListener('click', (ev) => {
        ev.stopPropagation();
        quando(t, ev as MouseEvent);
      });
      return p;
    });
}

/** I pallini numerati delle aperture, allargati ad anello dove sono tutti nello stesso punto (come nella pagina di prova). */
export function pallini(
  ris: G.Risultato,
  px: number,
  accesa: (a: G.AperturaPosata) => boolean,
  clic: ((a: G.AperturaPosata) => void) | null,
  tutte: boolean,
): SVGElement[] {
  const capo = (a: G.AperturaPosata) => a.etichetta === 'inizio' || a.etichetta === 'fine';
  const visibili = ris.aperture.filter((a) => accesa(a) || (tutte && !(capo(a) && a.usate > 0)));
  const mucchi: Array<{ x: number; y: number; chi: G.AperturaPosata[] }> = [];
  for (const a of visibili) {
    const m = mucchi.find((q) => Math.hypot(q.x - a.pos.x, q.y - a.pos.y) < 10 * px);
    if (m) m.chi.push(a);
    else mucchi.push({ x: a.pos.x, y: a.pos.y, chi: [a] });
  }
  const sposta = new Map<G.AperturaPosata, G.Punto>();
  for (const m of mucchi) {
    if (m.chi.length < 2) continue;
    const r = Math.max(13, (m.chi.length * 12) / (2 * Math.PI)) * px;
    for (const a of m.chi) sposta.set(a, { x: m.x + Math.cos(a.dir) * r, y: m.y + Math.sin(a.dir) * r });
  }
  return visibili.map((a) => {
    const dove = sposta.get(a) ?? a.pos;
    const acceso = accesa(a);
    const piccolo = capo(a) && !acceso;
    const r = (piccolo ? 3 : sposta.has(a) ? 5.4 : 6.2) * px;
    const g = s('g', { class: `banco-apertura${acceso ? ' accesa' : ''}${a.usate >= a.capienza ? ' piena' : ''}`, 'data-etichetta': a.etichetta, 'data-numero': a.numero },
      s('title', {}, `Apertura «${a.etichetta}» numero ${a.numero}${a.usate >= a.capienza ? ', occupata' : ', libera'}`));
    if (sposta.has(a)) g.append(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: dove.x, y2: -dove.y, class: 'banco-apertura-filo', 'stroke-width': 0.7 * px }));
    g.append(s('circle', { cx: dove.x, cy: -dove.y, r, 'stroke-width': 1.2 * px }));
    if (!piccolo) g.append(s('text', { x: dove.x, y: -dove.y + 3 * px, 'font-size': 8.4 * px, 'text-anchor': 'middle' }, String(a.numero)));
    if (clic) {
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        clic(a);
      });
    } else g.style.pointerEvents = 'none';
    return g;
  });
}

/** I rombi dei giunti: dove comincia la cosa attaccata. */
export function rombi(ris: G.Risultato, px: number, acceso: (g: G.GiuntoPosato) => boolean, clic: (g: G.GiuntoPosato) => void): SVGElement[] {
  return ris.giunti.map((g) => {
    let pos = g.pos;
    const t = ris.tratti.find((x) => x.percorso === g.percorso || x.percorso.startsWith(`${g.percorso}/`));
    if (g.stacco && t && t.punti.length > 1) {
      const a = t.punti[0];
      const b = t.punti[t.punti.length - 1];
      pos = Math.hypot(a.x - g.pos.x, a.y - g.pos.y) <= Math.hypot(b.x - g.pos.x, b.y - g.pos.y) ? a : b;
    }
    const r = 3.4 * px;
    const el = s('path', {
      d: `M${pos.x - r} ${-pos.y}L${pos.x} ${-pos.y - r}L${pos.x + r} ${-pos.y}L${pos.x} ${-pos.y + r}Z`,
      class: `banco-giunto${g.stacco ? ' stacco' : ''}${acceso(g) ? ' acceso' : ''}`,
      'stroke-width': 1.1 * px,
      'data-regola': g.regola,
    }, s('title', {}, `Giunto della regola «${g.regola}»: ${g.stacco ? 'stacca la penna' : 'senza staccare'}, ${g.continuita}`));
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      clic(g);
    });
    return el;
  });
}

/** La parte accesa: un alone del suo colore sotto l'inchiostro. */
export function aloni(lib: Libreria, ris: G.Risultato, b: Bersaglio | null, px: number, forte = false): SVGElement[] {
  if (!b) return [];
  const colore = coloreBersaglio(lib, b);
  const fuori: SVGElement[] = trattiDi(lib, ris, b).map((t) =>
    s('path', { d: dPolilinea(t.punti), class: 'banco-alone', stroke: colore, 'stroke-width': (forte ? 10 : 7) * px, opacity: forte ? 0.4 : 0.28 }));
  for (const a of apertureDi(lib, ris, b)) fuori.push(s('circle', { cx: a.pos.x, cy: -a.pos.y, r: 8 * px, fill: colore, opacity: 0.35 }));
  for (const g of giuntiDi(lib, ris, b)) fuori.push(s('circle', { cx: g.pos.x, cy: -g.pos.y, r: 6.5 * px, fill: colore, opacity: 0.45 }));
  return fuori;
}

/** I tratti di un risultato come fantasma tratteggiato. */
export function fantasmaDi(ris: G.Risultato, px: number): SVGElement[] {
  return ris.tratti.filter((t) => !t.costruzione).map((t) => s('path', { d: dPolilinea(t.punti), class: 'banco-fantasma', 'stroke-width': 1.5 * px, 'stroke-dasharray': `${3 * px} ${2.2 * px}` }));
}

export interface Inquadro {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function inquadroDi(ris: G.Risultato, conCostruzione = false, margine = 4): Inquadro {
  const pts = ris.tratti.filter((t) => conCostruzione || !t.costruzione).flatMap((t) => t.punti);
  for (const a of ris.aperture) pts.push(a.pos);
  if (pts.length === 0) return { x: -10, y: -10, width: 20, height: 20 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
  }
  return { x: x0 - margine, y: y0 - margine, width: Math.max(4, x1 - x0) + 2 * margine, height: Math.max(4, y1 - y0) + 2 * margine };
}

/** Miniatura SVG di un risultato (per le schede, le scelte, la striscia). */
export function miniatura(ris: G.Risultato, w: number, h: number, opz: { aperture?: boolean; spina?: boolean; margine?: number; spessore?: number } = {}): SVGSVGElement {
  const svg = s('svg', { width: w, height: h, class: 'banco-mini', 'aria-hidden': 'true' });
  const b = inquadroDi(ris, !!opz.spina, opz.margine ?? 1.5);
  if (ris.tratti.length === 0) return svg;
  const k = Math.min(w / b.width, h / b.height);
  const vw = w / k;
  const vh = h / k;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  svg.setAttribute('viewBox', `${cx - vw / 2} ${-cy - vh / 2} ${vw} ${vh}`);
  const px = 1 / k;
  for (const t of ris.tratti) {
    if (t.costruzione && !opz.spina) continue;
    svg.append(s('path', { d: dPolilinea(t.punti), fill: 'none', stroke: t.costruzione ? '#b8bec8' : '#111214', 'stroke-width': (opz.spessore ?? 1.1) * px, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }
  if (opz.aperture) {
    for (const a of ris.aperture) {
      if ((a.etichetta === 'inizio' || a.etichetta === 'fine') && a.usate > 0) continue;
      svg.append(s('circle', { cx: a.pos.x, cy: -a.pos.y, r: 1.9 * px, fill: '#fff', stroke: coloreDi('gruppo'), 'stroke-width': 0.9 * px }));
    }
  }
  return svg;
}

export const idLinea = (lib: Libreria, nome: string): string | undefined => idDiNome(lib, nome, 'linea');
export const idOggetto = (lib: Libreria, nome: string): string | undefined => idDiNome(lib, nome, 'oggetto');
