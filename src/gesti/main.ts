/**
 * hand · a gesti sul disegno (prova di interfaccia, 17/12/2026).
 *
 * Un'interfaccia sola: il foglio. Tutto si fa toccando il disegno, senza
 * pannelli di numeri e senza testi che spiegano:
 *  - un pezzo si trascina dal vassoio sul foglio (parte sciolta) o su un
 *    cerchietto vuoto (apertura): lì diventa una Regola della grammatica;
 *  - su un foglio vuoto o da un cerchietto si disegna a mano: nasce una Linea;
 *  - il pallino in punta a un pezzo si tira: più lontano = più lungo, girato = più piegato;
 *  - il segno sul giunto si clicca: ◆ spigolo, ● liscio, ◎ liscio in curvatura, ○ stacco;
 *  - il dado si tira: più lontano = più a caso, e la nuvola grigia mostra le varianti;
 *  - la pila si tira: quante volte la regola si ripete in catena;
 *  - un pezzo si trascina: se è sciolto si sposta, se è attaccato gira sul suo giunto.
 *
 * Tutto quello che si fa diventa dati della grammatica (`src/core/grammatica`):
 * l'oggetto «Foglio» con le sue parti e le sue regole, più le linee disegnate a mano.
 */
import {
  valuta,
  type Continuita,
  type ContinuitaPunto,
  type Libreria,
  type Linea,
  type Oggetto,
  type Punto,
  type Regola,
  type Risultato,
  type ValoreNum,
} from '../core/grammatica';
import { CORONE, FIORI, NASTRO } from '../composition/disegni';
import './gesti.css';

// --- Stato -------------------------------------------------------------------

interface Stato {
  foglio: Oggetto;
  linee: Record<string, Linea>;
  seme: string;
  conta: number;
}

const BASE: Libreria = { ...FIORI, ...CORONE, ...NASTRO };

const vuoto = (): Stato => ({
  foglio: { tipo: 'oggetto', nome: 'Foglio', parti: [], regole: [] },
  linee: {},
  seme: 'a',
  conta: 0,
});

let stato: Stato = carica() ?? vuoto();
const indietro: string[] = [];
const avanti: string[] = [];

function carica(): Stato | null {
  try {
    const s = localStorage.getItem('hand-gesti');
    return s ? (JSON.parse(s) as Stato) : null;
  } catch {
    return null;
  }
}

function libreria(): Libreria {
  return { ...BASE, ...stato.linee, Foglio: stato.foglio };
}

/** Before every change: one step of undo. */
function prima(): void {
  indietro.push(JSON.stringify(stato));
  if (indietro.length > 200) indietro.shift();
  avanti.length = 0;
}

function salva(): void {
  try {
    localStorage.setItem('hand-gesti', JSON.stringify(stato));
  } catch {
    /* niente */
  }
}

const nuovoNome = (radice: string): string => `${radice}${++stato.conta}`;

// --- Vassoio dei pezzi ---------------------------------------------------------

/** The pieces in the tray: shape first, name only as a tooltip. */
const VASSOIO: Array<{ nome: string; gruppo: string }> = [
  { nome: 'Stelo', gruppo: 'fiore' },
  { nome: 'Occhiello', gruppo: 'fiore' },
  { nome: 'Giro', gruppo: 'fiore' },
  { nome: 'Puntino', gruppo: 'fiore' },
  { nome: 'Raggio', gruppo: 'fiore' },
  { nome: 'Ingresso', gruppo: 'nastro' },
  { nome: 'Occhiello tondo', gruppo: 'nastro' },
  { nome: 'Occhiello lungo', gruppo: 'nastro' },
  { nome: 'Gomito', gruppo: 'nastro' },
  { nome: 'Coda di nastro', gruppo: 'nastro' },
];

/** Whole drawings that can be put on the sheet as one piece. */
const INTERI = ['Fiore a occhielli', 'Nastro', 'Anemone', 'Soffione'];

// --- Vista -------------------------------------------------------------------

const vista = { cx: 0, cy: 0, z: 6 };
let W = 800;
let H = 600;

const aSchermo = (p: Punto): Punto => ({ x: (p.x - vista.cx) * vista.z + W / 2, y: -(p.y - vista.cy) * vista.z + H / 2 });
const aFoglio = (x: number, y: number): Punto => ({ x: (x - W / 2) / vista.z + vista.cx, y: -(y - H / 2) / vista.z + vista.cy });

// --- DOM ---------------------------------------------------------------------

const app = document.getElementById('app')!;
app.innerHTML = `
  <div class="g-foglio" data-testid="foglio">
    <svg class="g-svg" data-testid="tela"></svg>
  </div>
  <div class="g-barra" data-testid="barra">
    <button data-az="indietro" title="Indietro (Ctrl+Z)" aria-label="indietro">${icona('indietro')}</button>
    <button data-az="avanti" title="Avanti (Ctrl+Shift+Z)" aria-label="avanti">${icona('avanti')}</button>
    <span class="g-sep"></span>
    <button data-az="seme" title="Un altro tiro di dadi" aria-label="altro seme">${icona('dado')}</button>
    <button data-az="adatta" title="Vedi tutto" aria-label="vedi tutto">${icona('adatta')}</button>
    <button data-az="vuoto" title="Foglio bianco" aria-label="foglio bianco">${icona('foglio')}</button>
  </div>
  <div class="g-vassoio" data-testid="vassoio"></div>
  <div class="g-cestino" data-testid="cestino" title="Butta via">${icona('cestino')}</div>
`;
const svg = app.querySelector<SVGSVGElement>('.g-svg')!;
const vassoio = app.querySelector<HTMLDivElement>('.g-vassoio')!;
const cestino = app.querySelector<HTMLDivElement>('.g-cestino')!;

function icona(nome: string): string {
  const s = (d: string) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  switch (nome) {
    case 'indietro':
      return s('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>');
    case 'avanti':
      return s('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>');
    case 'dado':
      return s('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>');
    case 'adatta':
      return s('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>');
    case 'foglio':
      return s('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>');
    case 'cestino':
      return s('<path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13"/>');
    default:
      return '';
  }
}

// --- Valutazione ----------------------------------------------------------------

let ris: Risultato = valuta(libreria(), 'Foglio', stato.seme);
/** Faint variants shown while the die is pulled (or while a random piece is selected). */
let nuvola: Risultato[] = [];

function rivaluta(): void {
  ris = valuta(libreria(), 'Foglio', stato.seme);
  nuvola = [];
  const sel = selezione && possiedeCaso(selezione);
  if (sel) for (let i = 1; i <= 7; i++) nuvola.push(valuta(libreria(), 'Foglio', `${stato.seme}~${i}`));
}

// --- Chi possiede cosa -----------------------------------------------------------

type Sel = { tipo: 'parte'; id: string } | { tipo: 'regola'; nome: string };
let selezione: Sel | null = null;

