/** Quello che sta sul disegno mentre si lavora: aree, maniglie, attacchi, valori lungo la linea. Le linee le stende `pittore.ts`. */

import { evaluateKnotGraph, resolveKnotContinuity } from '../core/envelopes';
import type { Grafico, Punto } from '../core/grammatica';
import { RAGGIO, area, type Presa } from './area';
import type { TrattoDelSegno } from './calcolo';
import { casoVero, graficoDi, type Corsia, type Mossa } from './modello';
import { corsia, nodiDi } from './partitura';
import { schedaDi } from './pannelli';
import { quantoVaria } from './stato';
import { S, doc, eLinea, lib, mossa, segno, tela, ui } from './ui';
import { X, Y, esc, type Vista } from './vista';

const RAD = Math.PI / 180;
const f1 = (x: number): string => (Math.round(x * 10) / 10).toString();
const via = (p: Punto[], v: Vista): string => `M${p.map((q) => `${f1(X(v, q.x))} ${f1(Y(v, q.y))}`).join('L')}`;

/** Il punto della mossa che sta sotto la maniglia: la fine per le curve, il piu' lontano per il resto. */
export function presa(m: Mossa): Punto | null {
  const s = S();
  const capi = s.capi.get(m.id);
  if (!capi) return null;
  if ((m.tipo === 'curva' && m.volte === 1) || m.tipo === 'corona') return capi.fine;
  let meglio: Punto | null = null;
  let d = -1;
  for (const t of s.tratti) {
    if (t.mossa !== m.id || t.ramo) continue;
    for (const p of t.punti) {
      const e = Math.hypot(p.x - capi.inizio.x, p.y - capi.inizio.y);
      if (e > d) {
        d = e;
        meglio = p;
      }
    }
  }
  return m.tipo === 'salto' ? capi.inizio : meglio;
}

/** Tutto quello che si puo' prendere sul disegno, in pixel. */
export type Maniglia =
  | { tipo: 'forma'; x: number; y: number }
  | { tipo: 'varia'; x: number; y: number; p: Presa }
  | { tipo: 'braccio' | 'stacca'; x: number; y: number }
  | { tipo: 'cresce'; x: number; y: number; da: { x: number; y: number }; dove: 'punta' | 'linea'; pieno: boolean }
  | { tipo: 'nodo'; x: number; y: number; i: number };

const nudo = (m: Mossa): TrattoDelSegno | undefined => S().tratti.find((t) => t.mossa === m.id && !t.ramo);

/** Un punto libero attorno a un altro, fuori dalle linee, dove sta bene un "+". */
function libero(da: { x: number; y: number }, versi: number[], v: Vista, w: number, h: number): { x: number; y: number } {
  const nero = S().tratti.flatMap((t) => t.punti.filter((_, i) => i % 4 === 0)).map((p) => ({ x: X(v, p.x), y: Y(v, p.y) }));
  let meglio = { x: da.x, y: da.y - 34, c: Infinity };
  for (const d of [36, 52, 70])
    for (const [i, a] of versi.entries()) {
      const x = da.x + Math.cos(a) * d;
      const y = da.y - Math.sin(a) * d;
      if (x < 20 || y < 60 || x > w - 20 || y > h - 24) continue;
      const c = nero.filter((q) => Math.hypot(q.x - x, q.y - y) < 18).length * 6 + d * 0.4 + i;
      if (c < meglio.c) meglio = { x, y, c };
    }
  return meglio;
}

/** Il punto a `u` della linea nuda di una mossa e la sua normale, in pixel. */
function sulla(t: TrattoDelSegno, u: number, v: Vista): { x: number; y: number; nx: number; ny: number } {
  const s = u * (t.punti.length - 1);
  const i = Math.min(t.punti.length - 2, Math.floor(s));
  const [a, b] = [t.punti[Math.max(0, i)], t.punti[i + 1]];
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: X(v, a.x + (b.x - a.x) * (s - i)), y: Y(v, a.y + (b.y - a.y) * (s - i)), nx: -(b.y - a.y) / d, ny: -(b.x - a.x) / d };
}

/** Quanto sta alto un valore sopra la linea, in pixel. */
const ALTO = 34;
export const altezzaDi = (c: Corsia, x: number): number => ((x - corsia(c).min) / (corsia(c).max - corsia(c).min)) * ALTO;
export const valoreA = (c: Corsia, px: number): number => corsia(c).min + Math.max(0, Math.min(1, px / ALTO)) * (corsia(c).max - corsia(c).min);
export const distanzaDallaLinea = (m: Mossa, u: number, v: Vista, p: { x: number; y: number }): number => {
  const t = nudo(m);
  if (!t) return 0;
  const q = sulla(t, u, v);
  return (p.x - q.x) * q.nx + (p.y - q.y) * q.ny;
};

