/**
 * hand · nodi a gesti. Una versione dell'interfaccia a nodi (17/12/2026).
 *
 * Idea: chi non sa nulla capisce dal gesto, non dal testo.
 *  - ogni nodo mostra il disegno della cosa, non il suo nome;
 *  - una porta mostra le sue aperture come puntini: tanti puntini, tante aperture;
 *  - un filo è una regola: più è spesso, più spesso esce quella scelta;
 *    il segno a metà filo è il giunto (◆ spigolo, ● liscio, ◎ liscio in curvatura)
 *    e il buco nel filo è lo stacco;
 *  - si trascina una cosa dallo scaffale su una porta per attaccarla;
 *  - un numero si tira: a destra e sinistra cambia il valore, su e giù il caso;
 *  - passando sopra un nodo si accendono le sue copie nel foglio, e viceversa.
 * Tutti i controlli restano: la scheda completa si apre con ≡.
 */

import '../prove/prove.css';
import './nodi.css';
import { grammatica as G } from '../core';
import { DISEGNI } from '../composition/disegni';
import { h, s } from '../prove/kit';

/** Trascinare: i movimenti si ascoltano sulla finestra, così il ridisegno non interrompe il gesto. */
function trascina(el: Element, inizia: (ev: PointerEvent) => boolean | void, muovi: (ev: PointerEvent) => void, fine?: (ev: PointerEvent) => void): void {
  el.addEventListener('pointerdown', (e) => {
    const ev = e as PointerEvent;
    if (ev.button !== 0) return;
    if (inizia(ev) === false) return;
    const su = (x: PointerEvent) => muovi(x);
    const giu = (x: PointerEvent) => {
      window.removeEventListener('pointermove', su);
      window.removeEventListener('pointerup', giu);
      fine?.(x);
    };
    window.addEventListener('pointermove', su);
    window.addEventListener('pointerup', giu);
  });
}
import { candidati, mappa as leggiMappa, type Mappa } from '../prove/modello';
import { creaScheda } from '../prove/scheda';
import { creaStore, type Stato } from '../prove/stato';

type Lib = G.Libreria;
type Ogg = G.Oggetto;

const VUOTO = 'Mio disegno';
const LARGO = 132;
const ALTO = 104;

// ---------------------------------------------------------------------------
// Numeri: un Valore si legge come {fisso, caso}
// ---------------------------------------------------------------------------

function fissoDi(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') {
    const o = v as G.ValoreNum;
    if (typeof o.fisso === 'number') return o.fisso;
    if (o.turno?.length) return o.turno[0];
    if (o.passi) return o.passi.da;
  }
  return null;
}
const casoDi = (v: unknown): number => (v && typeof v === 'object' ? ((v as G.ValoreNum).caso ?? 0) : 0);
function conFisso(v: unknown, f: number): G.Num {
  if (v && typeof v === 'object') {
    const o = { ...(v as G.ValoreNum) };
    if (o.turno) {
      const d = f - o.turno[0];
      o.turno = o.turno.map((x) => +(x + d).toFixed(3));
    } else if (o.passi) o.passi = { ...o.passi, da: f };
    else o.fisso = f;
    return o;
  }
  return f;
}
function conCaso(v: unknown, c: number): G.Num {
  const base: G.ValoreNum = v && typeof v === 'object' ? { ...(v as G.ValoreNum) } : { fisso: typeof v === 'number' ? v : 0 };
  if (c <= 0) {
    delete base.caso;
    if (Object.keys(base).length === 1 && typeof base.fisso === 'number') return base.fisso;
    return base;
  }
  base.caso = c;
  return base;
}
const clona = <T>(x: T): T => structuredClone(x);
const tondo = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.abs(n) >= 10 ? +n.toFixed(1) : +n.toFixed(2));
const scrivi = (n: number) => String(tondo(n)).replace('.', ',');

/** Il segno disegnato accanto a un numero, dall'ultima parola del suo indirizzo. */
function icona(indirizzo: string): string {
  const u = indirizzo.split('/').pop() ?? '';
  const mappa: Record<string, string> = {
    di: '⟷', gradi: '↻', mm: '∿', onda: '〰', quante: '⁘', distanza: '┄', volte: '⟳', angolo: '∠',
    grandezza: '⤢', direzione: '➚', irregolarita: '≈', tremolio: '∿', morbidezza: '◠', scala: '▮',
  };
  return mappa[u] ?? u.slice(0, 3);
}

// ---------------------------------------------------------------------------
// Libreria: chi possiede le regole, dove scrivere
// ---------------------------------------------------------------------------

function tutteLeCose(): Lib {
  const lib: Lib = {};
  for (const d of DISEGNI) Object.assign(lib, d.libreria);
  return lib;
}

function libreriaVuota(): Lib {
  return { ...tutteLeCose(), [VUOTO]: { tipo: 'oggetto', nome: VUOTO, parti: [], regole: [] } };
}

/** La sorgente di una regola nuova nell'oggetto `o`: la parte che è `nodo`, o la regola che lo attacca. */
function sorgente(o: Ogg, nodo: string): { parte: string; regola?: G.Regola } | null {
  const p = o.parti.find((x) => x.oggetto === nodo);
  if (p) return { parte: p.id };
  const r = o.regole.find((x) => candidati(x.cosa).includes(nodo));
  if (r) return { parte: r.nome, regola: r };
  return null;
}

/** L'oggetto che ha le regole che toccano `nodo` (la radice, o un oggetto dentro). */
function proprietario(lib: Lib, radice: string, nodo: string): string | null {
  const visti = new Set<string>();
  const coda = [radice];
  while (coda.length) {
    const id = coda.shift() as string;
    if (visti.has(id)) continue;
    visti.add(id);
    const d = lib[id];
    if (!d || d.tipo !== 'oggetto') continue;
    if (sorgente(d, nodo)) return id;
    for (const p of d.parti) coda.push(p.oggetto);
    for (const r of d.regole) for (const c of candidati(r.cosa)) if (c) coda.push(c);
  }
  return null;
}