/** The root-level owner of a path: a part of the sheet or one of its rules. */
function padrone(percorso: string): Sel | null {
  const seg = percorso.split('/')[1];
  if (!seg) return null;
  const nome = seg.split('.')[0];
  if (stato.foglio.parti.some((p) => p.id === nome)) return { tipo: 'parte', id: nome };
  if (stato.foglio.regole.some((r) => r.nome === nome)) return { tipo: 'regola', nome };
  return null;
}

const stesso = (a: Sel | null, b: Sel | null): boolean =>
  !!a && !!b && a.tipo === b.tipo && (a.tipo === 'parte' ? a.id === (b as { id: string }).id : a.nome === (b as { nome: string }).nome);

const parteDi = (s: Sel) => (s.tipo === 'parte' ? stato.foglio.parti.find((p) => p.id === s.id) : undefined);
const regolaDi = (s: Sel) => (s.tipo === 'regola' ? stato.foglio.regole.find((r) => r.nome === s.nome) : undefined);

/** Name of the library thing a selection puts on the sheet. */
function cosaDi(s: Sel): string | null {
  const p = parteDi(s);
  if (p) return p.oggetto;
  const r = regolaDi(s);
  if (!r) return null;
  if (typeof r.cosa === 'string') return r.cosa;
  // A choice among pieces: the handles act on all of them, read from the first.
  if (r.cosa && typeof r.cosa === 'object' && 'turno' in r.cosa) return (r.cosa.turno[0] as string) ?? null;
  if (r.cosa && typeof r.cosa === 'object' && 'ordine' in r.cosa) return (r.cosa.ordine[0]?.[1] as string) ?? null;
  if (r.cosa && typeof r.cosa === 'object' && 'caso' in r.cosa) return (r.cosa.caso[0]?.[0] as string) ?? null;
  return null;
}

function ritocchiDi(s: Sel): Record<string, unknown> {
  const p = parteDi(s);
  if (p) return (p.ritocchi ??= {});
  const r = regolaDi(s)!;
  return (r.ritocchi ??= {});
}

/** A line built by "allunga" + "piega": its end can be pulled. */
function piegabile(nome: string | null): Linea | null {
  if (!nome) return null;
  const l = libreria()[nome];
  if (!l || l.tipo !== 'linea') return null;
  const tipi = (l.passaggi ?? []).map((p) => p.tipo);
  return tipi.includes('allunga') && tipi.includes('piega') ? l : null;
}

function valoreDi(s: Sel, passo: 'allunga' | 'piega'): ValoreNum {
  const chiave = passo === 'allunga' ? 'passaggi/allunga/di' : 'passaggi/piega/gradi';
  const r = ritocchiDi(s)[chiave];
  if (typeof r === 'number') return { fisso: r };
  if (r && typeof r === 'object' && 'fisso' in (r as object)) return { ...(r as ValoreNum) };
  const l = piegabile(cosaDi(s))!;
  const v = l.passaggi!.find((p) => p.tipo === passo)!.valori![passo === 'allunga' ? 'di' : 'gradi'];
  return { fisso: typeof v === 'number' ? v : (v as ValoreNum)?.fisso ?? (passo === 'allunga' ? 1 : 0) };
}

function scriviValore(s: Sel, passo: 'allunga' | 'piega', v: ValoreNum): void {
  ritocchiDi(s)[passo === 'allunga' ? 'passaggi/allunga/di' : 'passaggi/piega/gradi'] = v;
}

function possiedeCaso(s: Sel): boolean {
  if (!piegabile(cosaDi(s))) return false;
  return (valoreDi(s, 'allunga').caso ?? 0) > 0 || (valoreDi(s, 'piega').caso ?? 0) > 0;
}

/** The lines drawn by one owner, at its own level (not what hangs from it). */
function trattiDi(s: Sel) {
  return ris.tratti.filter((t) => {
    const segs = t.percorso.split('/');
    return segs.length === 2 && stesso(padrone(t.percorso), s);
  });
}

// --- Disegno ---------------------------------------------------------------------

