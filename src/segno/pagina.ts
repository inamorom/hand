/** La pagina come cosa da guardare: i suoi pezzi, dove si sta guardando, e quando ridisegnare. Le decisioni stanno in `azioni.ts`, le dita in `mani.ts`. */

import type { Stroke } from '../core/types';
import { isDarkSheetTone } from '../pen/inkRules';
import { PAPER_SHEET_TONES } from '../pen/pigment';
import { paintInk, paintSheet } from '../pen/renderer';
import type { TrattoDelSegno } from './calcolo';
import { giaInchiostrato, inchiostra } from './inchiostro';
import { graficoDi, type Mossa } from './modello';
import { cassettoAperto, pannelloEsporta, pannelloInchiostro, pannelloOggetto, pannelloTela, parola, tasto } from './pannelli';
import { disegnaCornice, disegnaSopra, disegnaTela } from './palco';
import { disegnaCurve, disegnaGrafici, pentagramma, type Pentagramma } from './partitura';
import { campione } from './campioni';
import { ripassa, stendiLinee } from './pittore';
import { quantoVaria, type Lavoro } from './stato';
import { FASI, F, S, chiaveVarianti, doc, lib, mossa, segno, storia, tela, ui, variante } from './ui';
import { IC, X, Y, esc, inquadra, riquadro, type Riquadro, type Vista } from './vista';
import { Vivo } from './vivo';

export const radice = document.getElementById('hand') as HTMLElement;
radice.innerHTML = `
  <header class="testa"><div class="lato">${tasto('cassetto:lavori', 'I tuoi lavori', IC.lavori)}<input class="nome" data-in="nome-lavoro" aria-label="Nome del lavoro" autocomplete="off"></div>
    <nav class="fasi" aria-label="Fasi">${FASI.map((f) => `<button type="button" data-fa="fase:${f.id}" title="${esc(f.domanda)}">${IC[f.id]}<span>${f.nome}</span></button>`).join('')}</nav>
    <div class="lato fine"><span class="salvato" role="status"></span>${tasto('annulla', 'Annulla', IC.annulla)}${tasto('ripeti', 'Ripeti', IC.ripeti)}</div></header>
  <div class="mezzo"><main class="palco"><canvas class="linee"></canvas><svg class="disegno"></svg><div class="sopra"></div><div class="avviso" aria-live="polite" hidden></div></main>
    <aside class="accanto"><canvas class="vivo" data-fa="grande"></canvas><div class="riga"><b>come varia</b><span class="molla"></span>${tasto('altro-modo', 'Un altro modo di venire', IC.dado)}${tasto('ferma', 'Ferma o fai ripartire', IC.pausa)}</div></aside></div>
  <section class="banco"></section><div class="cassetto" hidden></div><div class="perche" hidden></div><input type="file" accept=".json,.hand,application/json" hidden>`;
export const q = <T extends Element>(s: string): T => radice.querySelector(s) as T;
export const palco = q<HTMLElement>('.palco');
export const banco = q<HTMLElement>('.banco');
const disegno = q<SVGSVGElement>('.disegno');
const foglioDiTela = q<HTMLCanvasElement>('canvas.linee');
const cassetto = q<HTMLElement>('.cassetto');
const sopra = q<HTMLElement>('.sopra');
const accanto = q<HTMLElement>('.accanto');
const nomeLavoro = q<HTMLInputElement>('.nome');
const cartello = q<HTMLElement>('.avviso');

export const vivo = new Vivo(q<HTMLCanvasElement>('canvas.vivo'), { chiave: chiaveVarianti, forma: variante, ferma: () => ui.ferma, dita: () => mano.ferma, colore: () => '#111214' });

// --- Vista -------------------------------------------------------------------------

export const viste = new Map<string, Vista>();
/** Si guarda un oggetto solo, o la tela? */
export const suOggetto = (): boolean => ui.fase === 'oggetto' || ((ui.fase === 'inchiostro' || ui.fase === 'esporta') && ui.mostra === 'segno');
export const chiaveVista = (): string => (suOggetto() ? `s:${doc().aperto}` : 'tela');

export function vista(): Vista {
  const k = chiaveVista();
  let v = viste.get(k);
  if (!v) {
    v = inquadraTutto();
    // Finche' l'oggetto e' vuoto non c'e' niente da tenere: la vista nasce col primo tratto.
    if (!suOggetto() || S().mosse.length) viste.set(k, v);
  }
  return v;
}

