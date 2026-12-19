/**
 * Il banco dei pezzi: un'interfaccia di prova di hand fatta di pezzi da
 * prendere e incastrare. Il cassetto a sinistra tiene i pezzi (linee,
 * aperture, scelte, giunti, oggetti), ognuno con la sua anteprima viva; il
 * banco sotto il foglio tiene il disegno montato. Ogni tipo di pezzo ha la sua
 * sagoma e incastra solo nelle caselle con la stessa sagoma. Un pezzo montato
 * si regola trascinandolo (orizzontale e verticale), il dado ne cambia il
 * caso, lo specchio il verso; trascinato fuori dal banco si toglie.
 */

import './banco.css';
import { evaluateScene, renderSceneToCanvas } from '../pen/renderer';
import { PEN_PRESETS } from '../pen/presets';
import { GRUPPI_PENNA } from './nomiPenna';
import type { PenParams } from '../core/types';
import type { CompositionScene } from '../core/types';
import { leggiGrafico, type Grafico, type Libreria, type Risultato } from '../core/grammatica';
import {
  FORME,
  PENNE,
  SPESSORI,
  OGGETTI_NEL_CASSETTO,
  libreriaDi,
  nuovaLinea,
  nuovaPresa,
  valutaBanco,
  valutaForma,
  valutaPezzo,
  type Cosa,
  type ModoScelta,
  type FormaPezzo,
  type GiuntoPezzo,
  type PezzoLinea,
  type Presa,
  type QualiPezzo,
  type Stato,
  type TipoAperture,
  nomeRegola,
} from './modello';

type Tipo = 'linea' | 'aperture' | 'quali' | 'giunto' | 'oggetto' | 'adesivo';
type Adesivo = 'tremolio' | 'cresce' | 'cala' | 'punta' | 'pancia' | 'distanze';

// ---------------------------------------------------------------- disegno

interface OpzSvg {
  w: number;
  h: number;
  spessore?: number;
  aperture?: boolean;
  evidenzia?: string | null;
  margine?: number;
  mostra?: (a: Risultato['aperture'][number]) => boolean;
  /** La cornice più piccola, in mm (sul foglio: un foglio vero, non un puntino ingrandito). */
  minimo?: number;
}

function svgDi(r: Risultato, o: OpzSvg): string {
  const pts = r.tratti.flatMap((t) => (t.costruzione ? [] : t.punti));
  for (const a of r.aperture) pts.push(a.pos);
  if (pts.length === 0) pts.push({ x: 0, y: 0 });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const m = o.margine ?? 0.08;
  const minimo = o.minimo ?? 4;
  let w = Math.max(x1 - x0, minimo), h = Math.max(y1 - y0, minimo);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const asp = o.w / o.h;
  if (w / h > asp) h = w / asp; else w = h * asp;
  w *= 1 + 2 * m; h *= 1 + 2 * m;
  const vb = `${(cx - w / 2).toFixed(2)} ${(-cy - h / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`;
  // Sul foglio lo spessore è in mm (la penna); nelle anteprime è in pixel.
  const sp = o.spessore ?? Math.max(0.35, (w / o.w) * 1.6);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${o.w}" height="${o.h}">`;
  for (const t of r.tratti) {
    if (t.costruzione || t.punti.length === 0) continue;
    const ev = o.evidenzia != null && t.id.includes(`/${nomeRegola(o.evidenzia)}.`);
    const col = ev ? 'var(--evidenza)' : '#111214';
    const larg = t.stroke?.envelopes?.channels.width?.knots;
    if (larg && t.punti.length > 2) {
      // Spessore lungo la linea: un contorno pieno, largo quanto dice il grafico.
      const n = t.punti.length, sx: string[] = [], dx: string[] = [];
      for (let i = 0; i < n; i++) {
        const a = t.punti[Math.max(0, i - 1)], b = t.punti[Math.min(n - 1, i + 1)], p = t.punti[i];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const h = (sp * Math.max(0.05, leggiGrafico(larg, i / (n - 1), 1))) / 2;
        const nx = (-(b.y - a.y) / l) * h, ny = ((b.x - a.x) / l) * h;
        sx.push(`${(p.x + nx).toFixed(2)} ${(-(p.y + ny)).toFixed(2)}`);
        dx.push(`${(p.x - nx).toFixed(2)} ${(-(p.y - ny)).toFixed(2)}`);
      }
      s += `<path d="M${sx.join('L')}L${dx.reverse().join('L')}Z" fill="${col}"/>`;
      continue;
    }
    const d = t.punti.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('');
    const pathD = t.punti.length === 1 ? `${d}l0.01 0` : d;
    s += `<path d="${pathD}" fill="none" stroke="${col}" stroke-width="${(sp * (ev ? 1.4 : 1)).toFixed(3)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (o.aperture) {
    for (const a of r.aperture) {
      // Solo le aperture libere del pezzo di base e della fine della catena: le altre fanno rumore.
      if (a.usate >= a.capienza || (o.mostra && !o.mostra(a))) continue;
      s += `<circle cx="${a.pos.x.toFixed(2)}" cy="${(-a.pos.y).toFixed(2)}" r="${(sp * 1.6).toFixed(2)}" fill="#fff" stroke="var(--presa)" stroke-width="${(sp * 0.6).toFixed(3)}"/>`;
    }
  }
  return s + '</svg>';
}

// ---------------------------------------------------------------- icone (sagome, non parole)

const I = {
  quali(q: QualiPezzo): string {
    const pieno = (i: number) =>
      q === 'tutte' || (q === 'pari' && i % 2 === 1) || (q === 'dispari' && i % 2 === 0) || (q === 'ogni3' && i % 3 === 0) || (q === 'prima' && i === 0) || (q === 'ultima' && i === 5);
    let s = '<svg viewBox="0 0 64 24" width="64" height="24">';
    for (let i = 0; i < 6; i++) s += `<circle cx="${7 + i * 10}" cy="12" r="3.6" ${pieno(i) ? 'fill="#111214"' : 'fill="none" stroke="#111214" stroke-width="1.2"'}/>`;
    return s + '</svg>';
  },
  giunto(g: GiuntoPezzo): string {
    const a = '<circle cx="12" cy="24" r="3" fill="var(--presa)"/>';
    if (g === 'stacco') return `<svg viewBox="0 0 64 40" width="64" height="40"><path d="M2 24H12" stroke="#111214" stroke-width="2.2"/>${a}<path d="M26 24H62" stroke="#111214" stroke-width="2.2" stroke-linecap="round"/><path d="M15 31h8" stroke="#999" stroke-width="1" stroke-dasharray="2 2"/></svg>`;
    if (g === 'spigolo') return `<svg viewBox="0 0 64 40" width="64" height="40"><path d="M2 24H12L40 4" stroke="#111214" stroke-width="2.2" fill="none" stroke-linejoin="miter"/>${a}</svg>`;
    if (g === 'curvatura') return `<svg viewBox="0 0 64 40" width="64" height="40"><path d="M2 24H12C30 24 34 22 40 16S50 6 60 4" stroke="#111214" stroke-width="2.2" fill="none"/>${a}<circle cx="12" cy="24" r="5.5" fill="none" stroke="var(--presa)" stroke-width="1"/></svg>`;
    return `<svg viewBox="0 0 64 40" width="64" height="40"><path d="M2 24H12C26 24 32 18 44 6" stroke="#111214" stroke-width="2.2" fill="none"/>${a}</svg>`;
  },
  aperture(t: TipoAperture): string {
    if (t === 'corona') {
      let s = '<svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="2.2" fill="#111214"/>';
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        s += `<circle cx="${24 + 15 * Math.cos(a)}" cy="${24 + 15 * Math.sin(a)}" r="3" fill="#fff" stroke="var(--presa)" stroke-width="1.6"/>`;
      }
      return s + '</svg>';
    }
    if (t === 'fila') {
      let s = '<svg viewBox="0 0 64 48" width="64" height="48"><path d="M4 36H60" stroke="#111214" stroke-width="2"/>';
      for (let i = 0; i < 5; i++) s += `<circle cx="${10 + i * 11}" cy="36" r="3.2" fill="#fff" stroke="var(--presa)" stroke-width="1.6"/>`;
      return s + '</svg>';
    }
    return '<svg viewBox="0 0 64 48" width="64" height="48"><path d="M4 30C20 30 30 20 46 24" stroke="#111214" stroke-width="2" fill="none"/><circle cx="48" cy="24.5" r="4" fill="#fff" stroke="var(--presa)" stroke-width="1.8"/></svg>';
  },
  /** L'apertura montata, disegnata com'è: quante, da dove a dove, verso dove guardano. */
  apertureVive(p: Presa): string {
    const n = Math.min(p.quante, 36);
    let s = '<svg viewBox="0 0 48 48" width="48" height="48">';
    const pallino = (x: number, y: number) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.3" fill="#fff" stroke="var(--presa)" stroke-width="1.3"/>`;
    if (p.aperture === 'corona') {
      const da = (p.da ?? 0) * 3.6 + (p.dir ?? 0), a = (p.a ?? 100) * 3.6 + (p.dir ?? 0);
      const giro = (p.a ?? 100) - (p.da ?? 0) >= 100;
      s += '<circle cx="24" cy="24" r="2" fill="#111214"/>';
      for (let k = 0; k < n; k++) {
        const t = giro ? k / n : n > 1 ? k / (n - 1) : 0.5;
        const g = ((da + (a - da) * t) * Math.PI) / 180;
        s += pallino(24 + 16 * Math.cos(g), 24 - 16 * Math.sin(g));
      }
    } else {
      const da = p.da ?? 12, a = p.a ?? 88, dir = ((p.dir ?? 90) * Math.PI) / 180;
      s += '<path d="M3 34H45" stroke="#111214" stroke-width="1.6"/>';
      for (let k = 0; k < n; k++) {
        const x = 3 + (42 * (da + (a - da) * (n > 1 ? k / (n - 1) : 0.5))) / 100;
        s += `<path d="M${x.toFixed(1)} 34l${(9 * Math.cos(dir)).toFixed(1)} ${(-9 * Math.sin(dir)).toFixed(1)}" stroke="#a8a29e" stroke-width="1"/>` + pallino(x, 34);
      }
    }
    return s + '</svg>';
  },
  dado(n: number): string {
    const pos: Record<number, Array<[number, number]>> = { 0: [], 1: [[12, 12]], 2: [[7, 7], [17, 17]], 3: [[6, 6], [12, 12], [18, 18]] };
    return `<svg viewBox="0 0 24 24" width="22" height="22"><rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="${n ? '#111214' : '#fff'}" stroke="#111214" stroke-width="1.5"/>${pos[n].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.1" fill="#fff"/>`).join('')}</svg>`;
  },
  specchio(n: number): string {
    // 0 uguali, 1 girati, 2 a turno, 3 a caso
    const f = (x: number, flip: boolean, c = '#111214') => `<path d="M${x} 20C${x} 8 ${x + (flip ? -7 : 7)} 4 ${x + (flip ? -7 : 7)} 4" stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    const parts = n === 0 ? f(6, false) + f(15, false) : n === 1 ? f(12, true) + f(21, true) : n === 2 ? f(6, false) + f(21, true) : f(6, false) + f(21, true, '#999');
    return `<svg viewBox="0 0 26 24" width="24" height="22">${parts}${n === 3 ? '<circle cx="13" cy="19" r="2" fill="#111214"/>' : ''}</svg>`;
  },
  catena(n: number): string {
    let s = '<svg viewBox="0 0 64 24" width="64" height="24">';
    const k = Math.min(n, 6);
    for (let i = 0; i < k; i++) s += `<circle cx="${8 + i * 9.5}" cy="12" r="5.2" fill="none" stroke="#111214" stroke-width="1.6"/>`;
    return s + '</svg>';
  },
  adesivo(a: Adesivo, forza = 1): string {
    if (a === 'tremolio') {
      const amp = 2 + forza * 1.6;
      let d = 'M3 12';
      for (let x = 3; x <= 33; x += 3) d += `L${x} ${12 + (x % 6 ? -amp : amp) * 0.6}`;
      return `<svg viewBox="0 0 36 24" width="34" height="22"><path d="${d}" stroke="#111214" stroke-width="1.6" fill="none" stroke-linejoin="round"/></svg>`;
    }
    if (a === 'distanze') return '<svg viewBox="0 0 40 24" width="36" height="22"><circle cx="10" cy="12" r="6" fill="none" stroke="#111214" stroke-width="1.5"/><circle cx="30" cy="12" r="6" fill="none" stroke="#111214" stroke-width="1.5"/><path d="M17 12h6M17 9v6M23 9v6" stroke="#c2410c" stroke-width="1.2"/></svg>';
    if (a === 'punta') return '<svg viewBox="0 0 40 24" width="36" height="22"><path d="M3 8.5Q20 10 37 12Q20 14 3 15.5Z" fill="#111214"/></svg>';
    if (a === 'pancia') return '<svg viewBox="0 0 40 24" width="36" height="22"><path d="M3 12Q20 3 37 12Q20 21 3 12Z" fill="#111214"/></svg>';
    const r = a === 'cresce' ? [2.5, 4.5, 7] : [7, 4.5, 2.5];
    let x = 3;
    return `<svg viewBox="0 0 40 24" width="36" height="22">${r.map((k) => { const c = `<circle cx="${x + k}" cy="12" r="${k}" fill="none" stroke="#111214" stroke-width="1.5"/>`; x += 2 * k + 2; return c; }).join('')}</svg>`;
  },
  modo(m: ModoScelta): string {
    if (m === 'caso') return I.dado(3);
    if (m === 'turno') return '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 9a7 7 0 0112-3l2 2M19 15a7 7 0 01-12 3l-2-2" stroke="#111214" stroke-width="2" fill="none"/><path d="M19 3v5h-5M5 21v-5h5" stroke="#111214" stroke-width="2" fill="none"/></svg>';
    return '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 18L21 6V18Z" fill="#111214"/></svg>';
  },
  grafici: '<svg viewBox="0 0 24 18" width="22" height="16"><path d="M2 14C6 14 6 4 10 4S14 12 17 12 20 6 22 6" stroke="#111214" stroke-width="1.8" fill="none"/><circle cx="10" cy="4" r="2" fill="#111214"/><circle cx="17" cy="12" r="2" fill="#111214"/></svg>',
  togli: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8"/></svg>',
  indietro: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M9 6L3 12l6 6M3 12h12a6 6 0 010 12" stroke="currentColor" stroke-width="2" fill="none" transform="translate(0 -3)"/></svg>',
  scatola: '<svg viewBox="0 0 28 24" width="28" height="24"><path d="M3 9h22v12H3z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 1v11M9 7l5 5 5-5" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
  vuota: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 7h14l-1.5 14h-11zM3 7h18M9 7V4h6v3" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
};

