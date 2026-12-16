/** La forma di una linea e i passaggi che la cambiano, su linee spezzate fitte. */

import { fitHobbySpline, type CubicBezier } from '../../core';
import type { Punto, PuntoForma } from './tipi';

const PASSO_MM = 0.4;

function campiona(spina: CubicBezier[], fuori: Punto[]): void {
  for (const c of spina) {
    const corda = Math.hypot(c.p3.x - c.p0.x, c.p3.y - c.p0.y);
    const n = Math.max(4, Math.ceil((corda * 1.6) / PASSO_MM));
    for (let i = fuori.length === 0 ? 0 : 1; i <= n; i++) {
      const t = i / n;
      const a = (1 - t) ** 3;
      const b = 3 * (1 - t) ** 2 * t;
      const d = 3 * (1 - t) * t * t;
      const e = t ** 3;
      fuori.push({
        x: a * c.p0.x + b * c.p1.x + d * c.p2.x + e * c.p3.x,
        y: a * c.p0.y + b * c.p1.y + d * c.p2.y + e * c.p3.y,
      });
    }
  }
}

/**
 * Dai punti di forma alla linea: liscia tra un punto e l'altro (spline di
 * Hobby, la stessa di `pieces.ts`), spezzata dove un punto è "a spigolo".
 * La linea viene portata a partire dall'origine.
 */
export function formaDaPunti(punti: PuntoForma[]): Punto[] {
  const fuori: Punto[] = [];
  let tratto: Punto[] = [];
  for (let i = 0; i < punti.length; i++) {
    tratto.push({ x: punti[i].x, y: punti[i].y });
    const chiude = i === punti.length - 1 || (punti[i].spigolo && i > 0);
    if (chiude && tratto.length >= 2) {
      campiona(fitHobbySpline(tratto), fuori);
      tratto = [{ x: punti[i].x, y: punti[i].y }];
    }
  }
  if (fuori.length === 0) return [{ x: 0, y: 0 }];
  const o = fuori[0];
  return fuori.map((p) => ({ x: p.x - o.x, y: p.y - o.y }));
}

export function lunghezze(p: Punto[]): number[] {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  return s;
}

/**
 * Allunga: scala lungo l'asse del disegno (x), i lati restano. Una linea
 * allungata resta fitta: se i punti si allontanano se ne aggiungono, così i
 * passaggi dopo (piega, tremolio) e la direzione ai capi lavorano sul fino.
 */
export function allunga(p: Punto[], di: number): Punto[] {
  return infittisci(p.map((q) => ({ x: q.x * di, y: q.y })));
}

/** Aggiunge punti sui tratti più lunghi del passo. I punti che c'erano restano. */
export function infittisci(p: Punto[]): Punto[] {
  const fuori: Punto[] = p.length > 0 ? [p[0]] : [];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const b = p[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / PASSO_MM);
    for (let k = 1; k < n; k++) fuori.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    fuori.push(b);
  }
  return fuori;
}

/** Di lato: scala di traverso (y). Negativo = specchiato. */
export function diLato(p: Punto[], di: number): Punto[] {
  return p.map((q) => ({ x: q.x, y: q.y * di }));
}

/**
 * Piega: la linea gira poco alla volta, in tutto `gradi` dalla partenza alla
 * fine. Con il grafico `lungo` si dice dove gira di più (stretto) e dove di
 * meno (largo); sotto lo zero gira dall'altra parte. È il grafico "lungo la
 * linea" di ogni altro valore. `gradi` è la somma di tutto quello che gira.
 */
export function piega(p: Punto[], gradi: number, lungo?: Array<[number, number]>): Punto[] {
  if (p.length < 2 || gradi === 0) return p;
  const s = lunghezze(p);
  const L = s[s.length - 1] || 1;
  const tot = (gradi * Math.PI) / 180;
  // Quanto ha girato la linea arrivata a ogni punto, e quanto gira in tutto.
  const girato = [0];
  let somma = 0;
  for (let i = 1; i < p.length; i++) {
    const u = (s[i] + s[i - 1]) / 2 / L;
    const peso = lungo && lungo.length > 0 ? leggi(lungo, u) : 1;
    girato.push(girato[i - 1] + peso * (s[i] - s[i - 1]));
    somma += Math.abs(peso) * (s[i] - s[i - 1]);
  }
  if (somma === 0) return p;
  const fuori: Punto[] = [{ x: p[0].x, y: p[0].y }];
  for (let i = 1; i < p.length; i++) {
    const dx = p[i].x - p[i - 1].x;
    const dy = p[i].y - p[i - 1].y;
    const a = (tot * (girato[i] + girato[i - 1])) / 2 / somma;
    const c = Math.cos(a);
    const z = Math.sin(a);
    const prima = fuori[i - 1];
    fuori.push({ x: prima.x + dx * c - dy * z, y: prima.y + dx * z + dy * c });
  }
  return fuori;
}

function leggi(g: Array<[number, number]>, t: number): number {
  if (t <= g[0][0]) return g[0][1];
  for (let i = 1; i < g.length; i++) {
    if (t <= g[i][0]) {
      const f = (t - g[i - 1][0]) / Math.max(1e-9, g[i][0] - g[i - 1][0]);
      return g[i - 1][1] + (g[i][1] - g[i - 1][1]) * f;
    }
  }
  return g[g.length - 1][1];
}

/**
 * Tremolio: sposta la linea di lato con un'onda irregolare e morbida. Alla
 * partenza vale zero, così il capo attaccato non si muove.
 */
export function tremolio(p: Punto[], mm: number, passoMm: number, caso: (i: number) => number): Punto[] {
  if (p.length < 3 || mm === 0) return p;
  const s = lunghezze(p);
  const morbido = (t: number) => t * t * (3 - 2 * t);
  const rumore = (x: number) => {
    const i = Math.floor(x);
    const f = morbido(x - i);
    return (caso(i) * 2 - 1) * (1 - f) + (caso(i + 1) * 2 - 1) * f;
  };
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const lung = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / lung;
    const ny = (b.x - a.x) / lung;
    const entra = morbido(Math.min(1, s[i] / (passoMm * 1.5)));
    const d = mm * entra * (rumore(s[i] / passoMm) + 0.5 * rumore((s[i] / passoMm) * 2.3 + 17));
    return { x: q.x + nx * d, y: q.y + ny * d };
  });
}

/** Direzione della linea in un punto (radianti), guardando un po' avanti e un po' indietro. */
export function direzioneIn(p: Punto[], s: number[], dove: number, finestraMm = 0.8): number {
  const L = s[s.length - 1];
  const a = puntoIn(p, s, Math.max(0, dove - finestraMm));
  const b = puntoIn(p, s, Math.min(L, dove + finestraMm));
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function puntoIn(p: Punto[], s: number[], dove: number): Punto {
  if (p.length === 1 || dove <= 0) return p[0];
  for (let i = 1; i < p.length; i++) {
    if (dove <= s[i]) {
      const f = (dove - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1]);
      return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * f, y: p[i - 1].y + (p[i].y - p[i - 1].y) * f };
    }
  }
  return p[p.length - 1];
}

export function ruotaETrasla(p: Punto[], angolo: number, dx: number, dy: number): Punto[] {
  const c = Math.cos(angolo);
  const z = Math.sin(angolo);
  return p.map((q) => ({ x: dx + q.x * c - q.y * z, y: dy + q.x * z + q.y * c }));
}
