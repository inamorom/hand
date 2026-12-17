/**
 * Banco TRATTO: lo stesso disegno, con l'inchiostro vero di una delle 30
 * penne e la carta scelta. La penna è un modo di guardare il disegno, non
 * un'altra app: il disegno è quello della scena.
 *
 * Le penne sono in famiglie, ognuna col suo campione vero (lo stesso gesto).
 * Ogni variabile della penna ha un posto solo; prima quelle che agiscono
 * sulla penna scelta, poi tutte le altre, un livello più in là. "Rompi la
 * penna" apre i limiti fisici. La penna vera si rifà quando lasci il
 * cursore: mentre trascini si vede il contorno veloce.
 */

import { grammatica as G } from '../../../core';
import type { PaperKind, PaperSheetTone, PenParams, PenStrategyId, Stroke } from '../../../core/types';
import { bottone, h, num } from '../../../prove/kit';
import { getPaperField } from '../../../pen/paper';
import { PAPER_SHEET_TONES } from '../../../pen/pigment';
import { LIMITI, RELEVANT_MATERIAL_KEYS } from '../limitiPenna';
import { FAMIGLIE, campione, disegnaInchiostro, getPenParams, nomeLungo, nomePenna, penneDellaFamiglia } from '../penne';
import { dPolilinea, inchiostro, inquadroDi } from '../comune';
import { sezione } from '../controlli';
import type { SceltaTratto, Stato } from '../stato';
import { creaVista } from '../vista';
import type { Banco, Contesto } from './tipi';

export const CARTE: Array<{ v: PaperKind; t: string }> = [
  { v: 'cold-press', t: 'grana grossa' },
  { v: 'laid', t: 'vergata' },
  { v: 'sketch', t: 'da schizzi' },
  { v: 'smooth', t: 'liscia' },
  { v: 'raw-rice', t: 'di riso' },
];
export const TONI: Array<{ v: PaperSheetTone; t: string }> = [
  { v: 'white', t: 'bianco' },
  { v: 'cotton', t: 'cotone' },
  { v: 'bristol', t: 'bristol' },
  { v: 'kraft', t: 'kraft' },
  { v: 'slate', t: 'ardesia' },
];

/** I nomi in italiano semplice dei parametri delle penne (un nome per variabile). */
const NOMI: Record<string, string> = {
  baseWidthMm: 'spessore di base', minWidthMm: 'spessore minimo', maxWidthMm: 'spessore massimo', pressureSensitivity: 'quanto sente la pressione',
  speedThinning: 'più veloce, più sottile', edgeRoughnessMm: 'bordo ruvido', roughnessCorrMm: 'grana del bordo', dwellPoolFactor: 'goccia dove si ferma',
  haloWidthMul: 'alone: larghezza', haloAlpha: 'alone: quanto si vede', bristleCount: 'quanti peli', dryBrushThreshold: 'pennello secco', inkDepletion: 'inchiostro che finisce',
  bristleSpreadFactor: 'peli che si aprono', bristleLagMm: 'peli in ritardo', paperScaleMm: 'grandezza della grana', grainContrast: 'quanto si vede la grana',
  pressureFill: 'riempimento con la pressione', wetWaterAmount: 'acqua', edgeDarkening: 'bordo più scuro', nodeBudget: 'punti del contorno', quiltPatchMm: 'pezze del campione',
  wickDistanceMm: 'quanto beve la carta', fiberAnisotropy: 'fibre in una direzione', waxSmearAmount: 'cera spalmata', waxTiltRatio: 'cera inclinata',
  waxSoftness: 'cera morbida', waxCrispness: 'cera a scaglie', waxToothDetail: 'dentini della carta', waxSolubility: 'cera che si scioglie', sampleStepMm: 'passo di campionamento',
  wetSpread: 'acqua che si allarga', wetEdgeWobble: 'bordo dell\'acqua mosso', wetEdgeSoftness: 'bordo dell\'acqua morbido', wetMixing: 'colori che si mescolano',
  wetGranulation: 'granuli nell\'acqua', wetStreaks: 'strisce d\'acqua', wetTint: 'tinta dell\'acqua', wetEdgeLineMm: 'riga al bordo dell\'acqua', wetDeepening: 'acqua che scurisce',
  chalkOpacity: 'gesso coprente', smudgeAmount: 'gesso sfumato', dustScatterMm: 'polvere di gesso', nibAngleDeg: 'angolo del pennino', nibThicknessRatio: 'spessore del pennino',
  flexSpread: 'pennino che si apre', splitSlitRatio: 'taglio del pennino', railroadThreshold: 'binari (pennino aperto)', inkReservoirMm: 'inchiostro nel pennino',
  spatterThreshold: 'schizzi: quando', spatterDensity: 'schizzi: quanti', fudeBendDeg: 'piega del fude', globIntensity: 'grumi della biro', skipProbability: 'salti della biro',
  hatchSpacingMm: 'tratteggio: distanza', hatchLengthMm: 'tratteggio: lunghezza', stippleDensity: 'puntini: quanti', burinLineCount: 'bulino: righe', passCount: 'passate',
  passJitterMm: 'passate: scarto', twistRate: 'nastro che gira', shadingIntensity: 'ombra', headAnchorMm: 'aggancio in testa', tailAnchorMm: 'aggancio in coda',
};
const LARGHEZZA: Array<keyof PenParams> = ['baseWidthMm', 'minWidthMm', 'maxWidthMm', 'pressureSensitivity', 'speedThinning', 'edgeRoughnessMm'];

