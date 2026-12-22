/**
 * La tela: tante copie dei miei oggetti su un piano senza bordi, e il foglio
 * che ne inquadra un pezzo.
 *
 * Ogni copia e' una parte di un unico `Oggetto` della grammatica (`componi`), e
 * i dadi di una parte dipendono solo dal suo nome. Quindi una copia si puo'
 * calcolare da sola e tenere: si rifa' solo quella che cambia, e l'insieme e' lo
 * stesso che uscirebbe calcolandole tutte.
 */

import { valuta, type Libreria, type Linea, type Oggetto, type Parte, type Punto, type Ritocchi } from '../core/grammatica';
import { hashSeed, mulberry32 } from '../core/prng';
import type { PenStrategyId, Stroke } from '../core/types';
import { arco, percorri, piegaVerso, type Anello, type Posa } from './arco';
import { IN_SU, chiE, type TrattoDelSegno } from './calcolo';
import { indirizzo, mosse, numero, type Mossa } from './modello';

const RAD = Math.PI / 180;

/** Quello che e' stato deciso a mano per una copia sola. Il resto lo decide la regola. */
export interface CopiaAMano {
  /** Da dove nasce: x sulla tela, mm. */
  base?: number;
  /** Anche l'altezza, se l'ha spostata Gio. */
  baseY?: number;
  /** Dove sta la testa, mm. Una testa messa a mano non si sposta piu' da sola. */
  testa?: [number, number];
  grandezza?: number;
  /** Gradi in piu' rispetto alla regola. */
  gira?: number;
  /** Un altro tiro di dado solo per lei. */
  seme?: number;
  /** Tolta dalla tela. */
  via?: boolean;
  /** Messa a mano in un punto della tela: non nasce dalla terra. */
  posata?: { oggetto: string; x: number; y: number };
}

export interface Foglio {
  larghezza: number;
  altezza: number;
  /** Dove sta sulla tela l'angolo in basso a sinistra del foglio. */
  x?: number;
  y?: number;
  /** Nessun foglio: si vede e si esporta tutta la tela. */
  senza?: boolean;
  /** Le teste restano dentro il foglio. */
  dentro?: boolean;
  /** L'area di partenza, in mm sulla tela: una linea (`alto` 0) o una fascia. */
  terra: { x0: number; x1: number; y: number; alto: number };
  quante: number;
  seme: number;
  /** Quanto e' irregolare la fila: posti e direzioni (0 = tutto regolare). Quanto varia un oggetto lo dice l'oggetto. */
  diversi: number;
  /** Meta' delle copie si vede allo specchio. */
  specchi?: boolean;
  /** Le teste non si toccano. */
  siScansano: boolean;
  /** Quali miei oggetti crescono qui. Vuoto = quello aperto. */
  insieme: string[];
  /** Per numero: da 0 quelle della fila, da 1000 quelle posate a mano. */
  copie: Record<number, CopiaAMano>;
}
export const POSATE = 1000;

export interface CopiaSulFoglio {
  k: number;
  tratti: TrattoDelSegno[];
  strokes: Stroke[];
  /** Quale dei miei oggetti e'. */
  segno: string;
  /** Dove nasce, e il cerchio della sua testa. */
  base: Punto;
  testa: Punto & { r: number };
  /** Ha una testa in cima a uno stelo morbido: tirandola lo stelo si piega. */
  piegabile: boolean;
  /** Linee gia' giuste ma non ancora passate dal motore: vanno bene per guardare, non per l'inchiostro. */
  bozza?: boolean;
}

const cerchio = (punti: Punto[]): Punto & { r: number } => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of punti) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2 };
};

/** Le mosse in cima allo stelo, prima della prima che resta rigida. */
function quanteMorbide(m: Mossa[]): number {
  let n = 0;
  while (n < m.length && m[n].morbida) n++;
  return n;
}

// --- La regola: chi nasce, dove, girato come -------------------------------------------

interface Nata {
  k: number;
  id: string;
  parte: Parte;
}

const tiro = (f: Foglio, k: number, cosa: string): number => mulberry32(hashSeed(`foglio ${f.seme}|${k}|${cosa}`))();