// ---------------------------------------------------------------- stato

const salvati: Libreria = {};
const nomiSalvati: string[] = [];
/** Il nome che Gio dà a un oggetto messo nel cassetto (la chiave interna resta fissa). */
const nomeVisto: Record<string, string> = {};
let stato: Stato = { base: nuovaLinea('puntino'), prese: [], seme: 1 };
const storia: string[] = [];
let evidenzia: string | null = null;

function cambia(f: () => void, registra = true): void {
  if (registra) storia.push(JSON.stringify(stato));
  if (storia.length > 200) storia.shift();
  f();
  disegna();
}

// ---------------------------------------------------------------- cassetto

interface Pezzo {
  tipo: Tipo;
  valore: string;
  html: () => string;
}

const LINEE: FormaPezzo[] = ['dritta', 'arco', 'onda', 'tondo', 'occhiello', 'gomito', 'ricciolo', 'puntino'];
const APERTURE: TipoAperture[] = ['corona', 'fila', 'capo'];
const QUALI_TUTTI: QualiPezzo[] = ['tutte', 'pari', 'dispari', 'ogni3', 'prima', 'ultima'];
const GIUNTI: GiuntoPezzo[] = ['stacco', 'spigolo', 'liscio', 'curvatura'];

const miniPezzo = (c: Cosa, w: number, h: number, seme = 1): string => {
  try {
    return svgDi(valutaPezzo(c, salvati, seme), { w, h, margine: 0.14 });
  } catch {
    return '';
  }
};

function pezziDelCassetto(): Array<{ tipo: Tipo; pezzi: Pezzo[] }> {
  return [
    { tipo: 'linea', pezzi: LINEE.map((f) => ({ tipo: 'linea', valore: f, html: () => miniPezzo(nuovaLinea(f), 72, 44) })) },
    { tipo: 'aperture', pezzi: APERTURE.map((a) => ({ tipo: 'aperture', valore: a, html: () => I.aperture(a) })) },
    { tipo: 'quali', pezzi: QUALI_TUTTI.map((q) => ({ tipo: 'quali', valore: q, html: () => I.quali(q) })) },
    { tipo: 'giunto', pezzi: GIUNTI.map((g) => ({ tipo: 'giunto', valore: g, html: () => I.giunto(g) })) },
    { tipo: 'adesivo', pezzi: (['tremolio', 'cresce', 'cala', 'punta', 'pancia', 'distanze'] as Adesivo[]).map((a) => ({ tipo: 'adesivo', valore: a, html: () => I.adesivo(a) })) },
    {
      tipo: 'oggetto',
      pezzi: [
        { tipo: 'oggetto', valore: '∅', html: () => '' },
        ...[...nomiSalvati, ...OGGETTI_NEL_CASSETTO].map((n): Pezzo => ({
          tipo: 'oggetto',
          valore: n,
          html: () => miniPezzo({ k: 'oggetto', nome: n }, 72, 60) + (nomiSalvati.includes(n) ? `<span class="nome" data-rinomina="${n}">${(nomeVisto[n] ?? n).replace(/[&<>"]/g, '')}</span>` : ''),
        })),
      ],
    },
  ];
}