function attacca(lib: Lib, radice: string, da: string, porta: string, cosa: string): Lib {
  const padre = proprietario(lib, radice, da);
  if (!padre) return lib;
  const nuova = clona(lib);
  const o = nuova[padre] as Ogg;
  const src = sorgente(o, da);
  if (!src) return lib;
  // Una cosa lasciata sulla propria porta "fine" fa una catena: la regola si ripete.
  if (src.regola && cosa === da && (src.regola.dove.etichetta ?? '') === porta) {
    const r = o.regole.find((x) => x.nome === src.regola?.nome) as G.Regola;
    r.volte = (fissoDi(r.volte) ?? 1) + 1;
    return nuova;
  }
  // La stessa cosa di nuovo sulla sua porta, dove già si attacca a sé: la catena si allunga.
  const catena = o.regole.find((r) => cosa === da && r.dove.parte === src.parte && (r.dove.etichetta ?? '') === porta && candidati(r.cosa).includes(cosa));
  if (catena) {
    catena.volte = (fissoDi(catena.volte) ?? 1) + 1;
    return nuova;
  }
  // Sulla stessa porta c'è già un filo: la cosa nuova entra nella scelta, a caso.
  const gia = o.regole.find((r) => r.dove.parte === src.parte && (r.dove.etichetta ?? '') === porta && r.dove.quali === undefined);
  if (gia) {
    const c = gia.cosa;
    const lista: Array<[string | null, number]> =
      c !== null && typeof c === 'object' ? ('caso' in c ? [...c.caso] : 'turno' in c ? c.turno.map((t) => [t, 1]) : c.ordine.map(([, t]) => [t, 1])) : [[c, 1]];
    if (!lista.some(([t]) => t === cosa)) lista.push([cosa, 1]);
    gia.cosa = { caso: lista };
    return nuova;
  }
  let nome = porta;
  for (let k = 2; o.regole.some((r) => r.nome === nome) || o.parti.some((p) => p.id === nome); k++) nome = `${porta} ${k}`;
  o.regole.push({ nome, dove: { parte: src.parte, etichetta: porta }, cosa });
  return nuova;
}

function aggiungiParte(lib: Lib, radice: string, cosa: string): Lib {
  const nuova = clona(lib);
  const o = nuova[radice];
  if (!o || o.tipo !== 'oggetto') return lib;
  let n = o.parti.length + 1;
  while (o.parti.some((p) => p.id === `parte ${n}`)) n++;
  o.parti.push({ id: `parte ${n}`, oggetto: cosa, x: o.parti.length * 25, y: 0 });
  return nuova;
}

/** Togliere una cosa dal disegno: le parti che la usano, le regole che la attaccano, e quelle che partono da lei. */
function togli(lib: Lib, radice: string, cosa: string): Lib {
  const nuova = clona(lib);
  for (const id of Object.keys(nuova)) {
    const o = nuova[id];
    if (o.tipo !== 'oggetto') continue;
    const via = new Set<string>();
    o.parti = o.parti.filter((p) => (p.oggetto === cosa ? (via.add(p.id), false) : true));
    for (const r of o.regole) {
      const c = r.cosa;
      if (c === cosa) via.add(r.nome);
      else if (c !== null && typeof c === 'object' && 'caso' in c) {
        const resto = c.caso.filter(([x]) => x !== cosa);
        if (resto.length === 0) via.add(r.nome);
        else r.cosa = resto.length === 1 ? resto[0][0] : { caso: resto };
      } else if (c !== null && typeof c === 'object' && 'turno' in c) {
        const resto = c.turno.filter((x) => x !== cosa);
        if (resto.length === 0) via.add(r.nome);
        else r.cosa = resto.length === 1 ? resto[0] : { turno: resto };
      }
    }
    // Una regola che parte da ciò che è stato tolto se ne va con lui.
    let cambiato = true;
    while (cambiato) {
      cambiato = false;
      for (const r of o.regole) if (!via.has(r.nome) && r.dove.parte && via.has(r.dove.parte)) { via.add(r.nome); cambiato = true; }
    }
    o.regole = o.regole.filter((r) => !via.has(r.nome));
  }
  void radice;
  return nuova;
}

/** Le porte di un nodo di linea, con dove si legge e si scrive il loro "quante". */
function quanteIndirizzo(lib: Lib, radice: string, nodo: string, porta: string): { leggi: () => unknown; scrivi: (l: Lib, v: G.Num) => void } {
  const padre = proprietario(lib, radice, nodo);
  const parte = padre ? (lib[padre] as Ogg).parti.find((p) => p.oggetto === nodo) : undefined;
  const chiave = `aperture/${porta}/quante`;
  if (padre && parte && parte.ritocchi?.[chiave] !== undefined) {
    return {
      leggi: () => parte.ritocchi?.[chiave],
      scrivi: (l, v) => {
        const p = (l[padre] as Ogg).parti.find((x) => x.id === parte.id) as G.Parte;
        p.ritocchi = { ...(p.ritocchi ?? {}), [chiave]: v };
      },
    };
  }
  const def = lib[nodo];
  const gruppo = (l: Lib) => {
    const d = l[nodo] as G.Linea;
    if (porta === 'inizio' || porta === 'fine') return null;
    return d.aperture?.find((g) => g.etichetta === porta) ?? null;
  };
  return {
    leggi: () => (def.tipo === 'linea' ? (gruppo(lib)?.quante ?? 1) : 1),
    scrivi: (l, v) => {
      const g = gruppo(l);
      if (g) g.quante = v;
    },
  };
}

function regolaDi(lib: Lib, oggetto: string, nome: string): G.Regola | undefined {
  const o = lib[oggetto];
  return o?.tipo === 'oggetto' ? o.regole.find((r) => r.nome === nome) : undefined;
}

// ---------------------------------------------------------------------------
// Disegno di una cosa: polilinee in mm, y in su
// ---------------------------------------------------------------------------

interface Vista {
  tratti: G.Tratto[];
  box: { x0: number; y0: number; x1: number; y1: number };
}

function vista(ris: G.Risultato): Vista {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of ris.tratti)
    for (const p of t.punti) {
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
  if (!isFinite(x0)) { x0 = -5; y0 = -5; x1 = 5; y1 = 5; }
  return { tratti: ris.tratti, box: { x0, y0, x1, y1 } };
}

function d(punti: G.Punto[], sx: (x: number) => number, sy: (y: number) => number): string {
  if (punti.length === 1) return `M${sx(punti[0].x)},${sy(punti[0].y)}h0.01`;
  return punti.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join('');
}