/** Una riga per ogni copia: e' tutto quello che la regola decide. Il numero di una copia non cambia chi e' ne' come varia. */
export function nascite(segni: string[], f: Foglio): Nata[] {
  const fuori: Nata[] = [];
  const n = Math.max(0, Math.round(f.quante));
  const { x0, x1, y, alto } = f.terra;
  const una = (k: number, id: string, x: number, yy: number, angolo: number, specchio: boolean): void => {
    const c = f.copie[k] ?? {};
    fuori.push({
      k,
      id,
      parte: {
        id: `copia ${k + 1}`,
        oggetto: id,
        x: c.base ?? x,
        y: c.baseY ?? yy,
        angolo: angolo + (c.gira ?? 0),
        ritocchi: {
          'oggetto/seme': `${f.seme} · ${k}${c.seme ? ` · ${c.seme}` : ''}`,
          ...(specchio ? { 'oggetto/specchiato': true } : {}),
          ...(c.grandezza !== undefined ? { 'oggetto/grandezza': c.grandezza } : {}),
        },
      },
    });
  };
  for (let k = 0; k < n && segni.length; k++) {
    if (f.copie[k]?.via) continue;
    const u = (k + 0.5 + (tiro(f, k, 'posto') - 0.5) * 0.7 * f.diversi) / n;
    una(k, segni[Math.min(segni.length - 1, Math.floor(tiro(f, k, 'chi') * segni.length))], x0 + (x1 - x0) * u, y + alto * tiro(f, k, 'alto'), IN_SU + (tiro(f, k, 'verso') * 2 - 1) * 14 * f.diversi, (f.specchi ?? true) && tiro(f, k, 'specchio') < 0.5);
  }
  for (const [chiave, c] of Object.entries(f.copie)) if (c.posata && !c.via) una(Number(chiave), c.posata.oggetto, c.posata.x, c.posata.y, IN_SU, false);
  return fuori;
}

/** Tutta la tela scritta nella grammatica: un oggetto le cui parti sono le copie. */
export const componi = (nate: Nata[], singoli: Record<number, Ritocchi> = {}): Oggetto => ({
  tipo: 'oggetto',
  nome: 'Tela',
  parti: nate.map((q) => (singoli[q.k] ? { ...q.parte, ritocchi: { ...q.parte.ritocchi, ...singoli[q.k] } } : q.parte)),
  regole: [],
});
const TELA = '§tela';

// --- Una copia per volta -----------------------------------------------------------------

/** La copia come nasce, prima di scansarsi. */
interface Prima {
  tratti: TrattoDelSegno[];
  strokes: Stroke[];
  testa: Punto & { r: number };
  haTesta: boolean;
  /** Lo stelo che si puo' piegare: da dove parte e i suoi archi. */
  da: Posa;
  stelo: Array<Extract<Anello, { morbida: true }> & { m: Mossa; base: number }>;
  specchio: number;
}

function calcola(lib: Libreria, nata: Nata, ritocchi: Ritocchi | undefined, penna: PenStrategyId | undefined, spiega: boolean) {
  const r = valuta({ ...lib, [TELA]: componi([nata], ritocchi ? { [nata.k]: ritocchi } : {}) }, TELA, { seme: 'tela', penna, spiega });
  const dentro = `${TELA}/${nata.parte.id}`;
  return { r, dentro, tratti: r.tratti.filter((t) => !t.costruzione).map((t) => ({ ...t, ...chiE(t.percorso, `${dentro}/`) })) };
}