export function maniglie(v: Vista, w: number, h: number): Maniglia[] {
  const s = S();
  const fuori: Maniglia[] = [];
  const m = mossa();
  if (!m) {
    const u = s.mosse[s.mosse.length - 1];
    const fine = u && s.capi.get(u.id)?.fine;
    if (fine) {
      const da = { x: X(v, fine.x), y: Y(v, fine.y) };
      fuori.push({ tipo: 'cresce', ...libero(da, [0, 0.6, -0.6, 1.2, -1.2, 2, -2, Math.PI].map((d) => fine.dir + d), v, w, h), da, dove: 'punta', pieno: ui.punta });
    }
    return fuori;
  }
  const scheda = schedaDi(m);
  const capi = s.capi.get(m.id);
  const t = nudo(m);
  if (scheda === 'grafico' && ui.corsia && t) {
    const c = ui.corsia;
    nodiDi(c, graficoDi(lib(), segno(), m, c)).forEach((n, i) => {
      const q = sulla(t, n.u, v);
      fuori.push({ tipo: 'nodo', i, x: q.x + q.nx * altezzaDi(c, n.v), y: q.y + q.ny * altezzaDi(c, n.v) });
    });
    return fuori;
  }
  if (scheda === 'attacco' && capi) {
    const a = capi.inizio;
    fuori.push({ tipo: 'braccio', x: X(v, a.x) + Math.cos(a.dir) * RAGGIO, y: Y(v, a.y) - Math.sin(a.dir) * RAGGIO }, { tipo: 'stacca', x: X(v, a.x), y: Y(v, a.y) });
  } else if (scheda !== 'cresce') {
    const p = presa(m);
    if (p) fuori.push({ tipo: 'forma', x: X(v, p.x), y: Y(v, p.y) });
  }
  if (scheda !== 'cresce') {
    const a = area(s, m, quantoVaria(doc(), doc().aperto), scheda === 'attacco');
    for (const p of a?.prese(v) ?? []) if ((scheda === 'attacco') === (p.cosa === 'a')) fuori.push({ tipo: 'varia', x: p.x, y: p.y, p });
  }
  if (eLinea(m) && t && !m.rami && scheda !== 'attacco') {
    const q = sulla(t, ui.u, v);
    const a = Math.atan2(-q.ny, q.nx);
    fuori.push({ tipo: 'cresce', ...libero(q, [a, a + Math.PI, a + 0.6, a - 0.6, a + 2.5, a - 2.5], v, w, h), da: { x: q.x, y: q.y }, dove: 'linea', pieno: scheda === 'cresce' });
  }
  return fuori;
}

const freccia = (x: number, y: number, dir: number): string => `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(-dir / RAD)})" class="tira"><circle r="11"/><path d="M-6.5 0H6.5M-3.500-3L-6.500 0L-3.500 3M3.500-3L6.500 0L3.500 3"/></g>`;