const percorsoSvg = (pts: Punto[]): string =>
  pts.map((p, i) => {
    const q = aSchermo(p);
    return `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  }).join('');

let anteprima: { pts: Punto[] } | null = null;
let calamita: { x: number; y: number } | null = null;
let trascinaPezzo: string | null = null;

function disegna(): void {
  const r = svg.getBoundingClientRect();
  W = r.width || W;
  H = r.height || H;
  const larg = Math.max(1.1, 0.35 * vista.z);
  let h = '';

  // The cloud of variants.
  for (const n of nuvola)
    for (const t of n.tratti)
      if (!t.costruzione && selezione && stesso(padrone(t.percorso), selezione))
        h += `<path d="${percorsoSvg(t.punti)}" class="g-nuvola" stroke-width="${larg}"/>`;

  // Ink.
  for (const t of ris.tratti) {
    const p = padrone(t.percorso);
    const sel = stesso(p, selezione);
    const cls = t.costruzione ? 'g-costruzione' : sel ? 'g-inchiostro g-scelto' : 'g-inchiostro';
    const id = p ? (p.tipo === 'parte' ? `p:${p.id}` : `r:${p.nome}`) : '';
    h += `<path d="${percorsoSvg(t.punti)}" class="${cls}" stroke-width="${larg}" data-chi="${id}"/>`;
    h += `<path d="${percorsoSvg(t.punti)}" class="g-presa" data-chi="${id}"/>`;
  }

  // Free openings: small rings with a tick towards where something would grow.
  for (const [i, a] of ris.aperture.entries()) {
    if (a.usate >= a.capienza || !padrone(a.percorso + '/x')) continue;
    const q = aSchermo(a.pos);
    const dx = Math.cos(a.dir) * 9;
    const dy = -Math.sin(a.dir) * 9;
    const vicino = calamita && Math.hypot(calamita.x - q.x, calamita.y - q.y) < 0.5;
    const cls = `g-apertura${trascinaPezzo || anteprimaDaApertura !== null ? ' g-accesa' : ''}${vicino ? ' g-calamita' : ''}`;
    h += `<g class="${cls}" data-apertura="${i}"><line x1="${q.x}" y1="${q.y}" x2="${q.x + dx}" y2="${q.y + dy}"/><circle cx="${q.x}" cy="${q.y}" r="5"/></g>`;
  }

  // Joints of the sheet's rules: the shape says the continuity.
  for (const [i, gp] of ris.giunti.entries()) {
    if (!stato.foglio.regole.some((r) => r.nome === gp.regola)) continue;
    const q = aSchermo(gp.pos);
    const mio = selezione?.tipo === 'regola' && selezione.nome === gp.regola;
    h += `<g class="g-giunto" data-giunto="${i}" transform="translate(${q.x} ${q.y}) scale(${mio ? 1 : 0.62})">${formaGiunto(gp.stacco ? 'stacco' : gp.continuita)}</g>`;
  }

  // Handles of the selection.
  if (selezione) h += maniglie(selezione);

  if (anteprima) h += `<path d="${percorsoSvg(anteprima.pts)}" class="g-anteprima" stroke-width="${larg}"/>`;
  svg.innerHTML = h;
  // An empty sheet: the tray breathes, to say "start from here".
  vassoio.classList.toggle('g-respira', !ris.tratti.length && !trascinaPezzo);
  salva();
}

function formaGiunto(c: Continuita | 'stacco'): string {
  switch (c) {
    case 'spigolo':
      return '<rect x="-5" y="-5" width="10" height="10" transform="rotate(45)" class="g-pieno"/>';
    case 'liscio':
    case 'liscio-pari-velocita':
      return '<circle r="5.5" class="g-pieno"/>';
    case 'liscio-in-curvatura':
      return '<circle r="6.5" class="g-vuoto"/><circle r="2.8" class="g-pieno"/>';
    case 'stacco':
      return '<circle r="6" class="g-vuoto g-tratteggio"/>';
  }
}

interface Presa {
  fine: Punto;
  inizio: Punto;
  /** Only for a line made by "allunga" + "piega". */
  dado: Punto | null;
  pila: Punto | null;
  ventaglio: Punto | null;
  pettine: Punto | null;
  specchio: Punto | null;
  /** Direction of the line at its end, on screen (unit vector). */
  verso: Punto;
}

/** Where the handles of a selection sit, on screen. */
function prese(s: Sel): Presa | null {
  const tt = trattiDi(s);
  let a: Punto;
  let b: Punto;
  let ux = 1;
  let uy = 0;
  if (tt.length) {
    const t = tt[0];
    a = aSchermo(t.punti[0]);
    b = aSchermo(t.punti[t.punti.length - 1]);
    const c = aSchermo(t.punti[Math.max(0, t.punti.length - 4)]);
    ux = b.x - c.x;
    uy = b.y - c.y;
    const l = Math.hypot(ux, uy) || 1;
    ux /= l;
    uy /= l;
  } else {
    // A whole object: the handles sit on its joint, or on its place on the sheet.
    const gp = s.tipo === 'regola' ? ris.giunti.find((g) => g.regola === s.nome) : undefined;
    const p = parteDi(s);
    const pos = gp ? gp.pos : p ? { x: p.x ?? 0, y: p.y ?? 0 } : null;
    if (!pos) return null;
    a = b = aSchermo(pos);
  }
  const pieg = !!piegabile(cosaDi(s));
  const regola = s.tipo === 'regola';
  const nome = cosaDi(s);
  const disegnata = !!(nome && stato.linee[nome]) && tt.length > 0;
  let pettine: Punto | null = null;
  if (disegnata) {
    const pts = tt[0].punti;
    const m = aSchermo(pts[Math.floor(pts.length / 2)]);
    const m2 = aSchermo(pts[Math.min(pts.length - 1, Math.floor(pts.length / 2) + 2)]);
    let vx = m2.x - m.x;
    let vy = m2.y - m.y;
    const l = Math.hypot(vx, vy) || 1;
    vx /= l;
    vy /= l;
    pettine = { x: m.x - vy * 26, y: m.y + vx * 26 };
  }
  return {
    fine: b,
    inizio: a,
    dado: pieg ? { x: b.x + uy * 34, y: b.y - ux * 34 } : null,
    pila: regola ? { x: b.x - uy * 34, y: b.y + ux * 34 } : null,
    ventaglio: regola ? { x: b.x + ux * 36, y: b.y + uy * 36 } : null,
    pettine,
    // Only where it changes something: a single line (not a whole drawing, which opens instead).
    specchio: tt.length ? { x: a.x - ux * 0 + uy * 0 - 30, y: a.y + 0 } : null,
    verso: { x: ux, y: uy },
  };
}

function maniglie(s: Sel): string {
  let h = '';
  const p = prese(s);
  if (p) {
    const filo = (q: Punto) => `<line class="g-filo" x1="${p.fine.x}" y1="${p.fine.y}" x2="${q.x}" y2="${q.y}"/>`;
    if (p.dado) {
      const caso = Math.min(1, (valoreDi(s, 'piega').caso ?? 0) / 60);
      h += filo(p.dado);
      h += `<g class="g-dado" data-maniglia="dado" transform="translate(${p.dado.x - 11} ${p.dado.y - 11})"><rect width="22" height="22" rx="5"/>${puntiDado(caso)}</g>`;
    }
    if (p.pila) {
      const r = regolaDi(s)!;
      const volte = typeof r.volte === 'number' ? r.volte : 1;
      h += filo(p.pila);
      h += `<g class="g-pila" data-maniglia="pila" transform="translate(${p.pila.x} ${p.pila.y})">`;
      const k = Math.min(volte, 6);
      for (let i = k - 1; i >= 0; i--) h += `<rect x="${-9 + i * 3}" y="${-9 - i * 3}" width="18" height="18" rx="3"/>`;
      h += `<text x="${(k - 1) * 3}" y="${4 - (k - 1) * 3}" text-anchor="middle">${volte}</text></g>`;
    }
    if (p.ventaglio) {
      // One opening, or every opening with the same label: the fan is open or closed.
      const r = regolaDi(s)!;
      const tutte = r.dove.quali === undefined || r.dove.quali === 'tutte';
      h += filo(p.ventaglio);
      h += `<g class="g-ventaglio${tutte ? ' g-aperto' : ''}" data-maniglia="ventaglio" transform="translate(${p.ventaglio.x} ${p.ventaglio.y})"><circle r="12"/>`;
      const raggi = tutte ? [-60, -30, 0, 30, 60] : [0];
      for (const g of raggi) {
        const t = (g - 90) * (Math.PI / 180);
        h += `<line x1="0" y1="5" x2="${(Math.cos(t) * 8).toFixed(1)}" y2="${(5 + Math.sin(t) * 10).toFixed(1)}"/><circle cx="${(Math.cos(t) * 8).toFixed(1)}" cy="${(5 + Math.sin(t) * 10).toFixed(1)}" r="1.6" class="g-testa"/>`;
      }
      h += '</g>';
    }
    if (p.pettine) {
      const l = stato.linee[cosaDi(s)!];
      const n = l.aperture?.[0] ? (typeof l.aperture[0].quante === 'number' ? l.aperture[0].quante : 0) : 0;
      h += `<g class="g-pettine" data-maniglia="pettine" transform="translate(${p.pettine.x} ${p.pettine.y})"><rect x="-13" y="-9" width="26" height="18" rx="4"/>`;
      const k = Math.max(1, Math.min(7, n || 1));
      for (let i = 0; i < k; i++) {
        const x = k === 1 ? 0 : -8 + (16 * i) / (k - 1);
        h += `<line x1="${x.toFixed(1)}" y1="4" x2="${x.toFixed(1)}" y2="-4"/>`;
      }
      h += '</g>';
    }
    if (p.specchio) {
      // The mirror: left half full = as drawn, right half full = mirrored, both half = they alternate.
      const v = ritocchiDi(s)['oggetto/specchiato'];
      const modo = v === undefined ? 0 : v === true ? 1 : 2;
      const sx = modo === 0 ? 'g-pieno' : modo === 1 ? '' : 'g-mezzo';
      const dx = modo === 1 ? 'g-pieno' : modo === 0 ? '' : 'g-mezzo';
      h += `<g class="g-specchio" data-maniglia="specchio" transform="translate(${p.specchio.x} ${p.specchio.y})"><rect x="-13" y="-11" width="26" height="22" rx="5"/><path d="M-2 -7 L-10 6 L-2 6 Z" class="${sx}"/><path d="M2 -7 L10 6 L2 6 Z" class="${dx}"/><line x1="0" y1="-9" x2="0" y2="9"/></g>`;
    }
    if (p.dado) h += `<circle class="g-punta" data-maniglia="punta" cx="${p.fine.x}" cy="${p.fine.y}" r="8"/>`;
  }
  // Hand-drawn line: every point of its shape is a handle; its look is its continuity.
  const nome = cosaDi(s);
  const l = nome ? stato.linee[nome] : undefined;
  if (l && 'punti' in l.forma) {
    const tr = trasformaLinea(s, l);
    if (tr)
      l.forma.punti.forEach((pt, i) => {
        const q = aSchermo(tr(pt));
        h += `<g class="g-nodo" data-maniglia="nodo" data-i="${i}" transform="translate(${q.x} ${q.y})">${formaNodo(pt.continuita ?? 'liscio-in-curvatura')}</g>`;
      });
  }
  return h;
}

function formaNodo(c: ContinuitaPunto): string {
  if (c === 'spigolo') return '<rect x="-4.5" y="-4.5" width="9" height="9" transform="rotate(45)"/>';
  if (c === 'liscio') return '<circle r="5"/>';
  return '<circle r="6" class="g-vuoto"/><circle r="2.5"/>';
}

function puntiDado(f: number): string {
  // 1 to 6 pips: how much chance there is.
  const n = Math.max(1, Math.min(6, 1 + Math.round(f * 5)));
  const pos: Record<number, Array<[number, number]>> = {
    1: [[11, 11]],
    2: [[7, 7], [15, 15]],
    3: [[6, 6], [11, 11], [16, 16]],
    4: [[7, 7], [15, 7], [7, 15], [15, 15]],
    5: [[6, 6], [16, 6], [11, 11], [6, 16], [16, 16]],
    6: [[7, 6], [15, 6], [7, 11], [15, 11], [7, 16], [15, 16]],
  };
  return pos[n].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7"/>`).join('');
}

