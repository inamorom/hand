/**
 * The shape of a line and the built-in steps that change it.
 *
 * Inside the evaluator a line is a dense polyline (about 0.4 mm): bending a
 * line "a little at a time" is exact there. Corners are carried as a flag on
 * the point, so the final cubic Bézier spine (`spinaDa`) is smooth between
 * corners and sharp exactly where the drawing says so.
 */

import { fitCubicChainToSamples, generateCurve } from '../curveGenerators';
import {
  buildSpineArcLut,
  cloneSpineKeepingLengths,
  evalCubic,
  evalCubicDeriv1,
  fitHobbySpline,
  hobbyVelocity,
  hypot2,
  spinePointAtArcLength,
  type SpineArcLut,
} from '../geometry';
import type { CubicBezier } from '../types';
import type { Grafico, Punto, PuntoForma } from './tipi';
// The chain drawn with graphs of θ, κ, κ′, κ″ (INTENTO #80) joins the curve registry when its module is loaded:
// the grammar loads it, so the family is there for a flower as it is in the Spine Lab.
import '../spineChains';
import { lettoreDiGrafico } from './valore';

export interface PuntoLinea extends Punto {
  /** A sharp corner: the spine is split here. */
  spigolo?: boolean;
}

export const FITTEZZA_MM = 0.4;

const ang = (dx: number, dy: number): number => Math.atan2(dy, dx);

/** Samples a spine into the polyline; a visible break of direction between two segments becomes a corner. */
export function campionaSpina(spina: CubicBezier[], fuori: PuntoLinea[] = []): PuntoLinea[] {
  spina.forEach((c, j) => {
    const corda = hypot2(c.p3.x - c.p0.x, c.p3.y - c.p0.y);
    const braccia = hypot2(c.p1.x - c.p0.x, c.p1.y - c.p0.y) + hypot2(c.p3.x - c.p2.x, c.p3.y - c.p2.y);
    const n = Math.max(4, Math.ceil((Math.max(corda, braccia) * 1.6) / FITTEZZA_MM));
    if (j > 0 && fuori.length > 0) {
      const prima = spina[j - 1];
      const a = ang(prima.p3.x - prima.p2.x, prima.p3.y - prima.p2.y);
      const b = ang(c.p1.x - c.p0.x, c.p1.y - c.p0.y);
      const salto = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
      if (salto > 0.035) fuori[fuori.length - 1].spigolo = true;
    }
    for (let i = fuori.length === 0 ? 0 : 1; i <= n; i++) {
      const q = evalCubic(c, i / n);
      fuori.push({ x: q.x, y: q.y });
    }
  });
  return fuori;
}

/**
 * Rebuilds the two spans around knot `k` so that the line passes there in the
 * direction `dir`: tangent continuous, curvature free ("liscio").
 */
function conDirezione(segs: CubicBezier[], k: number, dir: number): void {
  const rifai = (s: CubicBezier, dir0: number, dir1: number): void => {
    const dx = s.p3.x - s.p0.x;
    const dy = s.p3.y - s.p0.y;
    const corda = hypot2(dx, dy);
    const a = ang(dx, dy);
    const th = Math.atan2(Math.sin(dir0 - a), Math.cos(dir0 - a));
    const ph = Math.atan2(Math.sin(a - dir1), Math.cos(a - dir1));
    const alfa = hobbyVelocity(th, ph) * corda;
    const beta = hobbyVelocity(ph, th) * corda;
    s.p1 = { x: s.p0.x + Math.cos(dir0) * alfa, y: s.p0.y + Math.sin(dir0) * alfa };
    s.p2 = { x: s.p3.x - Math.cos(dir1) * beta, y: s.p3.y - Math.sin(dir1) * beta };
  };
  const prima = segs[k - 1];
  const dopo = segs[k];
  rifai(prima, ang(prima.p1.x - prima.p0.x, prima.p1.y - prima.p0.y), dir);
  rifai(dopo, dir, ang(dopo.p3.x - dopo.p2.x, dopo.p3.y - dopo.p2.y));
}

/**
 * From hand-placed points to the line, moved so that it starts at the origin.
 * Per point: `spigolo` splits the line; `liscio-in-curvatura` (default) is
 * John Hobby's spline, whose curvature is continuous in Hobby's sense (nearly
 * exact); `liscio` keeps only the direction (the chord of its two neighbours).
 */
