import './segno.css';
import type { Grafico, Punto, Quali, Ritocchi } from '../core/grammatica';
import type { KnotContinuity, SpanInterpMode } from '../core/envelopes';
import type { PaperKind, PaperSheetTone, PenParams, PenStrategyId, Stroke } from '../core/types';
import { buildScenePngFile, buildSceneSvgFile, rasterPxPerMmForDpi, workFileStem } from '../pen/exportScene';
import { inkModeAfterToneChange, isDarkSheetTone } from '../pen/inkRules';
import { PAPER_SHEET_TONES } from '../pen/pigment';
import { paintInk, paintSheet } from '../pen/renderer';
import { PROVENANCE_MAP } from '../studio/provenance';
import { arcoVerso, versoTra } from './arco';
import { TASTI } from './cose';
import { richiesta, scarica, svgLinee } from './esporta';
import { giaInchiostrato, inchiostra, larghezzaPenna } from './inchiostro';
import { leggiGesto } from './mano';
import {
  PARTENZE, aggiungi, conBaffi, conCaso, conFerma, conForma, conGiunto, conGrafico, conGrandezza, conPassaggio, conRami, conScelte, conValore, conValoreAlGiunto, conVolte, curva, dividi,
  graficoDi, leggiValore, numero, riunisci, salto, separa, specchiata, togli, type Mossa, type Modo, type Passaggio4, type Pesata, type Rami,
} from './modello';
import { VALORI_PENNA, cassettoAperto, misura, nomeMossa, nomePenna, pannelloEsporta, pannelloFoglio, pannelloInchiostro, pannelloOggetto, pannelloSegno, tasto } from './pannelli';
import { disegnaFoglio, disegnaSegno, posti, presa } from './palco';
import { BRACCIO, PX_PER_GRADO, casellaIn, disegnaCurve, disegnaGrafici, giuntoIn, maniglie, nodiDi, pentagramma, vDi, yDi, type Pentagramma } from './partitura';
import { FOGLI, eVuoto, foglioNuovo, lavoroNuovo, leggiLavoro, nomeLibero, rinomina, scrivi, usatoDa, type Lavoro } from './stato';
import { FASI, F, S, ascolta, doc, lib, memoria, miniaturaFoglio, mossa, segno, storia, ui, type Fase, type Luogo } from './ui';
import { IC, X, Y, esc, inMm, inquadra, riquadro, vicino, type Riquadro, type Vista } from './vista';

const radice = document.getElementById('hand') as HTMLElement;
radice.innerHTML = `
  <header class="testa"><div class="lato">${tasto('cassetto:lavori', 'I tuoi lavori', IC.lavori)}<input class="nome" data-in="nome-lavoro" aria-label="Nome del lavoro" autocomplete="off"></div>
    <nav class="fasi" aria-label="Fasi">${FASI.map((f) => `<button type="button" data-fa="fase:${f.id}">${IC[f.id]}<span>${f.nome}</span></button>`).join('')}</nav>
    <div class="lato fine"><span class="salvato" role="status"></span>${tasto('annulla', 'Annulla', IC.annulla)}${tasto('ripeti', 'Ripeti', IC.ripeti)}</div></header>
  <div class="mezzo"><main class="palco"><canvas></canvas><svg class="disegno"></svg><div class="sopra"></div><div class="voce" aria-live="polite"></div></main><aside class="accanto" data-fa="fase:foglio" title="Il foglio"></aside></div>
  <section class="banco"></section><div class="cassetto" hidden></div><div class="perche" hidden></div><input type="file" accept=".json,.hand,application/json" hidden>`;
const q = <T extends Element>(s: string): T => radice.querySelector(s) as T;
const palco = q<HTMLElement>('.palco');
const disegno = q<SVGSVGElement>('.disegno');
const telaInk = q<HTMLCanvasElement>('.palco canvas');
const banco = q<HTMLElement>('.banco');
const cassetto = q<HTMLElement>('.cassetto');
const voce = q<HTMLElement>('.voce');
const sopra = q<HTMLElement>('.sopra');
const accanto = q<HTMLElement>('.accanto');
const nomeLavoro = q<HTMLInputElement>('.nome');
const file = q<HTMLInputElement>('input[type=file]');

// --- Vista -------------------------------------------------------------------------

const viste = new Map<string, Vista>();
const suSegno = (): boolean => ui.fase === 'segno' || ui.fase === 'oggetto' || ((ui.fase === 'inchiostro' || ui.fase === 'esporta') && ui.mostra === 'segno');
const chiaveVista = (): string => (suSegno() ? `s:${doc().aperto}` : 'foglio');

function vista(): Vista {
  const k = chiaveVista();
  let v = viste.get(k);
  if (!v) {
    v = inquadraTutto();
    // Finche' il segno e' vuoto non c'e' niente da tenere: la vista nasce col primo tratto.
    if (!suSegno() || S().mosse.length) viste.set(k, v);
  }
  return v;
}

function inquadraTutto(): Vista {
  const w = palco.clientWidth || 400;
  const h = palco.clientHeight || 500;
  if (!suSegno()) {
    const f = doc().foglio;
    // In alto restano la penna in uso e "vedi tutto": il foglio comincia sotto.
    const v = inquadra({ x0: 0, y0: 0, x1: f.larghezza, y1: f.altezza }, w, h - 40, 10, 20);
    return { ...v, oy: v.oy + 40 };
  }
  const r = riquadro(S().tratti.map((t) => t.punti));
  return r ? inquadra(r, w, h, Math.min(64, w * 0.14), 5) : { k: 4, ox: w / 2, oy: h * 0.74 };
}

const mettiVista = (v: Vista): void => {
  viste.set(chiaveVista(), v);
};
function zoom(cx: number, cy: number, z: number, dx = 0, dy = 0): void {
  const v = vista();
  const k = Math.max(0.3, Math.min(60, v.k * z));
  const r = k / v.k;
  mettiVista({ k, ox: cx - (cx - v.ox) * r + dx, oy: cy - (cy - v.oy) * r + dy });
  chiedi('palco');
}

/** Se il disegno e' uscito dallo schermo lo si riprende tutto; altrimenti la vista non si muove da sola. */
function riprendi(): void {
  if (!suSegno()) return;
  const v = vista();
  const r = riquadro(S().tratti.map((t) => t.punti));
  if (!r) return;
  if (X(v, r.x0) < -4 || X(v, r.x1) > palco.clientWidth + 4 || Y(v, r.y1) < -4 || Y(v, r.y0) > palco.clientHeight + 4) mettiVista(inquadraTutto());
}

// --- Ridisegnare -------------------------------------------------------------------

let daFare = new Set<'palco' | 'tutto'>();
function chiedi(cosa: 'palco' | 'tutto'): void {
  if (daFare.size === 0) requestAnimationFrame(ridisegna);
  daFare.add(cosa);
}

let gestoDisegno: Punto[] | null = null;
/** Sta succedendo adesso, sotto il dito. */
let inMano = false;
let penta: Pentagramma | null = null;
let ultimoBanco = '';
let ultimoCassetto = '';

function ridisegna(): void {
  const tutto = daFare.has('tutto');
  daFare = new Set();
  const d = doc();
  if (ui.mossa && !mossa()) ui.mossa = null;
  if (ui.giunto && !mossa(ui.giunto)) ui.giunto = null;
  if (ui.luogo && ui.luogo.tipo !== 'punta' && !mossa(ui.luogo.id)) ui.luogo = null;
  if (tutto) {
    document.body.dataset.fase = ui.fase;
    document.body.dataset.provenanceView = ui.provenienza ? 'on' : 'off';
    for (const b of radice.querySelectorAll<HTMLElement>('.fasi button')) {
      const su = b.dataset.fa === `fase:${ui.fase}`;
      b.classList.toggle('su', su);
      if (su) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    }
    q<HTMLButtonElement>('[data-fa=annulla]').disabled = !storia.puoAnnullare;
    q<HTMLButtonElement>('[data-fa=ripeti]').disabled = !storia.puoRipetere;
    if (document.activeElement !== nomeLavoro) nomeLavoro.value = d.nome;
    metti(banco, pannello(), (h) => (ultimoBanco = h), ultimoBanco);
    cassetto.hidden = !ui.cassetto;
    metti(cassetto, ui.cassetto ? cassettoAperto() : '', (h) => (ultimoCassetto = h), ultimoCassetto);
    metti(sopra, sopraIlPalco(), () => {}, sopra.innerHTML);
  }
  const v = vista();
  const w = palco.clientWidth;
  const h = palco.clientHeight;
  const vera = ui.fase === 'inchiostro' || ui.fase === 'esporta';
  const gesto = gestoDisegno ? `<path d="M${gestoDisegno.map((p) => `${p.x} ${p.y}`).join('L')}" class="gesto"/>` : '';
  disegno.innerHTML = suSegno() && !vera ? disegnaSegno(v, w, h, gesto, !inMano) : vera ? '' : disegnaFoglio(v, true);
  palco.style.background = suSegno() ? PAPER_SHEET_TONES[d.inchiostro.tono].hex : '';
  palco.classList.toggle('scuro', suSegno() && PAPER_SHEET_TONES[d.inchiostro.tono].isDark);
  partituraSu();
  scriviVoce(v);
  if (vera) inchiostroSu();
  else telaInk.hidden = true;
  if (tutto && accanto.clientWidth > 0 && (ui.fase === 'segno' || ui.fase === 'oggetto')) accanto.innerHTML = `${miniaturaFoglio(F(), d.foglio.larghezza, d.foglio.altezza, 260)}<span>il foglio</span>`;
}