/**
 * Local → sheet for a hand-drawn line: the shape passes through its first and last
 * point, so the copy on the sheet tells where they went (a turn and a shift, never a scale).
 */
function trasformaLinea(s: Sel, l: Linea): ((p: Punto) => Punto) | null {
  const t = trattiDi(s)[0];
  if (!t || !('punti' in l.forma)) return null;
  const pp = l.forma.punti;
  const a = pp[0];
  const b = pp[pp.length - 1];
  const A = t.punti[0];
  const B = t.punti[t.punti.length - 1];
  const ang = Math.atan2(B.y - A.y, B.x - A.x) - Math.atan2(b.y - a.y, b.x - a.x);
  const c = Math.cos(ang);
  const si = Math.sin(ang);
  return (p) => ({ x: A.x + (p.x - a.x) * c - (p.y - a.y) * si, y: A.y + (p.x - a.x) * si + (p.y - a.y) * c });
}

// --- Azioni sui dati ---------------------------------------------------------------

function posaSciolta(cosa: string, dove: Punto, angolo = 0): Sel {
  const id = nuovoNome('p');
  stato.foglio.parti.push({ id, oggetto: cosa, x: dove.x, y: dove.y, angolo });
  return { tipo: 'parte', id };
}

/**
 * The number a rule uses to pick this opening: its place among the openings with the same
 * owner and label (copies of a fan all number their own openings from 1, the rule does not).
 */
function numeroVero(a: (typeof ris.aperture)[number]): number {
  return ris.aperture.filter((x) => x.parte === a.parte && x.etichetta === a.etichetta).indexOf(a) + 1;
}

function posaSuApertura(cosa: string, i: number, come?: Regola['come']): Sel | null {
  const a = ris.aperture[i];
  const chi = padrone(a.percorso + '/x');
  if (!chi) return null;
  const nome = nuovoNome('r');
  stato.foglio.regole.push({
    nome,
    dove: { parte: a.parte, etichetta: a.etichetta, quali: [numeroVero(a)] },
    cosa,
    ...(come ? { come } : {}),
  });
  return { tipo: 'regola', nome };
}

function butta(s: Sel): void {
  const via = new Set<string>([s.tipo === 'parte' ? s.id : s.nome]);
  let cambia = true;
  while (cambia) {
    cambia = false;
    for (const r of stato.foglio.regole)
      if (!via.has(r.nome) && r.dove.parte && via.has(r.dove.parte)) {
        via.add(r.nome);
        cambia = true;
      }
  }
  stato.foglio.parti = stato.foglio.parti.filter((p) => !via.has(p.id));
  stato.foglio.regole = stato.foglio.regole.filter((r) => !via.has(r.nome));
}