export function formaDaPunti(punti: PuntoForma[]): PuntoLinea[] {
  const fuori: PuntoLinea[] = [];
  let pezzo: PuntoForma[] = [];
  for (let i = 0; i < punti.length; i++) {
    pezzo.push(punti[i]);
    const chiude = i === punti.length - 1 || (punti[i].continuita === 'spigolo' && i > 0);
    if (!chiude || pezzo.length < 2) continue;
    const segs = fitHobbySpline(pezzo.map((q) => ({ x: q.x, y: q.y })));
    if (segs.length === pezzo.length - 1) {
      for (let k = 1; k < pezzo.length - 1; k++) {
        if (pezzo[k].continuita !== 'liscio') continue;
        conDirezione(segs, k, ang(pezzo[k + 1].x - pezzo[k - 1].x, pezzo[k + 1].y - pezzo[k - 1].y));
      }
    }
    if (fuori.length > 0) fuori[fuori.length - 1].spigolo = true;
    // Knots inside a run are smooth by construction: sample without corner detection.
    const tratto = campionaSpina(segs).map((q) => ({ x: q.x, y: q.y }));
    fuori.push(...(fuori.length > 0 ? tratto.slice(1) : tratto));
    pezzo = [punti[i]];
  }
  if (fuori.length === 0) return [{ x: 0, y: 0 }];
  const o = fuori[0];
  return fuori.map((q) => ({ ...q, x: q.x - o.x, y: q.y - o.y }));
}

/** A line born from a family of the open curve registry, starting at the origin along +x. */
export function formaDaFamiglia(
  famiglia: string,
  parametri: Record<string, unknown>,
  seme: string,
): { punti: PuntoLinea[]; avviso?: string } {
  const curva = generateCurve(famiglia, parametri, { normalizeOrigin: true, seed: seme });
  // A family that takes a formula keeps a good shape when the formula is wrong, and says why: pass the reason on.
  const errore = curva.metadata?.exprError;
  const avviso = typeof errore === 'string' && errore.length > 0 ? errore : undefined;
  const p = campionaSpina(curva.spine);
  if (p.length === 0) return { punti: [{ x: 0, y: 0 }], avviso };
  const o = p[0];
  return { punti: p.map((q) => ({ ...q, x: q.x - o.x, y: q.y - o.y })), avviso };
}