const nomiTipo: Record<Tipo, string> = { linea: 'linee', aperture: 'aperture', quali: 'quali', giunto: 'giunti', oggetto: 'oggetti', adesivo: 'adesivi' };

function disegnaCassetto(): void {
  const el = document.querySelector<HTMLElement>('#cassetto')!;
  el.innerHTML = pezziDelCassetto()
    .map(
      (r) =>
        `<div class="fila-cassetto" data-tipo="${r.tipo}" title="${nomiTipo[r.tipo]}">${r.pezzi
          .map((p) => `<div class="pezzo sagoma-${p.tipo}" data-tipo="${p.tipo}" data-valore="${p.valore}" data-testid="pezzo-${p.tipo}-${p.valore}" title="${p.valore}">${p.html()}</div>`)
          .join('')}</div>`,
    )
    .join('');
}

// ---------------------------------------------------------------- banco

const tacche = (v: number, min: number, max: number): string =>
  `<span class="tacche"><span style="width:${Math.round(((v - min) / (max - min)) * 100)}%"></span></span>`;

function casellaLinea(p: PezzoLinea, dove: string, accetta: string): string {
  const scrub = p.forma === 'puntino' ? '' : `data-scrub="${dove}" data-assi="xy"`;
  return `<div class="casella sagoma-linea piena" data-accetta="${accetta}" data-dove="${dove}" ${scrub} data-testid="casella-${dove}">
    <div class="vivo">${miniPezzo(p, 96, 56, stato.seme)}</div>
    <div class="adesivi">${p.tremolio ? `<button class="adesivo-su" data-stacca="${dove}/tremolio" data-testid="adesivo-${dove}-tremolio">${I.adesivo('tremolio', p.tremolio)}</button>` : ''}${p.distanze ? `<button class="adesivo-su" data-stacca="${dove}/distanze" data-testid="adesivo-${dove}-distanze">${I.adesivo('distanze')}</button>` : ''}${p.spessore ? `<button class="adesivo-su" data-stacca="${dove}/spessore" data-testid="adesivo-${dove}-spessore">${I.adesivo(p.spessore)}</button>` : ''}${p.cresce ? `<button class="adesivo-su" data-stacca="${dove}/cresce" data-testid="adesivo-${dove}-cresce">${I.adesivo(p.cresce > 0 ? 'cresce' : 'cala')}</button>` : ''}</div>
    ${p.forma === 'puntino' ? '' : `<span class="num">${Math.round(p.lung * 10)} mm · ${Math.round(p.piega)}°</span>${tacche(p.lung, 0.3, 8)}
    <button class="mini grafici-btn ${p.gira || p.larg ? 'pieno' : ''}" data-grafici="${dove}" data-testid="grafici-${dove}">${I.grafici}</button>`}
    ${p.forma === 'puntino' ? '' : `<button class="mini dado" data-dado="${dove}" data-testid="dado-${dove}">${I.dado(p.caso)}</button>
    <button class="mini specchio" data-specchio="${dove}" data-testid="specchio-${dove}">${I.specchio(p.specchio)}</button>`}
  </div>`;
}

function casellaVuota(accetta: string, dove: string): string {
  return `<div class="casella vuota sagoma-${accetta.split(' ')[0]}" data-accetta="${accetta}" data-dove="${dove}" data-testid="casella-${dove}"></div>`;
}

function rigaPresa(p: Presa, i: string): string {
  const ap = `<div class="casella sagoma-aperture piena" data-accetta="aperture" data-dove="${i}/aperture" ${p.aperture === 'capo' ? '' : `data-scrub="${i}/aperture" data-assi="xy"`} data-testid="casella-${i}/aperture">
    ${p.aperture === 'capo' ? I.aperture('capo') : I.apertureVive(p)}${p.aperture === 'capo' ? '' : `<span class="num">${p.quante}</span>${tacche(p.quante, 1, 48)}
    <span class="maniglia sx" data-scrub="${i}/da" data-testid="da-${i}"></span><span class="maniglia dx" data-scrub="${i}/a" data-testid="a-${i}"></span>`}</div>`;
  const q = p.aperture === 'capo' ? `<div class="casella sagoma-quali piena ${p.volte >= 3 && [p.cosa, ...(p.altre ?? [])].some((c) => c?.k === 'oggetto') ? 'al-limite' : ''}" data-scrub="${i}/volte" data-assi="x" data-testid="casella-${i}/volte">${I.catena(p.volte)}<span class="num basso">×${p.volte}</span>${tacche(p.volte, 1, 24)}</div>`
    : `<div class="casella sagoma-quali piena" data-accetta="quali" data-dove="${i}/quali" data-testid="casella-${i}/quali">${I.quali(p.quali)}</div>`;
  const giuntoNum = p.giunto === 'stacco' ? `<span class="num">${p.distanza.toFixed(1)} mm</span>${tacche(p.distanza, 0, 12)}` : p.giunto === 'spigolo' ? `<span class="num">${Math.round(p.angolo)}°</span>${tacche(p.angolo, -90, 90)}` : '';
  const g = `<div class="casella sagoma-giunto piena" data-accetta="giunto" data-dove="${i}/giunto" ${p.giunto === 'liscio' || p.giunto === 'curvatura' ? '' : `data-scrub="${i}/giunto" data-assi="xy"`} data-testid="casella-${i}/giunto">${I.giunto(p.giunto)}${giuntoNum}</div>`;
  const casellaCosa = (x: Cosa, dove: string): string =>
    x.k === 'linea'
      ? casellaLinea(x, dove, 'linea oggetto adesivo aperture')
      : `<div class="casella sagoma-oggetto piena ${x.k === 'niente' ? 'niente' : ''}" data-accetta="linea oggetto" data-dove="${dove}" data-testid="casella-${dove}"><div class="vivo">${x.k === 'niente' ? '' : miniPezzo(x, 96, 64, stato.seme)}</div></div>`;
  let c: string;
  if (!p.cosa) c = casellaVuota('linea oggetto', `${i}/cosa`);
  else {
    const altre = p.altre ?? [];
    c = `<div class="mazzo">${altre.length ? `<button class="modo" data-modo="${i}" data-testid="modo-${i}">${I.modo(p.modo ?? 'turno')}</button>` : ''}
      ${[p.cosa, ...altre].map((x, j) => casellaCosa(x, j === 0 ? `${i}/cosa` : `${i}/altra${j - 1}`)).join('')}
      <div class="casella vuota sagoma-oggetto piccola" data-accetta="linea oggetto" data-dove="${i}/altra" data-testid="casella-${i}/altra"><svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 3v10M3 8h10" stroke="#a8a29e" stroke-width="1.6"/></svg></div></div>`;
  }
  // Le linee di questa presa che hanno prese loro: un banco più piccolo, rientrato.
  const sotto = [p.cosa, ...(p.altre ?? [])]
    .map((x, j) => {
      if (x?.k !== 'linea' || !x.prese?.length) return '';
      const seg = j === 0 ? 'c' : `a${j - 1}`;
      const slot = j === 0 ? 'cosa' : `altra${j - 1}`;
      return `<div class="prese annidate">${x.prese.map((q, n) => rigaPresa(q, `${i}.${seg}.${n}`)).join('')}
        <div class="riga nuova"><span class="aggancio"></span><div class="casella vuota sagoma-aperture" data-accetta="aperture" data-dove="${i}/${slot}" data-testid="nuova-${i}/${slot}"></div></div></div>`;
    })
    .join('');
  return `<div class="gruppo"><div class="riga ${evidenzia === i ? 'accesa' : ''}" data-riga="${i}" data-testid="riga-${i}">
    <span class="aggancio"></span>${ap}<span class="filo"></span>${q}<span class="filo"></span>${g}<span class="filo"></span>${c}
    <button class="mini togli" data-togli="${i}" data-testid="togli-${i}">${I.togli}</button></div>${sotto}</div>`;
}