/** `fermo`: nessun dito sta tirando qualcosa. */
export function disegnaSopra(v: Vista, w: number, h: number, gesto: string, fermo: boolean): string {
  const s = S();
  const d = doc();
  // Un pezzo si disegna sapendo dove sta: sotto la partenza c'e' la linea a cui e' attaccato.
  const da = ui.strada[ui.strada.length - 1];
  const sotto = (x: number, y: number): string => (da && da !== '§tela' ? `<path d="M${f1(x)} ${f1(y)}v64" class="linea-di-prima"/><text x="${f1(x + 9)}" y="${f1(y + 44)}" class="nome-di-prima">${esc(da)}</text>` : '');
  if (s.mosse.length === 0) {
    if (gesto) return gesto;
    const [x, y] = [w / 2, h * (da ? 0.68 : 0.74)];
    return `${sotto(x, y)}<path d="M${x} ${y}c-2-60 60-70 44-128s-78-34-52 6 66-10 52-64" class="traccia"/><circle cx="${x}" cy="${y}" r="16" class="alone"/><circle cx="${x}" cy="${y}" r="5.500" class="pieno-blu"/>`;
  }
  const m = mossa();
  const scheda = m && schedaDi(m);
  const quanto = quantoVaria(d, d.aperto);
  let o = '';
  if (scheda === 'grafico' && ui.corsia) o += valori(v, ui.corsia, m as Mossa);
  else if (!gesto) {
    // Ogni punto ha la sua area; quella della mossa toccata si vede bene e si tira.
    for (const q of s.mosse) {
      const a = area(s, q, quanto, false);
      if (a?.forme.length) for (const f of eLinea(q) ? a.forme.map((x) => [x]) : [a.forme]) o += `<path d="${f.map((x) => `${via(x, v)}Z`).join('')}" fill-rule="evenodd" class="area-varia${q === m ? ' su' : ''}${a.mia ? ' mia' : ''}"/>`;
    }
  }
  const primo = s.mosse[0] && s.capi.get(s.mosse[0].id)?.inizio;
  if (primo) o += `${sotto(X(v, primo.x), Y(v, primo.y))}<circle cx="${f1(X(v, primo.x))}" cy="${f1(Y(v, primo.y))}" r="4.500" class="partenza"/>`;
  if (m && scheda === 'attacco') {
    const a = s.capi.get(m.id)?.inizio;
    const c = casoVero(m, 0).a;
    if (a) {
      const [cx, cy] = [X(v, a.x), Y(v, a.y)];
      const bordo = (g: number): string => `${f1(cx + Math.cos(a.dir + g * RAD) * RAGGIO)} ${f1(cy - Math.sin(a.dir + g * RAD) * RAGGIO)}`;
      if (c > 0) o += c >= 180 ? `<circle cx="${cx}" cy="${cy}" r="${RAGGIO}" class="area-varia su mia"/>` : `<path d="M${f1(cx)} ${f1(cy)}L${bordo(-c)}A${RAGGIO} ${RAGGIO} 0 ${c > 90 ? 1 : 0} 0 ${bordo(c)}Z" class="area-varia su mia"/>`;
      o += `<path d="M${f1(cx)} ${f1(cy)}L${bordo(0)}" class="braccio-attacco"/>`;
    }
  }
  if (!fermo && !m) return o + gesto;
  for (const q of maniglie(v, w, h)) {
    if (q.tipo === 'varia') {
      const [cx, cy] = scheda === 'attacco' ? [q.x, q.y] : [q.x, q.y];
      o += freccia(cx, cy, q.p.dir);
    } else if (q.tipo === 'cresce') {
      if (fermo && !gesto) o += `<path d="M${f1(q.da.x)} ${f1(q.da.y)}L${f1(q.x)} ${f1(q.y)}" class="filo"/><circle cx="${f1(q.da.x)}" cy="${f1(q.da.y)}" r="3" class="pieno-blu"/><g transform="translate(${f1(q.x)} ${f1(q.y)})" class="posto${q.pieno ? ' su' : ''}"><circle r="12"/><path d="M-5 0H5M0-5V5"/></g>`;
    } else if (q.tipo === 'nodo') {
      const k = resolveKnotContinuity(nodiDi(ui.corsia as Corsia, graficoDi(lib(), segno(), m as Mossa, ui.corsia as Corsia))[q.i]);
      const cl = `class="nodo-qui${q.i === ui.nodo ? ' su' : ''}"`;
      o += k === 'step' ? `<rect x="${f1(q.x - 6)}" y="${f1(q.y - 6)}" width="12" height="12" ${cl}/>` : k === 'C0' ? `<path d="M${f1(q.x)} ${f1(q.y - 8)}l8 8l-8 8l-8-8Z" ${cl}/>` : `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="6.500" ${cl}/>${k === 'C2' ? `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="10.500" class="anello-qui"/>` : ''}`;
    } else o += `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="16" class="alone"/><circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="7.500" class="${q.tipo === 'stacca' ? 'partenza grossa' : 'maniglia'}"/>`;
  }
  return o + gesto;
}