/** A hand-drawn gesture → a few points of shape (about every 4 mm, then thinned). */
function semplifica(pts: Punto[]): Punto[] {
  const out: Punto[] = [pts[0]];
  for (const p of pts) if (Math.hypot(p.x - out[out.length - 1].x, p.y - out[out.length - 1].y) > 2.5) out.push(p);
  const last = pts[pts.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  const rdp = (a: Punto[], eps: number): Punto[] => {
    if (a.length < 3) return a;
    const A = a[0];
    const B = a[a.length - 1];
    const L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9;
    let im = 0;
    let dm = 0;
    for (let i = 1; i < a.length - 1; i++) {
      const d = Math.abs((B.x - A.x) * (A.y - a[i].y) - (A.x - a[i].x) * (B.y - A.y)) / L;
      if (d > dm) {
        dm = d;
        im = i;
      }
    }
    if (dm < eps) return [A, B];
    return [...rdp(a.slice(0, im + 1), eps).slice(0, -1), ...rdp(a.slice(im), eps)];
  };
  return rdp(out, 0.5);
}

function nuovaLinea(pts: Punto[], apertura: number | null): Sel | null {
  const p = semplifica(pts);
  if (p.length < 2) return null;
  const nome = nuovoNome('Segno ');
  let origine = p[0];
  let dir = 0;
  if (apertura !== null) {
    origine = ris.aperture[apertura].pos;
    dir = ris.aperture[apertura].dir;
  }
  const c = Math.cos(-dir);
  const s = Math.sin(-dir);
  const locali = p.map((q, i) => {
    const x = (i === 0 ? origine.x : q.x) - origine.x;
    const y = (i === 0 ? origine.y : q.y) - origine.y;
    return { x: x * c - y * s, y: x * s + y * c };
  });
  stato.linee[nome] = { tipo: 'linea', nome, forma: { punti: locali } };
  if (apertura !== null) return posaSuApertura(nome, apertura, { continuita: 'spigolo' });
  return posaSciolta(nome, origine);
}

// --- Gesti ------------------------------------------------------------------------

type Gesto =
  | { tipo: 'nessuno' }
  | { tipo: 'disegna'; pts: Punto[]; apertura: number | null }
  | { tipo: 'sposta'; sel: Sel; da: Punto; x0: number; y0: number; mosso: boolean }
  | { tipo: 'gira'; sel: Sel; perno: Punto; a0: number; ang0: number; mosso: boolean }
  | { tipo: 'punta'; sel: Sel; da: Punto; verso: Punto; di: ValoreNum; gradi: ValoreNum; ora: [number, number] }
  | { tipo: 'dado'; sel: Sel; da: Punto; di: ValoreNum; gradi: ValoreNum; mosso: boolean }
  | { tipo: 'pila'; sel: Sel; da: Punto; asse: Punto; volte: number; mosso: boolean }
  | { tipo: 'nodo'; sel: Sel; i: number; da: Punto; mosso: boolean }
  | { tipo: 'pettine'; sel: Sel; da: Punto; quante: number; mosso: boolean }
  | { tipo: 'ventaglio'; sel: Sel }
  | { tipo: 'pan'; da: Punto; cx: number; cy: number };

let gesto: Gesto = { tipo: 'nessuno' };
let anteprimaDaApertura: number | null = null;

function punto(e: MouseEvent): Punto {
  const r = svg.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

/** The free opening nearest to a screen point, if close enough to snap. */
function aperturaVicina(q: Punto, raggio = 22): number | null {
  let best: number | null = null;
  let d = raggio;
  ris.aperture.forEach((a, i) => {
    if (a.usate >= a.capienza || !padrone(a.percorso + '/x')) return;
    const s = aSchermo(a.pos);
    const dd = Math.hypot(s.x - q.x, s.y - q.y);
    if (dd < d) {
      d = dd;
      best = i;
    }
  });
  return best;
}

function chiDa(el: Element | null): Sel | null {
  const chi = el?.closest('[data-chi]')?.getAttribute('data-chi');
  if (!chi) return null;
  return chi.startsWith('p:') ? { tipo: 'parte', id: chi.slice(2) } : { tipo: 'regola', nome: chi.slice(2) };
}

svg.addEventListener('pointerdown', (e) => {
  const q = punto(e);
  svg.setPointerCapture(e.pointerId);
  const el = e.target as Element;
  if (e.button === 1 || e.button === 2 || e.altKey) {
    gesto = { tipo: 'pan', da: q, cx: vista.cx, cy: vista.cy };
    return;
  }
  const man = el.closest('[data-maniglia]')?.getAttribute('data-maniglia');
  if (man && selezione) {
    const s = selezione;
    if (man === 'punta') {
      const p = prese(s)!;
      prima();
      const di0 = valoreDi(s, 'allunga');
      const g0 = valoreDi(s, 'piega');
      gesto = { tipo: 'punta', sel: s, da: q, verso: p.verso, di: di0, gradi: g0, ora: [di0.fisso ?? 1, g0.fisso ?? 0] };
    } else if (man === 'dado') {
      prima();
      gesto = { tipo: 'dado', sel: s, da: q, di: valoreDi(s, 'allunga'), gradi: valoreDi(s, 'piega'), mosso: false };
    } else if (man === 'pila') {
      prima();
      const r = regolaDi(s)!;
      const pp = prese(s)!;
      const lx = pp.pila!.x - pp.fine.x;
      const ly = pp.pila!.y - pp.fine.y;
      const ll = Math.hypot(lx, ly) || 1;
      gesto = { tipo: 'pila', sel: s, da: q, asse: { x: lx / ll, y: ly / ll }, volte: typeof r.volte === 'number' ? r.volte : 1, mosso: false };
    } else if (man === 'specchio') {
      specchia(s);
      disegna();
      gesto = { tipo: 'nessuno' };
    } else if (man === 'ventaglio') {
      prima();
      gesto = { tipo: 'ventaglio', sel: s };
    } else if (man === 'pettine') {
      prima();
      const l = stato.linee[cosaDi(s)!];
      const q0 = l.aperture?.[0]?.quante;
      gesto = { tipo: 'pettine', sel: s, da: q, quante: typeof q0 === 'number' ? q0 : 0, mosso: false };
    } else if (man === 'nodo') {
      prima();
      gesto = { tipo: 'nodo', sel: s, i: Number(el.closest('[data-i]')!.getAttribute('data-i')), da: q, mosso: false };
    }
    return;
  }
  const gi = el.closest('[data-giunto]')?.getAttribute('data-giunto');
  if (gi !== undefined && gi !== null) {
    // A click on the joint: the next continuity.
    const gp = ris.giunti[Number(gi)];
    const r = stato.foglio.regole.find((x) => x.nome === gp.regola);
    if (r) {
      prima();
      const ordine: Array<Continuita | 'stacco'> = ['liscio', 'spigolo', 'liscio-in-curvatura', 'stacco'];
      const ora = gp.stacco ? 'stacco' : gp.continuita === 'liscio-pari-velocita' ? 'liscio' : gp.continuita;
      const dopo = ordine[(ordine.indexOf(ora) + 1) % ordine.length];
      r.come = { ...(r.come ?? {}), continuita: dopo === 'stacco' ? 'liscio' : dopo, stacco: dopo === 'stacco', distanza: dopo === 'stacco' ? 2 : 0 };
      // A sharp joint that keeps the same direction looks like a smooth one: give it a corner to see.
      if (dopo === 'spigolo' && (r.come.angolo === undefined || r.come.angolo === 0)) r.come.angolo = -60;
      selezione = { tipo: 'regola', nome: r.nome };
      rivaluta();
      disegna();
    }
    return;
  }
  const ap = el.closest('[data-apertura]')?.getAttribute('data-apertura');
  if (ap !== undefined && ap !== null) {
    gesto = { tipo: 'disegna', pts: [ris.aperture[Number(ap)].pos], apertura: Number(ap) };
    anteprimaDaApertura = Number(ap);
    return;
  }
  const chi = chiDa(el);
  if (chi) {
    const cambiata = !stesso(chi, selezione);
    selezione = chi;
    const p = parteDi(chi);
    if (p) gesto = { tipo: 'sposta', sel: chi, da: q, x0: p.x ?? 0, y0: p.y ?? 0, mosso: false };
    else {
      const t = trattiDi(chi)[0];
      const r = regolaDi(chi)!;
      const perno = t ? aSchermo(t.punti[0]) : q;
      const a = r.come?.angolo;
      gesto = { tipo: 'gira', sel: chi, perno, a0: Math.atan2(q.y - perno.y, q.x - perno.x), ang0: typeof a === 'number' ? a : (a as ValoreNum)?.fisso ?? 0, mosso: false };
    }
    if (cambiata) {
      rivaluta();
      disegna();
    }
    return;
  }
  // Empty paper: draw.
  if (selezione) {
    selezione = null;
    rivaluta();
  }
  gesto = { tipo: 'disegna', pts: [aFoglio(q.x, q.y)], apertura: null };
  disegna();
});

svg.addEventListener('pointermove', (e) => {
  const q = punto(e);
  switch (gesto.tipo) {
    case 'pan':
      vista.cx = gesto.cx - (q.x - gesto.da.x) / vista.z;
      vista.cy = gesto.cy + (q.y - gesto.da.y) / vista.z;
      disegna();
      return;
    case 'disegna':
      gesto.pts.push(aFoglio(q.x, q.y));
      anteprima = { pts: gesto.pts };
      disegna();
      return;
    case 'sposta': {
      if (!gesto.mosso && Math.hypot(q.x - gesto.da.x, q.y - gesto.da.y) < 3) return;
      if (!gesto.mosso) prima();
      gesto.mosso = true;
      const p = parteDi(gesto.sel)!;
      p.x = gesto.x0 + (q.x - gesto.da.x) / vista.z;
      p.y = gesto.y0 - (q.y - gesto.da.y) / vista.z;
      rivaluta();
      disegna();
      sopraCestino(e);
      return;
    }
    case 'gira': {
      const a = Math.atan2(q.y - gesto.perno.y, q.x - gesto.perno.x);
      if (!gesto.mosso && Math.abs(a - gesto.a0) < 0.03) return;
      if (!gesto.mosso) prima();
      gesto.mosso = true;
      let d = -(a - gesto.a0) * (180 / Math.PI);
      d = ((d + 540) % 360) - 180;
      const r = regolaDi(gesto.sel)!;
      const cont = r.come?.continuita ?? 'liscio';
      r.come = { ...(r.come ?? {}), angolo: Math.round(gesto.ang0 + d), continuita: cont === 'liscio' || cont === 'liscio-in-curvatura' ? 'spigolo' : cont };
      rivaluta();
      disegna();
      sopraCestino(e);
      return;
    }
    case 'punta': {
      // The tip follows the pointer: length and bend are found so that the end of the
      // line lands where the pointer is (a few Newton steps on the real evaluation).
      const g = gesto;
      const meta = aFoglio(q.x, q.y);
      const fine = (di: number, gr: number): Punto | null => {
        scriviValore(g.sel, 'allunga', { ...g.di, fisso: di });
        scriviValore(g.sel, 'piega', { ...g.gradi, fisso: gr });
        const r = valuta(libreria(), 'Foglio', stato.seme);
        const t = r.tratti.find((t) => t.percorso.split('/').length === 2 && stesso(padrone(t.percorso), g.sel));
        return t ? t.punti[t.punti.length - 1] : null;
      };
      let [di, gr] = g.ora;
      for (let it = 0; it < 3; it++) {
        const e0 = fine(di, gr);
        if (!e0) break;
        const fx = e0.x - meta.x;
        const fy = e0.y - meta.y;
        if (Math.hypot(fx, fy) < 0.05) break;
        const hd = Math.max(0.01, di * 0.02);
        const e1 = fine(di + hd, gr)!;
        const e2 = fine(di, gr + 1)!;
        const a11 = (e1.x - e0.x) / hd;
        const a21 = (e1.y - e0.y) / hd;
        const a12 = e2.x - e0.x;
        const a22 = e2.y - e0.y;
        const det = a11 * a22 - a12 * a21;
        if (Math.abs(det) < 1e-9) break;
        let sd = -(a22 * fx - a12 * fy) / det;
        let sg = -(-a21 * fx + a11 * fy) / det;
        sd = Math.max(-di * 0.4, Math.min(di * 0.5, sd));
        sg = Math.max(-45, Math.min(45, sg));
        di = Math.max(0.2, di + sd);
        gr += sg;
      }
      g.ora = [di, gr];
      scriviValore(g.sel, 'allunga', { ...g.di, fisso: +di.toFixed(2) });
      scriviValore(g.sel, 'piega', { ...g.gradi, fisso: Math.round(gr) });
      rivaluta();
      disegna();
      return;
    }
    case 'dado': {
      const d = Math.hypot(q.x - gesto.da.x, q.y - gesto.da.y);
      if (d > 3) gesto.mosso = true;
      const f = Math.min(1, d / 140);
      scriviValore(gesto.sel, 'allunga', { ...gesto.di, caso: +((gesto.di.fisso ?? 1) * 0.35 * f).toFixed(2) });
      scriviValore(gesto.sel, 'piega', { ...gesto.gradi, caso: Math.round(60 * f) });
      rivaluta();
      disegna();
      return;
    }
    case 'pila': {
      const d = Math.hypot(q.x - gesto.da.x, q.y - gesto.da.y);
      if (d > 3) gesto.mosso = true;
      const r = regolaDi(gesto.sel)!;
      // Along its axis: away from the line = more copies, back towards it = fewer.
      const lungo = (q.x - gesto.da.x) * gesto.asse.x + (q.y - gesto.da.y) * gesto.asse.y;
      const volte = Math.max(1, Math.min(24, gesto.volte + Math.round(lungo / 24)));
      if (volte !== r.volte) {
        r.volte = volte;
        rivaluta();
        disegna();
      }
      return;
    }
    case 'pettine': {
      // Pull the comb: more teeth = more openings along the line, looking up from it.
      const d = Math.hypot(q.x - gesto.da.x, q.y - gesto.da.y);
      if (d > 3) gesto.mosso = true;
      const quante = Math.max(0, Math.min(40, gesto.quante + Math.round(d / 22)));
      const l = stato.linee[cosaDi(gesto.sel)!];
      const ora = l.aperture?.[0]?.quante ?? 0;
      if (quante !== ora) {
        l.aperture = quante ? [{ etichetta: 'lungo', quante, da: 8, a: 92, direzione: 90 }] : undefined;
        rivaluta();
        disegna();
      }
      return;
    }
    case 'nodo': {
      if (Math.hypot(q.x - gesto.da.x, q.y - gesto.da.y) > 3) gesto.mosso = true;
      if (!gesto.mosso) return;
      const l = stato.linee[cosaDi(gesto.sel)!];
      if (!l || !('punti' in l.forma)) return;
      const pts = l.forma.punti;
      // Inverse of the line's placement, from its two ends (the first point stays put).
      if (gesto.i === 0) return;
      const t = trattiDi(gesto.sel)[0];
      const a = pts[0];
      const b = pts[pts.length - 1];
      const A = t.punti[0];
      const B = t.punti[t.punti.length - 1];
      const ang = Math.atan2(B.y - A.y, B.x - A.x) - Math.atan2(b.y - a.y, b.x - a.x);
      const f = aFoglio(q.x, q.y);
      const c = Math.cos(-ang);
      const s = Math.sin(-ang);
      const dx = f.x - A.x;
      const dy = f.y - A.y;
      pts[gesto.i] = { ...pts[gesto.i], x: a.x + dx * c - dy * s, y: a.y + dx * s + dy * c };
      rivaluta();
      disegna();
      return;
    }
    default:
      if (trascinaPezzo) return;
  }
});

svg.addEventListener('pointerup', (e) => {
  const g = gesto;
  gesto = { tipo: 'nessuno' };
  anteprima = null;
  const dentro = anteprimaDaApertura;
  anteprimaDaApertura = null;
  if (g.tipo === 'disegna') {
    let lung = 0;
    for (let i = 1; i < g.pts.length; i++) lung += Math.hypot(g.pts[i].x - g.pts[i - 1].x, g.pts[i].y - g.pts[i - 1].y);
    if (lung * vista.z > 12) {
      prima();
      selezione = nuovaLinea(g.pts, dentro);
      rivaluta();
    }
    disegna();
    return;
  }
  if ((g.tipo === 'sposta' || g.tipo === 'gira') && !g.mosso) {
    const ora = performance.now();
    if (ultimoClic && stesso(ultimoClic.chi, g.sel) && ora - ultimoClic.t < 400) {
      specchia(g.sel);
      ultimoClic = null;
    } else ultimoClic = { chi: g.sel, t: ora };
  }
  if ((g.tipo === 'sposta' || g.tipo === 'gira') && g.mosso && suCestino(e)) {
    butta(g.sel);
    selezione = null;
    rivaluta();
  }
  if (g.tipo === 'pila' || g.tipo === 'punta') assicuraVisibile();
  if (g.tipo === 'pettine' && !g.mosso) {
    // A click on the comb: back to no openings along the line.
    const l = stato.linee[cosaDi(g.sel)!];
    l.aperture = undefined;
    rivaluta();
  }
  if (g.tipo === 'ventaglio') {
    const r = regolaDi(g.sel)!;
    const tutte = r.dove.quali === undefined || r.dove.quali === 'tutte';
    const n = ris.giunti.find((x) => x.regola === r.nome)?.apertura ?? 1;
    // (giunto.apertura is already counted the evaluator's way)
    r.dove = { ...r.dove, quali: tutte ? [n] : 'tutte' };
    rivaluta();
    assicuraVisibile();
  }
  if (g.tipo === 'dado' && !g.mosso) {
    stato.seme = Math.random().toString(36).slice(2, 7);
    rivaluta();
  }
  if (g.tipo === 'nodo' && !g.mosso) {
    const l = stato.linee[cosaDi(g.sel)!];
    if (l && 'punti' in l.forma) {
      const giro: ContinuitaPunto[] = ['liscio-in-curvatura', 'liscio', 'spigolo'];
      const p = l.forma.punti[g.i];
      p.continuita = giro[(giro.indexOf(p.continuita ?? 'liscio-in-curvatura') + 1) % 3];
      rivaluta();
    }
  }
  cestino.classList.remove('g-pronto');
  disegna();
});

svg.addEventListener('contextmenu', (e) => e.preventDefault());

// Double click on a piece: it turns the other way; again, the copies alternate; again, back.
// (Counted by hand: the drawing is redrawn on every press, so the browser's own dblclick never fires.)
let ultimoClic: { chi: Sel; t: number } | null = null;
/**
 * Double click on a whole drawing: it opens. Its parts and rules become the sheet's own,
 * one level down (an object inside it opens with another double click).
 */
function apri(chi: Sel): boolean {
  const p = parteDi(chi);
  const def = p ? libreria()[p.oggetto] : undefined;
  if (!p || !def || def.tipo !== 'oggetto') return false;
  prima();
  const nomi = new Map<string, string>();
  for (const q of def.parti) nomi.set(q.id, nuovoNome('p'));
  for (const r of def.regole) nomi.set(r.nome, nuovoNome('r'));
  const a = (p.angolo ?? 0) * (Math.PI / 180);
  const c = Math.cos(a);
  const si = Math.sin(a);
  stato.foglio.parti = stato.foglio.parti.filter((x) => x !== p);
  for (const q of def.parti) {
    const x = q.x ?? 0;
    const y = q.y ?? 0;
    stato.foglio.parti.push({
      ...structuredClone(q),
      id: nomi.get(q.id)!,
      x: (p.x ?? 0) + x * c - y * si,
      y: (p.y ?? 0) + x * si + y * c,
      angolo: (q.angolo ?? 0) + (p.angolo ?? 0),
    });
  }
  for (const r of def.regole) {
    const copia = structuredClone(r);
    copia.nome = nomi.get(r.nome)!;
    if (copia.dove.parte) copia.dove.parte = nomi.get(copia.dove.parte) ?? copia.dove.parte;
    stato.foglio.regole.push(copia);
  }
  // Whatever pointed at the closed drawing now points at its first part.
  for (const r of stato.foglio.regole) if (r.dove.parte === p.id) r.dove.parte = nomi.get(def.parti[0]?.id) ?? r.dove.parte;
  selezione = null;
  rivaluta();
  assicuraVisibile();
  return true;
}

function specchia(chi: Sel): void {
  if (apri(chi)) return;
  prima();
  const rit = ritocchiDi(chi);
  const ora = rit['oggetto/specchiato'];
  if (ora === undefined) rit['oggetto/specchiato'] = true;
  else if (ora === true && chi.tipo === 'regola') rit['oggetto/specchiato'] = { turno: [false, true] };
  else delete rit['oggetto/specchiato'];
  selezione = chi;
  rivaluta();
}

svg.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const q = punto(e);
    const prima = aFoglio(q.x, q.y);
    vista.z = Math.max(1, Math.min(60, vista.z * Math.exp(-e.deltaY * 0.0015)));
    const dopo = aFoglio(q.x, q.y);
    vista.cx += prima.x - dopo.x;
    vista.cy += prima.y - dopo.y;
    disegna();
  },
  { passive: false },
);

