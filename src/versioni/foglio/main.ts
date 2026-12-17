/**
 * FOGLIO: il disegno occupa tutta la finestra, come un foglio di carta.
 *
 * All'inizio c'è solo il disegno, il suo nome e una barra sottile di icone sul
 * bordo. Tocchi una cosa sul disegno (una linea, un pallino d'apertura, un rombo
 * di giunto, un fiore intero) e accanto compare la sua schedina; sul segno
 * compaiono le maniglie. La penna vera è una lente sullo stesso disegno. La
 * mappa a nodi è un velo che si apre sopra (N).
 */

import './foglio.css';
import '../../core/spineRules';
import '../../core/spineChains';
import { grammatica as G, type Stroke } from '../../core';
import type { PaperKind, PaperSheetTone, PenStrategyId } from '../../core/types';
import { PEN_PRESETS, PEN_STRATEGY_ORDER } from '../../pen/presets';
import { PAPER_SHEET_TONES } from '../../pen/pigment';
import { PEZZI } from '../../composition/disegni';
import { h } from '../../prove/kit';
import { coloreDi, nomeCosa, type Cosa } from '../../prove/modello';
import { DEFAULT_SIMPLE_PEN, simplePenPathD } from '../../prove/penna';
import type { Monta } from '../tipi';
import type { App } from './app';
import { foglioNuovo } from './attacca';
import { creaCarta, segnoCosa } from './carta';
import { creaFoglio, piatto } from './foglio';
import { riquadro } from './fonti';
import { creaInchiostro, disegnaValutati } from './inchiostro';
import { creaVelo } from './mappa';
import { catalogo, creaStore, statoIniziale, type Stato } from './stato';
import { inquadra, vista as faiVista } from './vista';

const PAROLE = ['a', 'b', 'c', 'vento', 'sera', 'riva', 'brina', 'luglio', 'sasso', 'ombra', 'nido', 'fumo', 'lago'];
const CARTE: Array<{ v: PaperKind; t: string }> = [
  { v: 'smooth', t: 'liscia' },
  { v: 'sketch', t: 'da schizzo' },
  { v: 'cold-press', t: 'ruvida' },
  { v: 'laid', t: 'vergata' },
  { v: 'raw-rice', t: 'di riso' },
];
const TONI: Array<{ v: PaperSheetTone; t: string }> = [
  { v: 'white', t: 'bianco' },
  { v: 'cotton', t: 'cotone' },
  { v: 'bristol', t: 'bristol' },
  { v: 'kraft', t: 'kraft' },
  { v: 'slate', t: 'lavagna' },
];