function miniatura(lib: Lib, id: string, seme: string, w: number, hh: number): SVGGElement {
  const g = s('g', { class: 'mini' });
  let ris: G.Risultato;
  try {
    ris = G.valuta(lib, id, { seme });
  } catch {
    return g;
  }
  const v = vista(ris);
  // Una cosa piccolissima (il puntino) mostra le sue aperture: un raggio per apertura.
  const piccola = Math.max(v.box.x1 - v.box.x0, v.box.y1 - v.box.y0) < 3;
  if (piccola) {
    v.box = { x0: v.box.x0 - 4, y0: v.box.y0 - 4, x1: v.box.x1 + 4, y1: v.box.y1 + 4 };
  }
  const bw = Math.max(v.box.x1 - v.box.x0, 1), bh = Math.max(v.box.y1 - v.box.y0, 1);
  const k = Math.min((w - 12) / bw, (hh - 12) / bh);
  const ox = (w - bw * k) / 2, oy = (hh - bh * k) / 2;
  const sx = (x: number) => ox + (x - v.box.x0) * k;
  const sy = (y: number) => hh - oy - (y - v.box.y0) * k;
  for (const t of v.tratti) g.append(s('path', { d: d(t.punti, sx, sy), class: t.costruzione ? 'costr' : 'ink' }));
  // Le aperture libere della cosa: piccoli segni nella direzione in cui guardano.
  const r = piccola ? 3 : 1.4;
  for (const a of lib[id]?.tipo === 'linea' ? ris.aperture : []) {
    if (a.usate >= a.capienza) continue;
    const x = sx(a.pos.x), y = sy(a.pos.y);
    const ex = piccola ? x + Math.cos(a.dir) * 26 : x + Math.cos(a.dir) * 6, ey = piccola ? y - Math.sin(a.dir) * 26 : y - Math.sin(a.dir) * 6;
    const x0 = piccola ? x + Math.cos(a.dir) * 12 : x, y0 = piccola ? y - Math.sin(a.dir) * 12 : y;
    g.append(s('line', { x1: x0, y1: y0, x2: ex, y2: ey, class: 'ap-mini' }));
    if (!piccola) g.append(s('circle', { cx: x, cy: y, r, class: 'ap-mini-p' }));
  }
  return g;
}

// ---------------------------------------------------------------------------
// La pagina
// ---------------------------------------------------------------------------