function suCestino(e: PointerEvent): boolean {
  const r = cestino.getBoundingClientRect();
  return e.clientX >= r.left - 10 && e.clientX <= r.right + 10 && e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10;
}
function sopraCestino(e: PointerEvent): void {
  cestino.classList.toggle('g-pronto', suCestino(e));
}

window.addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && selezione) {
    prima();
    butta(selezione);
    selezione = null;
    rivaluta();
    disegna();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    e.shiftKey ? rifai() : annulla();
  } else if (e.key === 'Escape') {
    selezione = null;
    rivaluta();
    disegna();
  }
});

function annulla(): void {
  const s = indietro.pop();
  if (!s) return;
  avanti.push(JSON.stringify(stato));
  stato = JSON.parse(s) as Stato;
  selezione = null;
  rivaluta();
  disegna();
}
function rifai(): void {
  const s = avanti.pop();
  if (!s) return;
  indietro.push(JSON.stringify(stato));
  stato = JSON.parse(s) as Stato;
  selezione = null;
  rivaluta();
  disegna();
}

// --- Barra ---------------------------------------------------------------------

app.querySelector('.g-barra')!.addEventListener('click', (e) => {
  const az = (e.target as Element).closest('[data-az]')?.getAttribute('data-az');
  if (az === 'indietro') annulla();
  if (az === 'avanti') rifai();
  if (az === 'seme') {
    stato.seme = Math.random().toString(36).slice(2, 7);
    rivaluta();
    disegna();
  }
  if (az === 'adatta') adatta();
  if (az === 'vuoto') {
    prima();
    stato = { ...vuoto(), conta: stato.conta };
    vista.cx = 0;
    vista.cy = 0;
    vista.z = 6;
    selezione = null;
    rivaluta();
    disegna();
  }
});