const ICONE: Record<string, string> = {
  disegni: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  penna: '<path d="M4 20 L7 13 L16 4 L20 8 L11 17 Z"/><path d="M4 20 L9 18"/>',
  scena: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/>',
  mappa: '<rect x="2.5" y="4" width="7" height="5" rx="1"/><rect x="14.5" y="15" width="7" height="5" rx="1"/><rect x="14.5" y="4" width="7" height="5" rx="1"/><path d="M9.5 6.5 H14.5 M9.5 6.5 C13 6.5 11 17.5 14.5 17.5"/>',
  esporta: '<path d="M12 3 V15 M7 10 L12 15 L17 10"/><path d="M4 19 H20"/>',
  annulla: '<path d="M9 7 L4 12 L9 17"/><path d="M4 12 H14 C18 12 20 14 20 18"/>',
  ripeti: '<path d="M15 7 L20 12 L15 17"/><path d="M20 12 H10 C6 12 4 14 4 18"/>',
  piu: '<circle cx="11" cy="11" r="7"/><path d="M16 16 L21 21 M8 11 H14 M11 8 V14"/>',
  meno: '<circle cx="11" cy="11" r="7"/><path d="M16 16 L21 21 M8 11 H14"/>',
  adatta: '<path d="M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15"/>',
  chi: '<circle cx="12" cy="12" r="8"/><path d="M12 4 A8 8 0 0 1 12 20 Z" fill="currentColor"/>',
};
const icona = (n: string): string => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONE[n]}</svg>`;

export const monta: Monta = (radice) => {
  const store = creaStore(statoIniziale('cascata'));
  const root = h('div', { class: 'foglio' });
  radice.append(root);

  // --- Valutazione con memoria ----------------------------------------------------------
  let memo: { lib: G.Libreria; radice: string; seme: string; ris: G.Risultato } | null = null;
  const valuta = (lib: G.Libreria, rad: string, seme: string, spiega = true): G.Risultato => {
    try {
      return G.valuta(lib, rad, { seme, spiega });
    } catch (e) {
      return { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], valori: [], copie: [], problemi: [{ dove: rad, testo: `Non riesco a disegnarlo: ${(e as Error).message}` }] };
    }
  };
  const app: App = {
    store,
    ris() {
      const st = store.get();
      if (memo && memo.lib === st.libreria && memo.radice === st.radice && memo.seme === st.seme) return memo.ris;
      memo = { lib: st.libreria, radice: st.radice, seme: st.seme, ris: valuta(st.libreria, st.radice, st.seme) };
      return memo.ris;
    },
    prova(lib) {
      const st = store.get();
      return valuta(lib, st.radice, st.seme, false);
    },
    vista: faiVista(0, 0, 4, 800, 600),
    luce: null,
    vistaAMano: false,
    fantasma: null,
    trascinando: false,
    ridisegna: () => ridisegna(),
    ridisegnaFoglio: () => ridisegnaFoglio(),
    accendiRiga: (ind) => carta.accendi(ind),
  };

  // --- Pezzi ------------------------------------------------------------------------------
  const foglio = creaFoglio(app, () => {
    if (store.get().selezione) store.set({ selezione: null, copia: null });
  });
  const carta = creaCarta(app);
  const velo = creaVelo(app);
  const inchiostro = creaInchiostro();
  const sfondo = h('div', { class: 'foglio-sfondo' });
  const area = h('div', { class: 'foglio-area' }, sfondo, inchiostro.tela, foglio.svg);

  // Titolo e cosa in mano.
  const titoloDi = (): string => {
    const st = store.get();
    return st.titolo || st.libreria[st.radice]?.nome || 'Senza nome';
  };
  const titolo = h('h1', { class: 'foglio-titolo', title: 'Doppio clic per cambiare il nome' });
  titolo.addEventListener('dblclick', () => {
    const st = store.get();
    const nuovo = prompt('Nome del disegno', titoloDi());
    if (!nuovo || !nuovo.trim()) return;
    // Senza un titolo suo, il disegno si chiama come il suo oggetto: allora si rinomina l'oggetto.
    const radice = st.libreria[st.radice];
    if (!st.titolo && radice) store.modifica((l) => ({ ...l, [st.radice]: { ...radice, nome: nuovo.trim() } }));
    else store.set({ titolo: nuovo.trim() }, { storia: true });
  });
  const inMano = h('div', { class: 'foglio-in-mano' });
  const problemi = h('div', { class: 'foglio-problemi', role: 'status' });
  const testa = h('div', { class: 'foglio-testa' }, titolo, inMano);

  // Barra di bordo.
  const barra = h('nav', { class: 'foglio-barra', 'aria-label': 'Strumenti' });
  const pannelli = new Map<string, HTMLElement>();
  const bottoniBarra = new Map<string, HTMLButtonElement>();
  let aperto: string | null = null;
  const apriPannello = (nome: string | null) => {
    aperto = aperto === nome ? null : nome;
    for (const [k, p] of pannelli) p.hidden = k !== aperto;
    for (const [k, b] of bottoniBarra) b.classList.toggle('attivo', k === aperto || (k === 'mappa' && velo.aperto()));
    if (aperto === 'penna') riempiPenne();
    if (aperto === 'disegni') riempiDisegni();
    if (aperto === 'scena') riempiScena();
  };
  const tastoBarra = (nome: string, titoloT: string, fai: () => void, gruppo = '') => {
    const b = h('button', { type: 'button', class: `foglio-tasto ${gruppo}`, title: titoloT, 'aria-label': titoloT, 'data-tasto': nome });
    b.innerHTML = icona(nome);
    b.addEventListener('click', fai);
    bottoniBarra.set(nome, b);
    return b;
  };
  const zoomTesto = h('div', { class: 'foglio-zoom', title: 'Quanto è grande: 100% = 1 mm sul foglio è 1 mm sullo schermo (circa)' });
  barra.append(
    tastoBarra('disegni', 'Disegni: apri un disegno di Gio o uno fatto qui', () => apriPannello('disegni')),
    tastoBarra('penna', 'Penna e carta: l\'inchiostro vero', () => apriPannello('penna')),
    tastoBarra('scena', 'Scena: seme, variazione, che cosa si vede', () => apriPannello('scena')),
    tastoBarra('mappa', 'Mappa a nodi sopra il disegno (N)', () => {
      velo.apri(!velo.aperto());
      apriPannello(null);
      ridisegna();
    }),
    tastoBarra('esporta', 'Uscita: SVG e PNG', () => apriPannello('esporta')),
    h('span', { class: 'foglio-barra-spazio' }),
    tastoBarra('annulla', 'Annulla (Ctrl+Z)', () => store.annulla()),
    tastoBarra('ripeti', 'Ripeti (Ctrl+Maiusc+Z)', () => store.ripeti()),
    h('span', { class: 'foglio-barra-spazio' }),
    tastoBarra('piu', 'Più vicino (+, rotella)', () => zoom(1.35)),
    zoomTesto,
    tastoBarra('meno', 'Più lontano (−, rotella)', () => zoom(1 / 1.35)),
    tastoBarra('adatta', 'Tutto il disegno (0)', () => adatta()),
    h('span', { class: 'foglio-barra-spazio grande' }),
    tastoBarra('chi', 'Chi l\'ha voluto: accanto a ogni variabile, chi l\'ha chiesta', () => store.set({ mostraChi: !store.get().mostraChi })),
  );

  // Pannello disegni.
  const pDisegni = h('div', { class: 'foglio-pannello', 'data-pannello': 'disegni' });
  function riempiDisegni(): void {
    const st = store.get();
    const voci = catalogo().map((d) => {
      const r = valuta(d.libreria, d.radice, 'a', false);
      const q = riquadro(r.tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti));
      const mini = h('div', { class: 'foglio-mini' });
      if (q) {
        const k = 96 / Math.max(1, q.x1 - q.x0, q.y1 - q.y0);
        const path = r.strokes.map((s0) => simplePenPathD(s0, { ...DEFAULT_SIMPLE_PEN, widthMm: Math.max(0.5, 1.4 / k) })).join('');
        mini.innerHTML = `<svg viewBox="${q.x0 - 4} ${-q.y1 - 4} ${q.x1 - q.x0 + 8} ${q.y1 - q.y0 + 8}" width="104" height="104"><path d="${path}" fill="#111214"/></svg>`;
      }
      const corta = d.fonte.length > 30 ? 'fatto sul Foglio' : d.fonte;
      const b = h('button', { type: 'button', class: `foglio-voce${st.esempio === d.id ? ' scelta' : ''}`, 'data-disegno': d.id, title: d.fonte }, mini, h('strong', {}, d.nome), h('span', {}, corta));
      b.addEventListener('click', () => {
        store.apri(d.id);
        apriPannello(null);
        adatta();
      });
      return b;
    });
    const nuovo = h('button', { type: 'button', class: 'foglio-voce nuovo', 'data-disegno': '__nuovo__' }, h('div', { class: 'foglio-mini piu' }, '+'), h('strong', {}, 'Foglio nuovo'), h('span', {}, 'una linea, e poi attacchi'));
    nuovo.addEventListener('click', () => {
      const n = foglioNuovo({ ...PEZZI, ...pezziUtili() });
      store.nuovo(n.lib, n.radice, '');
      apriPannello(null);
      adatta();
    });
    pDisegni.replaceChildren(h('h2', {}, 'Disegni'), h('div', { class: 'foglio-voci' }, ...voci, nuovo));
  }
  const pezziUtili = (): G.Libreria => {
    const cascata = catalogo().find((d) => d.id === 'cascata')?.libreria ?? {};
    const corone = catalogo().find((d) => d.id === 'anemone')?.libreria ?? {};
    const scegli = (l: G.Libreria, ids: string[]) => Object.fromEntries(ids.filter((k) => l[k]).map((k) => [k, l[k]]));
    return { ...scegli(cascata, ['Stelo', 'Occhiello', 'Giro', 'Baffo', 'Coda']), ...scegli(corone, ['Viticcio', 'Ansa', 'Raggio']) };
  };

  // Pannello penna e carta.
  const pPenna = h('div', { class: 'foglio-pannello largo', 'data-pannello': 'penna' });
  const miniPenne = new Map<string, HTMLCanvasElement>();
  let codaMini: string[] = [];
  function riempiPenne(): void {
    const st = store.get();
    const interruttore = h('button', { type: 'button', class: `foglio-interruttore${st.inchiostro ? ' acceso' : ''}`, 'data-azione': 'inchiostro' }, h('span', { class: 'pallino' }), st.inchiostro ? 'inchiostro vero: acceso' : 'inchiostro vero: spento');
    interruttore.addEventListener('click', () => {
      store.set({ inchiostro: !store.get().inchiostro });
      riempiPenne();
    });
    const penne = PEN_STRATEGY_ORDER.map((id) => {
      let c = miniPenne.get(`${id}|${st.carta}`);
      if (!c) {
        c = document.createElement('canvas');
        c.width = 220;
        c.height = 60;
        miniPenne.set(`${id}|${st.carta}`, c);
        codaMini.push(`${id}|${st.carta}`);
      }
      const b = h('button', { type: 'button', class: `foglio-penna${st.penna === id ? ' scelta' : ''}`, 'data-penna': id, title: PEN_PRESETS[id]?.label ?? id }, c, h('span', {}, PEN_PRESETS[id]?.label ?? id));
      b.addEventListener('click', () => {
        store.set({ penna: id, inchiostro: true });
        riempiPenne();
      });
      return b;
    });
    const carte = h('div', { class: 'foglio-carte' }, ...CARTE.map((c) => {
      const b = h('button', { type: 'button', class: `foglio-chip${st.carta === c.v ? ' scelta' : ''}`, 'data-carta': c.v }, c.t);
      b.addEventListener('click', () => {
        store.set({ carta: c.v });
        riempiPenne();
      });
      return b;
    }));
    const toni = h('div', { class: 'foglio-carte' }, ...TONI.map((c) => {
      const b = h('button', { type: 'button', class: `foglio-tono${st.tono === c.v ? ' scelta' : ''}`, 'data-tono': c.v, title: c.t, style: `--tono:${PAPER_SHEET_TONES[c.v].hex}` }, h('span', {}), c.t);
      b.addEventListener('click', () => {
        store.set({ tono: c.v });
        riempiPenne();
      });
      return b;
    }));
    pPenna.replaceChildren(h('h2', {}, 'Penna e carta'), interruttore, h('h3', {}, 'Carta'), carte, toni, h('h3', {}, 'Penna'), h('div', { class: 'foglio-penne' }, ...penne));
    setTimeout(disegnaMiniPenne, 30);
  }
  // Un segno di prova per ogni penna, uno alla volta (alcune penne sono lente).
  const provaStroke = (): Stroke | null => {
    const lib: G.Libreria = { p: { tipo: 'linea', nome: 'p', forma: { punti: [{ x: 0, y: 0 }, { x: 12, y: 5 }, { x: 24, y: -3 }, { x: 36, y: 3 }] }, inizio: false, fine: false } };
    return G.valuta(lib, 'p', 'p').strokes[0] ?? null;
  };
  function disegnaMiniPenne(): void {
    const k = codaMini.shift();
    if (!k) return;
    const c = miniPenne.get(k);
    const [penna, kind] = k.split('|') as [PenStrategyId, PaperKind];
    const s0 = provaStroke();
    if (c && s0) {
      import('../../pen/renderer').then(({ evaluateStrokeGeometry }) => {
        try {
          const ev = evaluateStrokeGeometry({ ...s0, penId: penna }, undefined, { rasterPxPerMm: 8, paperConfig: { kind }, monochromeBlack: true });
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, c.width, c.height);
            const sc = 5.4;
            disegnaValutati(ctx, [ev], (x) => 12 + x * sc, (y) => 30 - y * sc, sc);
          }
        } catch {
          // Una penna che non riesce resta vuota.
        }
        setTimeout(disegnaMiniPenne, 0);
      });
    }
  }

  // Pannello scena.
  const pScena = h('div', { class: 'foglio-pannello', 'data-pannello': 'scena' });
  let libPrimaDellaVariazione: G.Libreria | null = null;
  /** Il cursore della variazione ricorda dove l'hai lasciato (finché non apri un altro disegno). */
  let variazioneOra = 1;
  let variazioneDi = '';
  let libAUno: G.Libreria | null = null;
  let ultimaVariata: G.Libreria | null = null;
  const scalaCaso = (x: unknown, k: number): unknown => {
    if (Array.isArray(x)) return x.map((y) => scalaCaso(y, k));
    if (x && typeof x === 'object') {
      const o: Record<string, unknown> = {};
      for (const [kk, v] of Object.entries(x)) o[kk] = kk === 'caso' && typeof v === 'number' ? Math.round(v * k * 100) / 100 : scalaCaso(v, k);
      return o;
    }
    return x;
  };
  function riempiScena(): void {
    const st = store.get();
    const seme = h('input', { class: 'foglio-campo', type: 'text', value: st.seme, 'aria-label': 'Seme', 'data-campo': 'seme' });
    seme.addEventListener('change', () => store.set({ seme: seme.value.trim() || 'a' }, { storia: true }));
    const altro = h('button', { type: 'button', class: 'foglio-btn', 'data-azione': 'altro-seme', title: 'Rimescola il caso: le regole restano' }, '⟳ altro seme');
    altro.addEventListener('click', () => {
      const i = PAROLE.indexOf(store.get().seme);
      store.set({ seme: i >= 0 && i < PAROLE.length - 1 ? PAROLE[i + 1] : `${PAROLE[Math.floor(Math.random() * PAROLE.length)]}${Math.floor(Math.random() * 90 + 10)}` }, { storia: true });
      riempiScena();
    });
    const chiDisegno = `${st.esempio}|${st.radice}`;
    if (chiDisegno !== variazioneDi) {
      variazioneDi = chiDisegno;
      variazioneOra = 1;
    }
    const variazione = h('input', { type: 'range', min: 0, max: 3, step: 0.05, value: variazioneOra, class: 'foglio-cursore', 'aria-label': 'Variazione tra le copie', 'data-campo': 'variazione' });
    const vTesto = h('span', { class: 'foglio-n' }, `×${String(variazioneOra).replace('.', ',')}`);
    // La base è il disegno "a ×1": se il cursore è già spostato, si torna indietro prima di riscalare.
    const base1 = (): G.Libreria => {
      const ora = store.get().libreria;
      if (ora === ultimaVariata && libAUno) return libAUno;
      return variazioneOra > 0 && variazioneOra !== 1 ? (scalaCaso(ora, 1 / variazioneOra) as G.Libreria) : ora;
    };
    variazione.addEventListener('pointerdown', () => {
      libPrimaDellaVariazione = base1();
    });
    variazione.addEventListener('input', () => {
      const base = libPrimaDellaVariazione ?? base1();
      libPrimaDellaVariazione = base;
      libAUno = base;
      const k = Number(variazione.value);
      variazioneOra = k;
      vTesto.textContent = `×${String(k).replace('.', ',')}`;
      store.modifica(() => {
        ultimaVariata = scalaCaso(base, k) as G.Libreria;
        return ultimaVariata;
      }, 'variazione');
    });
    variazione.addEventListener('change', () => {
      libPrimaDellaVariazione = null;
    });
    const spunta = (testo: string, chiave: 'mostraAperture' | 'mostraCostruzione' | 'mostraChi') => {
      const b = h('input', { type: 'checkbox', 'data-campo': chiave });
      b.checked = st[chiave];
      b.addEventListener('change', () => store.set({ [chiave]: b.checked } as Partial<Stato>));
      return h('label', { class: 'foglio-spunta' }, b, testo);
    };
    const quale = h('select', { class: 'campo-sel', 'aria-label': 'Che cosa si vede' }, ...Object.keys(st.libreria).map((id) => h('option', { value: id }, `${nomeCosa(st.libreria, id)}`)));
    quale.value = st.radice;
    quale.addEventListener('change', () => {
      store.set({ radice: quale.value, selezione: null, copia: null }, { storia: true });
      adatta();
    });
    pScena.replaceChildren(
      h('h2', {}, 'Scena'),
      h('div', { class: 'foglio-fila' }, h('label', { class: 'foglio-etichetta' }, 'seme ', seme), altro),
      h('div', { class: 'foglio-fila', title: 'Allarga o stringe tutti i "± a caso" del disegno: 0 = tutte le copie uguali' }, h('label', { class: 'foglio-etichetta' }, 'variazione tra le copie ', variazione), vTesto),
      h('div', { class: 'foglio-fila' }, h('label', { class: 'foglio-etichetta' }, 'guardo ', quale)),
      spunta(' aperture e giunti sul disegno', 'mostraAperture'),
      spunta(' linee di costruzione', 'mostraCostruzione'),
      spunta(' chi l\'ha voluto', 'mostraChi'),
    );
  }

  // Pannello uscita.
  const pEsporta = h('div', { class: 'foglio-pannello', 'data-pannello': 'esporta' });
  const scarica = (nome: string, blob: Blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const nomeFile = () => (titoloDi() || 'disegno').toLowerCase().replace(/[^a-z0-9àèéìòù]+/g, '-');
  function svgDelDisegno(): string {
    const ris = app.ris();
    const q = riquadro(ris.tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti)) ?? { x0: 0, y0: 0, x1: 10, y1: 10 };
    const M = 6;
    const w = q.x1 - q.x0 + 2 * M;
    const hh = q.y1 - q.y0 + 2 * M;
    const paths = ris.strokes.map((s0) => `<path d="${simplePenPathD(s0, DEFAULT_SIMPLE_PEN)}" fill="${s0.inkColor || '#111214'}"/>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(2)}mm" height="${hh.toFixed(2)}mm" viewBox="${(q.x0 - M).toFixed(2)} ${(-q.y1 - M).toFixed(2)} ${w.toFixed(2)} ${hh.toFixed(2)}">\n<title>${titoloDi()}</title>\n<rect x="${(q.x0 - M).toFixed(2)}" y="${(-q.y1 - M).toFixed(2)}" width="${w.toFixed(2)}" height="${hh.toFixed(2)}" fill="${PAPER_SHEET_TONES[store.get().tono].hex}"/>\n${paths}\n</svg>\n`;
  }
  function pngDelDisegno(): Promise<Blob | null> {
    const ris = app.ris();
    const st = store.get();
    const q = riquadro(ris.tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti)) ?? { x0: 0, y0: 0, x1: 10, y1: 10 };
    const M = 6;
    const k = 12; // pixel per mm (circa 300 dpi)
    const c = document.createElement('canvas');
    c.width = Math.round((q.x1 - q.x0 + 2 * M) * k);
    c.height = Math.round((q.y1 - q.y0 + 2 * M) * k);
    const ctx = c.getContext('2d');
    if (!ctx) return Promise.resolve(null);
    ctx.fillStyle = PAPER_SHEET_TONES[st.tono].hex;
    ctx.fillRect(0, 0, c.width, c.height);
    if (st.inchiostro && inchiostro.valutati().length > 0) disegnaValutati(ctx, inchiostro.valutati(), (x) => (x - q.x0 + M) * k, (y) => (q.y1 + M - y) * k, k);
    else {
      ctx.fillStyle = '#111214';
      for (const s0 of ris.strokes) {
        ctx.save();
        ctx.setTransform(k, 0, 0, k, (-q.x0 + M) * k, (q.y1 + M) * k);
        ctx.fill(new Path2D(simplePenPathD(s0, DEFAULT_SIMPLE_PEN)));
        ctx.restore();
      }
    }
    return new Promise((ok) => c.toBlob((b) => ok(b), 'image/png'));
  }
  const bSvg = h('button', { type: 'button', class: 'foglio-btn grande', 'data-azione': 'svg' }, 'SVG (vettore, in mm)');
  bSvg.addEventListener('click', () => scarica(`${nomeFile()}.svg`, new Blob([svgDelDisegno()], { type: 'image/svg+xml' })));
  const bPng = h('button', { type: 'button', class: 'foglio-btn grande', 'data-azione': 'png' }, 'PNG (con l\'inchiostro vero se è acceso)');
  bPng.addEventListener('click', () => void pngDelDisegno().then((b) => b && scarica(`${nomeFile()}.png`, b)));
  const bDati = h('button', { type: 'button', class: 'foglio-btn grande', 'data-azione': 'dati' }, 'Dati del disegno (JSON della grammatica)');
  bDati.addEventListener('click', () => scarica(`${nomeFile()}.json`, new Blob([JSON.stringify({ nome: titoloDi(), radice: store.get().radice, libreria: store.get().libreria }, null, 2)], { type: 'application/json' })));
  pEsporta.append(h('h2', {}, 'Uscita'), bSvg, bPng, bDati);

  for (const [k, p] of [['disegni', pDisegni], ['penna', pPenna], ['scena', pScena], ['esporta', pEsporta]] as const) {
    p.hidden = true;
    pannelli.set(k, p);
  }

  // La lente dell'inchiostro vero, in basso: sempre a un clic.
  const lente = h('button', { type: 'button', class: 'foglio-lente', 'data-azione': 'lente', title: 'Inchiostro vero: la penna del Tratto sullo stesso disegno (I)' });
  lente.addEventListener('click', () => store.set({ inchiostro: !store.get().inchiostro }));
  const lenteNome = h('button', { type: 'button', class: 'foglio-lente-penna', title: 'Cambia penna e carta' });
  lenteNome.addEventListener('click', () => apriPannello('penna'));
  const spia = h('span', { class: 'foglio-spia' });
  inchiostro.quando((mancano) => {
    spia.textContent = mancano > 0 ? `inchiostro… ${mancano}` : '';
  });

  root.append(area, testa, barra, ...pannelli.values(), carta.el, velo.el, h('div', { class: 'foglio-piede' }, lente, lenteNome, spia), problemi);

  // --- Vista ------------------------------------------------------------------------------
  const misura = () => area.getBoundingClientRect();
  function adatta(): void {
    const r = misura();
    const ris = app.ris();
    const q = riquadro(ris.tratti.filter((t) => !t.costruzione || store.get().mostraCostruzione).flatMap((t) => t.punti)) ?? { x0: -10, y0: -10, x1: 10, y1: 10 };
    app.vista = inquadra(q, r.width, r.height, { s: 100, d: 420, su: 100, giu: 80 });
    app.vistaAMano = false;
    ridisegna();
  }
  /** Dopo un cambio (non durante un trascinamento): se il disegno esce dal foglio e la vista non è stata mossa a mano, si ri-inquadra. */
  function seEsceInquadra(): void {
    if (app.vistaAMano || app.trascinando) return;
    const r = misura();
    const q = riquadro(app.ris().tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti));
    if (!q) return;
    const v = app.vista;
    const fuori = v.sx(q.x0) < 70 || v.sx(q.x1) > r.width - 20 || v.sy(q.y1) < 60 || v.sy(q.y0) > r.height - 60;
    if (fuori) adatta();
  }
  function zoom(k: number, px?: number, py?: number): void {
    const v = app.vista;
    const sx = px ?? v.larghezza / 2;
    const sy = py ?? v.altezza / 2;
    const mx = v.mx(sx);
    const my = v.my(sy);
    const scala = Math.max(0.3, Math.min(200, v.scala * k));
    app.vistaAMano = true;
    const nuova = faiVista(0, 0, scala, v.larghezza, v.altezza);
    // Il punto sotto il mouse resta fermo.
    const cx = mx - (sx - v.larghezza / 2) / scala;
    const cy = my + (sy - v.altezza / 2) / scala;
    app.vista = faiVista(cx, cy, scala, nuova.larghezza, nuova.altezza);
    ridisegna();
  }
  area.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const r = misura();
    zoom(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });

  // --- Ridisegnare -------------------------------------------------------------------------
  let inchiostroChiave = '';
  function ridisegnaFoglio(): void {
    const r = misura();
    const v = app.vista;
    if (Math.abs(v.larghezza - r.width) > 0.5 || Math.abs(v.altezza - r.height) > 0.5) app.vista = faiVista(v.cx, v.cy, v.scala, r.width, r.height);
    foglio.disegna();
  }
  function ridisegna(): void {
    const st = store.get();
    ridisegnaFoglio();
    const ris = app.ris();
    root.classList.toggle('con-inchiostro', st.inchiostro && !app.trascinando);
    root.classList.toggle('mostra-chi', st.mostraChi);
    sfondo.style.background = PAPER_SHEET_TONES[st.tono].hex;
    // Inchiostro vero: si ricalcola quando cambia il disegno o la penna, si ridisegna a ogni vista.
    if (st.inchiostro && !app.trascinando) {
      const chiave = `${st.penna}|${st.carta}|${st.tono}`;
      if (memoInchiostro !== ris || chiave !== inchiostroChiave) {
        memoInchiostro = ris;
        inchiostroChiave = chiave;
        inchiostro.aggiorna(ris.strokes, st.penna, st.carta, st.tono, app.vista);
      } else inchiostro.ridisegna(app.vista);
      inchiostro.tela.hidden = false;
    } else {
      inchiostro.tela.hidden = true;
      if (!st.inchiostro) {
        memoInchiostro = null;
      }
    }
    titolo.textContent = titoloDi();
    // La cosa in mano: il suo segno, il suo tipo, il suo nome.
    const sel = st.selezione;
    if (sel) {
      const cosa: Cosa = sel.tipo === 'cosa' ? (st.libreria[sel.id]?.tipo === 'oggetto' ? 'oggetto' : 'linea') : sel.tipo;
      const nome = sel.tipo === 'regola' ? `regola «${sel.nome}» di ${nomeCosa(st.libreria, sel.id)}` : sel.tipo === 'gruppo' ? `aperture «${sel.etichetta}» di ${nomeCosa(st.libreria, sel.id)}` : nomeCosa(st.libreria, sel.id);
      inMano.replaceChildren(h('span', { class: 'foglio-in-mano-chip', style: `--cosa:${coloreDi(cosa)}` }, segnoCosa(cosa), h('span', {}, 'in mano: '), h('strong', {}, nome)));
    } else inMano.replaceChildren();
    // Barra.
    bottoniBarra.get('annulla')!.disabled = !store.puoAnnullare();
    bottoniBarra.get('ripeti')!.disabled = !store.puoRipetere();
    bottoniBarra.get('mappa')!.classList.toggle('attivo', velo.aperto());
    bottoniBarra.get('chi')!.classList.toggle('attivo', st.mostraChi);
    zoomTesto.textContent = `${Math.round((app.vista.scala / 3.78) * 100)}%`;
    lente.classList.toggle('acceso', st.inchiostro);
    lente.replaceChildren(h('span', { class: 'pallino' }), st.inchiostro ? 'inchiostro vero' : 'vettore');
    lenteNome.textContent = `${PEN_PRESETS[st.penna]?.label ?? st.penna} · carta ${CARTE.find((c) => c.v === st.carta)?.t ?? st.carta}`;
    problemi.replaceChildren(...(ris.problemi.length === 0 ? [] : [h('strong', {}, ris.problemi.length === 1 ? 'Una cosa non si è potuta fare:' : `${ris.problemi.length} cose non si sono potute fare:`), h('ul', {}, ...ris.problemi.slice(0, 5).map((p) => h('li', {}, `${p.dove}: ${p.testo}`)))]));
    carta.aggiorna();
    carta.posiziona(foglio.riquadroScelto(), misura(), foglio.riquadroTutto());
    velo.aggiorna();
    if (aperto === 'scena' && !pScena.contains(document.activeElement)) riempiScena();
  }
  let memoInchiostro: G.Risultato | null = null;

  // --- Ascolto ------------------------------------------------------------------------------
  let primo = true;
  let libPrima: G.Libreria | null = null;
  let radicePrima = '';
  const togli = store.ascolta(() => {
    const st = store.get();
    const cambiato = st.libreria !== libPrima || st.radice !== radicePrima;
    libPrima = st.libreria;
    radicePrima = st.radice;
    if (cambiato && !primo && !app.trascinando) seEsceInquadra();
    ridisegna();
  });
  const tasti = (ev: KeyboardEvent) => {
    const a = document.activeElement;
    const scrivendo = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && (a as HTMLInputElement).type !== 'checkbox' && (a as HTMLInputElement).type !== 'range';
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (scrivendo) return;
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      store.ripeti();
      return;
    }
    if (scrivendo) return;
    if (ev.key === 'Escape') {
      if (aperto) apriPannello(null);
      else if (velo.aperto()) {
        velo.apri(false);
        ridisegna();
      } else store.set({ selezione: null, copia: null });
    } else if (ev.key === 'n' || ev.key === 'N') {
      velo.apri(!velo.aperto());
      ridisegna();
    } else if (ev.key === 'i' || ev.key === 'I') store.set({ inchiostro: !store.get().inchiostro });
    else if (ev.key === '+' || ev.key === '=') zoom(1.35);
    else if (ev.key === '-') zoom(1 / 1.35);
    else if (ev.key === '0') adatta();
  };
  window.addEventListener('keydown', tasti);
  const ridimensiona = () => ridisegna();
  window.addEventListener('resize', ridimensiona);
  requestAnimationFrame(() => {
    if (primo) {
      primo = false;
      adatta();
    }
  });

  // Per le prove automatiche.
  (window as unknown as { __FOGLIO__: unknown }).__FOGLIO__ = { store, app, adatta, zoom, piatto };

  return () => {
    togli();
    window.removeEventListener('keydown', tasti);
    window.removeEventListener('resize', ridimensiona);
    delete (window as unknown as { __FOGLIO__?: unknown }).__FOGLIO__;
    root.remove();
  };
};