/** Quello che c'e' sulla tela, foglio compreso. */
export const riquadroTela = (): Riquadro | null => riquadro(tela.copie.flatMap((c) => c.tratti.map((t) => t.punti)));
export function riquadroFoglio(): Riquadro | null {
  const f = doc().foglio;
  if (f.senza) return riquadroTela();
  const [x0, y0] = [f.x ?? 0, f.y ?? 0];
  return { x0, y0, x1: x0 + f.larghezza, y1: y0 + f.altezza };
}

function inquadraTutto(): Vista {
  const w = palco.clientWidth || 400;
  const h = palco.clientHeight || 500;
  const largo = palco.clientWidth < 700;
  if (!suOggetto()) {
    const v = inquadra(riquadroFoglio() ?? { x0: 0, y0: 0, x1: 210, y1: 297 }, w, h - 44, largo ? 22 : 40, 20);
    return { ...v, oy: v.oy + 44 };
  }
  const r = riquadro(S().tratti.map((t) => t.punti));
  if (!r) return { k: 4, ox: w / 2, oy: h * 0.74 };
  // Sul telefono in alto a destra c'e' l'oggetto che varia: il disegno gli sta accanto o sotto, dove viene piu' grande.
  const dentro = (x: number, y: number, a: number, l: number, m: number): Vista => {
    const v = inquadra(r, l, a, m, largo ? 5 : 8);
    return { k: v.k, ox: v.ox + x, oy: v.oy + y };
  };
  if (!largo || ui.fase !== 'oggetto') return dentro(0, 40, h - 40, w, Math.max(22, Math.min(80, h * 0.09)));
  const alto = Math.min(h, Math.max(300, window.innerHeight - 108 - 262));
  const [accantoA, sottoA] = [dentro(0, 44, alto - 44, w - 124, 34), dentro(0, 186, alto - 186, w, 34)];
  return accantoA.k >= sottoA.k * 0.9 ? accantoA : sottoA;
}