/** After something new lands on the sheet: if any of it falls outside the window, zoom out to show it all. */
function assicuraVisibile(): void {
  const fuori = ris.tratti.some((t) =>
    t.punti.some((p) => {
      const q = aSchermo(p);
      return q.x < 20 || q.x > W - 20 || q.y < 70 || q.y > H - 100;
    }),
  );
  if (fuori) adatta();
}

function adatta(): void {
  const pts = ris.tratti.flatMap((t) => t.punti);
  if (!pts.length) {
    vista.cx = 0;
    vista.cy = 0;
    vista.z = 6;
    disegna();
    return;
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  vista.cx = (x0 + x1) / 2;
  vista.cy = (y0 + y1) / 2;
  vista.z = Math.max(1, Math.min(40, 0.7 * Math.min(W / Math.max(10, x1 - x0), (H - 120) / Math.max(10, y1 - y0))));
  disegna();
}

// --- Vassoio ---------------------------------------------------------------------

/** A loose piece lands as its picture in the tray shows it: lines standing up, whole drawings as drawn. */
const angoloDiPosa = (nome: string): number => (INTERI.includes(nome) || nome === 'Puntino' ? 0 : 90);

function miniatura(nome: string): string {
  const r = valuta(BASE, nome, 'a');
  const a = angoloDiPosa(nome) * (Math.PI / 180);
  const gira = (p: Punto): Punto => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
  for (const t of r.tratti) t.punti = t.punti.map(gira);
  const pts = r.tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti);
  if (!pts.length) return '';
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = 40 / Math.max(x1 - x0, y1 - y0, 1.5);
  const ox = 26 - ((x0 + x1) / 2) * s;
  const oy = 26 + ((y0 + y1) / 2) * s;
  const d = r.tratti
    .filter((t) => !t.costruzione)
    .map((t) => t.punti.map((p, i) => `${i ? 'L' : 'M'}${(ox + p.x * s).toFixed(1)} ${(oy - p.y * s).toFixed(1)}`).join(''))
    .join('');
  // A dot is drawn as a dot.
  const punto = nome === 'Puntino' ? '<circle cx="26" cy="26" r="2.6" fill="currentColor"/>' : '';
  return `<svg viewBox="0 0 52 52" width="52" height="52"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>${punto}</svg>`;
}

