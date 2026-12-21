/** Il disegno sul foglio: linee, maniglie, punti dove puo' crescere qualcosa. */

import type { Punto } from '../core/grammatica';
import { PAPER_SHEET_TONES } from '../pen/pigment';
import type { TrattoDelSegno } from './calcolo';
import { contorno, larghezzaPenna } from './inchiostro';
import type { Mossa } from './modello';
import { F, S, doc, mossa, ui } from './ui';
import { X, Y, strada, type Vista } from './vista';

export const BLU = '#2A3BE0';

const f1 = (x: number): string => (Math.round(x * 10) / 10).toString();

export function corpo(t: TrattoDelSegno, v: Vista, almeno = 1.3): string {
  const mm = larghezzaPenna(doc().inchiostro, t.stroke?.penId);
  return strada(contorno(t, Math.max(mm, almeno / v.k)), v, true);
}

/** Il punto della mossa che sta sotto la maniglia: la fine per le curve, il piu' lontano per il resto. */
export function presa(m: Mossa): Punto | null {
  const s = S();
  const capi = s.capi.get(m.id);
  if (!capi) return null;
  if (m.tipo === 'curva' && m.volte === 1) return capi.fine;
  const suoi = s.tratti.filter((t) => t.mossa === m.id && !t.ramo).flatMap((t) => t.punti);
  let meglio: Punto | null = null;
  let d = -1;
  for (const p of suoi) {
    const e = Math.hypot(p.x - capi.inizio.x, p.y - capi.inizio.y);
    if (e > d) {
      d = e;
      meglio = p;
    }
  }
  return m.tipo === 'salto' ? capi.inizio : meglio;
}

export interface Posto {
  x: number;
  y: number;
  /** Il punto della linea di cui parla. */
  da: { x: number; y: number };
  fa: { tipo: 'punta' } | { tipo: 'lungo'; id: string };
  pieno: boolean;
}

/** I posti dove si puo' far crescere qualcosa: la punta, e la meta' di ogni linea. Stanno dove c'e' bianco. */
export function posti(v: Vista, w: number, h: number): Posto[] {
  const s = S();
  const fuori: Posto[] = [];
  const nero = s.tratti.flatMap((t) => t.punti.filter((_, i) => i % 3 === 0)).map((p) => ({ x: X(v, p.x), y: Y(v, p.y) }));
  /** Il primo posto libero attorno a un punto, cominciando dalle direzioni preferite. */
  const metti = (da: { x: number; y: number }, versi: number[], fa: Posto['fa'], pieno: boolean): void => {
    let meglio = { x: da.x, y: da.y, c: Infinity };
    for (const d of [26, 40, 56, 74, 94]) {
      for (const [i, a] of versi.entries()) {
        const x = da.x + Math.cos(a) * d;
        const y = da.y - Math.sin(a) * d;
        if (x < 16 || y < 58 || x > w - 16 || y > h - 30) continue;
        const c = nero.filter((q) => Math.hypot(q.x - x, q.y - y) < 16).length * 6 + fuori.filter((q) => Math.hypot(q.x - x, q.y - y) < 32).length * 60 + d * 0.5 + i;
        if (c < meglio.c) meglio = { x, y, c };
      }
    }
    fuori.push({ x: meglio.x, y: meglio.y, da, fa, pieno });
  };
  for (const m of s.mosse) {
    if (m.tipo !== 'curva' && m.tipo !== 'occhiello') continue;
    const t = s.tratti.find((q) => q.mossa === m.id && !q.ramo);
    if (!t) continue;
    const i = Math.floor(t.punti.length / 2);
    const p = t.punti[i];
    const q = t.punti[Math.min(t.punti.length - 1, i + 1)];
    // Accanto alla linea, mai sopra: la linea resta da vedere e da toccare.
    const a = Math.atan2(q.y - p.y, q.x - p.x);
    metti({ x: X(v, p.x), y: Y(v, p.y) }, [a + Math.PI / 2, a - Math.PI / 2, a + Math.PI / 3, a - Math.PI / 3], { tipo: 'lungo', id: m.id }, !!m.rami);
  }
  const u = s.mosse[s.mosse.length - 1];
  const c = u && s.capi.get(u.id);
  if (c) metti({ x: X(v, c.fine.x), y: Y(v, c.fine.y) }, [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI].map((d) => c.fine.dir + d), { tipo: 'punta' }, false);
  return fuori;
}