function nasce(lib: Libreria, nata: Nata, penna?: PenStrategyId): Prima {
  const segno = lib[nata.id] as Oggetto;
  const elenco = mosse(lib, segno);
  const { r, dentro, tratti } = calcola(lib, nata, undefined, penna, true);
  const valori = new Map(r.valori.map((v) => [`${v.percorso}|${v.indirizzo}`, v.valore]));
  const quante = quanteMorbide(elenco);
  const specchio = (nata.parte.ritocchi?.['oggetto/specchiato'] === true) !== (segno.specchiato === true) ? -1 : 1;
  const rigidi = new Set(elenco.slice(quante).map((m) => m.id));
  const inTesta = tratti.filter((t) => rigidi.has(t.mossa));
  const da: Posa = { x: numero(nata.parte.x), y: numero(nata.parte.y), dir: (numero(nata.parte.angolo) + numero(segno.parti[0]?.angolo) * specchio) * RAD };
  const G = numero(nata.parte.ritocchi?.['oggetto/grandezza'], 1) * numero(segno.grandezza, 1);
  const stelo = elenco.slice(0, quante).map((m) => {
    const def = lib[m.cosa] as Linea;
    const base = G * ('punti' in def.forma ? Math.hypot(def.forma.punti[1].x - def.forma.punti[0].x, def.forma.punti[1].y - def.forma.punti[0].y) : 10);
    const letto = (variabile: string, altrimenti: number): number => {
      const v = valori.get(`${m.sede === 'parte' ? `${dentro}/${m.id}` : `${dentro}/${m.id}.0.0`}|${variabile}`);
      return typeof v === 'number' ? v : altrimenti;
    };
    return { morbida: true as const, m, base, l: letto('passaggi/allunga/di', (m.l * G) / base) * base, g: letto('passaggi/piega/gradi', m.g) * specchio, prima: m.passaggio === 'spigolo' ? m.angolo * RAD * specchio : 0 };
  });
  const punta = percorri(da, stelo);
  const tutti = inTesta.flatMap((t) => t.punti);
  return { tratti, strokes: r.strokes, da, stelo, specchio, haTesta: tutti.length > 0, testa: tutti.length ? cerchio(tutti) : { x: punta.x, y: punta.y, r: 2 } };
}

/** Lo stelo si piega per portare la testa di `dx, dy`: i suoi archi nuovi, e i ritocchi che li scrivono. */
function piega(p: Prima, dx: number, dy: number): { archi: Array<Extract<Anello, { morbida: true }>>; ritocchi: Ritocchi } {
  const sola = p.stelo.length === 1;
  const catena: Anello[] = sola ? [{ ...p.stelo[0], l: p.stelo[0].l / 2, g: p.stelo[0].g / 2 }, { ...p.stelo[0], l: p.stelo[0].l / 2, g: p.stelo[0].g / 2, prima: 0 }] : p.stelo;
  const f0 = percorri(p.da, catena);
  const archi = piegaVerso(p.da, catena, { x: f0.x + dx, y: f0.y + dy }).catena as Array<Extract<Anello, { morbida: true }>>;
  const ritocchi: Ritocchi = {};
  if (sola) {
    const { m, base } = p.stelo[0];
    const [a, b] = archi;
    const u = a.l / (a.l + b.l);
    // Due meta' che girano diverso: lo stesso "Piega", con il grafico di dove gira.
    const ka = (a.g / a.l) * p.specchio;
    const kb = (b.g / b.l) * p.specchio;
    ritocchi[indirizzo(m, 'passaggi/allunga/di')] = (a.l + b.l) / base;
    ritocchi[indirizzo(m, 'passaggi/piega/gradi')] = Math.abs(a.g) + Math.abs(b.g);
    ritocchi[indirizzo(m, 'passaggi/piega/lungo')] = [[0, ka], [Math.max(0.01, u - 0.02), ka], [Math.min(0.99, u + 0.02), kb], [1, kb]].map(([x, v]) => ({ u: x, v, continuity: 'C0', spanMode: 'linear' }));
  } else
    archi.forEach((a, j) => {
      const { m, base } = p.stelo[j];
      ritocchi[indirizzo(m, 'passaggi/allunga/di')] = a.l / base;
      ritocchi[indirizzo(m, 'passaggi/piega/gradi')] = a.g * p.specchio;
    });
  return { archi, ritocchi };
}