function disegnaBanco(): void {
  const el = document.querySelector<HTMLElement>('#montaggio')!;
  const b = stato.base;
  const base = b.k === 'oggetto'
    ? `<div class="casella sagoma-oggetto piena" data-accetta="linea oggetto" data-dove="base" data-testid="casella-base"><div class="vivo">${miniPezzo(b, 96, 64, stato.seme)}</div></div>`
    : casellaLinea(b, 'base', 'linea oggetto adesivo');
  // Su un oggetto già fatto si attacca solo alle fini delle sue linee: la casella nuova prende solo il capo.
  const solo = b.k === 'oggetto' ? 'data-solo="capo"' : '';
  el.innerHTML = `<div class="base">${base}</div>
    <div class="prese">${stato.prese.map((p, i) => rigaPresa(p, `${i}`)).join('')}
    <div class="riga nuova" data-testid="riga-nuova"><span class="aggancio"></span>${casellaVuota('aperture', 'nuova').replace('data-accetta=', `${solo} data-accetta=`)}</div></div>`;
}

let ultimo: Risultato | null = null;
/** Inchiostro vero: il foglio passa dal motore delle penne (Tratto) invece che dal disegno a fil di ferro. */
let inchiostro = false;
let attesaInchiostro = 0;

function disegnaInchiostro(el: HTMLElement, r: Risultato): void {
  const strokes = r.strokes;
  if (!strokes.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of r.tratti) for (const p of t.punti) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const scene: CompositionScene = {
    id: 'banco', title: 'banco', subtitle: '',
    // Un margine attorno al disegno: la penna è larga, il segno non deve uscire dal foglio.
    boundsMm: { x: x0 - 8, y: y0 - 8, width: Math.max(20, x1 - x0) + 16, height: Math.max(20, y1 - y0) + 16 },
    strokes,
  };
  const box = el.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(box.width * dpr);
  canvas.height = Math.round(box.height * dpr);
  canvas.style.width = `${box.width}px`;
  canvas.style.height = `${box.height}px`;
  const c2d = canvas.getContext('2d');
  if (!c2d) return;
  try {
    renderSceneToCanvas(c2d, scene, evaluateScene(scene, undefined, stato.ritocchiPenna as Partial<PenParams> | undefined), { widthPx: box.width, heightPx: box.height, dpr, sheetTone: 'white', paddingMm: 6 });
    el.innerHTML = '';
    el.appendChild(canvas);
  } catch (e) {
    console.error(e);
  }
}
// Sul foglio solo le aperture dove si può ancora attaccare qualcosa dal banco:
// quelle del pezzo di base e la fine di una catena. Le altre farebbero rumore.
function apertureUtili(a: Risultato['aperture'][number]): boolean {
  if (/^a\d+$/.test(a.etichetta)) return true;
  const tutte = [...a.percorso.matchAll(/\/presa([\w]+)\./g)];
  if (tutte.length === 0) return true;
  const via = tutte[tutte.length - 1][1].replace(/_/g, '.');
  return a.etichetta === 'fine' && presaA(via)?.aperture === 'capo';
}
function disegnaFoglio(): void {
  const el = document.querySelector<HTMLElement>('#foglio')!;
  const r = el.getBoundingClientRect();
  try {
    ultimo = valutaBanco(stato, salvati);
    if (inchiostro) {
      const r0 = ultimo;
      clearTimeout(attesaInchiostro);
      attesaInchiostro = window.setTimeout(() => disegnaInchiostro(el, r0), regola || nodoPreso ? 400 : 30);
      if (el.querySelector('canvas')) return;
    }
    el.innerHTML = svgDi(ultimo, { w: Math.max(200, r.width), h: Math.max(200, r.height), aperture: true, evidenzia, margine: 0.1, mostra: apertureUtili, spessore: stato.ritocchiPenna?.baseWidthMm ?? PENNE[stato.penna ?? 0].mm, minimo: 60 });
    const prob = ultimo.problemi.length;
    const n = ultimo.tratti.length;
    document.querySelector<HTMLElement>('#conto')!.innerHTML = `<svg viewBox="0 0 20 14" width="18" height="13"><path d="M1 12C6 2 12 2 19 6" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>${n}`;
    document.querySelector<HTMLElement>('#conto')!.classList.toggle('tanti', n > 3000);
    document.querySelector<HTMLElement>('#problemi')!.innerHTML = prob ? `<span title="${ultimo.problemi.map((p) => p.testo).join('\n').replace(/"/g, '&quot;')}">⚠ ${prob}</span>` : '';
  } catch (e) {
    el.innerHTML = `<p class="errore">${String(e)}</p>`;
  }
}

function disegna(): void {
  if (lavagna) queueMicrotask(disegnaLavagna);
  document.querySelectorAll<HTMLElement>('[data-penna]').forEach((b) => b.classList.toggle('scelta', +b.dataset.penna! === (stato.penna ?? 0)));
  disegnaBanco();
  disegnaFoglio();
}

// ---------------------------------------------------------------- dove è un pezzo nello stato

// Indirizzi: una presa è "0", "0.c.1" (presa 1 della linea messa nella presa 0),
// "0.a0.2" (presa 2 della prima linea in più della presa 0). Una casella è "<presa>/<cosa>".
const cosaDi = (p: Presa | null | undefined, seg: string): Cosa | null =>
  !p ? null : seg === 'c' ? p.cosa : seg.startsWith('a') ? (p.altre?.[+seg.slice(1)] ?? null) : null;

function presaA(via: string): Presa | null {
  const s = via.split('.');
  let p: Presa | null = stato.prese[+s[0]] ?? null;
  for (let k = 1; k + 1 < s.length && p; k += 2) {
    const c = cosaDi(p, s[k]);
    p = c?.k === 'linea' ? (c.prese?.[+s[k + 1]] ?? null) : null;
  }
  return p;
}

/** La lista di prese in cui sta la presa `via`. */
function listaDi(via: string): Presa[] | null {
  const s = via.split('.');
  if (s.length === 1) return stato.prese;
  const c = cosaDi(presaA(s.slice(0, -2).join('.')), s[s.length - 2]);
  return c?.k === 'linea' ? (c.prese ??= []) : null;
}

const separa = (dove: string): [string, string] => {
  const i = dove.lastIndexOf('/');
  return [dove.slice(0, i), dove.slice(i + 1)];
};
const segDi = (k: string): string | null => (k === 'cosa' ? 'c' : /^altra\d+$/.test(k) ? `a${k.slice(5)}` : null);

function pezzoLineaA(dove: string): PezzoLinea | null {
  if (dove === 'base') return stato.base.k === 'linea' ? stato.base : null;
  const [via, k] = separa(dove);
  const seg = segDi(k);
  const c = seg ? cosaDi(presaA(via), seg) : null;
  return c?.k === 'linea' ? c : null;
}

function incastra(tipo: Tipo, valore: string, dove: string): void {
  cambia(() => {
    if (tipo === 'adesivo') {
      const l = pezzoLineaA(dove);
      if (!l || l.forma === 'puntino') return;
      if (valore === 'tremolio') l.tremolio = Math.min(3, (l.tremolio ?? 0) + 1);
      else if (valore === 'punta' || valore === 'pancia') l.spessore = valore;
      else if (valore === 'distanze') l.distanze = true;
      else l.cresce = valore === 'cresce' ? 0.6 : -0.6;
      return;
    }
    if (dove === 'foglio') {
      // Lasciato sul disegno: un'apertura apre una presa nuova; una linea o un oggetto
      // va nella prima presa vuota, o in una presa nuova (corona sul puntino, in fondo sulle altre linee).
      if (tipo === 'aperture') {
        if (stato.base.k === 'oggetto' && valore !== 'capo') return;
        stato.prese.push(nuovaPresa(valore as TipoAperture));
        evidenzia = `${stato.prese.length - 1}`;
        return;
      }
      if (tipo !== 'linea' && tipo !== 'oggetto') return;
      const cosa: Cosa = tipo === 'linea' ? nuovaLinea(valore as FormaPezzo) : valore === '∅' ? { k: 'niente' } : { k: 'oggetto', nome: valore };
      let p = stato.prese.find((x) => !x.cosa);
      if (!p) {
        p = nuovaPresa(stato.base.k === 'linea' && stato.base.forma === 'puntino' ? 'corona' : 'capo');
        stato.prese.push(p);
      }
      p.cosa = cosa;
      evidenzia = `${stato.prese.indexOf(p)}`;
      return;
    }
    if (dove === 'base') {
      if (tipo === 'linea') stato.base = nuovaLinea(valore as FormaPezzo);
      if (tipo === 'oggetto' && valore !== '∅') {
        stato.base = { k: 'oggetto', nome: valore };
        // Le prese a corona o a fila non hanno dove stare su un oggetto: restano solo quelle al capo.
        stato.prese = stato.prese.filter((p) => p.aperture === 'capo');
      }
      return;
    }
    if (dove === 'nuova') {
      if (tipo === 'aperture') stato.prese.push(nuovaPresa(valore as TipoAperture));
      evidenzia = `${stato.prese.length - 1}`;
      return;
    }
    const [via, k] = separa(dove);
    const p = presaA(via);
    if (!p) return;
    // Un'apertura lasciata su una linea già montata: quella linea ha ora le sue prese.
    const linea = pezzoLineaA(dove);
    if (tipo === 'aperture' && linea && k !== 'aperture') {
      (linea.prese ??= []).push(nuovaPresa(valore as TipoAperture));
      evidenzia = `${via}.${segDi(k)}.${linea.prese.length - 1}`;
      return;
    }
    if (k === 'aperture' && tipo === 'aperture') {
      const q = nuovaPresa(valore as TipoAperture);
      p.aperture = q.aperture;
      p.quante = q.quante;
    }
    if (k === 'quali' && tipo === 'quali') p.quali = valore as QualiPezzo;
    if (k === 'giunto' && tipo === 'giunto') p.giunto = valore as GiuntoPezzo;
    const nuova = (): Cosa => (tipo === 'linea' ? nuovaLinea(valore as FormaPezzo) : valore === '∅' ? { k: 'niente' } : { k: 'oggetto', nome: valore });
    if (k === 'cosa') p.cosa = nuova();
    if (k === 'altra') (p.altre ??= []).push(nuova());
    else if (k.startsWith('altra') && p.altre) p.altre[+k.slice(5)] = nuova();
  });
}