const pannello = (): string => ({ segno: pannelloSegno, oggetto: pannelloOggetto, foglio: pannelloFoglio, inchiostro: () => pannelloInchiostro(campione), esporta: pannelloEsporta })[ui.fase]();

/** Cambia il testo solo se e' cambiato, e tiene il posto a chi scorre e a chi sta scrivendo. */
function metti(dove: HTMLElement, html: string, tieni: (h: string) => void, prima: string): void {
  if (html === prima) return;
  const scorri = new Map([...dove.querySelectorAll<HTMLElement>('[data-scorri]')].map((e) => [e.dataset.scorri, e.scrollLeft]));
  const alto = dove.scrollTop;
  const attivo = document.activeElement instanceof HTMLElement && dove.contains(document.activeElement) ? document.activeElement : null;
  const chi = attivo?.dataset.in ? `[data-in="${CSS.escape(attivo.dataset.in)}"]` : attivo?.dataset.fa ? `[data-fa="${CSS.escape(attivo.dataset.fa)}"]` : null;
  dove.innerHTML = html;
  tieni(html);
  for (const e of dove.querySelectorAll<HTMLElement>('[data-scorri]')) e.scrollLeft = scorri.get(e.dataset.scorri) ?? 0;
  dove.scrollTop = alto;
  if (chi) dove.querySelector<HTMLElement>(chi)?.focus({ preventScroll: true });
}

function sopraIlPalco(): string {
  const d = doc();
  const oggetto = suSegno();
  const dentro = ui.strada.length > 0;
  const nome = oggetto ? `<div class="chi">${dentro ? tasto('esci', `Torna a ${ui.strada[ui.strada.length - 1] === '§foglio' ? 'foglio' : ui.strada[ui.strada.length - 1]}`, '<svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>') : ''}<input data-in="nome-oggetto" value="${esc(d.aperto)}" size="${Math.max(6, d.aperto.length)}" aria-label="Nome dell'oggetto" autocomplete="off"></div>` : '<div></div>';
  return `${nome}<div class="destra">${ui.fase === 'inchiostro' ? '' : `<button type="button" class="p" data-fa="fase:inchiostro" title="La penna in uso">${nomePenna(d.inchiostro.penna)}</button>`}${tasto('inquadra', 'Vedi tutto', IC.tutto)}</div>`;
}

function scriviVoce(v: Vista): void {
  const m = ui.fase === 'segno' ? mossa() : undefined;
  const p = m && presa(m);
  if (!m || !p) {
    voce.textContent = ui.messaggio;
    voce.className = `voce${ui.messaggio ? ' avviso' : ''}`;
    voce.style.transform = '';
    return;
  }
  voce.className = 'voce su';
  voce.innerHTML = `<b>${esc(nomeMossa(m))}</b>${misura(m)}`;
  // Fra quattro posti attorno alla maniglia si prende quello con meno inchiostro sotto.
  const px = X(v, p.x);
  const py = Y(v, p.y);
  const [w, h] = [104, 38];
  const punti = S().tratti.flatMap((t) => t.punti.filter((_, i) => i % 3 === 0)).map((r) => ({ x: X(v, r.x), y: Y(v, r.y) }));
  let meglio = { x: 0, y: 0, c: Infinity };
  for (const [x, y] of [[px + 24, py - h / 2], [px - 24 - w, py - h / 2], [px - w / 2, py - 26 - h], [px - w / 2, py + 26]]) {
    const xx = Math.max(6, Math.min(palco.clientWidth - w - 6, x));
    const yy = Math.max(48, Math.min(palco.clientHeight - h - 6, y));
    const c = punti.filter((r) => r.x > xx - 4 && r.x < xx + w + 4 && r.y > yy - 4 && r.y < yy + h + 4).length + (Math.abs(xx - x) + Math.abs(yy - y)) * 2;
    if (c < meglio.c) meglio = { x: xx, y: yy, c };
  }
  voce.style.transform = `translate(${Math.round(meglio.x)}px, ${Math.round(meglio.y)}px)`;
}

let spegniMessaggio = 0;
export function avviso(t: string): void {
  ui.messaggio = t;
  clearTimeout(spegniMessaggio);
  spegniMessaggio = window.setTimeout(() => {
    ui.messaggio = '';
    chiedi('palco');
  }, 3200);
  chiedi('palco');
}

function partituraSu(): void {
  const svg = banco.querySelector<SVGSVGElement>('.partitura');
  if (!svg) {
    penta = null;
    return;
  }
  const w = svg.clientWidth || banco.clientWidth;
  const h = svg.clientHeight || 60;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const elenco = S().mosse;
  const c = ui.corsia;
  penta = pentagramma(elenco, w, h, ui.mossa, !!c);
  svg.innerHTML = c && ui.aperta ? disegnaGrafici(penta, c, ui.mossa, ui.nodo, ui.giunto, (m) => graficoDi(lib(), segno(), m, c)) : disegnaCurve(penta, ui.mossa, ui.giunto);
  // Anche i due numeri in testata seguono il dito.
  const m = mossa();
  if (m && storia && inMano) for (const [id, x] of [['l', m.l], ['g', m.g], ['grandezza', m.grandezza], ['giunto-distanza', m.distanza]] as const) {
    const i = banco.querySelector<HTMLInputElement>(`[data-in="${id}"]`);
    if (i && i !== document.activeElement) i.value = String(Math.round(x * (id === 'grandezza' ? 100 : 1)) / (id === 'grandezza' ? 100 : 1));
  }
}

// --- La penna vera ------------------------------------------------------------------

const tratti = (): Stroke[] => (suSegno() ? S().strokes : F().strokes);
let giro = 0;
function inchiostroSu(): void {
  const i = doc().inchiostro;
  const v = vista();
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = palco.clientWidth;
  const h = palco.clientHeight;
  telaInk.hidden = false;
  telaInk.width = Math.round(w * dpr);
  telaInk.height = Math.round(h * dpr);
  const ctx = telaInk.getContext('2d');
  if (!ctx) return;
  const mio = ++giro;
  const lista = tratti();
  const stendiTutto = (): void => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!suSegno()) {
      const f = doc().foglio;
      paintSheet(ctx, { x: X(v, 0), y: Y(v, f.altezza), width: f.larghezza * v.k, height: f.altezza * v.k }, i.tono, i.carta);
      ctx.save();
      ctx.beginPath();
      ctx.rect(X(v, 0), Y(v, f.altezza), f.larghezza * v.k, f.altezza * v.k);
      ctx.clip();
    } else {
      paintSheet(ctx, { x: 0, y: 0, width: w, height: h }, i.tono, i.carta);
      ctx.save();
    }
    paintInk(ctx, lista.filter((s) => giaInchiostrato(s, i)).map((s) => inchiostra(s, i)), (x) => X(v, x), (y) => Y(v, y), v.k, isDarkSheetTone(i.tono));
    ctx.restore();
  };
  stendiTutto();
  const manca = lista.filter((s) => !giaInchiostrato(s, i));
  // Mentre il dito si muove si vede la linea veloce, che ha gia' lo spessore giusto.
  disegno.innerHTML = manca.length || inMano ? (suSegno() ? '' : disegnaFoglio(v, false)) : '';
  palco.classList.toggle('inchiostra', manca.length > 0);
  if (!manca.length) return;
  let n = 0;
  const passo = (): void => {
    if (mio !== giro) return;
    const t0 = performance.now();
    while (n < manca.length && performance.now() - t0 < 60) {
      try {
        inchiostra(manca[n], i);
      } catch (e) {
        console.warn('tratto saltato', manca[n].id, e);
      }
      n++;
    }
    stendiTutto();
    if (n < manca.length) setTimeout(passo, 0);
    else {
      palco.classList.remove('inchiostra');
      disegno.innerHTML = '';
    }
  };
  setTimeout(passo, 30);
}

/** Un campione vero per ogni penna: arriva quando il browser ha un momento. */
const campioni = new Map<string, string>();
let coda: PenStrategyId[] = [];
function campione(id: PenStrategyId): string {
  const i = doc().inchiostro;
  const k = `${id}|${i.carta}|${i.tono}|${i.nero}`;
  const gia = campioni.get(k);
  if (gia) return `<img src="${gia}" alt="">`;
  if (!coda.includes(id)) coda.push(id);
  if (coda.length === 1) setTimeout(prossimoCampione, 350);
  return '';
}
function prossimoCampione(): void {
  const id = coda[0];
  if (!id || ui.fase !== 'inchiostro') {
    coda = [];
    return;
  }
  const i = { ...doc().inchiostro, penna: id, ritocchi: {} };
  const k = `${id}|${i.carta}|${i.tono}|${i.nero}`;
  const s: Stroke = {
    id: `campione-${id}`, penId: id, inkColor: '#111214', seed: 7, direction: 'forward', samples: [], envelopes: undefined,
    spine: [{ p0: { x: 3, y: 5 }, p1: { x: 7, y: 15 }, p2: { x: 13, y: 14 }, p3: { x: 13, y: 9 } }, { p0: { x: 13, y: 9 }, p1: { x: 13, y: 4 }, p2: { x: 19, y: 3 }, p3: { x: 25, y: 12 } }],
  } as unknown as Stroke;
  try {
    const c = document.createElement('canvas');
    c.width = 28 * 7;
    c.height = 18 * 7;
    const ctx = c.getContext('2d');
    if (ctx) {
      paintSheet(ctx, { x: 0, y: 0, width: c.width, height: c.height }, i.tono, i.carta);
      paintInk(ctx, [inchiostra(s, i, 9)], (x) => x * 7, (y) => (18 - y) * 7, 7, isDarkSheetTone(i.tono));
    }
    campioni.set(k, c.toDataURL());
  } catch {
    campioni.set(k, 'data:,');
  }
  coda.shift();
  const posto = banco.querySelector(`[data-penna="${id}"]`);
  if (posto) posto.innerHTML = `<img src="${campioni.get(k)}" alt="">`;
  if (coda.length) setTimeout(prossimoCampione, 10);
  else ultimoBanco = '';
}