export function lunghezze(p: Punto[]): number[] {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + hypot2(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  return s;
}

export function lunghezza(p: Punto[]): number {
  let L = 0;
  for (let i = 1; i < p.length; i++) L += hypot2(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return L;
}

/** Adds points where two are further apart than the working step, so that stretching never coarsens a line. */
export function infittisci(p: PuntoLinea[]): PuntoLinea[] {
  const fuori: PuntoLinea[] = [];
  for (let i = 0; i < p.length; i++) {
    if (i > 0) {
      const a = p[i - 1];
      const d = hypot2(p[i].x - a.x, p[i].y - a.y);
      const n = Math.ceil(d / (FITTEZZA_MM * 1.25));
      for (let j = 1; j < n; j++) fuori.push({ x: a.x + ((p[i].x - a.x) * j) / n, y: a.y + ((p[i].y - a.y) * j) / n });
    }
    fuori.push(p[i]);
  }
  return fuori;
}

/** Allunga: scales along the drawing axis (x); the sides stay. */
export function allunga(p: PuntoLinea[], di: number): PuntoLinea[] {
  return infittisci(p.map((q) => ({ ...q, x: q.x * di })));
}

/** Di lato: scales across (y). Negative = mirrored. */
export function diLato(p: PuntoLinea[], di: number): PuntoLinea[] {
  return infittisci(p.map((q) => ({ ...q, y: q.y * di })));
}

/**
 * Direction of the line exactly at its start (or at its end): the directions
 * of the first two chords, carried back to the very first point.
 */
export function direzioneAlCapo(p: Punto[], allaFine = false): number {
  const n = p.length;
  if (n < 2) return 0;
  const q = allaFine ? [p[n - 1], p[n - 2], p[Math.max(0, n - 3)]] : [p[0], p[1], p[Math.min(n - 1, 2)]];
  const segno = allaFine ? -1 : 1;
  const a = Math.atan2((q[1].y - q[0].y) * segno, (q[1].x - q[0].x) * segno);
  if (n < 3) return a;
  const b = Math.atan2((q[2].y - q[1].y) * segno, (q[2].x - q[1].x) * segno);
  const d1 = hypot2(q[1].x - q[0].x, q[1].y - q[0].y);
  const d2 = hypot2(q[2].x - q[1].x, q[2].y - q[1].y);
  if (d1 < 1e-9 || d2 < 1e-9) return a;
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  // Chord angles sit at the middle of each chord: step back half a chord.
  return a - (delta * d1) / (d1 + d2);
}

/** Adds a point at arc length `dove` (if none is there) and returns its index. */
function inserisci(p: PuntoLinea[], dove: number): number {
  const s = lunghezze(p);
  for (let i = 1; i < p.length; i++) {
    if (dove > s[i] + 1e-9) continue;
    if (Math.abs(dove - s[i]) < 1e-6) return i;
    if (Math.abs(dove - s[i - 1]) < 1e-6) return i - 1;
    const f = (dove - s[i - 1]) / Math.max(1e-12, s[i] - s[i - 1]);
    p.splice(i, 0, { x: p[i - 1].x + (p[i].x - p[i - 1].x) * f, y: p[i - 1].y + (p[i].y - p[i - 1].y) * f });
    return i;
  }
  return p.length - 1;
}

/**
 * Piega: the line turns a little at a time, `gradi` in all from start to end.
 * The graph `lungo` (in fractions of the length) says where it turns more
 * (tight) and where less (wide); below zero it turns the other way. `spigoli`
 * are sharp turns at a point of the line: each knot is (where, degrees), on
 * top of the gradual turn. Lengths do not change and the start does not move.
 */
export function piega(p0: PuntoLinea[], gradi: number, lungo?: Grafico, spigoli?: Grafico): PuntoLinea[] {
  const secchi = (spigoli ?? []).filter((k) => k.v !== 0 && k.u > 0 && k.u < 1);
  if (p0.length < 2 || (gradi === 0 && secchi.length === 0)) return p0;
  // The points are copied only when a corner is about to be written on them.
  const p = secchi.length > 0 ? infittisci(p0).map((q) => ({ ...q })) : infittisci(p0);
  const L0 = secchi.length > 0 ? lunghezza(p) || 1 : 1;
  const salti: Array<{ i: number; rad: number }> = [];
  for (const k of secchi) {
    const i = inserisci(p, k.u * L0);
    p[i].spigolo = true;
    salti.push({ i, rad: (k.v * Math.PI) / 180 });
  }
  const s = lunghezze(p);
  const L = s[s.length - 1] || 1;
  const tot = (gradi * Math.PI) / 180;
  // How much the line has turned when it reaches each point, and how much it turns in all.
  const girato = [0];
  let somma = 0;
  const piatto = !lungo || lungo.length === 0;
  const pesoIn = lettoreDiGrafico(lungo, 1);
  for (let i = 1; i < p.length; i++) {
    const u = (s[i] + s[i - 1]) / 2 / L;
    const peso = piatto ? 1 : pesoIn(u);
    girato.push(girato[i - 1] + peso * (s[i] - s[i - 1]));
    somma += Math.abs(peso) * (s[i] - s[i - 1]);
  }
  const fuori: PuntoLinea[] = [{ ...p[0] }];
  for (let i = 1; i < p.length; i++) {
    const dx = p[i].x - p[i - 1].x;
    const dy = p[i].y - p[i - 1].y;
    let a = somma === 0 ? 0 : (tot * (girato[i] + girato[i - 1])) / 2 / somma;
    for (const salto of salti) if (salto.i < i) a += salto.rad;
    const c = Math.cos(a);
    const z = Math.sin(a);
    const prima = fuori[i - 1];
    fuori.push({ ...p[i], x: prima.x + dx * c - dy * z, y: prima.y + dx * z + dy * c });
  }
  return fuori;
}

/**
 * Tremolio della forma: moves the line sideways with a soft irregular wave.
 * It is zero at the start, so the attached end does not move.
 */
export function tremolio(p: PuntoLinea[], mm: number, ondaMm: number, caso: (i: number) => number): PuntoLinea[] {
  if (p.length < 3 || mm === 0) return p;
  const s = lunghezze(p);
  const onda = Math.max(0.2, ondaMm);
  const morbido = (t: number) => t * t * (3 - 2 * t);
  // The same wave number is asked for by every point that sits on it: thrown once, kept.
  const tirati = new Map<number, number>();
  const tira = (i: number): number => {
    let v = tirati.get(i);
    if (v === undefined) {
      v = caso(i);
      tirati.set(i, v);
    }
    return v;
  };
  const rumore = (x: number) => {
    const i = Math.floor(x);
    const f = morbido(x - i);
    return (tira(i) * 2 - 1) * (1 - f) + (tira(i + 1) * 2 - 1) * f;
  };
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const lung = hypot2(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / lung;
    const ny = (b.x - a.x) / lung;
    const entra = morbido(Math.min(1, s[i] / (onda * 1.5)));
    const d = mm * entra * (rumore(s[i] / onda) + 0.5 * rumore((s[i] / onda) * 2.3 + 17));
    return { ...q, x: q.x + nx * d, y: q.y + ny * d };
  });
}

/** From 0 to 1 with no slope and no curvature at either end: what passes through it keeps direction and curvature there. */
const morbido5 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 + t * (6 * t - 15)));

