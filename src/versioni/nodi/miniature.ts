/**
 * Le miniature vive dei nodi: ogni nodo mostra il pezzo di disegno che fa.
 * Una linea la sua linea (con le aperture e il grafico dello spessore sotto),
 * un gruppo i pallini sulla sua linea, una regola quello che attacca dentro
 * il disegno del suo oggetto, un oggetto il suo fiorellino.
 *
 * Valutare costa: il risultato si tiene finché nessuna delle cose che servono
 * a quella miniatura è cambiata (la libreria non cambia mai sul posto).
 */

import { grammatica as G } from '../../core';
import { candidati } from '../../prove/modello';
import { simplePenPathD } from '../../prove/penna';
import { s } from '../../prove/kit';

type Libreria = G.Libreria;

const versioni = new WeakMap<object, number>();
let prossima = 1;
const versione = (o: object): number => {
  let v = versioni.get(o);
  if (!v) versioni.set(o, (v = prossima++));
  return v;
};

/** Le cose da cui dipende il disegno di `id`. */
function dipendenze(lib: Libreria, id: string, fuori = new Set<string>()): Set<string> {
  if (fuori.has(id) || !lib[id]) return fuori;
  fuori.add(id);
  const d = lib[id];
  if (d.tipo === 'oggetto') {
    for (const p of d.parti) dipendenze(lib, p.oggetto, fuori);
    for (const r of d.regole) for (const c of candidati(r.cosa)) if (c) dipendenze(lib, c, fuori);
  }
  return fuori;
}

const memo = new Map<string, { chiave: string; ris: G.Risultato }>();

/** Il disegno di una cosa da sola, col suo seme. */
export function disegnoDi(lib: Libreria, id: string, seme: string): G.Risultato {
  const chiave = [seme, ...[...dipendenze(lib, id)].sort().map((k) => `${k}#${versione(lib[k])}`)].join('|');
  const m = memo.get(id);
  if (m && m.chiave === chiave) return m.ris;
  let ris: G.Risultato;
  try {
    ris = G.valuta(lib, id, { seme });
  } catch {
    ris = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], problemi: [], valori: [], copie: [] };
  }
  memo.set(id, { chiave, ris });
  if (memo.size > 300) memo.delete(memo.keys().next().value as string);
  return ris;
}

export interface Riquadro {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function riquadro(punti: G.Punto[], margine = 0): Riquadro {
  if (punti.length === 0) return { x0: -5, y0: -5, x1: 5, y1: 5 };
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of punti) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x0: x0 - margine, y0: y0 - margine, x1: x1 + margine, y1: y1 + margine };
}

/** Un SVG che inquadra un riquadro in millimetri (y in su) dentro w × h pixel. */
function tela(w: number, h: number, r: Riquadro): { svg: SVGSVGElement; px: number } {
  const lw = Math.max(1, r.x1 - r.x0);
  const lh = Math.max(1, r.y1 - r.y0);
  const svg = s('svg', { width: w, height: h, viewBox: `${r.x0} ${-r.y1} ${lw} ${lh}`, preserveAspectRatio: 'xMidYMid meet', class: 'nodi-mini-svg' });
  const px = Math.max(lw / w, lh / h);
  return { svg, px };
}

const percorsoD = (punti: G.Punto[]): string => punti.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('');

/** Disegna i tratti: inchiostro vero (contorno della penna di prova) o filo sottile quando sono troppo piccoli. */
function inchiostro(svg: SVGSVGElement, ris: G.Risultato, px: number, colore: (t: G.Tratto) => string | null): void {
  const penna = { widthMm: Math.max(0.5, px * 1.6), taperInMm: 0.2, taperOutMm: 2, tipRatio: 0.3 };
  for (const t of ris.tratti) {
    const c = colore(t);
    if (!c) continue;
    if (t.costruzione) {
      svg.append(s('path', { d: percorsoD(t.punti), fill: 'none', stroke: '#b9bec7', 'stroke-width': px, 'stroke-dasharray': `${3 * px} ${2 * px}` }));
    } else if (t.stroke) {
      svg.append(s('path', { d: simplePenPathD(t.stroke, penna), fill: c }));
    }
  }
}

/** La miniatura di una linea o di un oggetto da soli. */
export function miniaturaCosa(lib: Libreria, id: string, seme: string, w: number, h: number): SVGSVGElement {
  const ris = disegnoDi(lib, id, seme);
  const tutti = ris.tratti.flatMap((t) => t.punti);
  const r = riquadro(tutti, 1.5);
  const { svg, px } = tela(w, h, r);
  inchiostro(svg, ris, px, () => '#111214');
  if (lib[id]?.tipo === 'linea') {
    // Le aperture della linea: pallini color gruppo.
    for (const a of ris.aperture) {
      svg.append(s('circle', { cx: a.pos.x, cy: -a.pos.y, r: 2.6 * px, fill: '#fff', stroke: '#0e8f83', 'stroke-width': 1.3 * px }));
    }
  }
  if (ris.problemi.length > 0) svg.classList.add('nodi-mini-problema');
  return svg;
}