// --- Modifiche ----------------------------------------------------------------------

const mettiSegno = (d: Lavoro, s: Lavoro['oggetti'][string] | null | undefined): Lavoro => (s && s !== d.oggetti[d.aperto] ? { ...d, oggetti: { ...d.oggetti, [d.aperto]: s } } : d);
const cambiaSegno = (fn: (s: Lavoro['oggetti'][string]) => Lavoro['oggetti'][string] | null | undefined): void => storia.cambia((d) => mettiSegno(d, fn(d.oggetti[d.aperto])));
const cambiaFoglio = (fn: (f: Lavoro['foglio']) => Lavoro['foglio']): void => storia.cambia((d) => ({ ...d, foglio: fn(d.foglio) }));
const cambiaInchiostro = (fn: (i: Lavoro['inchiostro']) => Lavoro['inchiostro']): void => storia.cambia((d) => ({ ...d, inchiostro: fn(d.inchiostro) }));

/** La mossa su cui agiscono i comandi del pannello aperto. */
const inUso = (): Mossa | undefined => (ui.fase === 'oggetto' ? (ui.luogo && ui.luogo.tipo !== 'punta' ? mossa(ui.luogo.id) : undefined) : mossa(ui.giunto ?? ui.mossa));

/** Quali copie cambiano quando ne tocchi una, e quanto. */
function chiCambia(k: number, n: number): Map<number, number> {
  const m = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const w = ui.ambito === 'tutti' ? 1 : ui.ambito === 'alterni' ? (Math.abs(i - k) % 2 === 0 ? 1 : 0) : ui.ambito === 'solo' ? (i === k ? 1 : 0) : Math.max(0, 1 - Math.abs(i - k) / 2.5);
    if (w > 0) m.set(i, w);
  }
  return m;
}

function apriOggetto(nome: string, da?: string): void {
  if (!(nome in doc().oggetti)) return;
  if (da) ui.strada.push(da);
  ui.mossa = ui.giunto = ui.luogo = null;
  ui.ramo = null;
  if (nome !== doc().aperto) storia.cambia((d) => ({ ...d, aperto: nome, foglio: d.foglio.insieme.length ? d.foglio : { ...d.foglio, insieme: eVuoto(d.oggetti[d.aperto]) ? [] : [d.aperto] } }));
}

const vaiA = (f: Fase): void => {
  ui.messaggio = '';
  ui.fase = f;
  ui.cassetto = null;
  ui.copia = null;
  if (f === 'oggetto') ui.luogo = null;
};

const conPeso = (s: Pesata[], nome: string | null): Pesata[] => s.map(([k, w]): Pesata => [k, k === nome ? (w % 3) + 1 : w]);
const conTolta = (s: Pesata[], nome: string | null): Pesata[] => (s.some(([k]) => k === nome) ? s.filter(([k]) => k !== nome) : [...s, [nome, 1]]);
const ramiNuovi = (nome: string | null): Rami => ({ quante: 5, scelte: [[nome, 1]], quali: 'tutte', angolo: 55, alterni: true, da: 15, a: 85, grandezza: 1, modo: 'caso' });