// ---------------------------------------------------------------- la lavagnetta dei grafici
// Due grafici della linea: dove gira (sotto lo zero gira dall'altra parte) e lo spessore.
// Ogni punto si trascina; un clic sul punto cambia la sua continuità (■ salto, ◆ spigolo,
// ● liscio, ◎ liscio in curvatura); un clic sul tratto tra due punti cambia il modo del tratto
// (auto, dritto, morbido, a gradino); doppio clic sul fondo aggiunge un punto, sul punto lo toglie.

type Nodo = Grafico[number];
const CONT: NonNullable<Nodo['continuity']>[] = ['step', 'C0', 'C1', 'C2'];
const SPAN: NonNullable<Nodo['spanMode']>[] = ['auto', 'linear', 'smooth', 'step'];
const SCALE = { gira: { min: -3, max: 5 }, larg: { min: 0, max: 2.5 } } as const;
let lavagna: string | null = null;

const piatto = (v: number): Grafico => [
  { u: 0, v, continuity: 'C2', spanMode: 'auto' },
  { u: 1, v, continuity: 'C2', spanMode: 'auto' },
];

function graficoDi(l: PezzoLinea, k: 'gira' | 'larg'): Grafico {
  if (k === 'gira') return l.gira ?? (FORME[l.forma].lungo ? FORME[l.forma].lungo!.map((n) => ({ ...n, continuity: 'C2' as const, spanMode: 'auto' as const })) : piatto(1));
  return l.larg ?? (l.spessore ? SPESSORI[l.spessore].map((n) => ({ ...n })) : piatto(1));
}

const GW = 420, GH = 120;
function striscia(l: PezzoLinea, k: 'gira' | 'larg'): string {
  const g = graficoDi(l, k);
  const { min, max } = SCALE[k];
  const X = (u: number) => 10 + u * (GW - 20);
  const Y = (v: number) => GH - 10 - ((v - min) / (max - min)) * (GH - 20);
  let curva = '';
  for (let i = 0; i <= 120; i++) curva += `${i ? 'L' : 'M'}${X(i / 120).toFixed(1)} ${Y(leggiGrafico(g, i / 120, 1)).toFixed(1)}`;
  const zero = k === 'gira' ? `<path d="M10 ${Y(0)}H${GW - 10}" stroke="#d6d3d1" stroke-dasharray="3 3"/>` : '';
  const forma = (n: Nodo, x: number, y: number) => {
    const c = n.continuity ?? 'C1';
    if (c === 'step') return `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="#111214"/>`;
    if (c === 'C0') return `<path d="M${x} ${y - 6}l6 6-6 6-6-6z" fill="#111214"/>`;
    if (c === 'C1') return `<circle cx="${x}" cy="${y}" r="5.5" fill="#111214"/>`;
    return `<circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="#111214" stroke-width="2"/><circle cx="${x}" cy="${y}" r="2" fill="#111214"/>`;
  };
  const tratti = g.slice(0, -1).map((n, i) => {
    const m = (n.u + g[i + 1].u) / 2;
    const sm = n.spanMode ?? 'auto';
    const glifo = sm === 'linear' ? 'M-6 4L6 -4' : sm === 'smooth' ? 'M-6 4C-2 4 2 -4 6 -4' : sm === 'step' ? 'M-6 4H0V-4H6' : 'M-6 3C-3 3 -2 -1 0 0S3 -3 6 -3';
    return `<g class="tratto-graf" data-tratto="${k}/${i}" transform="translate(${X(m)} ${GH - 4})"><rect x="-9" y="-7" width="18" height="12" fill="transparent"/><path d="${glifo}" stroke="#78716c" stroke-width="1.4" fill="none"/></g>`;
  }).join('');
  const nodi = g.map((n, i) => `<g class="nodo" data-nodo="${k}/${i}">${forma(n, X(n.u), Y(n.v))}</g>`).join('');
  const icona = k === 'gira' ? I.aperture('capo').replace('width="64" height="48"', 'width="34" height="26"') : I.adesivo('punta');
  return `<div class="striscia"><span class="icona-striscia">${icona}</span><svg class="graf" data-graf="${k}" viewBox="0 0 ${GW} ${GH}" width="${GW}" height="${GH}">
    <rect x="0" y="0" width="${GW}" height="${GH}" fill="#fafaf9"/>${zero}<path d="${curva}" stroke="#111214" stroke-width="1.6" fill="none"/>${tratti}${nodi}</svg>
    <button class="mini azzera" data-azzera="${k}" title="come prima">${I.togli}</button></div>`;
}

// La lavagnetta della penna: ogni numero della penna è una barra da trascinare.
// Il martello ("rompi la penna") allarga tutti i limiti di dieci volte.
function lavagnaPenna(): string {
  const id = PENNE[stato.penna ?? 0].id;
  const base = PEN_PRESETS[id] as unknown as Record<string, unknown>;
  const rit = stato.ritocchiPenna ?? {};
  const riga = (k: string, v0: number, nome: string): string => {
    const v = rit[k] ?? v0;
    const tetto = Math.max(1, Math.abs(v0) * 3) * (stato.rompi ? 10 : 1);
    const pct = Math.max(0, Math.min(100, (v / tetto) * 100));
    return `<div class="riga-penna ${k in rit ? 'mossa' : ''}" data-scrub="penna/${k}" data-testid="penna-${k}" title="${k}"><span class="nome-penna">${nome}</span><span class="barra"><span style="width:${pct}%"></span><i style="left:${Math.min(100, (v0 / tetto) * 100)}%"></i></span><span class="val">${+v.toFixed(3)}</span></div>`;
  };
  // Solo i numeri che questa penna usa (diversi da zero); col martello tutti.
  const usa = (k: string) => typeof base[k] === 'number' && (stato.rompi || base[k] !== 0 || k in rit);
  const visti = new Set<string>();
  let righe = GRUPPI_PENNA.map(({ gruppo, numeri }) => {
    const r = Object.entries(numeri).filter(([k]) => usa(k)).map(([k, nome]) => { visti.add(k); return riga(k, base[k] as number, nome); }).join('');
    return r ? `<div class="gruppo-penna"><div class="titolo-gruppo">${gruppo}</div>${r}</div>` : '';
  }).join('');
  const altri = Object.keys(base).filter((k) => usa(k) && !visti.has(k));
  if (altri.length) righe += `<div class="gruppo-penna"><div class="titolo-gruppo">altro</div>${altri.map((k) => riga(k, base[k] as number, k)).join('')}</div>`;
  return `<div class="penna-testa"><span class="penna-icona" style="--d:${4 + PENNE[stato.penna ?? 0].mm * 7}px"></span>
    <button class="tasto ${stato.rompi ? 'scelta' : ''}" data-rompi="1" data-testid="rompi-penna" title="rompi la penna"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 20l9-9M11 5l5-2 5 5-2 5-3 1-5-5z" stroke="currentColor" stroke-width="1.8" fill="none"/></svg></button>
    <button class="tasto" data-azzera-penna="1" title="come prima">${I.togli}</button></div><div class="righe-penna">${righe}</div>`;
}