export function bancoTratto(ctx: Contesto): Banco {
  const { store } = ctx;
  const vista = creaVista('banco-vista-tratto');
  const attrezzi = h('div', { class: 'banco-attrezzi' });
  const tempo = h('div', { class: 'banco-tempo' });
  vista.el.append(tempo);
  let firma = '';
  let lavoro = 0;
  let ultimaChiave = '';
  let ultimoRis: G.Risultato | null = null;
  let ultimoInquadro: string | null = null;
  let cache: { lib: G.Libreria; k: string; r: G.Risultato } | null = null;

  /** Il disegno della scena con la penna del foglio. */
  const disegno = (st: Stato): G.Risultato => {
    const k = `${st.radice}|${st.seme}|${st.tratto.penna}`;
    if (cache && cache.lib === st.libreria && cache.k === k) return cache.r;
    let r: G.Risultato;
    try {
      r = G.valuta(st.libreria, st.radice, { seme: st.seme, penna: st.tratto.penna });
    } catch {
      r = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], valori: [], copie: [], problemi: [] };
    }
    cache = { lib: st.libreria, k, r };
    return r;
  };

  function veloce(st: Stato): void {
    const ris = disegno(st);
    vista.strato.inchiostro.replaceChildren(...inchiostro({ ...st, mostraCostruzione: false }, ris, vista.px()));
    vista.el.classList.add('aspetta');
  }

  function vera(st: Stato): void {
    const mio = ++lavoro;
    tempo.textContent = '…';
    veloce(st);
    // Lascia respirare la pagina, poi la penna vera.
    window.setTimeout(() => {
      if (mio !== lavoro) return;
      const ris = disegno(st);
      const v = vista.visibile();
      const m = vista.misura();
      const strokes: Stroke[] = ris.strokes;
      const { ms } = disegnaInchiostro(vista.tela, strokes, v, st.tratto, m.w, m.h);
      if (mio !== lavoro) return;
      vista.strato.inchiostro.replaceChildren();
      vista.el.classList.remove('aspetta');
      tempo.textContent = `${nomePenna(st.tratto.penna)} · ${Math.round(ms)} ms`;
    }, 30);
  }

  vista.quandoCambia(() => {
    if (vista.el.offsetParent === null) return;
    const st = store.get();
    veloce(st);
    window.clearTimeout(attesa);
    attesa = window.setTimeout(() => vera(store.get()), 220);
  });
  let attesa = 0;

  // ------------------------------------------------------------------ attrezzi
  function costruisci(st: Stato): void {
    const t = st.tratto;
    const fatto: HTMLElement[] = [];
    // Penne in famiglie
    const famiglie = FAMIGLIE.map((f) => ({ ...f, penne: penneDellaFamiglia(f.id) })).filter((f) => f.penne.length > 0);
    fatto.push(sezione('Penna', '#111214',
      h('div', { class: 'banco-famiglie' }, ...famiglie.map((f) => h('div', { class: 'banco-famiglia', style: `--n:${Math.min(3, f.penne.length)}` }, h('h4', {}, f.nome),
        h('div', { class: 'banco-penne' }, ...f.penne.map((p) => {
          const b = h('button', { type: 'button', class: `banco-penna${p === t.penna ? ' scelta' : ''}`, title: nomeLungo(p), 'data-penna': p },
            h('img', { src: campione(p, t), width: 132, height: 44, alt: '' }), h('span', {}, nomePenna(p)));
          b.addEventListener('click', () => store.tratto({ penna: p }));
          return b;
        })))))));

    // Carta
    fatto.push(sezione('Carta', '#8a7e6a',
      h('div', { class: 'banco-carte' }, ...CARTE.map((c) => {
        const b = h('button', { type: 'button', class: `banco-grana${c.v === t.carta ? ' scelta' : ''}`, title: c.t }, h('img', { src: grana(c.v), width: 64, height: 40, alt: '' }), h('span', {}, c.t));
        b.addEventListener('click', () => store.tratto({ carta: c.v }));
        return b;
      })),
      h('div', { class: 'banco-toni' }, ...TONI.map((c) => {
        const b = h('button', { type: 'button', class: `banco-tono${c.v === t.tono ? ' scelta' : ''}`, title: c.t, style: `--tono:${PAPER_SHEET_TONES[c.v].hex}` }, h('span', {}, c.t));
        b.addEventListener('click', () => store.tratto({ tono: c.v }));
        return b;
      }))));

    // Parametri della penna, ognuno in un posto solo
    const pp = getPenParams(t.penna);
    const rilevanti = [...LARGHEZZA, ...(RELEVANT_MATERIAL_KEYS[t.penna] ?? [])].filter((k, i, a) => a.indexOf(k) === i);
    const numerici = (Object.keys(pp) as Array<keyof PenParams>).filter((k) => typeof pp[k] === 'number');
    const altri = numerici.filter((k) => !rilevanti.includes(k));
    const cursore = (k: keyof PenParams): HTMLElement | null => {
      const base = pp[k];
      if (typeof base !== 'number') {
        if (k === 'capStyle' || k === 'blendMode' || k === 'paperKind') return scelta(k, String(base));
        return null;
      }
      const lim = LIMITI[k as string];
      const lo = t.rompi ? lim?.rMin ?? 0 : lim?.min ?? 0;
      const hi = t.rompi ? lim?.rMax ?? Math.max(1, base * 8) : lim?.max ?? Math.max(1, base * 2.5);
      const ora = (t.ritocchi[k] as number | undefined) ?? base;
      const passo = lim?.step ?? (hi - lo) / 200;
      const r = h('input', { type: 'range', min: Math.min(lo, ora), max: Math.max(hi, ora), step: passo, value: ora, class: 'cursore', 'aria-label': NOMI[k as string] ?? String(k) });
      const n = h('span', { class: 'banco-num' }, num(ora, 3));
      r.addEventListener('input', () => (n.textContent = num(Number(r.value), 3)));
      // La penna vera si rifà quando lasci il cursore.
      r.addEventListener('change', () => store.tratto({ ritocchi: { ...store.get().tratto.ritocchi, [k]: Number(r.value) } }, String(k)));
      const toccato = t.ritocchi[k] !== undefined;
      const segno = h('span', { class: `banco-segno ${toccato ? 'scritto' : 'partenza'}`, title: toccato ? `Cambiato. Clic destro: torna a ${num(base, 3)}` : 'Valore della penna' });
      segno.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const { [k]: _via, ...resto } = store.get().tratto.ritocchi;
        store.tratto({ ritocchi: resto });
      });
      return h('div', { class: 'banco-riga' }, segno, h('span', { class: 'banco-riga-nome', title: String(k) }, NOMI[k as string] ?? String(k)), h('div', { class: 'banco-riga-ctrl' }, r, n));
    };
    const scelta = (k: 'capStyle' | 'blendMode' | 'paperKind', ora: string): HTMLElement => {
      const opzioni: Record<string, string[]> = { capStyle: ['round', 'flat', 'taper-flick', 'dwell-pool'], blendMode: ['normal', 'multiply'], paperKind: CARTE.map((c) => c.v) };
      const nomi: Record<string, string> = { capStyle: 'punte', blendMode: 'inchiostro sopra', paperKind: 'carta della penna' };
      const parole: Record<string, string> = { round: 'tonde', flat: 'piatte', 'taper-flick': 'a colpo', 'dwell-pool': 'a goccia', normal: 'coprente', multiply: 'trasparente', ...Object.fromEntries(CARTE.map((c) => [c.v, c.t])) };
      const sel = h('select', { class: 'campo-sel', 'aria-label': nomi[k] }, ...opzioni[k].map((o) => h('option', { value: o }, parole[o] ?? o)));
      sel.value = String((t.ritocchi[k] as string | undefined) ?? ora);
      sel.addEventListener('change', () => store.tratto({ ritocchi: { ...store.get().tratto.ritocchi, [k]: sel.value } }));
      return h('div', { class: 'banco-riga' }, h('span', { class: `banco-segno ${t.ritocchi[k] !== undefined ? 'scritto' : 'partenza'}` }), h('span', { class: 'banco-riga-nome' }, nomi[k]), h('div', { class: 'banco-riga-ctrl' }, sel));
    };
    const rompi = bottone(t.rompi ? '⚡ rompi la penna: sì' : '⚡ rompi la penna', () => store.tratto({ rompi: !t.rompi }), `banco-tasto rompi${t.rompi ? ' acceso' : ''}`, 'Apre i limiti fisici: la penna può fare quello che una penna vera non fa');
    fatto.push(sezione(`«${nomePenna(t.penna)}»`, '#111214',
      h('div', { class: 'banco-chips' }, rompi, Object.keys(t.ritocchi).length > 0 ? bottone('torna alla penna com\'è', () => store.tratto({ ritocchi: {} }), 'banco-link') : null),
      ...rilevanti.map(cursore),
      h('details', { class: 'banco-piu' }, h('summary', {}, `gli altri ${altri.length} parametri (su questa penna contano poco o niente)`), ...altri.map(cursore)),
      h('p', { class: 'banco-muto' }, 'Questa è la penna del foglio. Una linea può averne una sua: «tutte le variabili» della linea, sezione Penna.')));
    attrezzi.replaceChildren(...fatto);
  }

  return {
    id: 'tratto',
    vista,
    centro: vista.el,
    attrezzi,
    aggiorna(st) {
      const f = JSON.stringify(st.tratto);
      if (f !== firma) {
        firma = f;
        costruisci(st);
      }
      const ris = disegno(st);
      const inq = JSON.stringify([st.radice, st.esempio]);
      vista.inquadra(inquadroDi(ris, false, 6), inq !== ultimoInquadro);
      ultimoInquadro = inq;
      // Aloni e spina non servono qui: il segno è quello vero.
      vista.strato.sotto.replaceChildren();
      if (ris !== ultimoRis || JSON.stringify(st.tratto) !== ultimaChiave) {
        ultimaChiave = JSON.stringify(st.tratto);
        ultimoRis = ris;
        vera(st);
      }
    },
    ridisegna: () => {
      firma = '';
    },
  };
}

const grane = new Map<string, string>();
/** La grana della carta, come immagine piccola (dal campo di altezze vero). */
export function grana(kind: PaperKind): string {
  const fatta = grane.get(kind);
  if (fatta) return fatta;
  const f = getPaperField(kind, 128);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 40;
  const x = c.getContext('2d');
  if (!x) return '';
  const img = x.createImageData(64, 40);
  for (let j = 0; j < 40; j++) {
    for (let i = 0; i < 64; i++) {
      const v = f.data[(j * 2 % f.size) * f.size + (i * 2 % f.size)];
      const g = Math.round(150 + v * 105);
      const o = (j * 64 + i) * 4;
      img.data[o] = g;
      img.data[o + 1] = g;
      img.data[o + 2] = g;
      img.data[o + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const url = c.toDataURL();
  grane.set(kind, url);
  return url;
}

export type { SceltaTratto, PenStrategyId };
void dPolilinea;