const AZIONI: Record<string, (a: string) => void> = {
  annulla: () => storia.annulla(),
  ripeti: () => storia.ripeti(),
  fase: (a) => vaiA(a as Fase),
  inquadra: () => {
    viste.delete(chiaveVista());
  },
  cassetto: (a) => {
    ui.cassetto = (a || null) as typeof ui.cassetto;
  },
  provenienza: () => {
    ui.provenienza = !ui.provenienza;
  },
  // Segno
  parti: (a) => {
    const s = PARTENZE[Number(a)].segno();
    viste.delete(chiaveVista());
    storia.cambia((d) => mettiSegno(d, { ...s, nome: d.aperto }));
    ui.mossa = null;
  },
  partitura: () => {
    ui.aperta = !ui.aperta;
    if (!ui.aperta) ui.corsia = null;
  },
  corsia: (a) => {
    ui.corsia = (a || null) as typeof ui.corsia;
    ui.nodo = null;
    if (ui.corsia && !(mossa() && ['curva', 'occhiello'].includes(mossa()?.tipo ?? ''))) ui.mossa = S().mosse.find((m) => m.tipo === 'curva' || m.tipo === 'occhiello')?.id ?? null;
  },
  mossa: (a) => {
    const elenco = S().mosse;
    const dopo = ui.fase === 'segno' ? ui.mossa : null;
    const t = TASTI.find((q) => q.id === a);
    if (!t) return;
    const vuoto = elenco.length === 0;
    const r = aggiungi(segno(), dopo, t.regola(elenco[elenco.length - 1]?.g ?? 0));
    cambiaSegno(() => r.segno);
    ui.mossa = r.id;
    ui.giunto = null;
    if (vuoto) mettiVista({ k: 4, ox: palco.clientWidth / 2, oy: palco.clientHeight * 0.74 });
  },
  togli: () => {
    const m = inUso();
    if (!m) return;
    cambiaSegno((s) => togli(s, m));
    ui.mossa = ui.luogo = ui.giunto = null;
  },
  specchia: () => {
    const m = inUso();
    if (m) cambiaSegno((s) => specchiata(lib(), s, m));
  },
  volte: (a) => {
    const m = inUso();
    if (m) cambiaSegno((s) => conVolte(s, m, m.volte + Number(a)));
  },
  baffi: (a) => {
    const m = inUso();
    if (m) cambiaSegno((s) => conBaffi(s, m, m.n + Number(a), m.apertura));
  },
  fermo: () => {
    const m = inUso();
    if (m) cambiaSegno((s) => conFerma(s, m, !m.bloccata));
  },
  caso: () => {
    const m = inUso();
    if (m) cambiaSegno((s) => conCaso(lib(), s, m, !m.caso));
  },
  dividi: () => {
    const m = inUso();
    const r = m && dividi(lib(), segno(), m, 0.5);
    if (r) {
      cambiaSegno(() => r.segno);
      ui.mossa = r.id;
    } else avviso('Questa curva ha un suo grafico: non si divide senza cambiare forma.');
  },
  valori: () => {
    ui.cassetto = 'valori';
  },
  'valore-via': (a) => {
    const m = inUso();
    if (m) cambiaSegno((s) => conValore(s, m, a, undefined));
  },
  passaggio: (a) => {
    const m = inUso();
    if (m) cambiaSegno((s) => conPassaggio(s, m, a as Passaggio4));
  },
  'valore-giunto': (a) => {
    const m = mossa(ui.giunto);
    const c = ui.corsia;
    if (m && c && c !== 'piega') cambiaSegno((s) => conValoreAlGiunto(s, m, c, a as 'libero'));
  },
  piatto: () => {
    const m = mossa();
    const c = ui.corsia;
    if (m && c) cambiaSegno((s) => conGrafico(s, m, c, undefined));
    ui.nodo = null;
  },
  nodo: (a) => cambiaNodo((n) => ({ ...n, continuity: a as KnotContinuity, ...(a === 'C2' || a === 'step' ? { handleMode: 'auto' as const, slope: undefined, outSlope: undefined } : a === 'C1' ? { outSlope: undefined } : {}) })),
  tratto: (a) => cambiaNodo((n) => ({ ...n, spanMode: a as SpanInterpMode })),
  'nodo-togli': () => {
    const m = mossa();
    const c = ui.corsia;
    const g = m && c && graficoDi(lib(), segno(), m, c);
    if (m && c && g && ui.nodo !== null) {
      const i = ui.nodo;
      cambiaSegno((s) => conGrafico(s, m, c, g.filter((_, j) => j !== i)));
      ui.nodo = null;
    }
  },
  // Oggetto
  luogo: (a) => {
    const [tipo, id] = a.split(':');
    ui.luogo = !tipo ? null : tipo === 'punta' ? { tipo: 'punta' } : ({ tipo, id } as Luogo);
    ui.ramo = null;
  },
  'in-punta': (a) => {
    const r = aggiungi(segno(), null, { cosa: a, come: { continuita: 'liscio' } });
    cambiaSegno(() => r.segno);
    ui.luogo = { tipo: 'mossa', id: r.id };
  },
  'disegna-qui': () => {
    vaiA('segno');
    ui.mossa = null;
    avviso('Disegna partendo dalla punta: la linea continua da lì.');
  },
  cosa: (a) => {
    const m = inUso();
    if (!m) return;
    const nuove = conTolta(m.scelte, a || null);
    if (nuove.some(([k]) => k !== null)) cambiaSegno((s) => conScelte(s, m, nuove));
  },
  'cosa-peso': (a) => {
    const m = inUso();
    if (m) cambiaSegno((s) => conScelte(s, m, conPeso(m.scelte, a || null)));
  },
  rami: (a) => {
    const m = inUso();
    if (!m) return;
    const nuove = m.rami ? conTolta(m.rami.scelte, a || null) : [];
    cambiaSegno((s) => conRami(s, m, m.rami ? (nuove.some(([k]) => k !== null) ? { ...m.rami, scelte: nuove } : null) : ramiNuovi(a || null)));
  },
  'rami-peso': (a) => rami((r) => ({ ...r, scelte: conPeso(r.scelte, a || null) })),
  modo: (a) => {
    const m = inUso();
    if (m) cambiaSegno((s) => conScelte(s, m, m.scelte, a as Modo));
  },
  'rami-modo': (a) => rami((r) => ({ ...r, modo: a as Modo })),
  // Togliere un ramo solo (o i suoi vicini) lascia i numeri degli altri come sono.
  'ramo-via': () => {
    const m = inUso();
    const k = ui.ramo;
    if (!m?.rami || k === null) return;
    if (ui.ambito === 'tutti') return AZIONI['rami-togli']('');
    const via = chiCambia(k - 1, m.rami.quante);
    const ora = puntiPresi(m.rami);
    rami((r) => ({ ...r, quali: ora.filter((n) => (via.get(n - 1) ?? 0) < 0.5) }));
    ui.ramo = null;
  },
  'rami-togli': () => {
    const m = inUso();
    if (m) cambiaSegno((s) => conRami(s, m, null));
  },
  'rami-quante': (a) => rami((r) => ({ ...r, quante: Math.max(1, r.quante + Number(a)) })),
  'rami-quali': (a) => rami((r) => ({ ...r, quali: a === '3' ? { ogni: 3, da: 1 } : (a as Quali) })),
  'rami-alterni': () => rami((r) => ({ ...r, alterni: !r.alterni })),
  separa: () => {
    const m = inUso();
    if (!m) return;
    const nome = nomeLibero('Pezzo 1', doc().oggetti);
    const r = separa(segno(), m, nome);
    if (!r) return;
    storia.cambia((d) => ({ ...d, oggetti: { ...d.oggetti, [d.aperto]: r.resto, [nome]: r.pezzo } }));
    avviso(`«${nome}» adesso è un pezzo tuo: lo trovi anche altrove.`);
  },
  riunisci: () => {
    const m = inUso();
    const s = m && riunisci(segno(), m, doc().oggetti[m.cosa]);
    if (s) {
      cambiaSegno(() => s);
      ui.luogo = null;
    } else avviso('Questo pezzo non si può sciogliere in mosse.');
  },
  apri: (a) => {
    ui.strada = [];
    apriOggetto(a);
  },
  entra: (a) => {
    const da = ui.fase === 'foglio' ? '§foglio' : doc().aperto;
    if (ui.fase !== 'oggetto') vaiA('segno');
    apriOggetto(a, da);
  },
  esci: () => {
    const a = ui.strada.pop();
    if (a === '§foglio') vaiA('foglio');
    else if (a) apriOggetto(a);
  },
  nuovo: () => {
    storia.cambia((d) => {
      const nome = nomeLibero('Segno', d.oggetti);
      const vuoto = lavoroNuovo().oggetti;
      return { ...d, aperto: nome, oggetti: { ...d.oggetti, [nome]: { ...Object.values(vuoto)[0], nome } }, foglio: { ...d.foglio, insieme: d.foglio.insieme.length || eVuoto(d.oggetti[d.aperto]) ? d.foglio.insieme : [d.aperto] } };
    });
    ui.strada = [];
    vaiA('segno');
    ui.mossa = null;
  },
  duplica: () => {
    storia.cambia((d) => {
      const nome = nomeLibero(d.aperto, d.oggetti);
      return { ...d, aperto: nome, oggetti: { ...d.oggetti, [nome]: { ...structuredClone(d.oggetti[d.aperto]), nome } } };
    });
    avviso('Fatto: questo è uno nuovo, quello di prima non cambia.');
  },
  elimina: () => {
    const d = doc();
    const usi = usatoDa(d, d.aperto);
    if (usi.length) return avviso(`È usato in ${usi.join(', ')}: prima toglilo da lì.`);
    memoria.dimentica(d.aperto);
    storia.cambia((e) => {
      const { [e.aperto]: _via, ...resto } = e.oggetti;
      const nomi = Object.keys(resto);
      if (nomi.length === 0) return { ...e, ...(({ oggetti, aperto }) => ({ oggetti, aperto }))(lavoroNuovo()) };
      return { ...e, oggetti: resto, aperto: nomi[nomi.length - 1], foglio: { ...e.foglio, insieme: e.foglio.insieme.filter((n) => n !== e.aperto) } };
    });
    ui.strada = [];
  },
  ambito: (a) => {
    ui.ambito = a as typeof ui.ambito;
  },
  // Foglio
  quante: (a) => cambiaFoglio((f) => ({ ...f, quante: Math.max(1, Math.min(200, f.quante + Number(a))) })),
  dado: () => {
    const f = doc().foglio;
    const mini = (): string => miniaturaFoglio(F(), doc().foglio.larghezza, doc().foglio.altezza);
    if (!ui.tiri.some((t) => t.seme === f.seme)) ui.tiri.push({ seme: f.seme, svg: mini() });
    const seme = Math.max(...ui.tiri.map((t) => t.seme), f.seme) + 1;
    cambiaFoglio((g) => ({ ...g, seme }));
    ui.tiri.push({ seme, svg: mini() });
    if (ui.tiri.length > 8) ui.tiri.shift();
  },
  tiro: (a) => cambiaFoglio((f) => ({ ...f, seme: Number(a) })),
  insieme: (a) =>
    cambiaFoglio((f) => {
      const ora = f.insieme.length ? f.insieme : [doc().aperto];
      const nuovo = ora.includes(a) ? ora.filter((n) => n !== a) : [...ora, a];
      return nuovo.length ? { ...f, insieme: nuovo } : f;
    }),
  scansa: () => cambiaFoglio((f) => ({ ...f, siScansano: !f.siScansano })),
  fascia: () => cambiaFoglio((f) => ({ ...f, terra: { ...f.terra, alto: f.terra.alto > 0 ? 0 : 35 } })),
  rimetti: () => cambiaFoglio((f) => ({ ...f, copie: {} })),
  copia: () => {
    ui.copia = null;
  },
  'copia-via': () => {
    const k = ui.copia;
    if (k !== null) cambiaFoglio((f) => ({ ...f, copie: { ...f.copie, [k]: { ...f.copie[k], via: true } } }));
    ui.copia = null;
  },
  'copia-dado': () => copie((c) => ({ ...c, seme: (c.seme ?? 0) + 1 })),
  'copia-regola': () => {
    const k = ui.copia;
    if (k === null) return;
    const chi = chiCambia(k, doc().foglio.quante);
    cambiaFoglio((f) => ({ ...f, copie: Object.fromEntries(Object.entries(f.copie).filter(([i]) => !chi.has(Number(i)))) }));
  },
  formato: (a) => {
    const n = FOGLI.find((x) => x.nome === a);
    if (n) misuraFoglio(n.l, n.a);
  },
  'gira-foglio': () => misuraFoglio(doc().foglio.altezza, doc().foglio.larghezza),
  // Inchiostro
  gruppo: (a) => {
    ui.gruppoPenne = a;
  },
  penna: (a) => cambiaInchiostro((i) => ({ ...i, penna: a as PenStrategyId })),
  carta: (a) => cambiaInchiostro((i) => ({ ...i, carta: a as PaperKind })),
  // Sulla carta scura il nero non si vedrebbe: si passa al colore della penna (regola 2), e tornando alla carta chiara il nero torna.
  tono: (a) =>
    cambiaInchiostro((i) => {
      const m = inkModeAfterToneChange({ monochromeBlack: i.nero, suspendedByDarkPaper: i.neroSospeso ?? false }, a as PaperSheetTone);
      return { ...i, tono: a as PaperSheetTone, nero: m.monochromeBlack, neroSospeso: m.suspendedByDarkPaper };
    }),
  nero: () => cambiaInchiostro((i) => ({ ...i, nero: !i.nero, neroSospeso: false })),
  rompi: () => cambiaInchiostro((i) => ({ ...i, rotta: !i.rotta })),
  'penna-nuova': () => cambiaInchiostro((i) => ({ ...i, ritocchi: { ...i.ritocchi, [i.penna]: undefined } })),
  mostra: (a) => {
    ui.mostra = (a || (ui.mostra === 'foglio' ? 'segno' : 'foglio')) as typeof ui.mostra;
  },
  // Esporta
  uscita: (a) => {
    ui.uscita.tipo = a as 'png';
  },
  dpi: (a) => {
    ui.uscita.dpi = Number(a);
  },
  'con-carta': () => {
    ui.uscita.carta = !ui.uscita.carta;
  },
  scarica: () => void esci(),
  'salva-file': () => void scarica(`${workFileStem(doc().nome)}.hand.json`, scrivi(doc()), 'application/json'),
  'apri-file': () => file.click(),
  'lavoro-nuovo': () => apriLavoro({ ...lavoroNuovo({ ...memoria.miei(), ...Object.fromEntries(Object.entries(doc().oggetti).filter(([, o]) => !eVuoto(o))) }), foglio: foglioNuovo(), nome: nomeLavoroLibero() }),
  lavoro: (a) => {
    const l = memoria.apri(a);
    if (l) apriLavoro(l);
    else avviso('Questo lavoro non si apre più.');
  },
  'lavoro-butta': (a) => memoria.butta(a),
};

/** Due lavori con lo stesso nome non si distinguono nell'elenco. */
function nomeLavoroLibero(): string {
  const presi = new Set([doc().nome, ...memoria.elenco().map((v) => v.nome)]);
  let i = 1;
  while (presi.has(`Foglio ${i}`)) i++;
  return `Foglio ${i}`;
}