// Un tratto di prova con la penna e i suoi numeri: si vede subito che cosa cambia mentre si trascina.
let attesaProva = 0;
function tratteggiaProva(c: HTMLCanvasElement): void {
  const w = 534, h = 90, dpr = window.devicePixelRatio || 1;
  c.width = w * dpr; c.height = h * dpr; c.style.width = `${w}px`; c.style.height = `${h}px`;
  clearTimeout(attesaProva);
  attesaProva = window.setTimeout(() => {
    const prova = nuovaLinea('onda');
    prova.lung = 7;
    const r = valutaBanco({ base: prova, prese: [], seme: stato.seme, penna: stato.penna }, salvati);
    const pt = r.tratti.flatMap((t) => t.punti);
    const xs = pt.map((q) => q.x), ys = pt.map((q) => q.y);
    const x0 = Math.min(...xs) - 6, y0 = Math.min(...ys) - 6;
    const scene: CompositionScene = { id: 'prova', title: '', subtitle: '', boundsMm: { x: x0, y: y0, width: Math.max(...xs) + 6 - x0, height: Math.max(...ys) + 6 - y0 }, strokes: r.strokes };
    const c2d = c.getContext('2d');
    if (!c2d) return;
    try {
      renderSceneToCanvas(c2d, scene, evaluateScene(scene, undefined, stato.ritocchiPenna as Partial<PenParams> | undefined), { widthPx: w, heightPx: h, dpr, sheetTone: 'white', paddingMm: 1 });
    } catch (e) { console.error(e); }
  }, regola ? 120 : 0);
}

function disegnaLavagna(): void {
  const el = document.querySelector<HTMLElement>('#lavagna')!;
  if (lavagna === 'penna') {
    el.hidden = false;
    el.innerHTML = `<div><canvas id="prova-penna" data-testid="prova-penna"></canvas>${lavagnaPenna()}</div><button class="mini chiudi" data-testid="chiudi-lavagna">${I.togli}</button>`;
    tratteggiaProva(el.querySelector<HTMLCanvasElement>('#prova-penna')!);
    return;
  }
  const l = lavagna ? pezzoLineaA(lavagna) : null;
  if (!l) { el.hidden = true; lavagna = null; return; }
  el.hidden = false;
  el.innerHTML = `<div class="colonna"><div class="vivo-grande">${miniPezzo(l, 150, 110, stato.seme)}</div>${tavolettaForma(l)}</div><div>${striscia(l, 'gira')}${striscia(l, 'larg')}</div><button class="mini chiudi" data-testid="chiudi-lavagna">${I.togli}</button>`;
}

// La tavoletta della forma: i punti della linea prima che si allunghi e si pieghi.
// Si trascinano; un clic cambia la continuità (◆ spigolo, ● liscio, ◎ liscio in curvatura);
// doppio clic sul fondo aggiunge un punto nel tratto più vicino, sul punto lo toglie.
const FW = 170, FH = 120, FX0 = -2, FX1 = 12, FY = 6;
const fx = (x: number) => ((x - FX0) / (FX1 - FX0)) * FW;
const fy = (y: number) => FH / 2 - (y / FY) * (FH / 2);
const puntiDi = (l: PezzoLinea): NonNullable<PezzoLinea['punti']> => l.punti?.length ? l.punti.map((p) => ({ ...p })) : [{ x: 0, y: 0, continuita: 'liscio-in-curvatura' }, { x: 10, y: 0, continuita: 'liscio-in-curvatura' }];
const CONT_P = ['spigolo', 'liscio', 'liscio-in-curvatura'] as const;

function tavolettaForma(l: PezzoLinea): string {
  const pts = puntiDi(l);
  let curva = '';
  try {
    const r = valutaForma(pts);
    curva = r.tratti.map((t) => t.punti.map((p, i) => `${i ? 'L' : 'M'}${fx(p.x).toFixed(1)} ${fy(p.y).toFixed(1)}`).join('')).join('');
  } catch { /* forma non valida: si vedono solo i punti */ }
  const scheletro = pts.map((p, i) => `${i ? 'L' : 'M'}${fx(p.x).toFixed(1)} ${fy(p.y).toFixed(1)}`).join('');
  const segno = (p: (typeof pts)[number], i: number) => {
    const x = fx(p.x), y = fy(p.y), c = p.continuita ?? 'liscio-in-curvatura';
    const f = c === 'spigolo' ? `<path d="M${x} ${y - 6}l6 6-6 6-6-6z" fill="#111214"/>`
      : c === 'liscio' ? `<circle cx="${x}" cy="${y}" r="5.5" fill="#111214"/>`
      : `<circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="#111214" stroke-width="2"/><circle cx="${x}" cy="${y}" r="2" fill="#111214"/>`;
    return `<g class="nodo" data-punto="${i}" data-testid="punto-${i}">${f}</g>`;
  };
  return `<svg class="graf forma-pad" data-forma="1" viewBox="0 0 ${FW} ${FH}" width="${FW}" height="${FH}">
    <rect width="${FW}" height="${FH}" fill="#fafaf9"/><path d="${scheletro}" stroke="#d6d3d1" stroke-dasharray="3 3" fill="none"/>
    <path d="${curva}" stroke="#111214" stroke-width="1.6" fill="none"/>${pts.map(segno).join('')}</svg>`;
}

let puntoPreso: { i: number; x: number; y: number; prima: string; mosso: boolean } | null = null;

function avviaForma(): void {
  const el = document.querySelector<HTMLElement>('#lavagna')!;
  const mm = (svg: SVGSVGElement, e: MouseEvent) => {
    const r = svg.getBoundingClientRect();
    return {
      x: +(FX0 + ((e.clientX - r.left) / r.width) * (FX1 - FX0)).toFixed(2),
      y: +(-(((e.clientY - r.top) / r.height) * FH - FH / 2) / (FH / 2) * FY).toFixed(2),
    };
  };
  el.addEventListener('pointerdown', (e) => {
    const n = (e.target as Element).closest<SVGGElement>('[data-punto]');
    if (!n) return;
    e.preventDefault();
    e.stopPropagation();
    puntoPreso = { i: +n.dataset.punto!, x: e.clientX, y: e.clientY, prima: JSON.stringify(stato), mosso: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!puntoPreso || !lavagna) return;
    if (!puntoPreso.mosso && Math.hypot(e.clientX - puntoPreso.x, e.clientY - puntoPreso.y) < 3) return;
    puntoPreso.mosso = true;
    const l = pezzoLineaA(lavagna)!;
    const pts = puntiDi(l);
    const svg = el.querySelector<SVGSVGElement>('[data-forma]')!;
    const q = mm(svg, e);
    pts[puntoPreso.i] = { ...pts[puntoPreso.i], x: Math.max(FX0, Math.min(FX1, q.x)), y: Math.max(-FY, Math.min(FY, q.y)) };
    l.punti = pts;
    ridisegnaPresto();
  });
  window.addEventListener('pointerup', () => {
    if (!puntoPreso) return;
    if (puntoPreso.mosso) storia.push(puntoPreso.prima);
    else if (lavagna) {
      const i = puntoPreso.i;
      cambia(() => {
        const l = pezzoLineaA(lavagna!)!;
        const pts = puntiDi(l);
        pts[i].continuita = CONT_P[(CONT_P.indexOf(pts[i].continuita ?? 'liscio-in-curvatura') + 1) % 3];
        l.punti = pts;
      });
    }
    puntoPreso = null;
  });
  el.addEventListener('dblclick', (e) => {
    const t = e.target as Element;
    const svg = t.closest<SVGSVGElement>('[data-forma]');
    if (!svg || !lavagna) return;
    const n = t.closest<SVGGElement>('[data-punto]');
    cambia(() => {
      const l = pezzoLineaA(lavagna!)!;
      const pts = puntiDi(l);
      if (n) {
        if (pts.length > 2) pts.splice(+n.dataset.punto!, 1);
      } else {
        // Il punto nuovo va nel tratto più vicino.
        const q = mm(svg, e);
        let migliore = 1, dist = Infinity;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
          const t2 = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L));
          const d = Math.hypot(a.x + t2 * dx - q.x, a.y + t2 * dy - q.y);
          if (d < dist) { dist = d; migliore = i; }
        }
        pts.splice(migliore, 0, { x: q.x, y: q.y, continuita: 'liscio-in-curvatura' });
      }
      l.punti = pts;
    });
  });
}

let nodoPreso: { k: 'gira' | 'larg'; i: number; x: number; y: number; prima: string; mosso: boolean } | null = null;