function avvia(app: HTMLElement): void {
  const store = creaStore();
  const posizioni = new Map<string, { x: number; y: number }>();
  let caldo: string | null = null; // nodo sotto il mouse
  let portaCalda: { nodo: string; porta: string } | null = null;
  let filoScelto: { oggetto: string; regola: string } | null = null;
  let schedaAperta = false;
  let cam = { x: 20, y: 20, k: 1 };
  let ris: G.Risultato = G.valuta(store.get().libreria, store.get().radice, { seme: store.get().seme });
  let ultimaMappa: Mappa = { nodi: [], fili: [] };

  // --- Testa: solo segni ---------------------------------------------------
  const esempi = h('div', { class: 'esempi' });
  const bVuoto = h('button', { class: 'esempio vuoto', title: 'Foglio bianco', 'data-testid': 'foglio-vuoto' }, '＋');
  bVuoto.addEventListener('click', () => {
    posizioni.clear();
    cam = { x: 20, y: 20, k: 1 };
    store.set({ libreria: libreriaVuota(), radice: VUOTO, esempio: 'vuoto', selezione: { tipo: 'cosa', id: VUOTO }, copia: null }, { storia: true });
  });
  esempi.append(bVuoto);
  for (const e of DISEGNI) {
    const b = h('button', { class: 'esempio', title: e.nome, 'data-esempio': e.id });
    const sv = s('svg', { width: 54, height: 44, viewBox: '0 0 54 44' });
    sv.append(miniatura(e.libreria, e.radice, 'a', 54, 44));
    b.append(sv);
    b.addEventListener('click', () => {
      posizioni.clear();
      daInquadrare = true;
      cam = { x: 20, y: 20, k: 1 };
      store.apri(e.id);
    });
    esempi.append(b);
  }
  const bDado = h('button', { class: 'tondo', title: 'Rimescola il caso (stesse regole)', 'data-testid': 'dado' }, '⚄');
  bDado.addEventListener('click', () => store.set({ seme: Math.random().toString(36).slice(2, 7) }));
  const bAnnulla = h('button', { class: 'tondo', title: 'Annulla' }, '↶');
  bAnnulla.addEventListener('click', () => store.annulla());
  const bRipeti = h('button', { class: 'tondo', title: 'Ripeti' }, '↷');
  bRipeti.addEventListener('click', () => store.ripeti());
  const bScheda = h('button', { class: 'tondo', title: 'Tutti i controlli della cosa scelta', 'data-testid': 'apri-scheda' }, '≡');
  bScheda.addEventListener('click', () => {
    schedaAperta = !schedaAperta;
    disegnaTutto();
  });
  const testa = h('header', { class: 'barra' }, esempi, h('div', { class: 'azioni' }, bAnnulla, bRipeti, bDado, bScheda));

  // --- Tela dei nodi ---------------------------------------------------------
  const tela = s('svg', { class: 'tela', 'data-testid': 'tela-nodi' });
  const mondo = s('g');
  const strFili = s('g');
  const strNodi = s('g');
  const strVolo = s('g', { class: 'volo' });
  mondo.append(strFili, strNodi, strVolo);
  tela.append(mondo);
  const scaffale = h('div', { class: 'scaffale', 'data-testid': 'scaffale' });
  const gettoni = h('div', { class: 'gettoni', 'data-testid': 'gettoni' });
  const colNodi = h('section', { class: 'col-nodi' }, tela, gettoni, scaffale);

  // --- Foglio -------------------------------------------------------------
  const foglio = s('svg', { class: 'foglio', 'data-testid': 'foglio' });
  const problemi = h('div', { class: 'problemi' });
  const cassetto = h('aside', { class: 'cassetto' });
  const colFoglio = h('section', { class: 'col-foglio' }, foglio, problemi, cassetto);
  app.append(testa, h('main', { class: 'corpo' }, colNodi, colFoglio));

  const pannello = creaScheda(store, {
    pennaMm: () => store.get().penna.widthMm,
    curva: (punti) => {
      if (punti.length < 2) return punti;
      const nuda: G.Linea = { tipo: 'linea', nome: 'forma', forma: { punti }, inizio: false, fine: false };
      return G.valuta({ forma: nuda }, 'forma', 'forma').tratti[0]?.punti ?? punti;
    },
  });
  cassetto.append(pannello.el);

  const camera = () => mondo.setAttribute('transform', `translate(${cam.x},${cam.y}) scale(${cam.k})`);
  const nelMondo = (ev: { clientX: number; clientY: number }) => {
    const r = tela.getBoundingClientRect();
    return { x: (ev.clientX - r.left - cam.x) / cam.k, y: (ev.clientY - r.top - cam.y) / cam.k };
  };

  // Pan sulla tela vuota, zoom con la rotella fuori dai controlli.
  let panDa: { x: number; y: number; cx: number; cy: number } | null = null;
  tela.addEventListener('pointerdown', (ev) => {
    if (ev.target !== tela) return;
    panDa = { x: ev.clientX, y: ev.clientY, cx: cam.x, cy: cam.y };
    tela.setPointerCapture(ev.pointerId);
    filoScelto = null;
  });
  tela.addEventListener('pointermove', (ev) => {
    if (!panDa) return;
    cam = { ...cam, x: panDa.cx + ev.clientX - panDa.x, y: panDa.cy + ev.clientY - panDa.y };
    camera();
  });
  tela.addEventListener('pointerup', () => {
    if (panDa) disegnaTutto();
    panDa = null;
  });
  tela.addEventListener('wheel', (ev) => {
    if ((ev.target as Element).closest('[data-rotella]')) return;
    ev.preventDefault();
    const r = tela.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const k = Math.min(2.5, Math.max(0.35, cam.k * Math.exp(-ev.deltaY * 0.0015)));
    cam = { x: mx - ((mx - cam.x) * k) / cam.k, y: my - ((my - cam.y) * k) / cam.k, k };
    camera();
  }, { passive: false });

  /** Rotella su un controllo: un passo per scatto. */
  const rotella = (el: Element, fn: (passo: number) => void) => {
    el.setAttribute('data-rotella', '1');
    el.addEventListener('wheel', (e) => {
      const ev = e as WheelEvent;
      ev.preventDefault();
      ev.stopPropagation();
      fn(ev.deltaY < 0 ? 1 : -1);
    }, { passive: false });
  };

  const pos = (id: string, colonna: number, riga: number) => {
    if (!posizioni.has(id)) posizioni.set(id, { x: 20 + colonna * (LARGO + 110), y: 20 + riga * (ALTO + 46) });
    return posizioni.get(id) as { x: number; y: number };
  };

  // --- Porte: dove stanno ------------------------------------------------------
  const portaXY = (nodo: string, porta: string): { x: number; y: number } => {
    const n = ultimaMappa.nodi.find((x) => x.id === nodo);
    const p = posizioni.get(nodo) ?? { x: 0, y: 0 };
    const i = n ? Math.max(0, n.porte.findIndex((q) => q.etichetta === porta)) : 0;
    const tot = n ? Math.max(1, n.porte.length) : 1;
    return { x: p.x + LARGO, y: p.y + (ALTO * (i + 1)) / (tot + 1) };
  };
  const ingressoXY = (nodo: string) => {
    const p = posizioni.get(nodo) ?? { x: 0, y: 0 };
    return { x: p.x, y: p.y + ALTO / 2 };
  };

  // --- Volo: una cosa trascinata dallo scaffale o da una porta ---------------
  type Volo = { cosa?: string; daPorta?: { nodo: string; porta: string }; x: number; y: number };
  let volo: Volo | null = null;
  const bersaglioSotto = (ev: { clientX: number; clientY: number }): { nodo?: string; porta?: string } => {
    const el = document.elementFromPoint(ev.clientX, ev.clientY) as Element | null;
    const pEl = el?.closest('[data-porta]');
    if (pEl) return { nodo: pEl.getAttribute('data-nodo') ?? undefined, porta: pEl.getAttribute('data-porta') ?? undefined };
    const nEl = el?.closest('[data-nodo]');
    if (nEl) return { nodo: nEl.getAttribute('data-nodo') ?? undefined };
    return {};
  };
  const disegnaVolo = () => {
    strVolo.replaceChildren();
    if (!volo) return;
    if (volo.daPorta) {
      const a = portaXY(volo.daPorta.nodo, volo.daPorta.porta);
      strVolo.append(s('path', { d: curvaFilo(a, volo), class: 'filo volante' }));
    }
    if (volo.cosa) {
      const g = s('g', { transform: `translate(${volo.x - 30},${volo.y - 24})`, class: 'fantasma' });
      g.append(s('rect', { width: 60, height: 48, rx: 8 }));
      const m = miniatura(store.get().libreria, volo.cosa, store.get().seme, 60, 48);
      g.append(m);
      strVolo.append(g);
    }
  };
  const atterra = (ev: PointerEvent) => {
    if (!volo) return;
    daInquadrare = true;
    const st = store.get();
    const b = bersaglioSotto(ev);
    if (volo.cosa && b.nodo && b.porta) {
      const cosa = volo.cosa;
      store.modifica((l) => attacca(l, st.radice, b.nodo as string, b.porta as string, cosa));
      if (!posizioni.has(cosa)) {
        const a = portaXY(b.nodo, b.porta);
        posizioni.set(cosa, { x: a.x + 90, y: a.y - ALTO / 2 });
      }
    } else if (volo.cosa && b.nodo === st.radice && !b.porta && st.libreria[st.radice]?.tipo === 'oggetto') {
      // Lasciata sull'oggetto stesso: diventa una sua parte.
      const cosa = volo.cosa;
      store.modifica((l) => aggiungiParte(l, st.radice, cosa));
    } else if (volo.daPorta && b.nodo && !b.porta) {
      const da = volo.daPorta;
      const nodo = b.nodo;
      store.modifica((l) => attacca(l, st.radice, da.nodo, da.porta, nodo));
    } else if (volo.cosa && !b.nodo && (ev.target as Element)?.closest?.('.tela') !== null && st.libreria[st.radice]?.tipo === 'oggetto') {
      const sopra = document.elementFromPoint(ev.clientX, ev.clientY);
      if (sopra === tela) {
        const cosa = volo.cosa;
        const w = nelMondo(ev);
        posizioni.set(cosa, { x: w.x - LARGO / 2, y: w.y - ALTO / 2 });
        store.modifica((l) => aggiungiParte(l, st.radice, cosa));
      }
    }
    volo = null;
    disegnaVolo();
    document.body.classList.remove('in-volo');
  };
  window.addEventListener('pointermove', (ev) => {
    if (!volo) return;
    const w = nelMondo(ev);
    volo.x = w.x;
    volo.y = w.y;
    disegnaVolo();
    document.querySelectorAll('.bersaglio').forEach((e) => e.classList.remove('bersaglio'));
    const b = bersaglioSotto(ev);
    if (b.porta) document.querySelector(`[data-porta="${CSS.escape(b.porta)}"][data-nodo="${CSS.escape(b.nodo ?? '')}"]`)?.classList.add('bersaglio');
    else if (b.nodo && (volo.daPorta || b.nodo === store.get().radice)) document.querySelector(`.nodo[data-nodo="${CSS.escape(b.nodo)}"]`)?.classList.add('bersaglio');
  });
  window.addEventListener('pointerup', (ev) => atterra(ev));

  function curvaFilo(a: { x: number; y: number }, b: { x: number; y: number }): string {
    const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
    return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
  }

  // --- Disegno dei nodi e dei fili -------------------------------------------
  function disegnaNodi(st: Stato): void {
    const m = leggiMappa(st.libreria, st.radice);
    ultimaMappa = m;
    const perColonna = new Map<number, number>();
    for (const n of m.nodi) {
      const r = perColonna.get(n.colonna) ?? 0;
      perColonna.set(n.colonna, r + 1);
      pos(n.id, n.colonna, r);
    }
    strNodi.replaceChildren();
    strFili.replaceChildren();

    // L'oggetto e le sue parti: una linea sottile, "è fatto di".
    const def = st.libreria[st.radice];
    for (const n of m.nodi) {
      const d0 = st.libreria[n.id];
      if (!d0 || d0.tipo !== 'oggetto') continue;
      for (const pa of d0.parti) {
        if (!posizioni.has(pa.oggetto)) continue;
        const a = posizioni.get(n.id) as { x: number; y: number };
        strFili.append(s('path', { d: curvaFilo({ x: a.x + LARGO, y: a.y + ALTO - 12 }, ingressoXY(pa.oggetto)), class: 'parte-di' }));
      }
    }
    void def;
    // Fili
    for (const f of m.fili) {
      const r = regolaDi(st.libreria, f.oggetto, f.regola);
      if (!r) continue;
      const scelto = filoScelto?.oggetto === f.oggetto && filoScelto.regola === f.regola;
      for (const da of f.da) {
        const a = portaXY(da.nodo, da.porta);
        const somma = f.a.reduce((t, x) => t + (x.peso ?? 0), 0) || 1;
        for (const arr of f.a) {
          const g = s('g', { class: `filo-g${scelto ? ' scelto' : ''}`, 'data-regola': f.regola });
          const peso = arr.peso === null ? 1 : arr.peso / somma;
          const spess = 1.2 + 7 * peso;
          const b = arr.nodo ? ingressoXY(arr.nodo) : { x: a.x + 70, y: a.y + 30 };
          const catena = arr.nodo === da.nodo;
          const dd = catena
            ? `M${a.x},${a.y} C${a.x + 70},${a.y - 90} ${b.x - 70},${b.y - 90} ${b.x},${b.y}`
            : curvaFilo(a, b);
          const stacco = r.come?.stacco;
          const distanza = fissoDi(r.come?.distanza) ?? (r.come?.stacco === false ? 0 : null);
          const largo = s('path', { d: dd, class: 'filo-presa' });
          const vis = s('path', {
            d: dd,
            class: `filo${arr.nodo === null ? ' niente' : ''}`,
            'stroke-width': spess,
          });
          g.append(largo, vis);
          // A metà: il giunto. Il buco nel filo è lo stacco, lungo quanto la distanza.
          const path = vis as SVGPathElement;
          strFili.append(g);
          let lung = 0;
          try { lung = path.getTotalLength(); } catch { lung = 0; }
          const mezzo = lung ? path.getPointAtLength(lung * 0.5) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const conStacco = typeof stacco === "boolean" ? stacco : true;
          if (conStacco && lung) {
            const buco = Math.min(lung * 0.35, 4 + (distanza ?? 0) * 5);
            path.setAttribute('stroke-dasharray', `${lung / 2 - buco / 2} ${buco} ${lung}`);
          }
          if (arr.nodo === null) {
            g.append(s('circle', { cx: b.x, cy: b.y, r: 5, class: 'niente-cerchio' }));
          }
          // Peso: la rotella sull'arrivo rende la scelta più o meno frequente.
          if (arr.peso !== null) {
            const presa = s('circle', { cx: b.x - 10, cy: b.y, r: 4 + 5 * peso, class: 'peso', 'data-testid': 'peso' });
            presa.append(s('title', {}, `${Math.round(peso * 100)}%`));
            rotella(presa, (passo) =>
              store.modifica((l) => {
                const n = clona(l);
                const rr = regolaDi(n, f.oggetto, f.regola) as G.Regola;
                if (rr.cosa && typeof rr.cosa === 'object' && 'caso' in rr.cosa) {
                  rr.cosa = { caso: rr.cosa.caso.map(([t, w]) => [t, t === arr.nodo ? Math.max(0, w + passo * Math.max(1, Math.round(somma / 10))) : w]) };
                }
                return n;
              }, `peso-${f.regola}`),
            );
            g.append(presa);
          }
          if (arr === f.a[0] || f.a.length === 1) {
            g.append(giunto(f.oggetto, r, mezzo, distanza ?? 0));
            const volte = fissoDi(r.volte);
            if (volte && volte > 1) {
              const vt = s('g', { class: 'volte', transform: `translate(${mezzo.x + 16},${mezzo.y - 14})`, 'data-testid': 'volte' });
              vt.append(s('circle', { r: 11 }), s('text', { y: 4 }, `×${volte}`));
              rotella(vt, (passo) => store.modifica((l) => {
                const n = clona(l);
                const rr = regolaDi(n, f.oggetto, f.regola) as G.Regola;
                rr.volte = Math.max(1, (fissoDi(rr.volte) ?? 1) + passo);
                return n;
              }, `volte-${f.regola}`));
              g.append(vt);
            }
          }
          g.addEventListener('click', () => {
            filoScelto = { oggetto: f.oggetto, regola: f.regola };
            store.set({ selezione: { tipo: 'regola', id: f.oggetto, nome: f.regola } });
          });
        }
      }
    }

    // Nodi
    for (const n of m.nodi) {
      const p = posizioni.get(n.id) as { x: number; y: number };
      const scelto = st.selezione?.id === n.id && st.selezione.tipo === 'cosa';
      const g = s('g', {
        class: `nodo ${n.tipo}${scelto ? ' scelto' : ''}${n.id === st.radice ? ' radice' : ''}${caldo === n.id ? ' caldo' : ''}`,
        transform: `translate(${p.x},${p.y})`,
        'data-nodo': n.id,
      });
      g.append(s('rect', { width: LARGO, height: ALTO, rx: n.tipo === 'oggetto' ? 14 : 4, class: 'scatola' }));
      g.append(miniatura(st.libreria, n.id, st.seme, LARGO, ALTO));
      const titolo = s('title', {}, n.nome);
      g.append(titolo);
      // Ingresso: dove arriva un filo.
      if (n.id !== st.radice) g.append(s('circle', { cx: 0, cy: ALTO / 2, r: 5, class: 'ingresso' }));
      // Porte: puntini, tanti quante sono le aperture.
      n.porte.forEach((q, i) => {
        const y = (ALTO * (i + 1)) / (n.porte.length + 1);
        const pg = s('g', { class: `porta${portaCalda?.nodo === n.id && portaCalda.porta === q.etichetta ? ' calda' : ''}`, 'data-porta': q.etichetta, 'data-nodo': n.id, transform: `translate(${LARGO},${y})` });
        const qi = n.tipo === 'linea' ? quanteIndirizzo(st.libreria, st.radice, n.id, q.etichetta) : null;
        const quante = qi ? Math.round(fissoDi(qi.leggi()) ?? 1) : 1;
        const fuzz = qi ? casoDi(qi.leggi()) : 0;
        const nn = Math.min(quante, 40);
        const col = Math.ceil(nn / 2);
        pg.append(s('rect', { x: -2, y: -10, width: 12 + Math.min(col, 20) * 4.2, height: 20, rx: 10, class: 'porta-fondo' }));
        for (let k = 0; k < nn; k++) {
          const cx = 6 + Math.floor(k / 2) * 4.2;
          const cy = k % 2 ? 3.2 : -3.2;
          pg.append(s('circle', { cx, cy, r: 1.6, class: fuzz ? 'punto mosso' : 'punto' }));
        }
        pg.append(s('title', {}, `${q.etichetta}: ${quante}`));
        // Rotella: più o meno aperture.
        if (qi && q.etichetta !== 'inizio' && q.etichetta !== 'fine')
          rotella(pg, (passo) =>
            store.modifica((l) => {
              const nuova = clona(l);
              const v = qi.leggi();
              qi.scrivi(nuova, conFisso(v, Math.max(1, (fissoDi(v) ?? 1) + passo)));
              return nuova;
            }, `quante-${n.id}-${q.etichetta}`),
          );
        // Trascinare da una porta: un filo nuovo verso un nodo.
        pg.addEventListener('pointerdown', (ev) => {
          ev.stopPropagation();
          const w = nelMondo(ev);
          volo = { daPorta: { nodo: n.id, porta: q.etichetta }, x: w.x, y: w.y };
          document.body.classList.add('in-volo');
        });
        pg.addEventListener('pointerenter', () => { portaCalda = { nodo: n.id, porta: q.etichetta }; disegnaFoglio(store.get()); });
        pg.addEventListener('pointerleave', () => { portaCalda = null; disegnaFoglio(store.get()); });
        g.append(pg);
      });
      // Trascinare la scatola: spostarla. Clic: sceglierla.
      let mosso = false;
      let da = { x: 0, y: 0, px: 0, py: 0 };
      trascina(
        g,
        (ev) => {
          if ((ev.target as Element).closest('[data-porta]')) return false;
          mosso = false;
          da = { x: ev.clientX, y: ev.clientY, px: p.x, py: p.y };
        },
        (ev) => {
          const dx = (ev.clientX - da.x) / cam.k, dy = (ev.clientY - da.y) / cam.k;
          if (Math.abs(dx) + Math.abs(dy) > 3) mosso = true;
          // Riportare un nodo sullo scaffale lo toglie dal disegno: lo scaffale si apre ad accoglierlo.
          const sopra = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.scaffale');
          scaffale.classList.toggle('cestino', !!sopra && n.id !== store.get().radice);
          posizioni.set(n.id, { x: da.px + dx, y: da.py + dy });
          g.setAttribute('transform', `translate(${da.px + dx},${da.py + dy})`);
        },
        (ev) => {
          scaffale.classList.remove('cestino');
          const sotto = document.elementFromPoint(ev.clientX, ev.clientY);
          if (mosso && n.id !== store.get().radice && sotto?.closest('.scaffale')) {
            posizioni.delete(n.id);
            store.modifica((l) => togli(l, store.get().radice, n.id));
            return;
          }
          if (mosso) disegnaTutto();
          else {
            filoScelto = null;
            store.set({ selezione: { tipo: 'cosa', id: n.id } });
          }
        },
      );
      g.addEventListener('pointerenter', () => { caldo = n.id; disegnaFoglio(store.get()); g.classList.add('caldo'); });
      g.addEventListener('pointerleave', () => { caldo = null; disegnaFoglio(store.get()); g.classList.remove('caldo'); });
      strNodi.append(g);
    }
    if (daInquadrare) inquadra();
    camera();
  }

  /** Tutti i nodi dentro la tela: si rimpicciolisce se serve, mai oltre 1:1. */
  let daInquadrare = true;
  function inquadra(): void {
    daInquadrare = false;
    const r = tela.getBoundingClientRect();
    if (!r.width || posizioni.size === 0) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of ultimaMappa.nodi) {
      const p = posizioni.get(n.id);
      if (!p) continue;
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y - 60); x1 = Math.max(x1, p.x + LARGO + 60); y1 = Math.max(y1, p.y + ALTO);
    }
    const k = Math.min(1, (r.width - 40) / (x1 - x0), (r.height - 40) / (y1 - y0));
    const dentro = cam.x + x0 * cam.k >= 0 && cam.x + x1 * cam.k <= r.width && cam.y + y0 * cam.k >= 0 && cam.y + y1 * cam.k <= r.height;
    if (dentro) return;
    cam = { k, x: 20 - x0 * k, y: 20 - y0 * k };
  }

  /** Il giunto a metà filo: un clic cambia la continuità, tirarlo cambia lo stacco. */
  function giunto(oggetto: string, r: G.Regola, mezzo: { x: number; y: number }, distanza: number): SVGGElement {
    const cont = (typeof r.come?.continuita === 'string' ? r.come.continuita : 'liscio') as G.Continuita;
    const g = s('g', { class: `giunto ${cont}`, transform: `translate(${mezzo.x},${mezzo.y})`, 'data-testid': 'giunto', 'data-continuita': cont });
    if (cont === 'spigolo') g.append(s('rect', { x: -7, y: -7, width: 14, height: 14, transform: 'rotate(45)' }));
    else if (cont === 'liscio-in-curvatura') g.append(s('circle', { r: 8 }), s('circle', { r: 3.5, class: 'dentro' }));
    else g.append(s('circle', { r: 8 }));
    if (cont === 'liscio-pari-velocita') g.append(s('circle', { r: 3.5, class: 'dentro pieno' }));
    g.append(s('title', {}, `${cont} · ${scrivi(distanza)} mm`));
    const ordine: G.Continuita[] = ['spigolo', 'liscio', 'liscio-pari-velocita', 'liscio-in-curvatura'];
    let da = { x: 0, v: 0 };
    let mosso = false;
    trascina(
      g,
      (ev) => {
        ev.stopPropagation();
        da = { x: ev.clientX, v: distanza };
        mosso = false;
      },
      (ev) => {
        const dx = ev.clientX - da.x;
        if (Math.abs(dx) < 3 && !mosso) return;
        mosso = true;
        const v = Math.max(0, +(da.v + dx * 0.05).toFixed(2));
        store.modifica((l) => {
          const n = clona(l);
          const rr = regolaDi(n, oggetto, r.nome) as G.Regola;
          rr.come = { ...(rr.come ?? {}), distanza: conFisso(rr.come?.distanza, v) };
          return n;
        }, `distanza-${r.nome}`);
      },
      () => {
        if (mosso) return;
        // Il giunto scritto come scelta (a turno, a caso) non si cambia col clic: si apre la scheda.
        if (r.come?.continuita !== undefined && typeof r.come.continuita !== 'string') return;
        store.modifica((l) => {
          const n = clona(l);
          const rr = regolaDi(n, oggetto, r.nome) as G.Regola;
          const i = ordine.indexOf(cont);
          rr.come = { ...(rr.come ?? {}), continuita: ordine[(i + 1) % ordine.length] };
          return n;
        });
      },
    );
    // Doppio clic: stacco sì / no (senza stacco la distanza diventa un ponte d'inchiostro).
    g.addEventListener('dblclick', (ev) => {
      ev.stopPropagation();
      store.modifica((l) => {
        const n = clona(l);
        const rr = regolaDi(n, oggetto, r.nome) as G.Regola;
        const ora = typeof rr.come?.stacco === 'boolean' ? rr.come.stacco : true;
        rr.come = { ...(rr.come ?? {}), stacco: !ora };
        return n;
      });
    });
    return g;
  }

  // --- Gettoni: i numeri della cosa scelta, da tirare ---------------------------
  interface Gettone { indirizzo: string; leggi: (l: Lib) => unknown; scrivi: (l: Lib, v: G.Num) => void }
  function gettoniDi(st: Stato): Gettone[] {
    const out: Gettone[] = [];
    const sel = st.selezione;
    if (!sel) return out;
    if (sel.tipo === 'regola') {
      const r = regolaDi(st.libreria, sel.id, sel.nome);
      if (!r) return out;
      const rif = (l: Lib) => regolaDi(l, sel.id, sel.nome) as G.Regola;
      out.push({ indirizzo: 'come/distanza', leggi: (l) => rif(l).come?.distanza ?? 0, scrivi: (l, v) => { const x = rif(l); x.come = { ...(x.come ?? {}), distanza: v }; } });
      out.push({ indirizzo: 'come/angolo', leggi: (l) => rif(l).come?.angolo ?? 0, scrivi: (l, v) => { const x = rif(l); x.come = { ...(x.come ?? {}), angolo: v }; } });
      out.push({ indirizzo: 'volte', leggi: (l) => rif(l).volte ?? 1, scrivi: (l, v) => { rif(l).volte = v; } });
      for (const k of Object.keys(r.ritocchi ?? {})) {
        if (fissoDi(r.ritocchi?.[k]) === null) continue;
        out.push({ indirizzo: k, leggi: (l) => rif(l).ritocchi?.[k], scrivi: (l, v) => { const x = rif(l); x.ritocchi = { ...(x.ritocchi ?? {}), [k]: v }; } });
      }
      return out;
    }
    const def = st.libreria[sel.id];
    if (!def) return out;
    if (def.tipo === 'linea') {
      (def.passaggi ?? []).forEach((pa, i) => {
        for (const k of Object.keys(pa.valori ?? {})) {
          if (fissoDi(pa.valori?.[k]) === null) continue;
          const rif = (l: Lib) => ((l[sel.id] as G.Linea).passaggi as G.Passaggio[])[i];
          out.push({ indirizzo: `passaggi/${pa.nome ?? pa.tipo}/${k}`, leggi: (l) => rif(l).valori?.[k], scrivi: (l, v) => { const x = rif(l); x.valori = { ...(x.valori ?? {}), [k]: v }; } });
        }
      });
      out.push({ indirizzo: 'penna/tremolio', leggi: (l) => (l[sel.id] as G.Linea).penna?.tremolio ?? 0, scrivi: (l, v) => { const x = l[sel.id] as G.Linea; x.penna = { ...(x.penna ?? {}), tremolio: v }; } });
      out.push({ indirizzo: 'grandezza', leggi: (l) => (l[sel.id] as G.Linea).grandezza ?? 1, scrivi: (l, v) => { (l[sel.id] as G.Linea).grandezza = v; } });
    } else {
      def.parti.forEach((pa, i) => {
        for (const k of Object.keys(pa.ritocchi ?? {})) {
          if (fissoDi(pa.ritocchi?.[k]) === null) continue;
          const rif = (l: Lib) => (l[sel.id] as Ogg).parti[i];
          out.push({ indirizzo: `${pa.id}: ${k}`, leggi: (l) => rif(l).ritocchi?.[k], scrivi: (l, v) => { const x = rif(l); x.ritocchi = { ...(x.ritocchi ?? {}), [k]: v }; } });
        }
      });
      out.push({ indirizzo: 'grandezza', leggi: (l) => (l[sel.id] as Ogg).grandezza ?? 1, scrivi: (l, v) => { (l[sel.id] as Ogg).grandezza = v; } });
    }
    return out;
  }

  function disegnaGettoni(st: Stato): void {
    gettoni.replaceChildren();
    for (const gt of gettoniDi(st)) {
      const v = gt.leggi(st.libreria);
      const f = fissoDi(v) ?? 0;
      const c = casoDi(v);
      const intero = /(volte|quante)$/.test(gt.indirizzo);
      const minimo = intero ? 1 : /grandezza$/.test(gt.indirizzo) ? 0.05 : /(distanza|di|mm|onda)$/.test(gt.indirizzo) ? 0 : -Infinity;
      const passoBase = intero ? 1 : Math.max(0.01, Math.abs(f) > 20 ? 1 : Math.abs(f) > 2 ? 0.1 : 0.02);
      const el = h('div', { class: 'gettone', title: gt.indirizzo, 'data-indirizzo': gt.indirizzo, 'data-testid': 'gettone' });
      const sv = s('svg', { width: 76, height: 16, class: 'ventaglio' });
      // Il caso si vede: una fascia larga quanto il ±.
      const scala = Math.max(Math.abs(f), c, 1) * 2;
      const mx = 38, larg = Math.min(70, (c / scala) * 70 * 2);
      sv.append(s('rect', { x: mx - larg / 2, y: 6, width: larg, height: 4, rx: 2, class: 'fascia' }));
      el.append(h('span', { class: 'ico' }, icona(gt.indirizzo)), h('span', { class: 'num' }, scrivi(f)), c ? h('span', { class: 'piu' }, `±${scrivi(c)}`) : '', sv);
      let da = { x: 0, y: 0, f: 0, c: 0 };
      trascina(
        el,
        (ev) => { da = { x: ev.clientX, y: ev.clientY, f, c }; el.classList.add('tirato'); },
        (ev) => {
          const dx = ev.clientX - da.x, dy = da.y - ev.clientY;
          const nf = Math.max(minimo, +(da.f + Math.round(dx / (intero ? 12 : 4)) * passoBase).toFixed(3));
          const nc = Math.max(0, +(da.c + Math.round(dy / 4) * passoBase).toFixed(3));
          store.modifica((l) => {
            const n = clona(l);
            let nv: G.Num = conFisso(gt.leggi(n), nf);
            nv = conCaso(nv, nc);
            gt.scrivi(n, nv);
            return n;
          }, `gettone-${gt.indirizzo}`);
        },
        () => el.classList.remove('tirato'),
      );
      gettoni.append(el);
    }
  }

  // --- Scaffale: tutte le cose della libreria, da trascinare ------------------
  function disegnaScaffale(st: Stato): void {
    scaffale.replaceChildren();
    for (const id of Object.keys(st.libreria)) {
      if (id === st.radice || id.endsWith('(ricalco)')) continue;
      const b = h('div', { class: 'cosa', title: st.libreria[id].nome, 'data-cosa': id });
      const sv = s('svg', { width: 56, height: 46 });
      sv.append(miniatura(st.libreria, id, st.seme, 56, 46));
      b.append(sv);
      b.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        const w = nelMondo(ev);
        volo = { cosa: id, x: w.x, y: w.y };
        document.body.classList.add('in-volo');
        disegnaVolo();
      });
      scaffale.append(b);
    }
  }

  // --- Foglio --------------------------------------------------------------
  const copieDi = (id: string): Set<string> => new Set(ris.copie.filter((c) => c.id === id).map((c) => c.percorso));
  function trattoDi(t: G.Tratto, id: string, copie: Set<string>): boolean {
    if (t.linea === id) return true;
    for (const c of copie) if (t.percorso === c || t.percorso.startsWith(`${c}/`)) return true;
    return false;
  }
  function disegnaFoglio(st: Stato): void {
    const v = vista(ris);
    const pad = 6;
    const W = v.box.x1 - v.box.x0 + pad * 2, H = v.box.y1 - v.box.y0 + pad * 2;
    foglio.setAttribute('viewBox', `${v.box.x0 - pad} ${-v.box.y1 - pad} ${W} ${H}`);
    foglio.replaceChildren();
    const acceso = caldo ?? (st.selezione?.tipo === 'cosa' && st.selezione.id !== st.radice ? st.selezione.id : null);
    const copie = acceso ? copieDi(acceso) : new Set<string>();
    const lw = Math.max(0.35, Math.min(W, H) / 260);
    for (const t of v.tratti) {
      const on = acceso ? trattoDi(t, acceso, copie) : false;
      const p = s('path', {
        d: d(t.punti, (x) => x, (y) => -y),
        class: `${t.costruzione ? 'costr' : 'ink'}${acceso ? (on ? ' on' : ' off') : ''}`,
        'stroke-width': lw * (on ? 1.6 : 1),
        'data-linea': t.linea,
      });
      p.addEventListener('pointerenter', () => { caldo = t.linea; disegnaFoglio(store.get()); evidenziaNodo(t.linea); });
      p.addEventListener('click', () => store.set({ selezione: { tipo: 'cosa', id: t.linea } }));
      foglio.append(p);
    }
    // La porta sotto il mouse: si accendono le sue aperture nel foglio.
    if (portaCalda) {
      for (const a of ris.aperture) {
        if (a.etichetta !== portaCalda.porta) continue;
        if (a.tratto && a.tratto.linea !== portaCalda.nodo) continue;
        foglio.append(s('circle', { cx: a.pos.x, cy: -a.pos.y, r: lw * 1.8, class: a.usate ? 'ap usata' : 'ap' }));
        foglio.append(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: a.pos.x + Math.cos(a.dir) * lw * 8, y2: -(a.pos.y + Math.sin(a.dir) * lw * 8), class: 'ap-dir', 'stroke-width': lw * 0.6 }));
      }
    }
    foglio.onpointerleave = () => { if (caldo) { caldo = null; disegnaFoglio(store.get()); evidenziaNodo(null); } };
  }
  function evidenziaNodo(id: string | null): void {
    strNodi.querySelectorAll('.nodo').forEach((e) => e.classList.toggle('caldo', e.getAttribute('data-nodo') === id));
  }

  function disegnaTutto(): void {
    const st = store.get();
    try {
      ris = G.valuta(st.libreria, st.radice, { seme: st.seme });
    } catch (e) {
      ris = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], problemi: [{ dove: st.radice, testo: String(e) }], valori: [], copie: [] };
    }
    disegnaNodi(st);
    disegnaFoglio(st);
    disegnaGettoni(st);
    disegnaScaffale(st);
    problemi.replaceChildren(...ris.problemi.map((p) => h('div', { class: 'problema' }, `${p.dove}: ${p.testo}`)));
    cassetto.classList.toggle('aperto', schedaAperta);
    if (schedaAperta) pannello.aggiorna(st, G.valuta(st.libreria, st.radice, { seme: st.seme, spiega: true }));
    bAnnulla.disabled = !store.puoAnnullare();
    bRipeti.disabled = !store.puoRipetere();
    document.querySelectorAll('.esempio').forEach((e) => e.classList.toggle('attivo', e.getAttribute('data-esempio') === st.esempio || (st.esempio === 'vuoto' && e.classList.contains('vuoto'))));
  }

  store.ascolta(() => disegnaTutto());
  window.addEventListener('keydown', (ev) => {
    if ((ev.target as HTMLElement).closest('input,textarea,select')) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) store.ripeti();
      else store.annulla();
    }
  });
  disegnaTutto();
  (window as unknown as { __NODI__: unknown }).__NODI__ = { store, G, risultato: () => ris };
}

avvia(document.getElementById('app') as HTMLElement);