vassoio.innerHTML =
  VASSOIO.map((p, i) => `${i && VASSOIO[i - 1].gruppo !== p.gruppo ? '<span class="g-sep"></span>' : ''}<div class="g-pezzo" data-pezzo="${p.nome}" title="${p.nome}">${miniatura(p.nome)}</div>`).join('') +
  '<span class="g-sep"></span>' +
  INTERI.map((n) => `<div class="g-pezzo g-intero" data-pezzo="${n}" title="${n}">${miniatura(n)}</div>`).join('');

let fantasma: HTMLDivElement | null = null;

// Hovering a piece of the tray: the openings where it could go light up.
vassoio.addEventListener('pointerover', (e) => svg.classList.toggle('g-invito', !!(e.target as Element).closest('[data-pezzo]')));
vassoio.addEventListener('pointerleave', () => svg.classList.remove('g-invito'));

vassoio.addEventListener('pointerdown', (e) => {
  const el = (e.target as Element).closest('[data-pezzo]');
  if (!el) return;
  e.preventDefault();
  trascinaPezzo = el.getAttribute('data-pezzo');
  fantasma = document.createElement('div');
  fantasma.className = 'g-fantasma';
  fantasma.innerHTML = el.innerHTML;
  document.body.appendChild(fantasma);
  muoviFantasma(e);
  disegna();
});

function muoviFantasma(e: PointerEvent): void {
  if (!fantasma) return;
  fantasma.style.left = `${e.clientX - 26}px`;
  fantasma.style.top = `${e.clientY - 26}px`;
}

window.addEventListener('pointermove', (e) => {
  if (!trascinaPezzo) return;
  muoviFantasma(e);
  const q = punto(e);
  const i = aperturaVicina(q, 30);
  const nuova = i === null ? null : aSchermo(ris.aperture[i].pos);
  if (JSON.stringify(nuova) !== JSON.stringify(calamita)) {
    calamita = nuova;
    disegna();
  }
});

window.addEventListener('pointerup', (e) => {
  if (!trascinaPezzo) return;
  const cosa = trascinaPezzo;
  trascinaPezzo = null;
  fantasma?.remove();
  fantasma = null;
  calamita = null;
  const r = svg.getBoundingClientRect();
  if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && !(e.target as Element).closest('.g-vassoio')) {
    const q = punto(e);
    const i = aperturaVicina(q, 30);
    prima();
    // Dropped on a piece that a rule attached: that rule now takes the pieces in turn.
    const sotto = chiDa(document.elementFromPoint(e.clientX, e.clientY));
    const regola = sotto && i === null ? regolaDi(sotto) : undefined;
    if (regola && !INTERI.includes(cosa)) {
      const ora = typeof regola.cosa === 'string' ? [regola.cosa] : regola.cosa && typeof regola.cosa === 'object' && 'turno' in regola.cosa ? (regola.cosa.turno as string[]) : [];
      regola.cosa = { turno: [...ora, cosa] };
      selezione = sotto;
    } else
      selezione = i !== null ? posaSuApertura(cosa, i) : posaSciolta(cosa, aFoglio(q.x, q.y), angoloDiPosa(cosa));
    rivaluta();
    assicuraVisibile();
  }
  disegna();
});

// --- Avvio -------------------------------------------------------------------------

new ResizeObserver(() => disegna()).observe(svg);
rivaluta();
disegna();
if (ris.tratti.length) adatta();

/** For the trial scripts: the state and a way to find things on screen. */
(window as unknown as { __GESTI__: unknown }).__GESTI__ = {
  stato: () => stato,
  ris: () => ris,
  aSchermo,
  vista,
  selezione: () => selezione,
  adatta,
};