/** La copia piegata senza passare dal motore: gli archi si ricampionano, la testa trasla, i rami seguono il loro punto. */
function bozza(p: Prima, archi: Array<Extract<Anello, { morbida: true }>>, dx: number, dy: number): TrattoDelSegno[] {
  const vecchi = p.stelo.length === 1 ? null : new Map(p.stelo.map((s, i) => [s.m.id, i]));
  const pose: Posa[] = [];
  let q = p.da;
  for (const a of archi) {
    q = { ...q, dir: q.dir + a.prima };
    pose.push(q);
    q = arco(q, a.l, a.g);
  }
  /** La posa a `u` lungo una mossa dello stelo, com'e' adesso. */
  const lungo = (mossa: string, u: number): Posa | null => {
    if (vecchi) {
      const i = vecchi.get(mossa);
      return i === undefined ? null : arco(pose[i], archi[i].l, archi[i].g, u);
    }
    if (mossa !== p.stelo[0].m.id) return null;
    const s = u * (archi[0].l + archi[1].l);
    return s <= archi[0].l ? arco(pose[0], archi[0].l, archi[0].g, s / archi[0].l) : arco(pose[1], archi[1].l, archi[1].g, (s - archi[0].l) / archi[1].l);
  };
  let da: Posa = p.da;
  const prima = new Map<string, Posa>();
  for (const s of p.stelo) {
    da = { ...da, dir: da.dir + s.prima };
    prima.set(s.m.id, da);
    da = arco(da, s.l, s.g);
  }
  return p.tratti.map((t) => {
    const suo = p.stelo.find((s) => s.m.id === t.mossa);
    if (!suo) return { ...t, punti: t.punti.map((x) => ({ x: x.x + dx, y: x.y + dy })) };
    if (!t.ramo) return { ...t, punti: t.punti.map((_, i) => lungo(t.mossa, i / Math.max(1, t.punti.length - 1)) as Punto) };
    const da0 = prima.get(t.mossa) as Posa;
    let u = 0;
    let d = Infinity;
    for (let i = 0; i <= 24; i++) {
      const x = arco(da0, suo.l, suo.g, i / 24);
      const e = Math.hypot(x.x - t.punti[0].x, x.y - t.punti[0].y);
      if (e < d) [d, u] = [e, i / 24];
    }
    const [a, b] = [arco(da0, suo.l, suo.g, u), lungo(t.mossa, u) as Posa];
    const [c, s] = [Math.cos(b.dir - a.dir), Math.sin(b.dir - a.dir)];
    return { ...t, punti: t.punti.map((x) => ({ x: b.x + (x.x - a.x) * c - (x.y - a.y) * s, y: b.y + (x.x - a.x) * s + (x.y - a.y) * c })) };
  });
}