/** Il valore scelto, disegnato lungo tutte le linee: una fascia alta quanto il valore, e per la penna inclinata la penna stessa. */
function valori(v: Vista, c: Corsia, scelta: Mossa): string {
  let o = '';
  const s = S();
  for (const m of s.mosse) {
    if (!eLinea(m)) continue;
    const g = nodiDi(c, graficoDi(lib(), segno(), m, c));
    const altri = (q: 'tilt' | 'azimuth'): Grafico => nodiDi(q, graficoDi(lib(), segno(), m, q));
    for (const t of s.tratti) {
      if (t.mossa !== m.id || t.ramo) continue;
      const L = t.punti.reduce((a, p, i) => (i ? a + Math.hypot(p.x - t.punti[i - 1].x, p.y - t.punti[i - 1].y) : 0), 0) * v.k;
      const n = Math.max(8, Math.min(90, Math.round(L / 6)));
      const su = m === scelta ? ' su' : '';
      let [d, giu] = ['', ''];
      for (let i = 0; i <= n; i++) {
        const q = sulla(t, i / n, v);
        const a = altezzaDi(c, evaluateKnotGraph(g, i / n, corsia(c).base));
        d += `${i ? 'L' : 'M'}${f1(q.x + q.nx * a)} ${f1(q.y + q.ny * a)}`;
        giu = `L${f1(q.x)} ${f1(q.y)}${giu}`;
      }
      if (c !== 'azimuth') o += `<path d="${d}${giu}Z" class="fascia-valore${su}"/><path d="${d}" class="onda-valore${su}"/>`;
      if (c === 'tilt' || c === 'azimuth') {
        const quanti = Math.max(2, Math.round(L / 30));
        for (let i = 0; i <= quanti; i++) {
          const u = i / quanti;
          const q = sulla(t, u, v);
          // La penna vista dall'alto: in piedi e' un punto, coricata e' lunga.
          const lungo = 40 * Math.cos(evaluateKnotGraph(altri('tilt'), u, 64) * RAD);
          const verso = evaluateKnotGraph(altri('azimuth'), u, 0) * RAD;
          const [x, y] = [q.x + Math.cos(verso) * lungo, q.y - Math.sin(verso) * lungo];
          o += `<path d="M${f1(q.x)} ${f1(q.y)}L${f1(x)} ${f1(y)}" class="penna-qui${su}"/><circle cx="${f1(x)}" cy="${f1(y)}" r="2.500" class="penna-capo${su}"/>`;
        }
      }
    }
  }
  return o;
}

// --- La tela ------------------------------------------------------------------------

/** Il foglio: un'inquadratura, non un bordo. */
export function disegnaCornice(v: Vista, w: number, h: number, lavora: boolean): string {
  const f = doc().foglio;
  if (f.senza) return '';
  const [x, y] = [X(v, f.x ?? 0), Y(v, (f.y ?? 0) + f.altezza)];
  const [l, a] = [f.larghezza * v.k, f.altezza * v.k];
  return `<path d="M-9 -9H${w + 9}V${h + 9}H-9ZM${f1(x)} ${f1(y)}V${f1(y + a)}H${f1(x + l)}V${f1(y)}Z" fill-rule="evenodd" class="fuori"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(l)}" height="${f1(a)}" class="cornice"/>${lavora ? `<g class="nome-foglio" transform="translate(${f1(x)} ${f1(y)})"><rect x="0" y="-27" width="108" height="24" rx="8"/><text x="10" y="-10">foglio ${Math.round(f.larghezza)}×${Math.round(f.altezza)}</text></g><rect x="${f1(x + l - 7)}" y="${f1(y + a - 7)}" width="14" height="14" rx="3" class="maniglia"/>` : ''}`;
}

export function disegnaTela(v: Vista, w: number, h: number): string {
  const f = doc().foglio;
  let o = disegnaCornice(v, w, h, true);
  for (const c of tela.copie) {
    const su = c.k === ui.copia;
    if (su) o += `<circle cx="${f1(X(v, c.testa.x))}" cy="${f1(Y(v, c.testa.y))}" r="${f1(Math.max(16, c.testa.r * v.k + 5))}" class="alone"/><circle cx="${f1(X(v, c.base.x))}" cy="${f1(Y(v, c.base.y))}" r="7.500" class="maniglia"/>`;
    else if (f.copie[c.k]?.testa && !f.copie[c.k]?.posata) o += `<circle cx="${f1(X(v, c.base.x))}" cy="${f1(Y(v, c.base.y))}" r="3" class="pieno-blu"/>`;
  }
  if (ui.copia === null && !ui.posa && f.quante > 0) {
    const { x0, x1, y, alto } = f.terra;
    if (alto > 0) o += `<rect x="${f1(X(v, x0))}" y="${f1(Y(v, y + alto))}" width="${f1((x1 - x0) * v.k)}" height="${f1(alto * v.k)}" class="fascia"/>`;
    o += `<path d="M${f1(X(v, x0))} ${f1(Y(v, y))}H${f1(X(v, x1))}" class="terra"/>`;
    for (const x of [x0, x1]) o += `<circle cx="${f1(X(v, x))}" cy="${f1(Y(v, y))}" r="7.500" class="maniglia"/>`;
    if (alto > 0) o += `<circle cx="${f1(X(v, (x0 + x1) / 2))}" cy="${f1(Y(v, y + alto))}" r="7.500" class="maniglia"/>`;
  }
  return o;
}