/** A point of a line that moves in its circle: where it is along the line, by how much it moves, how far the line adapts on each side. */
export interface PuntoSpostato {
  /** Arc length of the point on the line as it is before moving. */
  s: number;
  dx: number;
  dy: number;
  /** Reach before and after the point, mm of line. */
  prima: number;
  dopo: number;
}

/**
 * Il cerchio: moves some points of a line, each by its own vector, and the line with them.
 * Each point carries the line around it, all of it at the point and less and less up to its
 * reach, where the line is as it was. The line passes through the moved point with the
 * direction and the curvature it had there, so nothing attached on either side sees a corner.
 * `s` are the arc lengths of `p` (see `lunghezze`).
 */
export function spostaIPunti(p: PuntoLinea[], s: number[], spostati: PuntoSpostato[]): PuntoLinea[] {
  if (spostati.length === 0) return p;
  return p.map((q, i) => {
    let dx = 0;
    let dy = 0;
    for (const c of spostati) {
      const lontano = s[i] - c.s;
      const portata = lontano < 0 ? c.prima : c.dopo;
      const peso = lontano === 0 ? 1 : portata > 0 ? morbido5(1 - Math.abs(lontano) / portata) : 0;
      dx += c.dx * peso;
      dy += c.dy * peso;
    }
    return dx === 0 && dy === 0 ? q : { ...q, x: q.x + dx, y: q.y + dy };
  });
}

/**
 * A line that continues from a moved point: it starts where the point is now (`spostata`, the
 * line placed on the moved point) and comes back, over `portata` mm, to where it would have
 * been (`naturale`, the same line placed where the point was). Past that it is the natural
 * line exactly, in place, direction and curvature. `dallaFine`: the line is attached by its end.
 */
export function tornaAlPosto(spostata: PuntoLinea[], naturale: PuntoLinea[], portata: number, dallaFine: boolean): PuntoLinea[] {
  if (spostata.length !== naturale.length || spostata.length < 2) return spostata;
  const s = lunghezze(spostata);
  const L = s[s.length - 1];
  const tratto = Math.min(portata, L);
  if (!(tratto > 0)) return spostata;
  return spostata.map((q, i) => {
    const peso = morbido5((dallaFine ? L - s[i] : s[i]) / tratto);
    if (peso === 0) return q;
    const n = naturale[i];
    return { ...q, x: q.x + (n.x - q.x) * peso, y: q.y + (n.y - q.y) * peso };
  });
}

export function puntoIn(p: Punto[], s: number[], dove: number): Punto {
  if (p.length === 1 || dove <= 0) return { x: p[0].x, y: p[0].y };
  for (let i = 1; i < p.length; i++) {
    if (dove <= s[i]) {
      const f = (dove - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1]);
      return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * f, y: p[i - 1].y + (p[i].y - p[i - 1].y) * f };
    }
  }
  const u = p[p.length - 1];
  return { x: u.x, y: u.y };
}