function avviaLavagna(): void {
  const el = document.querySelector<HTMLElement>('#lavagna')!;
  const pos = (svg: SVGSVGElement, e: MouseEvent, k: 'gira' | 'larg') => {
    const r = svg.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, ((e.clientX - r.left) / r.width * GW - 10) / (GW - 20)));
    const { min, max } = SCALE[k];
    const v = min + ((GH - 10 - (e.clientY - r.top) / r.height * GH) / (GH - 20)) * (max - min);
    return { u, v: Math.max(min, Math.min(max, v)) };
  };
  el.addEventListener('pointerdown', (e) => {
    const n = (e.target as Element).closest<SVGGElement>('[data-nodo]');
    if (!n) return;
    e.preventDefault();
    e.stopPropagation();
    const [k, i] = n.dataset.nodo!.split('/');
    nodoPreso = { k: k as 'gira' | 'larg', i: +i, x: e.clientX, y: e.clientY, prima: JSON.stringify(stato), mosso: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!nodoPreso || !lavagna) return;
    if (!nodoPreso.mosso && Math.hypot(e.clientX - nodoPreso.x, e.clientY - nodoPreso.y) < 3) return;
    nodoPreso.mosso = true;
    const l = pezzoLineaA(lavagna)!;
    const g = graficoDi(l, nodoPreso.k).map((x) => ({ ...x }));
    const svg = el.querySelector<SVGSVGElement>(`[data-graf="${nodoPreso.k}"]`)!;
    const { u, v } = pos(svg, e, nodoPreso.k);
    const i = nodoPreso.i;
    const lo = i === 0 ? 0 : g[i - 1].u + 0.01, hi = i === g.length - 1 ? 1 : g[i + 1].u - 0.01;
    g[i].v = +v.toFixed(2);
    g[i].u = i === 0 ? 0 : i === g.length - 1 ? 1 : +Math.max(lo, Math.min(hi, u)).toFixed(3);
    l[nodoPreso.k] = g;
    ridisegnaPresto();
  });
  window.addEventListener('pointerup', () => {
    if (!nodoPreso) return;
    if (nodoPreso.mosso) storia.push(nodoPreso.prima);
    else if (lavagna) {
      const { k, i } = nodoPreso;
      cambia(() => {
        const l = pezzoLineaA(lavagna!)!;
        const g = graficoDi(l, k).map((x) => ({ ...x }));
        g[i].continuity = CONT[(CONT.indexOf(g[i].continuity ?? 'C1') + 1) % 4];
        l[k] = g;
      });
    }
    nodoPreso = null;
  });
  el.addEventListener('click', (e) => {
    const t = e.target as Element;
    const tr = t.closest<SVGGElement>('[data-tratto]');
    if (tr && lavagna) {
      const [k, i] = tr.dataset.tratto!.split('/') as ['gira' | 'larg', string];
      cambia(() => {
        const l = pezzoLineaA(lavagna!)!;
        const g = graficoDi(l, k).map((x) => ({ ...x }));
        g[+i].spanMode = SPAN[(SPAN.indexOf(g[+i].spanMode ?? 'auto') + 1) % 4];
        l[k] = g;
      });
    }
    const az = t.closest<HTMLElement>('[data-azzera]');
    if (az && lavagna) cambia(() => { const l = pezzoLineaA(lavagna!)!; delete l[az.dataset.azzera as 'gira' | 'larg' | 'punti']; });
    if (t.closest('.chiudi')) { lavagna = null; disegnaLavagna(); }
    if (t.closest('[data-rompi]')) cambia(() => { stato.rompi = !stato.rompi; });
    if (t.closest('[data-azzera-penna]')) cambia(() => { stato.ritocchiPenna = undefined; });
  });
  el.addEventListener('dblclick', (e) => {
    const t = e.target as Element;
    if (!lavagna) return;
    const n = t.closest<SVGGElement>('[data-nodo]');
    const svg = t.closest<SVGSVGElement>('[data-graf]');
    if (!svg) return;
    const k = svg.dataset.graf as 'gira' | 'larg';
    cambia(() => {
      const l = pezzoLineaA(lavagna!)!;
      const g = graficoDi(l, k).map((x) => ({ ...x }));
      if (n) {
        const i = +n.dataset.nodo!.split('/')[1];
        if (i > 0 && i < g.length - 1) g.splice(i, 1);
      } else {
        const { u, v } = pos(svg, e, k);
        const j = g.findIndex((x) => x.u > u);
        if (j > 0) g.splice(j, 0, { u: +u.toFixed(3), v: +v.toFixed(2), continuity: 'C2', spanMode: 'auto' });
      }
      l[k] = g;
    });
  });
}

// ---------------------------------------------------------------- trascinare dal cassetto

let fantasma: HTMLElement | null = null;
let preso: { tipo: Tipo; valore: string } | null = null;

function caselleCheAccettano(tipo: Tipo): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-accetta]')].filter(
    (c) => c.dataset.accetta!.split(' ').includes(tipo) && (!c.dataset.solo || !preso || c.dataset.solo.split(' ').includes(preso.valore)),
  );
}

function casellaSotto(x: number, y: number): HTMLElement | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-accetta]');
  return el && preso && el.dataset.accetta!.split(' ').includes(preso.tipo) && (!el.dataset.solo || el.dataset.solo.split(' ').includes(preso.valore)) ? el : null;
}

function iniziaPresa(e: PointerEvent, pezzo: HTMLElement): void {
  e.preventDefault();
  preso = { tipo: pezzo.dataset.tipo as Tipo, valore: pezzo.dataset.valore! };
  fantasma = pezzo.cloneNode(true) as HTMLElement;
  fantasma.classList.add('fantasma');
  document.body.appendChild(fantasma);
  muoviFantasma(e.clientX, e.clientY);
  document.body.dataset.preso = preso.tipo;
  for (const c of caselleCheAccettano(preso.tipo)) c.classList.add('attende');
}

function muoviFantasma(x: number, y: number): void {
  if (!fantasma) return;
  fantasma.style.left = `${x}px`;
  fantasma.style.top = `${y}px`;
  document.querySelectorAll('.sopra').forEach((c) => c.classList.remove('sopra'));
  casellaSotto(x, y)?.classList.add('sopra');
}

function lasciaPresa(x: number, y: number): void {
  if (!preso) return;
  const c = casellaSotto(x, y);
  fantasma?.remove();
  fantasma = null;
  delete document.body.dataset.preso;
  document.querySelectorAll('.attende,.sopra').forEach((el) => el.classList.remove('attende', 'sopra'));
  const p = preso;
  preso = null;
  if (c) incastra(p.tipo, p.valore, c.dataset.dove!);
}

// ---------------------------------------------------------------- regolare trascinando

let regola: { dove: string; x: number; y: number; prima: string; mosso: boolean } | null = null;

function applicaScrub(dove: string, dx: number, dy: number, base: Stato): void {
  stato = JSON.parse(JSON.stringify(base)) as Stato;
  const [via, k] = separa(dove);
  if (via === 'penna') {
    const v0 = (PEN_PRESETS[PENNE[stato.penna ?? 0].id] as unknown as Record<string, number>)[k];
    const tetto = Math.max(1, Math.abs(v0) * 3) * (stato.rompi ? 10 : 1);
    const prima = stato.ritocchiPenna?.[k] ?? v0;
    const v = Math.max(0, Math.min(tetto, prima + (dx / 260) * tetto));
    stato.ritocchiPenna = { ...(stato.ritocchiPenna ?? {}), [k]: Number.isInteger(v0) && Math.abs(v0) >= 2 ? Math.round(v) : +v.toFixed(4) };
    return;
  }
  const lin = pezzoLineaA(dove);
  if (lin) {
    lin.lung = Math.max(0.3, Math.min(8, +(lin.lung * Math.exp(dx / 160)).toFixed(2)));
    if (lin.forma !== 'dritta' || dy !== 0) lin.piega = Math.round(Math.max(-720, Math.min(720, lin.piega - dy * 1.5)));
    return;
  }
  const p = presaA(via);
  if (!p) return;
  if (k === 'aperture') {
    p.quante = Math.max(1, Math.min(48, Math.round(p.quante + dx / 12)));
    // In verticale: verso dove guardano (fila) o di quanto ruota (corona).
    if (dy) p.dir = Math.round(((p.dir ?? (p.aperture === 'fila' ? 90 : 0)) - dy) % 360);
  }
  if (k === 'da') p.da = Math.max(0, Math.min((p.a ?? (p.aperture === 'fila' ? 88 : 100)) - 1, Math.round((p.da ?? (p.aperture === 'fila' ? 12 : 0)) + dx / 3)));
  if (k === 'a') p.a = Math.min(100, Math.max((p.da ?? (p.aperture === 'fila' ? 12 : 0)) + 1, Math.round((p.a ?? (p.aperture === 'fila' ? 88 : 100)) + dx / 3)));
  if (k === 'volte') {
    // Un oggetto attaccato alle fini si moltiplica a ogni giro: lì la catena si ferma a 3 (la catena diventa rossa).
    const tetto = [p.cosa, ...(p.altre ?? [])].some((c) => c?.k === 'oggetto') ? 3 : 24;
    p.volte = Math.max(1, Math.min(tetto, Math.round(p.volte + dx / 14)));
  }
  if (k === 'giunto') {
    if (p.giunto === 'stacco') p.distanza = Math.max(0, Math.min(12, +(p.distanza + dx / 30).toFixed(1)));
    p.angolo = Math.max(-90, Math.min(90, Math.round(p.angolo - dy / 2 + (p.giunto === 'spigolo' ? dx / 3 : 0))));
  }
}