/** La miniatura di un gruppo: la linea chiara e i pallini numerati del gruppo. */
export function miniaturaGruppo(lib: Libreria, id: string, etichetta: string, seme: string, w: number, h: number): SVGSVGElement {
  const ris = disegnoDi(lib, id, seme);
  const mie = ris.aperture.filter((a) => a.etichetta === etichetta);
  const tutti = [...ris.tratti.flatMap((t) => t.punti), ...mie.map((a) => ({ x: a.pos.x + Math.cos(a.dir) * 3, y: a.pos.y + Math.sin(a.dir) * 3 }))];
  const r = riquadro(tutti, 2);
  const { svg, px } = tela(w, h, r);
  inchiostro(svg, ris, px, () => '#c3c7ce');
  for (const a of mie) {
    const fx = a.pos.x + Math.cos(a.dir) * 3;
    const fy = a.pos.y + Math.sin(a.dir) * 3;
    svg.append(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: fx, y2: -fy, stroke: '#0e8f83', 'stroke-width': 1 * px }));
    svg.append(s('circle', { cx: a.pos.x, cy: -a.pos.y, r: 2.4 * px, fill: '#0e8f83' }));
  }
  return svg;
}

/**
 * La miniatura di quello che fa un pezzo della rete DENTRO il disegno del suo
 * oggetto: tutto chiaro, le copie di questo pezzo in nero.
 */
export function miniaturaDentro(ris: G.Risultato, percorsi: string[], w: number, h: number, colore = '#111214'): SVGSVGElement {
  const dentro = (p: string) => percorsi.some((c) => p === c || p.startsWith(`${c}/`));
  const miei = ris.tratti.filter((t) => dentro(t.percorso));
  const tutti = (miei.length > 0 ? miei : ris.tratti).flatMap((t) => t.punti);
  const r = riquadro(tutti, 2);
  const { svg, px } = tela(w, h, r);
  inchiostro(svg, ris, px, (t) => (dentro(t.percorso) ? colore : '#d4d7dc'));
  return svg;
}

/** Il grafico dello spessore lungo la linea, come una striscia sotto la miniatura. */
export function strisciaSpessore(lib: Libreria, id: string, w: number, h: number): SVGSVGElement | null {
  const d = lib[id];
  if (!d || d.tipo !== 'linea') return null;
  const g = d.lungo?.width?.grafico;
  const svg = s('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, class: 'nodi-mini-striscia' });
  const N = 48;
  const vals: number[] = [];
  for (let i = 0; i <= N; i++) vals.push(g ? G.leggiGrafico(g, i / N, 1) : 1);
  const max = Math.max(1.2, ...vals);
  // Una fascia nera la cui altezza è lo spessore: si legge come la linea "srotolata".
  let su = '';
  let giu = '';
  vals.forEach((v, i) => {
    const x = (i / N) * w;
    const mezzo = (Math.max(0, v) / max) * (h / 2 - 1) * 0.8;
    su += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${(h / 2 - mezzo).toFixed(1)}`;
    giu = `L${x.toFixed(1)} ${(h / 2 + mezzo).toFixed(1)}${giu}`;
  });
  svg.append(s('path', { d: `${su}${giu}Z`, fill: g ? '#5b616b' : '#d4d7dc' }));
  if (g) {
    for (const k of g) {
      const x = k.u * w;
      const segno = { step: 'M-2.5 -2.5h5v5h-5z', C0: 'M0 -3L3 0L0 3L-3 0Z', C1: 'M-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', C2: 'M-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0' }[k.continuity ?? 'C1'];
      svg.append(s('path', { d: segno, transform: `translate(${x.toFixed(1)} ${h / 2})`, fill: '#fff', stroke: '#111214', 'stroke-width': 1 }));
    }
  }
  return svg;
}

/** Solo una copia, inquadrata da sola: quello che questo nodo fa davvero qui. */
export function miniaturaCopia(ris: G.Risultato, percorso: string, w: number, h: number): SVGSVGElement {
  const dentro = (p: string) => p === percorso || p.startsWith(`${percorso}/`);
  const miei = ris.tratti.filter((t) => dentro(t.percorso));
  const r = riquadro(miei.flatMap((t) => t.punti), 1.5);
  const { svg, px } = tela(w, h, r);
  inchiostro(svg, { ...ris, tratti: miei }, px, () => '#111214');
  return svg;
}

/** Un gruppo dentro il suo contesto: la linea della prima copia, chiara, e i suoi pallini. */
export function miniaturaGruppoQui(ris: G.Risultato, percorso: string, etichetta: string, w: number, h: number): SVGSVGElement {
  const dentro = (p: string) => p === percorso || p.startsWith(`${percorso}/`);
  const miei = ris.tratti.filter((t) => dentro(t.percorso));
  const mie = ris.aperture.filter((a) => a.etichetta === etichetta && dentro(a.percorso));
  const fuori = (a: G.AperturaPosata) => ({ x: a.pos.x + Math.cos(a.dir) * 3, y: a.pos.y + Math.sin(a.dir) * 3 });
  const r = riquadro([...miei.flatMap((t) => t.punti), ...mie.map(fuori)], 1.5);
  const { svg, px } = tela(w, h, r);
  inchiostro(svg, { ...ris, tratti: miei }, px, () => '#b3b8c0');
  for (const a of mie) {
    const f = fuori(a);
    svg.append(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: f.x, y2: -f.y, stroke: '#0e8f83', 'stroke-width': 1.1 * px }));
    svg.append(s('circle', { cx: f.x, cy: -f.y, r: 2.3 * px, fill: a.usate > 0 ? '#0e8f83' : '#fff', stroke: '#0e8f83', 'stroke-width': 1 * px }));
  }
  return svg;
}