function apriLavoro(l: Lavoro): void {
  memoria.salva(doc());
  storia.apri(l);
  viste.clear();
  Object.assign(ui, { fase: 'segno', mossa: null, giunto: null, luogo: null, copia: null, strada: [], cassetto: null, tiri: [] });
}

/** I numeri dei punti su cui cresce qualcosa, da 1. */
function puntiPresi(r: Rami): number[] {
  const tutti = Array.from({ length: r.quante }, (_, i) => i + 1);
  const q1 = r.quali;
  if (Array.isArray(q1)) return q1;
  if (typeof q1 === 'object') {
    const da = Math.round(numero(q1.da, 1));
    const ogni = Math.max(1, Math.round(numero(q1.ogni, 1)));
    return tutti.filter((n) => n >= da && (n - da) % ogni === 0);
  }
  return tutti.filter((n) => (q1 === 'pari' ? n % 2 === 0 : q1 === 'dispari' ? n % 2 === 1 : q1 === 'prima' ? n === 1 : q1 === 'ultima' ? n === r.quante : q1 === 'interne' ? n > 1 && n < r.quante : true));
}

function rami(fn: (r: Rami) => Rami): void {
  const m = inUso();
  if (m?.rami) {
    const r = m.rami;
    cambiaSegno((s) => conRami(s, m, fn(r)));
  }
}

function copie(fn: (c: Lavoro['foglio']['copie'][number], peso: number) => Lavoro['foglio']['copie'][number]): void {
  const k = ui.copia;
  if (k === null) return;
  const chi = chiCambia(k, doc().foglio.quante);
  cambiaFoglio((f) => ({ ...f, copie: { ...f.copie, ...Object.fromEntries([...chi].map(([i, w]) => [i, fn(f.copie[i] ?? {}, w)])) } }));
}

function conMisura(d: Lavoro, l: number, a: number): Lavoro {
  const [L, A] = [Math.max(20, Math.min(3000, l)), Math.max(20, Math.min(3000, a))];
  const f = d.foglio;
  viste.delete('foglio');
  // La zona di partenza resta in proporzione; i fiori messi a mano restano dove sono.
  return { ...d, foglio: { ...f, larghezza: L, altezza: A, terra: { ...f.terra, x0: (f.terra.x0 / f.larghezza) * L, x1: (f.terra.x1 / f.larghezza) * L, y: (f.terra.y / f.altezza) * A } } };
}
const misuraFoglio = (l: number, a: number): void => storia.cambia((d) => conMisura(d, l, a));

function cambiaNodo(fn: (n: Grafico[number]) => Grafico[number]): void {
  const m = mossa();
  const c = ui.corsia;
  const i = ui.nodo;
  if (!m || !c || i === null) return;
  cambiaSegno((s) => conGrafico(s, m, c, nodiDi(c, graficoDi(lib(), s, m, c)).map((n, j) => (j === i ? fn(n) : n))));
}

async function esci(): Promise<void> {
  const d = doc();
  const u = ui.uscita;
  const lista = tratti();
  if (lista.length === 0) return avviso('Non c\'è ancora niente da far uscire.');
  avviso('Preparo il file…');
  await new Promise((r) => setTimeout(r, 40));
  const nome = `${d.nome}${ui.mostra === 'segno' ? ` ${d.aperto}` : ''}`;
  let r: Riquadro = { x0: 0, y0: 0, x1: d.foglio.larghezza, y1: d.foglio.altezza };
  if (ui.mostra === 'segno') {
    const b = riquadro(S().tratti.map((t) => t.punti)) ?? r;
    r = u.tipo === 'linee' ? { x0: b.x0 - 8, y0: b.y0 - 8, x1: b.x1 + 8, y1: b.y1 + 8 } : b;
  }
  const no = 'Il file non è stato salvato.';
  if (u.tipo === 'linee') {
    const si = await scarica(`${workFileStem(nome)}-linee.svg`, svgLinee(lista, r, nome, (s) => larghezzaPenna(d.inchiostro, s.penId)), 'image/svg+xml');
    return avviso(si ? 'Fatto: linee pulite, in millimetri veri.' : no);
  }
  // La penna passa un tratto alla volta, cosi' la pagina resta viva; poi il file li trova gia' pronti.
  const finezza = rasterPxPerMmForDpi(u.dpi);
  for (const s of lista) {
    try {
      inchiostra(s, d.inchiostro, finezza);
    } catch {
      // Lo conta `saltati`, quando si scrive il file.
    }
    await new Promise((x) => setTimeout(x, 0));
  }
  const saltati = new Set<string>();
  const q1 = richiesta({ nome, tratti: lista, riquadro: r, intero: ui.mostra !== 'segno', inchiostro: d.inchiostro, carta: u.carta, dpi: u.dpi, saltati });
  let si: boolean;
  let nota = '';
  try {
    if (u.tipo === 'svg') {
      const f = await buildSceneSvgFile(q1);
      si = await scarica(f.filename, f.text, 'image/svg+xml');
    } else {
      const f = await buildScenePngFile(q1);
      if (f.plan.reducedFromDpi) nota = ` Il foglio è grande: ${Math.round(f.plan.dpi)} dpi invece di ${u.dpi}.`;
      si = await scarica(f.filename, new Blob([f.bytes as BlobPart], { type: 'image/png' }));
    }
  } catch (e) {
    console.warn('file non scritto', e);
    return avviso('Il browser non regge un\'immagine così grande: prova con meno dpi.');
  }
  if (saltati.size) nota += ` ${saltati.size} tratti non sono usciti con questa penna.`;
  avviso(si ? `Fatto.${nota}` : no);
}

// --- Comandi scritti -----------------------------------------------------------------

function scritto(id: string, v: string): ((d: Lavoro) => Lavoro) | null {
  const n = Number(v.replace(',', '.'));
  const ok = v.trim() !== '' && Number.isFinite(n);
  const [capo, ...coda2] = id.split(':');
  const dove = coda2.join(':');
  const s = (fn: (o: Lavoro['oggetti'][string], m: Mossa) => Lavoro['oggetti'][string] | null) => {
    const m = inUso();
    return m ? (d: Lavoro) => mettiSegno(d, fn(d.oggetti[d.aperto], m)) : null;
  };
  if (id === 'nome-lavoro') return (d) => ({ ...d, nome: v.trim() || 'Senza nome' });
  if (id === 'nome-oggetto') return (d) => rinomina(d, d.aperto, v);
  if (id === 'penna-mossa') return s((o, m) => conValore(o, m, 'penna/penna', v || undefined));
  if (!ok) return null;
  if (id === 'l') return s((o, m) => conForma(lib(), o, m, n, m.g));
  if (id === 'g') return s((o, m) => conForma(lib(), o, m, m.l, n));
  if (id === 'grandezza') return s((o, m) => conGrandezza(o, m, n));
  if (id === 'giunto-distanza') return s((o, m) => conGiunto(o, m, n, m.angolo));
  if (id === 'giunto-angolo') return s((o, m) => conGiunto(o, m, m.distanza, n));
  if (id === 'nodo-v') {
    const c = ui.corsia;
    const i = ui.nodo;
    return c && i !== null ? s((o, m) => conGrafico(o, m, c, nodiDi(c, graficoDi(lib(), o, m, c)).map((k, j) => (j === i ? { ...k, v: n } : k)))) : null;
  }
  if (capo === 'v' || capo === 'c')
    return s((o, m) => {
      const ora = leggiValore(o, m, dove);
      const fisso = capo === 'v' ? n : numero(ora, dove === 'oggetto/grandezza' ? 1 : partenzaDi(m, dove));
      const caso = capo === 'c' ? n : ora && typeof ora === 'object' ? Number((ora as { caso?: number }).caso ?? 0) : 0;
      return conValore(o, m, dove, caso ? { fisso, caso } : fisso);
    });
  if (capo.startsWith('rami-')) {
    const k = { 'rami-angolo': 'angolo', 'rami-da': 'da', 'rami-a': 'a', 'rami-grandezza': 'grandezza' }[capo] as 'angolo' | undefined;
    return k ? s((o, m) => (m.rami ? conRami(o, m, { ...m.rami, [k]: n }) : null)) : null;
  }
  if (id === 'foglio-l') return (d) => conMisura(d, n, d.foglio.altezza);
  if (id === 'foglio-a') return (d) => conMisura(d, d.foglio.larghezza, n);
  if (id === 'partenza') return (d) => mettiSegno(d, { ...d.oggetti[d.aperto], parti: d.oggetti[d.aperto].parti.map((x, i) => (i === 0 ? { ...x, angolo: n - 90 } : x)) });
  if (id === 'diversi') return (d) => ({ ...d, foglio: { ...d.foglio, diversi: n } });
  if (id === 'copia-grandezza') {
    const k = ui.copia;
    if (k === null) return null;
    const chi = chiCambia(k, doc().foglio.quante);
    return (d) => ({ ...d, foglio: { ...d.foglio, copie: { ...d.foglio.copie, ...Object.fromEntries([...chi].map(([i, w]) => [i, { ...d.foglio.copie[i], grandezza: Math.max(0.1, 1 + (n - 1) * w) }])) } } });
  }
  if (capo === 'penna') return (d) => ({ ...d, inchiostro: { ...d.inchiostro, ritocchi: { ...d.inchiostro.ritocchi, [d.inchiostro.penna]: { ...d.inchiostro.ritocchi[d.inchiostro.penna], [dove]: VALORI_PENNA.find((x) => x.key === dove)?.integer ? Math.round(n) : n } as Partial<PenParams> } } });
  return null;
}
const partenzaDi = (m: Mossa, dove: string): number => (dove === 'passaggi/allunga/di' ? m.l / 10 : dove === 'passaggi/piega/gradi' ? m.g : dove === 'passaggi/di-lato/di' ? 1 : 0);