let attesa = 0;
function ridisegnaPresto(): void {
  if (attesa) return;
  attesa = requestAnimationFrame(() => {
    attesa = 0;
    disegna();
  });
}

// ---------------------------------------------------------------- eventi

function avvia(): void {
  document.querySelector<HTMLElement>('#banco')!.innerHTML = `
    <header>
      <span class="marchio">hand</span>
      <button id="indietro" class="tasto" data-testid="indietro" title="indietro">${I.indietro}</button>
      <button id="seme" class="tasto" data-testid="seme" title="un altro tiro">${I.dado(3)}</button>
      <button id="nelcassetto" class="tasto" data-testid="metti-nel-cassetto" title="metti nel cassetto">${I.scatola}</button>
      <button id="svuota" class="tasto" data-testid="svuota" title="ricomincia">${I.vuota}</button>
      <span class="penne">${PENNE.map((p, i) => `<button class="tasto penna" data-penna="${i}" data-testid="penna-${i}" title="${p.id}"><span style="width:${4 + p.mm * 7}px;height:${4 + p.mm * 7}px"></span></button>`).join('')}</span>
      <button class="tasto" id="inchiostro" data-testid="inchiostro" title="inchiostro vero"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3C9 8 6 11 6 15a6 6 0 0012 0c0-4-3-7-6-12z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>
      <span id="conto" data-testid="conto" title="tratti"></span>
      <span id="problemi"></span>
    </header>
    <aside id="cassetto"></aside>
    <main><div id="foglio" data-testid="foglio" data-accetta="aperture linea oggetto" data-dove="foglio"></div><section id="montaggio" data-testid="banco"></section></main>
    <div id="lavagna" data-testid="lavagna" hidden></div>`;

  disegnaCassetto();
  disegna();
  avviaLavagna();
  avviaForma();

  const banco = document.querySelector<HTMLElement>('#banco')!;
  banco.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    const pezzo = t.closest<HTMLElement>('.pezzo');
    if (pezzo && !t.closest('input,[data-rinomina]')) return iniziaPresa(e, pezzo);
    if (t.closest('button')) return;
    const s = t.closest<HTMLElement>('.maniglia') ?? t.closest<HTMLElement>('[data-scrub]');
    if (s) {
      e.preventDefault();
      regola = { dove: s.dataset.scrub!, x: e.clientX, y: e.clientY, prima: JSON.stringify(stato), mosso: false };
      document.body.dataset.regola = '1';
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (preso) return muoviFantasma(e.clientX, e.clientY);
    if (regola) {
      const dx = e.clientX - regola.x, dy = e.clientY - regola.y;
      if (!regola.mosso && Math.hypot(dx, dy) < 3) return;
      regola.mosso = true;
      applicaScrub(regola.dove, dx, dy, JSON.parse(regola.prima));
      ridisegnaPresto();
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (preso) return lasciaPresa(e.clientX, e.clientY);
    if (regola) {
      if (regola.mosso) storia.push(regola.prima);
      regola = null;
      delete document.body.dataset.regola;
    }
  });
  banco.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (t.dataset.grafici) { lavagna = t.dataset.grafici; disegnaLavagna(); return; }
    if (t.dataset.dado) cambia(() => { const l = pezzoLineaA(t.dataset.dado!); if (l) l.caso = ((l.caso + 1) % 4) as PezzoLinea['caso']; });
    if (t.dataset.specchio) cambia(() => { const l = pezzoLineaA(t.dataset.specchio!); if (l) l.specchio = ((l.specchio + 1) % 4) as PezzoLinea['specchio']; });
    if (t.dataset.stacca) cambia(() => {
      const parti = t.dataset.stacca!.split('/');
      const chi = parti.pop();
      const l = pezzoLineaA(parti.join('/'));
      if (!l) return;
      if (chi === 'tremolio') l.tremolio = 0;
      else if (chi === 'spessore') delete l.spessore;
      else if (chi === 'distanze') delete l.distanze;
      else l.cresce = 0;
    });
    if (t.dataset.modo) cambia(() => {
      const p = presaA(t.dataset.modo!);
      if (!p) return;
      const giro: ModoScelta[] = ['turno', 'caso', 'ordine'];
      p.modo = giro[(giro.indexOf(p.modo ?? 'turno') + 1) % 3];
    });
    if (t.dataset.togli) cambia(() => {
      const via = t.dataset.togli!;
      listaDi(via)?.splice(+via.split('.').pop()!, 1);
      evidenzia = null;
    });
  });
  banco.addEventListener('pointerover', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('.riga[data-riga]');
    const n = r ? r.dataset.riga! : null;
    if (n !== evidenzia && !regola && !preso) {
      evidenzia = n;
      document.querySelectorAll('.riga.accesa').forEach((x) => x.classList.remove('accesa'));
      r?.classList.add('accesa');
      disegnaFoglio();
    }
  });
  document.querySelector('#indietro')!.addEventListener('click', () => {
    const s = storia.pop();
    if (s) { stato = JSON.parse(s); disegna(); }
  });
  document.querySelector('header')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-penna]');
    if (!b) return;
    // Un clic su un'altra penna la sceglie; un clic sulla penna già scelta apre i suoi numeri.
    if (+b.dataset.penna! === (stato.penna ?? 0)) { lavagna = lavagna === 'penna' ? null : 'penna'; disegnaLavagna(); return; }
    cambia(() => { stato.penna = +b.dataset.penna!; stato.ritocchiPenna = undefined; });
  });
  document.querySelector('#inchiostro')!.addEventListener('click', (e) => {
    inchiostro = !inchiostro;
    (e.currentTarget as HTMLElement).classList.toggle('scelta', inchiostro);
    const f = document.querySelector<HTMLElement>('#foglio')!;
    f.innerHTML = '';
    disegnaFoglio();
  });
  document.querySelector('#seme')!.addEventListener('click', () => cambia(() => { stato.seme += 1; }));
  document.querySelector('#svuota')!.addEventListener('click', () => cambia(() => { stato = { base: nuovaLinea('puntino'), prese: [], seme: stato.seme }; }));
  document.querySelector('#nelcassetto')!.addEventListener('click', () => {
    const n = nomiSalvati.length + 1;
    const nome = `mio ${n}`;
    Object.assign(salvati, libreriaDi(stato, nome, `${nome}/`, salvati));
    nomiSalvati.unshift(nome);
    disegnaCassetto();
    const nuovo = document.querySelector<HTMLElement>(`[data-valore="${nome}"]`);
    nuovo?.classList.add('appena');
  });
  // Doppio clic sul nome di un oggetto del cassetto: si scrive il nome nuovo.
  document.querySelector('#cassetto')!.addEventListener('dblclick', (e) => {
    const span = (e.target as HTMLElement).closest<HTMLElement>('[data-rinomina]');
    if (!span) return;
    const chiave = span.dataset.rinomina!;
    const inp = document.createElement('input');
    inp.className = 'rinomina';
    inp.value = nomeVisto[chiave] ?? chiave;
    span.replaceWith(inp);
    inp.focus();
    inp.select();
    const fine = () => { if (inp.value.trim()) nomeVisto[chiave] = inp.value.trim(); disegnaCassetto(); };
    inp.addEventListener('keydown', (k) => { if (k.key === 'Enter') inp.blur(); });
    inp.addEventListener('blur', fine);
    inp.addEventListener('pointerdown', (k) => k.stopPropagation());
  });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') document.querySelector<HTMLElement>('#indietro')!.click();
  });
  window.addEventListener('resize', () => disegnaFoglio());
  // Per le prove automatiche.
  (window as unknown as Record<string, unknown>).__BANCO__ = { get stato() { return stato; }, get risultato() { return ultimo; }, FORME };
}

avvia();