/** Le viste mosse a mano restano dove le ha messe la mano. */
const aMano = new Set<string>();
let viaggio = 0;
export const mettiVista = (v: Vista): void => {
  viaggio++;
  aMano.add(chiaveVista());
  viste.set(chiaveVista(), v);
};
export function lasciaVista(): void {
  aMano.delete(chiaveVista());
  viste.delete(chiaveVista());
}
/** Ci si arriva scivolando: si capisce dove e' andato il disegno. */
function vaiAllaVista(a: Vista): void {
  const da = vista();
  const k = chiaveVista();
  const mio = ++viaggio;
  const t0 = performance.now();
  const passo = (t: number): void => {
    if (mio !== viaggio || k !== chiaveVista()) return;
    const u = Math.min(1, Math.max(0, (t - t0) / 180));
    const e = u * (2 - u);
    viste.set(k, { k: da.k + (a.k - da.k) * e, ox: da.ox + (a.ox - da.ox) * e, oy: da.oy + (a.oy - da.oy) * e });
    chiedi('palco');
    if (u < 1) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}
export function zoom(cx: number, cy: number, z: number, dx = 0, dy = 0): void {
  const v = vista();
  const k = Math.max(0.05, Math.min(80, v.k * z));
  const r = k / v.k;
  mettiVista({ k, ox: cx - (cx - v.ox) * r + dx, oy: cy - (cy - v.oy) * r + dy });
  chiedi('palco');
}

/** Se il disegno e' uscito dallo schermo lo si riprende tutto; una vista scelta a mano non si muove da sola. */
export function riprendi(): void {
  if (aMano.has(chiaveVista())) return;
  const v = vista();
  const r = suOggetto() ? riquadro(S().tratti.map((t) => t.punti)) : riquadroFoglio();
  const meta = inquadraTutto();
  if (r && (meta.k > v.k * 1.3 || X(v, r.x0) < 4 || X(v, r.x1) > palco.clientWidth - 4 || Y(v, r.y1) < 30 || Y(v, r.y0) > palco.clientHeight - 6)) vaiAllaVista(meta);
}

// --- Ridisegnare -------------------------------------------------------------------

let daFare = new Set<'palco' | 'tutto'>();
export function chiedi(cosa: 'palco' | 'tutto'): void {
  if (daFare.size === 0) requestAnimationFrame(ridisegna);
  daFare.add(cosa);
}

/** Quello che succede sotto le dita. */
export const mano = {
  disegna: null as Array<{ x: number; y: number }> | null,
  /** Sta succedendo adesso. */
  ferma: false,
  penta: null as Pentagramma | null,
};
const scritto = new Map<HTMLElement, string>();
export const riscrivi = (): void => scritto.clear();

function ridisegna(): void {
  const tutto = daFare.has('tutto');
  daFare = new Set();
  const d = doc();
  if (ui.mossa && !mossa()) ui.mossa = ui.ramo = null;
  const v0 = !suOggetto() ? F(mano.ferma ? 8 : 24) : null;
  if (tutto) comandi(d);
  const v = vista();
  const [w, h] = [palco.clientWidth, palco.clientHeight];
  const gesto = mano.disegna ? `<path d="M${mano.disegna.map((p) => `${p.x} ${p.y}`).join('L')}" class="gesto"/>` : '';
  const sotto = ui.fase === 'oggetto' ? disegnaSopra(v, w, h, gesto, !mano.ferma) : ui.fase === 'tela' ? disegnaTela(v, w, h) : suOggetto() ? '' : disegnaCornice(v, w, h, false);
  disegno.innerHTML = sotto;
  dipingi(v, w, h);
  partituraSu();
  cartello.hidden = !ui.messaggio;
  cartello.textContent = ui.messaggio;
  // Le copie che mancano arrivano ai prossimi giri, senza fermare le dita.
  if (v0?.daFinire && !mano.ferma) chiedi('palco');
  if (ombreInVista() && !mano.ferma) preparaOmbre();
}

function comandi(d: Lavoro): void {
  const corpo = document.body.dataset;
  corpo.fase = ui.fase;
  corpo.provenanceView = ui.provenienza ? 'on' : 'off';
  corpo.vuoto = String(ui.fase === 'oggetto' && S().mosse.length === 0);
  corpo.grande = String(ui.grande);
  for (const b of radice.querySelectorAll<HTMLElement>('.fasi button')) {
    const su = b.dataset.fa === `fase:${ui.fase}`;
    b.classList.toggle('su', su);
    if (su) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  }
  q<HTMLButtonElement>('[data-fa=annulla]').disabled = !storia.puoAnnullare;
  q<HTMLButtonElement>('[data-fa=ripeti]').disabled = !storia.puoRipetere;
  accanto.querySelector('[data-fa=ferma]')?.classList.toggle('su', ui.ferma);
  if (document.activeElement !== nomeLavoro) nomeLavoro.value = d.nome;
  metti(banco, { oggetto: pannelloOggetto, tela: pannelloTela, inchiostro: () => pannelloInchiostro(campione), esporta: pannelloEsporta }[ui.fase]());
  cassetto.hidden = !ui.cassetto;
  metti(cassetto, ui.cassetto ? cassettoAperto() : '');
  metti(sopra, sopraIlPalco(d));
}

/** Cambia il testo solo se e' cambiato, e tiene il posto a chi scorre e a chi sta scrivendo. */
function metti(dove: HTMLElement, html: string): void {
  if (html === scritto.get(dove)) return;
  const scorri = new Map([...dove.querySelectorAll<HTMLElement>('[data-scorri]')].map((e) => [e.dataset.scorri, e.scrollLeft]));
  const alto = dove.scrollTop;
  const attivo = document.activeElement instanceof HTMLElement && dove.contains(document.activeElement) ? document.activeElement : null;
  const chi = attivo?.dataset.in ? `[data-in="${CSS.escape(attivo.dataset.in)}"]` : attivo?.dataset.fa ? `[data-fa="${CSS.escape(attivo.dataset.fa)}"]` : null;
  dove.innerHTML = html;
  scritto.set(dove, html);
  for (const e of dove.querySelectorAll<HTMLElement>('[data-scorri]')) e.scrollLeft = scorri.get(e.dataset.scorri) ?? 0;
  dove.scrollTop = alto;
  if (chi) dove.querySelector<HTMLElement>(chi)?.focus({ preventScroll: true });
}

function sopraIlPalco(d: Lavoro): string {
  const da = ui.strada[ui.strada.length - 1];
  const chi = suOggetto()
    ? `<div class="chi">${da ? `<button type="button" class="p su" data-fa="esci" title="Torna indietro"><svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>${esc(da === '§tela' ? 'tela' : da)}</button>` : ''}<button type="button" class="p" data-fa="cassetto:oggetti" title="I tuoi oggetti">${esc(d.aperto)}<svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg></button>${ui.fase === 'oggetto' && !da ? tasto('nuovo', 'Oggetto nuovo', IC.piu) : ''}</div>`
    : '<div></div>';
  return `${chi}<div class="destra">${ui.fase === 'oggetto' || ui.fase === 'tela' ? parola('vera', 'a penna', ui.vera) : ''}${tasto('inquadra', 'Vedi tutto', IC.tutto)}</div>`;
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
    mano.penta = null;
    return;
  }
  const w = svg.clientWidth || banco.clientWidth;
  const h = svg.clientHeight || 60;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const c = ui.scheda === 'grafico' ? ui.corsia : null;
  const attacco = ui.scheda === 'attacco' ? ui.mossa : null;
  mano.penta = pentagramma(S().mosse, w, h, ui.mossa, !!c);
  svg.innerHTML = c ? disegnaGrafici(mano.penta, c, ui.mossa, ui.nodo, null, (m) => graficoDi(lib(), segno(), m, c)) : disegnaCurve(mano.penta, ui.mossa, attacco, quantoVaria(doc(), doc().aperto));
  // Anche i numeri in testata seguono il dito.
  const m = mossa();
  if (m && mano.ferma) numeriVivi(m);
}