radice.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-fa]');
  if (!b || (b as HTMLButtonElement).disabled) return;
  const [capo, ...resto] = (b.dataset.fa ?? '').split(':');
  (document.activeElement as HTMLElement | null)?.blur?.();
  AZIONI[capo]?.(resto.join(':'));
  chiedi('tutto');
});

radice.addEventListener('input', (e) => {
  const i = e.target as HTMLInputElement;
  if (i.type !== 'range') return;
  const fn = scritto(i.dataset.in ?? '', i.value);
  if (!fn) return;
  inMano = true;
  storia.segue(fn);
  const o = i.parentElement?.querySelector('output');
  if (o) o.textContent = i.dataset.in === 'diversi' ? `${Math.round(Number(i.value) * 100)}%` : `${Math.round(Number(i.value) * 100) / 100}`;
});
radice.addEventListener('change', (e) => {
  const i = e.target as HTMLInputElement;
  if (i === file) return;
  if (i.type === 'range') {
    inMano = false;
    storia.fissa();
    return;
  }
  const fn = scritto(i.dataset.in ?? '', i.value);
  if (fn) storia.cambia(fn);
  // Un numero che non si legge torna com'era, non resta li' a mentire.
  ultimoBanco = ultimoCassetto = '';
  chiedi('tutto');
});
file.addEventListener('change', async () => {
  const f = file.files?.[0];
  file.value = '';
  if (f) apriTesto(await f.text());
});
function apriTesto(t: string): void {
  try {
    apriLavoro(leggiLavoro(t));
  } catch (e) {
    avviso((e as Error).message);
  }
  chiedi('tutto');
}
radice.addEventListener('dragover', (e) => e.preventDefault());
radice.addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files[0];
  if (f) apriTesto(await f.text());
});

window.addEventListener('keydown', (e) => {
  const scrive = e.target instanceof HTMLInputElement && e.target.type !== 'range';
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
    e.preventDefault();
    if (scrive) (e.target as HTMLElement).blur();
    if (e.key.toLowerCase() === 'y' || e.shiftKey) storia.ripeti();
    else storia.annulla();
  } else if (e.key === 'Enter' && scrive) (e.target as HTMLElement).blur();
  else if (scrive) return;
  else if (e.key === 'Escape') {
    if (inMano) annullaGesto();
    else if (ui.cassetto) ui.cassetto = null;
    else if (ui.mossa || ui.giunto || ui.luogo || ui.copia !== null) {
      ui.mossa = ui.giunto = ui.luogo = null;
      ui.copia = null;
    } else if (ui.strada.length) AZIONI.esci('');
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (ui.fase === 'foglio') AZIONI['copia-via']('');
    else if (ui.fase === 'segno' && ui.nodo !== null && ui.corsia) AZIONI['nodo-togli']('');
    else AZIONI.togli('');
  } else return;
  chiedi('tutto');
});

// --- Mani sul disegno -----------------------------------------------------------------

interface Gesto {
  muovi(p: Punto, e: PointerEvent): void;
  su(mosso: boolean): void;
}
let gesto: (Gesto & { x: number; y: number; mosso: boolean; id: number }) | null = null;
const dita = new Map<number, Punto>();
let pizzico: { d: number; x: number; y: number } | null = null;
let ultimoTocco = { t: 0, x: 0, y: 0 };