/** `fermo`: nessun dito sta tirando qualcosa. Mentre si tira, i "+" si tolgono di mezzo. */
export function disegnaSegno(v: Vista, w: number, h: number, gesto: string, fermo = true): string {
  const s = S();
  const m = ui.fase === 'segno' ? mossa() : ui.luogo && ui.luogo.tipo !== 'punta' ? mossa(ui.luogo.id) : undefined;
  let o = '';
  if (s.mosse.length === 0 && !gesto) {
    const x = w / 2;
    const y = h * 0.74;
    o += `<path d="M${x} ${y}c-2-60 60-70 44-128s-78-34-52 6 66-10 52-64" class="traccia"/><circle cx="${x}" cy="${y}" r="16" class="alone"/><circle cx="${x}" cy="${y}" r="5.5" fill="${BLU}"/>`;
    return o;
  }
  const ramoScelto = (t: TrattoDelSegno): boolean => ui.fase === 'oggetto' && ui.luogo?.tipo === 'lungo' && t.ramo && t.mossa === ui.luogo.id && (ui.ramo === null || t.punto === ui.ramo);
  o += '<g class="linee">';
  for (const t of s.tratti) {
    const su = (m && t.mossa === m.id && !t.ramo && ui.luogo?.tipo !== 'lungo') || ramoScelto(t);
    if (su) o += `<path d="${strada(t.punti, v)}" class="sotto"/>`;
    o += `<path d="${corpo(t, v)}" class="${su ? 'scelta' : ''}"/>`;
  }
  o += '</g>';
  const inizio = s.mosse[0] && s.capi.get(s.mosse[0].id)?.inizio;
  if (inizio && ui.fase === 'segno') o += `<circle cx="${f1(X(v, inizio.x))}" cy="${f1(Y(v, inizio.y))}" r="4.5" class="partenza"/>`;
  if (ui.fase === 'segno') {
    const g = ui.giunto ? s.capi.get(ui.giunto)?.inizio : null;
    if (g) o += `<circle cx="${f1(X(v, g.x))}" cy="${f1(Y(v, g.y))}" r="15" class="alone"/><circle cx="${f1(X(v, g.x))}" cy="${f1(Y(v, g.y))}" r="6" class="partenza"/>`;
    const p = m && presa(m);
    if (p) o += `<circle cx="${f1(X(v, p.x))}" cy="${f1(Y(v, p.y))}" r="16" class="alone"/><circle cx="${f1(X(v, p.x))}" cy="${f1(Y(v, p.y))}" r="7.5" class="maniglia"/>`;
    const u = s.mosse[s.mosse.length - 1];
    const fine = u && s.capi.get(u.id)?.fine;
    // La punta: chi ricomincia a disegnare da qui continua la stessa linea.
    if (fine && !m && !g) o += `<circle cx="${f1(X(v, fine.x))}" cy="${f1(Y(v, fine.y))}" r="9" class="punta"/>`;
  }
  if (ui.fase === 'oggetto' && fermo) {
    for (const p of posti(v, w, h)) {
      const su = ui.luogo && ui.luogo.tipo === p.fa.tipo && (p.fa.tipo === 'punta' || (ui.luogo.tipo === 'lungo' && ui.luogo.id === p.fa.id));
      o += `<path d="M${f1(p.da.x)} ${f1(p.da.y)}L${f1(p.x)} ${f1(p.y)}" class="filo"/><circle cx="${f1(p.da.x)}" cy="${f1(p.da.y)}" r="3" fill="${BLU}"/><g transform="translate(${f1(p.x)} ${f1(p.y)})" class="posto${su ? ' su' : ''}${p.pieno ? ' pieno' : ''}"><circle r="11"/><path d="M-5 0H5M0-5V5"/></g>`;
    }
  }
  return o + gesto;
}

export function disegnaFoglio(v: Vista, conLinee: boolean): string {
  const f = doc().foglio;
  const carta = PAPER_SHEET_TONES[doc().inchiostro.tono].hex;
  const scuro = PAPER_SHEET_TONES[doc().inchiostro.tono].isDark;
  const lavora = ui.fase === 'foglio';
  let o = conLinee ? `<rect x="${f1(X(v, 0))}" y="${f1(Y(v, f.altezza))}" width="${f1(f.larghezza * v.k)}" height="${f1(f.altezza * v.k)}" fill="${carta}" class="carta"/>` : '';
  const copie = conLinee || lavora ? F().copie : [];
  if (conLinee) {
    o += `<g class="linee${scuro ? ' chiare' : ''}">`;
    for (const c of copie) {
      const su = lavora && c.k === ui.copia;
      if (su) o += c.tratti.map((t) => `<path d="${strada(t.punti, v)}" class="sotto"/>`).join('');
      o += `<path d="${c.tratti.map((t) => corpo(t, v, 1)).join('')}" class="${su ? 'scelta' : ''}"/>`;
    }
    o += '</g>';
  }
  if (!lavora) return o;
  for (const c of copie) {
    const su = c.k === ui.copia;
    const mano = f.copie[c.k]?.testa !== undefined;
    if (su) o += `<circle cx="${f1(X(v, c.testa.x))}" cy="${f1(Y(v, c.testa.y))}" r="${f1(Math.max(16, c.testa.r * v.k + 5))}" class="alone"/><circle cx="${f1(X(v, c.base.x))}" cy="${f1(Y(v, c.base.y))}" r="7" class="maniglia"/>`;
    else if (mano) o += `<circle cx="${f1(X(v, c.testa.x))}" cy="${f1(Y(v, c.testa.y - c.testa.r) + 9)}" r="2.6" fill="${BLU}"/>`;
  }
  if (ui.copia === null) {
    const { x0, x1, y, alto } = f.terra;
    if (alto > 0) o += `<rect x="${f1(X(v, x0))}" y="${f1(Y(v, y + alto))}" width="${f1((x1 - x0) * v.k)}" height="${f1(alto * v.k)}" class="fascia"/>`;
    o += `<path d="M${f1(X(v, x0))} ${f1(Y(v, y))}H${f1(X(v, x1))}" class="terra"/>`;
    for (const x of [x0, x1]) o += `<circle cx="${f1(X(v, x))}" cy="${f1(Y(v, y))}" r="7" class="maniglia"/>`;
    if (alto > 0) o += `<circle cx="${f1(X(v, (x0 + x1) / 2))}" cy="${f1(Y(v, y + alto))}" r="7" class="maniglia"/>`;
  }
  return o;
}