let numeri: (m: Mossa) => Array<[string, number]> = () => [];
export const seguiNumeri = (fn: typeof numeri): void => {
  numeri = fn;
};
function numeriVivi(m: Mossa): void {
  for (const [id, x] of numeri(m)) {
    const i = banco.querySelector<HTMLInputElement>(`[data-in="${id}"]`);
    if (i && i !== document.activeElement) i.value = String(Math.abs(x) < 10 ? Math.round(x * 100) / 100 : Math.round(x));
  }
}

// --- Le linee -------------------------------------------------------------------------

/** Le ombre: altri modi di venire dello stesso oggetto. Una per volta, quando le dita sono ferme. */
const OMBRE = 5;
const ombreInVista = (): boolean => ui.fase === 'oggetto' && !(ui.mossa && ui.scheda === 'grafico');
let ombre: { chiave: unknown; pronte: TrattoDelSegno[][] } = { chiave: null, pronte: [] };
let ombreInArrivo = 0;
function preparaOmbre(): void {
  if (ombre.chiave !== chiaveVarianti()) ombre = { chiave: chiaveVarianti(), pronte: [] };
  if (ombre.pronte.length >= OMBRE || ombreInArrivo || S().mosse.length === 0) return;
  ombreInArrivo = window.setTimeout(() => {
    ombreInArrivo = 0;
    if (mano.ferma || ui.fase !== 'oggetto' || ombre.chiave !== chiaveVarianti()) return;
    ombre.pronte.push(variante(101 + ombre.pronte.length).tratti);
    chiedi('palco');
  }, 24);
}

let dipinta: { v: Vista; chiave: unknown[] } | null = null;
let ridipingi = 0;
let giro = 0;