const nelPalco = (e: PointerEvent | WheelEvent | MouseEvent): Punto => {
  const r = palco.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

function annullaGesto(): void {
  storia.lascia();
  gestoDisegno = null;
  gesto = null;
  inMano = false;
}

const sposta = (p0: Punto): Gesto => {
  const v = vista();
  return {
    muovi: (p) => {
      mettiVista({ ...v, ox: v.ox + p.x - p0.x, oy: v.oy + p.y - p0.y });
      chiedi('palco');
    },
    su: () => {},
  };
};

/** Le linee sotto il dito, la piu' vicina per prima. */
function sottoIlDito<T extends { punti: Punto[] }>(lista: T[], p: Punto, v: Vista, entro: number): { t: T; u: number } | null {
  const qui = inMm(v, p.x, p.y);
  let meglio: { t: T; u: number } | null = null;
  let d = entro / v.k;
  for (const t of lista) {
    const e = vicino(t.punti, qui);
    if (e.d < d) {
      d = e.d;
      meglio = { t, u: e.u };
    }
  }
  return meglio;
}

function tiraMossa(m: Mossa, u: number, p0: Punto): Gesto {
  const v = vista();
  const capi = S().capi.get(m.id);
  const da = capi?.inizio ?? { x: 0, y: 0, dir: 0 };
  const g0 = inMm(v, p0.x, p0.y);
  const d0 = Math.max(0.5, Math.hypot(g0.x - da.x, g0.y - da.y));
  const a0 = Math.atan2(g0.y - da.y, g0.x - da.x);
  const piegata = graficoDi(lib(), segno(), m, 'piega');
  // Da dove si prende la linea a dove sta il dito c'e' un piccolo scarto: si tiene, cosi' la linea non salta.
  const scarto = m.tipo === 'curva' && u > 0.99 && capi ? { x: capi.fine.x - g0.x, y: capi.fine.y - g0.y } : { x: 0, y: 0 };
  return {
    muovi: (p) => {
      const z = inMm(v, p.x, p.y);
      const q1 = { x: z.x + scarto.x, y: z.y + scarto.y };
      storia.segue((d) => {
        const o = d.oggetti[d.aperto];
        if (m.tipo === 'salto') {
          const prima = S().mosse[S().mosse.findIndex((k) => k.id === m.id) - 1];
          const f = prima && S().capi.get(prima.id)?.fine;
          return f ? mettiSegno(d, conGiunto(o, m, Math.hypot(z.x - f.x, z.y - f.y), (versoTra(Math.atan2(z.y - f.y, z.x - f.x) - f.dir) * 180) / Math.PI)) : d;
        }
        if (m.tipo === 'curva' && m.volte === 1 && !piegata) {
          const a = arcoVerso(da, q1, m.g * u);
          return mettiSegno(d, conForma(lib(), o, m, a.l / u, a.g / u));
        }
        const r = Math.hypot(z.x - da.x, z.y - da.y) / d0;
        if (m.tipo === 'curva' || m.tipo === 'occhiello') return mettiSegno(d, conForma(lib(), o, m, m.l * r, m.g + (versoTra(Math.atan2(z.y - da.y, z.x - da.x) - a0) * 180) / Math.PI));
        return mettiSegno(d, conGrandezza(o, m, m.grandezza * r));
      });
    },
    su: () => {},
  };
}

function disegnaAMano(p0: Punto): Gesto {
  gestoDisegno = [p0];
  return {
    muovi: (_p, e) => {
      const tutti = e.getCoalescedEvents?.() ?? [];
      for (const x of tutti.length ? tutti : [e]) gestoDisegno?.push(nelPalco(x));
      chiedi('palco');
    },
    su: (mosso) => {
      const punti = gestoDisegno ?? [];
      gestoDisegno = null;
      if (!mosso) return;
      const v = vista();
      const letto = leggiGesto(punti, v.k);
      if (!letto) return;
      const elenco = S().mosse;
      const ultima = elenco[elenco.length - 1];
      let s = segno();
      const RAD = Math.PI / 180;
      let primo: { continuita: 'liscio' | 'spigolo'; angolo: number } = { continuita: 'liscio', angolo: 0 };
      if (!ultima) {
        s = { ...s, parti: s.parti.map((q1, i) => (i === 0 ? { ...q1, angolo: letto.dir - 90 } : q1)) };
        const k = v.k;
        mettiVista({ k, ox: punti[0].x, oy: punti[0].y });
      } else {
        const f = S().capi.get(ultima.id)?.fine ?? { x: 0, y: 0, dir: Math.PI / 2 };
        const da = inMm(v, punti[0].x, punti[0].y);
        const d = Math.hypot(da.x - f.x, da.y - f.y);
        let dir = f.dir;
        if (d * v.k > 24) {
          const verso = Math.atan2(da.y - f.y, da.x - f.x);
          const r = aggiungi(s, null, salto(d, versoTra(verso - f.dir) / RAD));
          s = r.segno;
          dir = verso;
        }
        const a = versoTra(letto.dir * RAD - dir) / RAD;
        if (Math.abs(a) > 24 || d * v.k > 24) primo = { continuita: 'spigolo', angolo: a };
      }
      let id: string | null = null;
      letto.pezzi.forEach((q1, i) => {
        const c = curva(q1.l, q1.g, q1.a);
        const r = aggiungi(s, null, i === 0 ? { ...c, come: primo } : c);
        s = r.segno;
        id = r.id;
      });
      cambiaSegno(() => s);
      ui.mossa = letto.pezzi.length === 1 ? id : null;
      ui.giunto = null;
    },
  };
}

function giuSegno(p: Punto): Gesto {
  const v = vista();
  const m = mossa();
  const h = m && presa(m);
  if (m && h && Math.hypot(X(v, h.x) - p.x, Y(v, h.y) - p.y) < 24) return tiraMossa(m, 1, p);
  const t = sottoIlDito(S().tratti, p, v, 14);
  if (t) {
    const era = ui.mossa;
    const id = t.t.mossa;
    // Continuare dalla punta: se niente e' scelto, partire dalla fine disegna.
    const ultima = S().mosse[S().mosse.length - 1];
    const f = ultima && S().capi.get(ultima.id)?.fine;
    if (!era && f && Math.hypot(X(v, f.x) - p.x, Y(v, f.y) - p.y) < 16) return disegnaAMano(p);
    const presaLa = mossa(id);
    const tira = presaLa && !t.t.ramo ? tiraMossa(presaLa, Math.max(0.15, t.u), p) : null;
    return {
      muovi: (x, e) => {
        if (!tira) return;
        ui.mossa = id;
        ui.giunto = null;
        tira.muovi(x, e);
      },
      su: (mosso) => {
        ui.giunto = null;
        ui.nodo = null;
        if (!mosso) ui.mossa = era === id ? null : id;
      },
    };
  }
  const d = disegnaAMano(p);
  return {
    muovi: d.muovi,
    su: (mosso) => {
      d.su(mosso);
      if (!mosso) ui.mossa = ui.giunto = null;
    },
  };
}

function giuOggetto(p: Punto, due: boolean): Gesto {
  const v = vista();
  const posto = posti(v, palco.clientWidth, palco.clientHeight).find((x) => Math.hypot(x.x - p.x, x.y - p.y) < 20);
  if (posto)
    return {
      muovi: () => {},
      su: () => {
        ui.luogo = posto.fa;
        ui.ramo = null;
      },
    };
  const t = sottoIlDito(S().tratti, p, v, 18);
  const g = sposta(p);
  if (!t) {
    return {
      muovi: g.muovi,
      su: (mosso) => {
        if (!mosso) ui.luogo = null;
      },
    };
  }
  const m = mossa(t.t.mossa);
  if (t.t.ramo && m?.rami) return tiraRamo(m, t.t.punto ?? 1, p);
  return {
    muovi: g.muovi,
    su: (mosso) => {
      if (mosso || !m) return;
      if (due && m.cosa in doc().oggetti) AZIONI.entra(m.cosa);
      else ui.luogo = { tipo: 'mossa', id: m.id };
      ui.ramo = null;
    },
  };
}

/** Un ramo tirato gira e cresce; quali altri lo seguono lo dicono i quattro disegnini. */
function tiraRamo(m: Mossa, k: number, p0: Punto): Gesto {
  const v = vista();
  const s = S();
  const suoi = s.tratti.filter((t) => t.mossa === m.id && t.ramo && t.punto === k);
  const da = suoi[0]?.punti[0] ?? { x: 0, y: 0 };
  const z0 = inMm(v, p0.x, p0.y);
  const [d0, a0] = [Math.max(1, Math.hypot(z0.x - da.x, z0.y - da.y)), Math.atan2(z0.y - da.y, z0.x - da.x)];
  const nome = `${m.id} rami`;
  const regola = segno().regole.find((r) => r.nome === nome);
  const quante = m.rami?.quante ?? 1;
  const segni = (i: number): number => (m.rami?.alterni && (i - (k - 1)) % 2 !== 0 ? -1 : 1);
  const G = m.rami?.grandezza ?? 1;
  return {
    muovi: (p) => {
      const z = inMm(v, p.x, p.y);
      const gira = (versoTra(Math.atan2(z.y - da.y, z.x - da.x) - a0) * 180) / Math.PI;
      const cresce = Math.max(0.15, Math.hypot(z.x - da.x, z.y - da.y) / d0);
      const chi = chiCambia(k - 1, quante);
      storia.segue((d) => {
        const o = d.oggetti[d.aperto];
        return mettiSegno(d, {
          ...o,
          regole: o.regole.map((r) => {
            if (r.nome !== nome) return r;
            const singoli: Record<number, Ritocchi> = { ...(regola?.singoli ?? {}) };
            for (const [i, w] of chi) {
              const era = regola?.singoli?.[i + 1] ?? {};
              singoli[i + 1] = { ...era, 'giunto/angolo': numero(era['giunto/angolo']) + gira * w * segni(i), 'oggetto/grandezza': numero(era['oggetto/grandezza'], G) * (1 + (cresce - 1) * w) };
            }
            return { ...r, singoli };
          }),
        });
      });
    },
    su: () => {
      ui.luogo = { tipo: 'lungo', id: m.id };
      ui.ramo = k;
    },
  };
}

function giuFoglio(p: Punto, due: boolean): Gesto {
  const v = vista();
  const f = doc().foglio;
  const copie0 = F().copie;
  const vicinoA = (x: number, y: number, r = 22): boolean => Math.hypot(X(v, x) - p.x, Y(v, y) - p.y) < r;
  if (ui.copia === null && copie0.length) {
    const T = f.terra;
    const muoviTerra = (fn: (z: Punto) => Partial<typeof T>): Gesto => ({ muovi: (x) => storia.segue((d) => ({ ...d, foglio: { ...d.foglio, terra: { ...T, ...fn(inMm(v, x.x, x.y)) } } })), su: () => {} });
    const y = (z: Punto): number => Math.max(0, Math.min(f.altezza - 10, z.y));
    if (T.alto > 0 && vicinoA((T.x0 + T.x1) / 2, T.y + T.alto)) return muoviTerra((z) => ({ alto: Math.max(4, z.y - T.y) }));
    if (vicinoA(T.x0, T.y)) return muoviTerra((z) => ({ x0: Math.min(T.x1 - 2, Math.max(0, z.x)), y: y(z) }));
    if (vicinoA(T.x1, T.y)) return muoviTerra((z) => ({ x1: Math.max(T.x0 + 2, Math.min(f.larghezza, z.x)), y: y(z) }));
  }
  const scelta = copie0.find((c) => c.k === ui.copia);
  const base = scelta && vicinoA(scelta.base.x, scelta.base.y) ? scelta : undefined;
  const z0 = inMm(v, p.x, p.y);
  const linea = sottoIlDito(copie0.flatMap((c) => c.tratti.map((t) => ({ c, punti: t.punti }))), p, v, 16);
  // Prima quella gia' in mano, poi la testa sotto il dito, poi la linea piu' vicina.
  const inTesta = (c: (typeof copie0)[number]): boolean => Math.hypot(c.testa.x - z0.x, c.testa.y - z0.y) < Math.max(c.testa.r, 12 / v.k);
  const c = base ?? (scelta && inTesta(scelta) ? scelta : undefined) ?? copie0.filter(inTesta).sort((a, b) => a.testa.r - b.testa.r)[0] ?? linea?.t.c;
  if (!c) {
    const g = sposta(p);
    return {
      muovi: g.muovi,
      su: (mosso) => {
        if (!mosso) ui.copia = null;
      },
    };
  }
  const piede = !!base || (!inTesta(c) && Math.hypot(c.base.x - z0.x, c.base.y - z0.y) < 18 / v.k);
  return {
    muovi: (x) => {
      ui.copia = c.k;
      const z = inMm(v, x.x, x.y);
      const [dx, dy] = [z.x - z0.x, z.y - z0.y];
      const chi = chiCambia(c.k, f.quante);
      storia.segue((d) => {
        const nuove = { ...f.copie };
        for (const [i, w] of chi) {
          const k = copie0.find((q1) => q1.k === i);
          if (!k) continue;
          // Quello che si mette a mano resta fermo: da qui in poi si scansano gli altri.
          nuove[i] = piede ? { ...f.copie[i], base: k.base.x + dx * w, testa: [k.testa.x, k.testa.y] } : { ...f.copie[i], base: k.base.x, testa: [k.testa.x + dx * w, k.testa.y + dy * w] };
        }
        return { ...d, foglio: { ...d.foglio, copie: nuove } };
      });
    },
    su: (mosso) => {
      if (mosso) return;
      if (due) AZIONI.entra(c.segno);
      else ui.copia = ui.copia === c.k ? null : c.k;
    },
  };
}

palco.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('.sopra button, .sopra input')) return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  const p = nelPalco(e);
  dita.set(e.pointerId, p);
  try {
    palco.setPointerCapture(e.pointerId);
  } catch {
    // Un puntatore gia' andato via non si cattura.
  }
  if (dita.size === 2) {
    // Il secondo dito vuol dire zoom: quello che il primo aveva cominciato si lascia.
    annullaGesto();
    const [a, b] = [...dita.values()];
    pizzico = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return;
  }
  if (dita.size > 2) return;
  const due = e.timeStamp - ultimoTocco.t < 380 && Math.hypot(ultimoTocco.x - p.x, ultimoTocco.y - p.y) < 24;
  ultimoTocco = { t: e.timeStamp, x: p.x, y: p.y };
  const g = e.button === 1 || e.button === 2 || e.altKey ? sposta(p) : ui.fase === 'segno' ? giuSegno(p) : ui.fase === 'oggetto' ? giuOggetto(p, due) : ui.fase === 'foglio' ? giuFoglio(p, due) : sposta(p);
  gesto = { ...g, x: p.x, y: p.y, mosso: false, id: e.pointerId };
});
palco.addEventListener('pointermove', (e) => {
  const p = nelPalco(e);
  if (dita.has(e.pointerId)) dita.set(e.pointerId, p);
  if (pizzico && dita.size === 2) {
    const [a, b] = [...dita.values()];
    const n = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    zoom(pizzico.x, pizzico.y, n.d / Math.max(1, pizzico.d), n.x - pizzico.x, n.y - pizzico.y);
    pizzico = n;
    return;
  }
  if (!gesto || gesto.id !== e.pointerId) return;
  if (!gesto.mosso && Math.hypot(p.x - gesto.x, p.y - gesto.y) < (e.pointerType === 'mouse' ? 3 : 6)) return;
  gesto.mosso = true;
  inMano = true;
  gesto.muovi(p, e);
});
function su(e: PointerEvent, andato: boolean): void {
  dita.delete(e.pointerId);
  if (dita.size < 2) pizzico = null;
  if (!gesto || gesto.id !== e.pointerId) return;
  const g = gesto;
  gesto = null;
  inMano = false;
  if (andato) annullaGesto();
  else {
    g.su(g.mosso);
    storia.fissa();
    if (g.mosso) riprendi();
  }
  chiedi('tutto');
}
palco.addEventListener('pointerup', (e) => su(e, false));
palco.addEventListener('pointercancel', (e) => su(e, true));
palco.addEventListener('contextmenu', (e) => e.preventDefault());
palco.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const p = nelPalco(e);
    if (e.ctrlKey || Math.abs(e.deltaX) < 1) zoom(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    else zoom(p.x, p.y, 1, -e.deltaX, -e.deltaY);
  },
  { passive: false },
);