/** Direction of the line at a point (radians), looking a little ahead and a little behind. */
export function direzioneIn(p: Punto[], s: number[], dove: number, finestraMm = 0.8): number {
  const L = s[s.length - 1];
  const a = puntoIn(p, s, Math.max(0, dove - finestraMm));
  const b = puntoIn(p, s, Math.min(L, dove + finestraMm));
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** Signed curvature (1/mm, positive turns left) of the line at a point. */
export function curvaturaIn(p: Punto[], s: number[], dove: number, finestraMm = 0.8): number {
  const L = s[s.length - 1];
  if (L < 1e-6) return 0;
  const h = Math.min(finestraMm, L / 2);
  const centro = Math.max(h, Math.min(L - h, dove));
  const a = direzioneIn(p, s, centro - h / 2, h / 2);
  const b = direzioneIn(p, s, centro + h / 2, h / 2);
  return Math.atan2(Math.sin(b - a), Math.cos(b - a)) / h;
}

export function ruotaETrasla<T extends Punto>(p: T[], angolo: number, dx: number, dy: number): T[] {
  const c = Math.cos(angolo);
  const z = Math.sin(angolo);
  return p.map((q) => ({ ...q, x: dx + q.x * c - q.y * z, y: dy + q.x * z + q.y * c }));
}

/** Distance of the polyline from a spine, comparing points at the same fraction of the length. */
export function scartoDallaSpina(p: Punto[], spina: CubicBezier[]): number {
  if (spina.length === 0 || p.length === 0) return 0;
  const s = lunghezze(p);
  const L = s[s.length - 1] || 1;
  const lut = buildSpineArcLut(spina, PASSI_DELLA_MISURA);
  let peggio = 0;
  for (let i = 0; i < p.length; i++) {
    const q = spinePointAtArcLength(spina, lut, (s[i] / L) * lut.totalLen);
    peggio = Math.max(peggio, hypot2(q.x - p[i].x, q.y - p[i].y));
  }
  return peggio;
}

const TOLLERANZA_MM = 0.03;

/** Steps per segment with which the engine measures lengths along a spine. */
export const PASSI_DELLA_MISURA = 24;

function pezzoInSpina(pezzo: Punto[]): CubicBezier[] {
  if (pezzo.length < 2) return [];
  const L = lunghezza(pezzo);
  if (pezzo.length === 2 || L < 1e-6) return fitCubicChainToSamples([pezzo[0], pezzo[pezzo.length - 1]]);
  let giro = 0;
  // The direction of each chord, asked once: it is the "after" of one point and the "before" of the next.
  let a = pezzo.length > 2 ? ang(pezzo[1].x - pezzo[0].x, pezzo[1].y - pezzo[0].y) : 0;
  for (let i = 2; i < pezzo.length; i++) {
    const b = ang(pezzo[i].x - pezzo[i - 1].x, pezzo[i].y - pezzo[i - 1].y);
    giro += Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    a = b;
  }
  let quanti = Math.max(1, Math.ceil(giro / (Math.PI / 3)) + Math.ceil(L / 30));
  let meglio: CubicBezier[] = [];
  let scartoMeglio = Infinity;
  for (let prova = 0; prova < 5; prova++) {
    quanti = Math.min(quanti, pezzo.length - 1);
    const spina = fitCubicChainToSamples(pezzo, quanti);
    const scarto = scartoDallaSpina(pezzo, spina);
    if (scarto < scartoMeglio) {
      meglio = spina;
      scartoMeglio = scarto;
    }
    if (scarto <= TOLLERANZA_MM || quanti >= pezzo.length - 1) break;
    quanti = Math.ceil(quanti * 1.6) + 1;
  }
  return meglio;
}

/**
 * From the dense polyline to the cubic Bézier spine of the `Stroke`: one
 * smooth chain per run between two corners, as many segments as it takes to
 * stay within a few hundredths of a millimetre.
 */
function spinaNuova(p: PuntoLinea[]): CubicBezier[] {
  const spina: CubicBezier[] = [];
  let da = 0;
  for (let i = 1; i < p.length; i++) {
    if (!(p[i].spigolo || i === p.length - 1)) continue;
    const pezzo = pezzoInSpina(p.slice(da, i + 1));
    // The pieces must meet exactly at the corner.
    if (pezzo.length > 0) {
      pezzo[0].p0 = { x: p[da].x, y: p[da].y };
      pezzo[pezzo.length - 1].p3 = { x: p[i].x, y: p[i].y };
      spina.push(...pezzo);
    }
    da = i;
  }
  if (spina.length === 0 && p.length > 0) {
    const q = { x: p[0].x, y: p[0].y };
    spina.push({ p0: q, p1: { ...q }, p2: { ...q }, p3: { ...q } });
  }
  return spina;
}

// --- Spines already found ------------------------------------------------------
//
// Finding the spine of a line is the most expensive thing the engine does, and most of the
// time it is asked for a line it has just seen: while one thing is being pulled on the page,
// every other line of the drawing is where it was. So the spines found are kept, each with
// the very points it was found from; a line is recognised only when every one of its points
// is the same to the last bit, and then it gets a copy of the same spine. Nothing is ever
// approximated here: the drawing is the one that would be computed from scratch.

interface SpinaTrovata {
  /** x, y of every point, then the indices of the corners. */
  punti: Float64Array;
  spigoli: number[];
  spina: CubicBezier[];
}

/** How many coordinates the two generations of remembered spines may hold in all (a few megabytes). */
const NUMERI_RICORDATI = 400_000;
let recenti = new Map<number, SpinaTrovata[]>();
let vecchie = new Map<number, SpinaTrovata[]>();
let numeriRecenti = 0;

const UN_NUMERO = new Float64Array(1);
const I_SUOI_BIT = new Uint32Array(UN_NUMERO.buffer);

function chiaveDi(p: PuntoLinea[]): { impronta: number; punti: Float64Array; spigoli: number[] } {
  const punti = new Float64Array(p.length * 2);
  const spigoli: number[] = [];
  let h = 0x811c9dc5 ^ p.length;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    punti[2 * i] = q.x;
    punti[2 * i + 1] = q.y;
    UN_NUMERO[0] = q.x;
    h = Math.imul(h ^ I_SUOI_BIT[0], 0x01000193);
    h = Math.imul(h ^ I_SUOI_BIT[1], 0x01000193);
    UN_NUMERO[0] = q.y;
    h = Math.imul(h ^ I_SUOI_BIT[0], 0x01000193);
    h = Math.imul(h ^ I_SUOI_BIT[1], 0x01000193);
    if (q.spigolo) {
      spigoli.push(i);
      h = Math.imul(h ^ i, 0x01000193);
    }
  }
  return { impronta: h, punti, spigoli };
}