function dipingi(v: Vista, w: number, h: number): void {
  const i = doc().inchiostro;
  const vera = (ui.vera && !mano.ferma) || ui.fase === 'inchiostro' || ui.fase === 'esporta';
  const gruppi: Array<{ tratti: TrattoDelSegno[]; su: boolean }> = [];
  if (suOggetto()) {
    const m = ui.fase === 'oggetto' ? mossa() : undefined;
    const e = (t: TrattoDelSegno): boolean => !!m && t.mossa === m.id && (ui.ramo === null ? !t.ramo || m.tipo === 'corona' : t.ramo && t.punto === ui.ramo);
    gruppi.push({ tratti: S().tratti.filter((t) => !e(t)), su: false }, { tratti: S().tratti.filter(e), su: true });
  } else for (const c of tela.copie) gruppi.push({ tratti: c.tratti, su: ui.fase === 'tela' && c.k === ui.copia });
  const chiave = [i, vera, ui.fase, ui.copia, ui.mossa, ui.ramo, w, h, ...gruppi.map((g) => (suOggetto() ? g.tratti.length : g.tratti)), suOggetto() ? S() : tela.copie, ombreInVista() ? ombre.pronte.length : 0];
  const stessa = dipinta && dipinta.chiave.length === chiave.length && dipinta.chiave.every((x, k) => x === chiave[k]);
  // Con la penna vera, mentre ci si sposta si muove l'immagine gia' fatta; da fermi si ripassa.
  if (vera && stessa && dipinta) {
    const r = v.k / dipinta.v.k;
    if (r !== 1 || v.ox !== dipinta.v.ox || v.oy !== dipinta.v.oy) {
      foglioDiTela.style.transform = `translate(${v.ox - dipinta.v.ox * r}px, ${v.oy - dipinta.v.oy * r}px) scale(${r})`;
      clearTimeout(ridipingi);
      ridipingi = window.setTimeout(() => {
        dipinta = null;
        chiedi('palco');
      }, 140);
    }
    return;
  }
  clearTimeout(ridipingi);
  foglioDiTela.style.transform = '';
  dipinta = { v, chiave };
  const dpr = Math.min(vera ? 3 : 2.5, window.devicePixelRatio || 1);
  const [W, H] = [Math.round(w * dpr), Math.round(h * dpr)];
  if (foglioDiTela.width !== W || foglioDiTela.height !== H) {
    foglioDiTela.width = W;
    foglioDiTela.height = H;
  }
  const ctx = foglioDiTela.getContext('2d');
  if (!ctx) return;
  const mio = ++giro;
  const tono = PAPER_SHEET_TONES[i.tono];
  palco.classList.toggle('scuro', tono.isDark);
  const tutti = gruppi.flatMap((g) => g.tratti);
  const conPenna = (t: TrattoDelSegno): t is TrattoDelSegno & { stroke: Stroke } => vera && !!t.stroke;
  const stendi = (): void => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (vera) paintSheet(ctx, { x: 0, y: 0, width: w, height: h }, i.tono, i.carta);
    else {
      ctx.fillStyle = tono.hex;
      ctx.fillRect(0, 0, w, h);
    }
    if (ombreInVista() && !mano.ferma) {
      ctx.strokeStyle = tono.isDark ? 'rgba(255, 150, 90, 0.34)' : 'rgba(226, 84, 12, 0.2)';
      for (const o of ombre.pronte) ripassa(ctx, o, v, dpr, 1.1);
    }
    const daPassare: Stroke[] = [];
    for (const g of gruppi) {
      if (g.su) {
        ctx.strokeStyle = tono.isDark ? 'rgba(140, 151, 255, 0.3)' : 'rgba(42, 59, 224, 0.12)';
        ripassa(ctx, g.tratti, v, dpr, 15);
      }
      ctx.fillStyle = g.su ? (tono.isDark ? '#8c97ff' : '#2a3be0') : tono.isDark ? '#f4f1ea' : '#111214';
      const veloci: TrattoDelSegno[] = [];
      for (const t of g.tratti) {
        if (conPenna(t) && giaInchiostrato(t.stroke, i)) daPassare.push(t.stroke);
        else veloci.push(t);
      }
      stendiLinee(ctx, veloci, v, dpr, i, suOggetto() ? 1.5 : 1);
    }
    if (daPassare.length) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintInk(ctx, daPassare.map((s) => inchiostra(s, i)), (x) => X(v, x), (y) => Y(v, y), v.k, isDarkSheetTone(i.tono));
    }
  };
  stendi();
  const manca = vera ? tutti.filter(conPenna).filter((t) => !giaInchiostrato(t.stroke, i)) : [];
  palco.classList.toggle('inchiostra', manca.length > 0);
  if (!manca.length || mano.ferma) return;
  let n = 0;
  let visto = performance.now();
  const passo = (): void => {
    if (mio !== giro) return;
    const t0 = performance.now();
    while (n < manca.length && performance.now() - t0 < 30) {
      try {
        inchiostra(manca[n].stroke, i);
      } catch (e) {
        console.warn('tratto saltato', manca[n].id, e);
      }
      n++;
    }
    const finito = n >= manca.length;
    if (finito || performance.now() - visto > 260) {
      stendi();
      visto = performance.now();
    }
    if (finito) palco.classList.remove('inchiostra');
    else setTimeout(passo, 0);
  };
  setTimeout(passo, 30);
}