// --- Mani sulla partitura ---------------------------------------------------------------

let suPartitura: { id: number; x: number; y: number; mosso: boolean; muovi: (dx: number, dy: number, x: number, y: number) => void; su: () => void } | null = null;

banco.addEventListener('pointerdown', (e) => {
  const svg = (e.target as Element).closest<SVGSVGElement>('.partitura');
  if (!svg || !penta) return;
  const r = svg.getBoundingClientRect();
  const [x, y] = [e.clientX - r.left, e.clientY - r.top];
  const P = penta;
  svg.setPointerCapture(e.pointerId);
  const inizia = (muovi: (dx: number, dy: number, x: number, y: number) => void, fine: () => void): void => {
    suPartitura = { id: e.pointerId, x, y, mosso: false, muovi, su: fine };
  };
  const c = ui.corsia;
  const cas = casellaIn(P, x);
  if (!cas) return;
  if (c && ui.aperta) {
    const g = c === 'piega' ? null : P.caselle.slice(1).find((k) => Math.hypot(k.x0 - x, P.altezza - 6 - y) < 13);
    if (g)
      return inizia(
        () => {},
        () => {
          ui.giunto = g.m.id;
          ui.nodo = null;
        },
      );
    if (cas.m.tipo !== 'curva' && cas.m.tipo !== 'occhiello') return;
    if (cas.m.id !== ui.mossa)
      return inizia(
        () => {},
        () => {
          ui.mossa = cas.m.id;
          ui.nodo = null;
          ui.giunto = null;
        },
      );
    return grafico(c, cas, x, y, P, inizia);
  }
  const giunto = giuntoIn(P, x, y);
  if (giunto)
    return inizia(
      () => {},
      () => {
        ui.giunto = ui.giunto === giunto ? null : giunto;
        ui.mossa = null;
        ui.aperta = true;
      },
    );
  const m = cas.m;
  let asse = '';
  inizia(
    (dx, dy) => {
      ui.mossa = m.id;
      ui.giunto = null;
      asse ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (m.tipo === 'curva' || m.tipo === 'occhiello') storia.segue((d) => mettiSegno(d, conForma(lib(), d.oggetti[d.aperto], m, asse === 'x' ? Math.max(2, m.l + dx * 0.4) : m.l, asse === 'y' ? m.g - dy / PX_PER_GRADO(P.altezza) : m.g)));
      else storia.segue((d) => mettiSegno(d, conGrandezza(d.oggetti[d.aperto], m, m.grandezza * Math.exp(-dy * 0.012))));
    },
    () => {
      if (!suPartitura?.mosso) ui.mossa = ui.mossa === m.id && !ui.giunto ? null : m.id;
      ui.giunto = null;
    },
  );
});

function grafico(c: NonNullable<typeof ui.corsia>, cas: Pentagramma['caselle'][number], x: number, y: number, P: Pentagramma, inizia: (m: (dx: number, dy: number, x: number, y: number) => void, su: () => void) => void): void {
  const m = cas.m;
  const w = cas.x1 - cas.x0;
  const ora = nodiDi(c, graficoDi(lib(), segno(), m, c));
  const scriviG = (g: Grafico): void => storia.segue((d) => mettiSegno(d, conGrafico(d.oggetti[d.aperto], m, c, g)));
  const h = maniglie(c, ora, ui.nodo, cas, P.altezza).find((k) => Math.hypot(k.x - x, k.y - y) < 13);
  if (h)
    return inizia(
      (_dx, _dy, xx, yy) => {
        const n = ora[h.nodo];
        const du = Math.max(0.02, Math.abs((xx - cas.x0) / w - n.u)) * (h.dopo ? 1 : -1);
        const pend = (vDi(c, yy, P.altezza) - n.v) / (Math.abs(du) < BRACCIO / 3 ? (h.dopo ? BRACCIO : -BRACCIO) : du);
        const spigolo = n.continuity === 'C0';
        scriviG(ora.map((k, i) => (i !== h.nodo ? k : { ...k, handleMode: 'manual' as const, ...(spigolo ? (h.dopo ? { slope: k.slope ?? pend, outSlope: pend } : { slope: pend, outSlope: k.outSlope ?? pend }) : { slope: pend, outSlope: undefined }) })));
      },
      () => {},
    );
  let i = ora.findIndex((n) => Math.hypot(cas.x0 + n.u * w - x, yDi(c, n.v, P.altezza) - y) < 16);
  let base = ora;
  const nuovo = i < 0;
  if (nuovo) {
    const n = { u: Math.max(0.01, Math.min(0.99, (x - cas.x0) / w)), v: vDi(c, y, P.altezza), continuity: 'C1' as const, spanMode: 'auto' as const };
    base = [...ora, n].sort((a, b) => a.u - b.u);
    i = base.indexOf(n);
    storia.segue((d) => mettiSegno(d, conGrafico(d.oggetti[d.aperto], m, c, base)));
  }
  ui.nodo = i;
  ui.giunto = null;
  inizia(
    (_dx, _dy, xx, yy) => {
      const primo = i === 0;
      const ultimo = i === base.length - 1;
      const u = primo ? 0 : ultimo ? 1 : Math.max(base[i - 1].u + 0.01, Math.min(base[i + 1].u - 0.01, (xx - cas.x0) / w));
      scriviG(base.map((k, j) => (j === i ? { ...k, u, v: vDi(c, yy, P.altezza) } : k)));
    },
    () => {},
  );
}

banco.addEventListener('pointermove', (e) => {
  const s = suPartitura;
  if (!s || s.id !== e.pointerId) return;
  const svg = banco.querySelector('.partitura');
  if (!svg) return;
  const r = svg.getBoundingClientRect();
  const [x, y] = [e.clientX - r.left, e.clientY - r.top];
  if (!s.mosso && Math.hypot(x - s.x, y - s.y) < 4) return;
  s.mosso = true;
  inMano = true;
  s.muovi(x - s.x, y - s.y, x, y);
});
const suPart = (e: PointerEvent): void => {
  if (!suPartitura || suPartitura.id !== e.pointerId) return;
  suPartitura.su();
  suPartitura = null;
  inMano = false;
  if (e.type === 'pointercancel') storia.lascia();
  else storia.fissa();
  riprendi();
  chiedi('tutto');
};
banco.addEventListener('pointerup', suPart);
banco.addEventListener('pointercancel', suPart);

// --- Salvare da solo ----------------------------------------------------------------------

const salvato = q<HTMLElement>('.salvato');
let daSalvare = 0;
function salva(): void {
  clearTimeout(daSalvare);
  daSalvare = 0;
  const si = memoria.salva(doc());
  if (!si && salvato.textContent !== 'non salvato') avviso('Qui non riesco a salvare da solo: usa "Salva come file" nel menu.');
  salvato.textContent = si ? 'salvato' : 'non salvato';
}
ascolta((fermo) => {
  chiedi(fermo ? 'tutto' : 'palco');
  if (fermo) {
    clearTimeout(daSalvare);
    daSalvare = window.setTimeout(salva, 250);
  }
});
window.addEventListener('pagehide', () => {
  if (daSalvare) salva();
});
// Lo stesso lavoro aperto in due schede: qui arriva quello che si e' fatto di la', e Annulla lo toglie.
window.addEventListener('storage', (e) => {
  if (e.key !== `hand.lavoro.${doc().id}` || !e.newValue || inMano || daSalvare) return;
  const l = memoria.apri(doc().id);
  if (l && JSON.stringify(l) !== JSON.stringify(doc())) {
    storia.cambia(() => l);
    clearTimeout(daSalvare);
    daSalvare = 0;
    avviso('Aggiornato da un\'altra scheda.');
  }
});

// --- Chi ha chiesto cosa --------------------------------------------------------------------

const perche = q<HTMLElement>('.perche');
radice.addEventListener('pointerover', (e) => {
  const b = ui.provenienza ? (e.target as Element).closest<HTMLElement>('[data-prov]') : null;
  perche.hidden = !b;
  if (!b) return;
  const s = PROVENANCE_MAP[b.dataset.prov as keyof typeof PROVENANCE_MAP];
  perche.innerHTML = `<b style="color:${s.color}">${esc(s.label)}</b> ${esc(b.dataset.provReason ?? '')}`;
});

new ResizeObserver(() => {
  viste.clear();
  chiedi('tutto');
}).observe(palco);
chiedi('tutto');

/** Per le prove automatiche. */
Object.assign(window, { __SEGNO__: { doc, storia, S, F, ui, vista, presa: (id: string) => { const m = mossa(id); const p = m && presa(m); const v = vista(); return p ? { x: X(v, p.x), y: Y(v, p.y) } : null; } } });