function laStessa(v: SpinaTrovata, punti: Float64Array, spigoli: number[]): boolean {
  if (v.punti.length !== punti.length || v.spigoli.length !== spigoli.length) return false;
  for (let i = 0; i < spigoli.length; i++) if (v.spigoli[i] !== spigoli[i]) return false;
  // Bit for bit: 0 and −0 are two different lines here.
  const a = new Uint32Array(v.punti.buffer);
  const b = new Uint32Array(punti.buffer);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function tieni(impronta: number, voce: SpinaTrovata): void {
  if (numeriRecenti + voce.punti.length > NUMERI_RICORDATI / 2) {
    vecchie = recenti;
    recenti = new Map();
    numeriRecenti = 0;
  }
  const stesse = recenti.get(impronta);
  if (stesse) stesse.push(voce);
  else recenti.set(impronta, [voce]);
  numeriRecenti += voce.punti.length;
}

/** Forgets the spines found so far (for tests and measures; the drawings do not depend on it). */
export function dimenticaLeSpine(): void {
  recenti = new Map();
  vecchie = new Map();
  numeriRecenti = 0;
}

/**
 * The spine of a dense polyline (see `spinaNuova`). A line seen before, the same to the last
 * bit, gets a copy of the spine found then; the copy is the caller's own to reshape.
 */
export function spinaDa(p: PuntoLinea[]): CubicBezier[] {
  const { impronta, punti, spigoli } = chiaveDi(p);
  let trovata = recenti.get(impronta)?.find((v) => laStessa(v, punti, spigoli));
  if (!trovata) {
    trovata = vecchie.get(impronta)?.find((v) => laStessa(v, punti, spigoli));
    // Still in use: it passes to the young ones, so it outlives the next change of generation.
    if (trovata) tieni(impronta, trovata);
  }
  if (trovata) {
    // The lengths of its segments are measured once on the kept spine, and every copy carries them.
    buildSpineArcLut(trovata.spina, PASSI_DELLA_MISURA);
    return cloneSpineKeepingLengths(trovata.spina);
  }
  const spina = spinaNuova(p);
  tieni(impronta, { punti, spigoli, spina: cloneSpineKeepingLengths(spina) });
  return spina;
}

/** Speed (|dP/dt|) of a spine at a fraction of its length: used by "liscio a pari velocità". */
export function velocitaIn(spina: CubicBezier[], u: number, lut0?: SpineArcLut): number {
  if (spina.length === 0) return 0;
  const lut = lut0 ?? buildSpineArcLut(spina, PASSI_DELLA_MISURA);
  const passi = lut.stepsPerSeg;
  const bersaglio = Math.max(0, Math.min(1, u)) * lut.totalLen;
  let i = 0;
  while (i < lut.cumS.length - 1 && lut.cumS[i + 1] < bersaglio) i++;
  const seg = Math.min(spina.length - 1, Math.floor(i / passi));
  const t = Math.min(1, (i - seg * passi) / passi);
  const d = evalCubicDeriv1(spina[seg], u >= 1 ? 1 : t);
  return hypot2(d.x, d.y);
}