/** Allontana i cerchi che si toccano. Quelle `ferme` non si spostano. */
export function scansa(c: Array<{ x: number; y: number; r: number }>, area: { x0: number; y0: number; x1: number; y1: number }, ferma: (i: number) => boolean, margine = 1.5): void {
  for (let giro = 0; giro < 80; giro++) {
    let mosso = false;
    for (let i = 0; i < c.length; i++) {
      for (let j = i + 1; j < c.length; j++) {
        const [a, b] = [c[i], c[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const R = a.r + b.r + margine;
        if (Math.abs(dx) > R || Math.abs(dy) > R) continue;
        const d = Math.hypot(dx, dy) || 1e-3;
        const o = R - d;
        if (o <= 0.01) continue;
        if (ferma(i) && ferma(j)) continue;
        mosso = true;
        const quota = ferma(i) ? 0 : ferma(j) ? 1 : 0.5;
        a.x -= (dx / d) * o * quota;
        a.y -= (dy / d) * o * quota;
        b.x += (dx / d) * o * (1 - quota);
        b.y += (dy / d) * o * (1 - quota);
      }
    }
    for (const [i, q] of c.entries()) {
      if (ferma(i)) continue;
      q.x = area.x1 - area.x0 > 2 * q.r ? Math.min(area.x1 - q.r, Math.max(area.x0 + q.r, q.x)) : (area.x0 + area.x1) / 2;
      q.y = area.y1 - area.y0 > 2 * q.r ? Math.min(area.y1 - q.r, Math.max(area.y0 + q.r, q.y)) : (area.y0 + area.y1) / 2;
    }
    if (!mosso) break;
  }
}

interface Voce {
  /** Da cosa dipende la copia com'e' nata. */
  chiave: string;
  oggetti: unknown;
  prima: Prima;
  /** La copia piegata e passata dal motore, e per quale spostamento. */
  vera?: { chiave: string; tratti: TrattoDelSegno[]; strokes: Stroke[] };
}

/**
 * Le copie tenute pronte. `aggiorna` non ferma mai la pagina: lavora per un
 * po' di millesimi, di chi non e' ancora pronto lascia l'ultima versione, e dice
 * se resta da fare.
 */
export class Tela {
  private voci = new Map<number, Voce>();
  copie: CopiaSulFoglio[] = [];
  daFinire = false;

  aggiorna(lib: Libreria, oggetti: unknown, segni: string[], f: Foglio, penna: PenStrategyId | undefined, tempo = Infinity): void {
    const t0 = performance.now();
    const scaduto = (): boolean => performance.now() - t0 > tempo;
    const nate = nascite(segni, f).filter((q) => lib[q.id]);
    const vive = new Set(nate.map((q) => q.k));
    for (const k of this.voci.keys()) if (!vive.has(k)) this.voci.delete(k);
    const chiavi = new Map(nate.map((q) => [q.k, `${penna}|${JSON.stringify(q.parte)}`]));
    let fatte = 0;
    this.daFinire = false;
    // Prima chi non c'e' ancora, poi chi e' rimasto indietro.
    const vecchia = (q: Nata): boolean => {
      const v = this.voci.get(q.k);
      return !v || v.chiave !== chiavi.get(q.k) || v.oggetti !== oggetti;
    };
    for (const q of [...nate.filter((x) => !this.voci.has(x.k)), ...nate.filter((x) => this.voci.has(x.k) && vecchia(x))]) {
      if (fatte > 0 && scaduto()) {
        this.daFinire = true;
        break;
      }
      this.voci.set(q.k, { chiave: chiavi.get(q.k) as string, oggetti, prima: nasce(lib, q, penna) });
      fatte++;
    }
    const qui = nate.filter((q) => this.voci.has(q.k));
    const stato = qui.map((q) => ({ q, v: this.voci.get(q.k) as Voce, mano: f.copie[q.k] ?? {} }));
    const mete = stato.map(({ v, mano }) => ({ x: mano.testa?.[0] ?? v.prima.testa.x, y: mano.testa?.[1] ?? v.prima.testa.y, r: v.prima.testa.r }));
    const conTesta = stato.map((s, i) => ({ s, m: mete[i] })).filter(({ s }) => s.v.prima.haTesta && s.v.prima.stelo.length > 0);
    if (f.siScansano && conTesta.length > 1) {
      const [fx, fy] = [f.x ?? 0, f.y ?? 0];
      const area = f.dentro && !f.senza ? { x0: fx + 4, y0: Math.min(f.terra.y + 14, fy + f.altezza / 2), x1: fx + f.larghezza - 4, y1: fy + f.altezza - 4 } : { x0: -1e6, y0: -1e6, x1: 1e6, y1: 1e6 };
      scansa(conTesta.map(({ m }) => m), area, (i) => conTesta[i].s.mano.testa !== undefined);
    }
    this.copie = stato.map(({ q, v }, i): CopiaSulFoglio => {
      const p = v.prima;
      const [dx, dy] = [mete[i].x - p.testa.x, mete[i].y - p.testa.y];
      const fuori = { k: q.k, segno: q.id, base: { x: p.da.x, y: p.da.y }, piegabile: p.haTesta && p.stelo.length > 0 };
      if (p.stelo.length === 0 || Math.hypot(dx, dy) < 0.05) return { ...fuori, tratti: p.tratti, strokes: p.strokes, testa: p.testa };
      const chiave = `${dx.toFixed(2)} ${dy.toFixed(2)}`;
      if (v.vera?.chiave !== chiave) {
        const { archi, ritocchi } = piega(p, dx, dy);
        // Almeno una per volta: anche su un telefono lento si arriva in fondo.
        if (vecchia(q) || (fatte > 0 && scaduto())) {
          this.daFinire = true;
          return { ...fuori, tratti: bozza(p, archi, dx, dy), strokes: [], testa: mete[i], bozza: true };
        }
        const r = calcola(lib, q, ritocchi, penna, false);
        fatte++;
        v.vera = { chiave, tratti: r.tratti, strokes: r.r.strokes };
      }
      return { ...fuori, tratti: v.vera.tratti, strokes: v.vera.strokes, testa: mete[i] };
    });
  }
}

/** Tutto in una volta, per l'esportazione e per le prove. */
export function calcolaFoglio(lib: Libreria, segni: string[], f: Foglio, penna?: PenStrategyId): { copie: CopiaSulFoglio[]; strokes: Stroke[] } {
  const t = new Tela();
  t.aggiorna(lib, null, segni, f, penna);
  return { copie: t.copie, strokes: t.copie.flatMap((c) => c.strokes) };
}
