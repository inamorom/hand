/**
 * From a drawing written with the five things to the strokes on the sheet.
 *
 * Order of calculation of a line, always the same: Forma → Passaggi in order
 * (each one sees the line as the joint would place it; the attached end never
 * moves) → placement on the joint → Lungo la linea → Aperture. Then the rules
 * of the object, in the order they are written.
 *
 * Precedence, always the same: the value nearest to the copy wins and
 * replaces. For any variable: as defined → retouch. For the joint: start →
 * opening of the parent → rule → retouch from outside → this single copy.
 */

import { createDefaultEnvelope, enforceEnvelopeChainContinuity, type EnvelopeContinuity } from '../envelopes';
import { buildSpineArcLut, evalSpineAtArcLength, hypot2, spineArcLength } from '../geometry';
import { achievedBridgeContinuity, connectSocketsFair } from '../socket';
import type { Continuity, CubicBezier, PenParams, PenStrategyId, SocketFrame, Stroke } from '../types';
import {
  campionaSpina,
  direzioneAlCapo,
  direzioneIn,
  formaDaFamiglia,
  formaDaPunti,
  lunghezza,
  lunghezze,
  PASSI_DELLA_MISURA,
  spinaDa,
  spostaIPunti,
  tornaAlPosto,
  velocitaIn,
  type PuntoLinea,
  type PuntoSpostato,
} from './forma';
import {
  elencoPassaggi,
  passaggio,
  type AiutiPassaggio,
  type RicercaOggetto,
  type ValoriPassaggio,
} from './passaggi';
import type {
  AperturaPosata,
  AperturaSingola,
  Canale,
  Continuita,
  ContinuitaValore,
  Copia,
  Dove,
  Giunto,
  Gradino,
  Grafico,
  Gruppo,
  Ingombro,
  Lato,
  Libreria,
  Linea,
  LungoLaLinea,
  Num,
  Oggetto,
  Passaggio,
  Posto,
  Problema,
  Punto,
  PuntoForma,
  Quali,
  Regola,
  Risultato,
  Ritocchi,
  Scelta,
  Tratto,
  ValoreSpiegato,
} from './tipi';
import { caso01, dadiDi, scegli, val, type Contesto } from './valore';
import { indirizzoNoto } from './variabili';

const RAD = Math.PI / 180;

/** The joint when nobody says anything: the values that do nothing. */
export const GIUNTO_DI_PARTENZA: Giunto = {
  continuita: 'liscio',
  stacco: false,
  distanza: 0,
  angolo: 0,
  rispettoA: 'apertura',
  capo: 'inizio',
  morbidezza: 1,
  valori: {},
  passaggi: [],
};

/** The channels a line can carry along itself, and the graph of a channel nobody drew. */
const CANALI_LUNGO: Canale[] = ['width', 'pressure', 'tilt', 'azimuth', 'speed', 'wetness'];
const GRAFICO_PIATTO: Grafico = [
  { u: 0, v: 1 },
  { u: 1, v: 1 },
];

export const PENNA_DI_PARTENZA: PenStrategyId = 's1-fineliner-308';
export const COLORE_DI_PARTENZA = '#111214';

const SIGLA: Record<Continuita, Continuity> = {
  spigolo: 'G0',
  liscio: 'G1',
  'liscio-pari-velocita': 'C1',
  'liscio-in-curvatura': 'G2',
};

const DEI_VALORI: Record<ContinuitaValore, EnvelopeContinuity> = {
  libero: 'none',
  spigolo: 'C0',
  liscio: 'C1',
  'liscio-in-curvatura': 'C2',
};

export interface Opzioni {
  seme?: string;
  /** Pen and colour of the sheet: the first step of the precedence. */
  penna?: PenStrategyId;
  colore?: string;
  /** Record where every resolved value came from (for the page). */
  spiega?: boolean;
  /**
   * The most copies (lines and objects) an object attached to itself may place
   * inside itself, attempts of the searches included. Such a drawing grows
   * without end: past this number the engine keeps the turns of self-nesting
   * that fit and says so. A drawing with no object inside itself has an end of
   * its own and is never cut.
   */
  massimoCopie?: number;
}

/** Starting limit of the copies inside a self-nesting: a few seconds of work at most. */
export const COPIE_AL_MASSIMO = 2000;
/** How many objects may sit one inside the other. */
export const LIVELLI_AL_MASSIMO = 16;

/** Thrown when a drawing passes the limit of copies; `valuta` catches it and tries with fewer turns. */
class TroppeCopie extends Error {}

/** A retouch on its way down to the thing it names. `chiave` says where it was written. */
interface Rit {
  v: unknown;
  chiave: string;
}
type Rits = Record<string, Rit>;

interface Legame {
  da: string;
  a: string;
  valori: Partial<Record<Canale, ContinuitaValore>>;
}

interface Posa {
  pos: Punto;
  ang: number;
  continuita: Continuita;
  capo: 'inizio' | 'fine';
  /** True when a rule attached it (false for the root and for loose parts). */
  attaccata: boolean;
  /** Attached without lifting the pen. */
  legato: boolean;
  scala: number;
  specchio: 1 | -1;
  morbidezza: number;
  velocita?: number;
  curvatura?: number;
  /** The stroke this one continues, for the continuity of the values along the line. */
  genitore?: { id: string; valori: Partial<Record<Canale, ContinuitaValore>> };
  /**
   * For a line attached to a point that has moved in its circle (`Gruppo.area`): where the
   * joint would put it with no circle. The line starts where the point is and comes back to this.
   */
  naturale?: { pos: Punto; ang: number };
  /** Over how many mm it comes back; not there: over its whole length. */
  portata?: number;
}

interface Giro {
  lib: Libreria;
  problemi: Problema[];
  dichiarati: Map<string, string>;
  usati: Set<string>;
  legami: Legame[];
  copie: Copia[];
  valori: ValoreSpiegato[] | null;
  penna: PenStrategyId;
  colore: string;
  /** Copies placed so far inside an object that is inside itself, discarded attempts included, against `massimo`. */
  fatte: number;
  massimo: number;
  /** Every copy placed so far, to tell how fast the drawing grows from one turn to the next. */
  tutte: number;
  /** How many of the objects being placed are inside themselves. */
  annidati: number;
  /** How many times an object may appear inside itself (Infinity: only the 16 levels stop it). */
  giri: number;
  /** Past the limit: stop placing instead of giving up the whole drawing. */
  tronca: boolean;
  /** The objects being placed right now, outermost first. */
  pila: string[];
  /** The objects found inside themselves. */
  dentroSeStessi: Set<string>;
}

interface Parziale {
  tratti: Tratto[];
  aperture: AperturaPosata[];
  giunti: Risultato['giunti'];
  ingombri: Ingombro[];
}

const vuoto = (): Parziale => ({ tratti: [], aperture: [], giunti: [], ingombri: [] });

function problema(giro: Giro, dove: string, testo: string): void {
  if (!giro.problemi.some((q) => q.dove === dove && q.testo === testo)) giro.problemi.push({ dove, testo });
}

// --- Retouches ---------------------------------------------------------------

function dichiara(giro: Giro, r: Ritocchi | undefined, dove: string): Rits {
  const fuori: Rits = {};
  for (const [indirizzo, v] of Object.entries(r ?? {})) {
    const chiave = `${dove} → ${indirizzo}`;
    // The table of the variables is the one list of addresses: what is not there is said at once.
    const noto = indirizzoNoto(indirizzo);
    if (noto !== true) {
      problema(giro, dove, `Il ritocco «${indirizzo}» non è un indirizzo della mappa${noto ? `: forse «${noto}»?` : '.'}`);
      continue;
    }
    giro.dichiarati.set(chiave, dove);
    fuori[indirizzo] = { v, chiave };
  }
  return fuori;
}

const VOCI_DEL_VALORE = ['fisso', 'turno', 'ordine', 'anello', 'passi', 'caso', 'tendenza', 'intero'];

/** A Valore written out (`{ fisso, caso… }`), as against a list or a record that is a parameter of its own. */
function eUnValore(v: unknown): boolean {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const voci = Object.keys(v);
  return voci.length > 0 && voci.every((k) => VOCI_DEL_VALORE.includes(k));
}

/** Nearest wins and replaces: what `sopra` covers counts as seen. */
function copri(giro: Giro, sotto: Rits, sopra: Rits): Rits {
  for (const indirizzo of Object.keys(sopra)) {
    if (indirizzo in sotto) giro.usati.add(sotto[indirizzo].chiave);
  }
  return { ...sotto, ...sopra };
}

/** The retouches that enter a part or what a rule attaches: `prefisso/…` with the prefix taken off. */
function entra(rits: Rits, prefisso: string): Rits {
  const fuori: Rits = {};
  for (const [indirizzo, r] of Object.entries(rits)) {
    if (indirizzo.startsWith(prefisso)) fuori[indirizzo.slice(prefisso.length)] = r;
  }
  return fuori;
}

/** Reads the variables of one copy: as defined, or retouched; and remembers where each came from. */
class Lettore {
  constructor(
    private giro: Giro,
    private rits: Rits,
    public ctx: Contesto,
    /** The thing being read, as the page names it: `Linea «Viticcio»`, `Oggetto «Anemone»`. */
    private qui: string,
  ) {}

  /** The raw value: the retouch if there is one, else the thing's own. */
  crudo<V>(indirizzo: string, proprio: V): { v: V; da: string } {
    const r = this.rits[indirizzo];
    if (r) {
      this.giro.usati.add(r.chiave);
      return { v: r.v as V, da: r.chiave };
    }
    return { v: proprio, da: proprio === undefined ? 'partenza' : this.qui };
  }

  ha(indirizzo: string): boolean {
    return indirizzo in this.rits;
  }

  /** The names right under a prefix that some retouch writes: `passaggi/` → `piega`, `tremolio`… */
  nomiSotto(prefisso: string): Set<string> {
    const nomi = new Set<string>();
    for (const indirizzo of Object.keys(this.rits)) {
      if (indirizzo.startsWith(prefisso)) nomi.add(indirizzo.slice(prefisso.length).split('/')[0]);
    }
    return nomi;
  }

  /** The retouches written exactly one step under a prefix (`…/dove/` → `quali`, `lato`…), read and counted as used. */
  sotto(prefisso: string): Record<string, unknown> {
    const fuori: Record<string, unknown> = {};
    for (const [indirizzo, r] of Object.entries(this.rits)) {
      if (!indirizzo.startsWith(prefisso)) continue;
      const resto = indirizzo.slice(prefisso.length);
      if (resto.includes('/')) continue;
      this.giro.usati.add(r.chiave);
      fuori[resto] = r.v;
    }
    return fuori;
  }

  private ricorda(indirizzo: string, valore: unknown, da: string): void {
    if (!this.giro.valori) return;
    const semplice = ['number', 'string', 'boolean'].includes(typeof valore) ? (valore as number) : null;
    this.giro.valori.push({ percorso: this.ctx.percorso, indirizzo, valore: semplice, da });
  }

  num(indirizzo: string, proprio: Num | undefined, partenza: number, ctx: Contesto = this.ctx): number {
    const { v, da } = this.crudo(indirizzo, proprio);
    const n = val(v, ctx, indirizzo, partenza);
    this.ricorda(indirizzo, n, da);
    return n;
  }

  scelta<T>(indirizzo: string, proprio: Scelta<T> | undefined, partenza: T, ctx: Contesto = this.ctx): T {
    const { v, da } = this.crudo(indirizzo, proprio);
    const s = scegli(v, ctx, indirizzo, partenza);
    this.ricorda(indirizzo, s, da);
    return s;
  }

  fisso<V>(indirizzo: string, proprio: V | undefined, partenza: V): V {
    const { v, da } = this.crudo(indirizzo, proprio);
    const f = v === undefined ? partenza : v;
    this.ricorda(indirizzo, f, da);
    return f;
  }
}

// --- Steps -------------------------------------------------------------------

interface PassaggioPronto {
  def: NonNullable<ReturnType<typeof passaggio>>;
  valori: ValoriPassaggio;
  aiuti: AiutiPassaggio;
}

/** Resolves the Valori of a list of steps for one copy; `base` is the address of the list. */
function preparaPassaggi(
  giro: Giro,
  lettore: Lettore,
  lista: Passaggio[] | undefined,
  posto: Posto,
  base: string,
  dove: string,
): PassaggioPronto[] {
  const pronti: PassaggioPronto[] = [];
  const scritta = lettore.crudo<Passaggio[] | undefined>(base, lista).v;
  const tutta: Passaggio[] = Array.isArray(scritta) ? [...scritta] : [];
  // A retouch that names a step of the registry switches it on for this copy, also when
  // nobody wrote it in the list: in the order of the registry, after the written ones.
  const daFuori = lettore.nomiSotto(`${base}/`);
  if (daFuori.size > 0) {
    for (const def of elencoPassaggi(posto)) {
      if (daFuori.has(def.tipo) && !tutta.some((q) => (q.nome ?? q.tipo) === def.tipo)) tutta.push({ tipo: def.tipo });
    }
  }
  for (const scritto of tutta) {
    const nome = scritto.nome ?? scritto.tipo;
    const def = passaggio(scritto.tipo);
    if (!def) {
      problema(giro, dove, `Il passaggio «${scritto.tipo}» non è nel registro.`);
      continue;
    }
    if (!def.posti.includes(posto)) {
      problema(giro, dove, `Il passaggio «${def.nome}» non agisce su: ${posto}.`);
      continue;
    }
    if (lettore.fisso(`${base}/${nome}/spento`, scritto.spento, false)) continue;
    const valori: ValoriPassaggio = {};
    const chiavi = new Set([...def.valori.map((s) => s.chiave), ...Object.keys(scritto.valori ?? {})]);
    for (const chiave of chiavi) {
      const schema = def.valori.find((s) => s.chiave === chiave);
      const indirizzo = `${base}/${nome}/${chiave}`;
      const proprio = scritto.valori?.[chiave];
      const crudo = lettore.crudo(indirizzo, proprio).v;
      if (typeof crudo === 'string' || typeof crudo === 'boolean') valori[chiave] = lettore.fisso<string | boolean>(indirizzo, undefined, crudo);
      else if (crudo === undefined && typeof schema?.partenza !== 'number') {
        if (schema) valori[chiave] = schema.partenza;
      } else valori[chiave] = lettore.num(indirizzo, proprio as Num | undefined, (schema?.partenza as number) ?? 0);
    }
    const grafici: Record<string, Grafico | undefined> = {};
    for (const chiave of new Set([...(def.grafici ?? []).map((g) => g.chiave), ...Object.keys(scritto.grafici ?? {})])) {
      grafici[chiave] = lettore.crudo(`${base}/${nome}/${chiave}`, scritto.grafici?.[chiave]).v;
    }
    pronti.push({
      def,
      valori,
      aiuti: {
        ctx: lettore.ctx,
        caso: (chiave) => caso01(lettore.ctx, `${base}/${nome}/${chiave}`),
        grafici,
        avvisa: (testo) => problema(giro, dove, `${def.nome}: ${testo}`),
      },
    });
  }
  return pronti;
}

// --- Placement ---------------------------------------------------------------

interface Messa {
  avanti: (p: PuntoLinea[]) => PuntoLinea[];
  indietro: (p: PuntoLinea[]) => PuntoLinea[];
}

/** Whether the line, at the size of the copy, is shorter than a millionth of a micron: read without measuring all of it. */
function lineaSenzaLunghezza(p: PuntoLinea[], sx: number, sy: number): boolean {
  let L = 0;
  for (let i = 1; i < p.length; i++) {
    L += hypot2(p[i].x * sx - p[i - 1].x * sx, p[i].y * sy - p[i - 1].y * sy);
    // Lengths only add up: once past the threshold the answer is known.
    if (L >= 1e-9) return false;
  }
  return L < 1e-9;
}

/**
 * How the joint places a line: size and mirror, then turned and moved so that
 * the attached end sits on the joint. "Liscio": the line leaves in the
 * direction of the joint. "Spigolo": the drawing axis follows the direction
 * and the line makes the angle it has.
 */
function messaSulGiunto(p: PuntoLinea[], grandezza: number, specchio: number, posa: Posa): Messa {
  const sx = grandezza;
  const sy = grandezza * specchio;
  // Only the end on the joint and the three points beside it are needed here, at the size of the
  // copy: the whole line is not copied for this (same numbers as scaling every point first).
  const scalato = (i: number): Punto => ({ x: p[i].x * sx, y: p[i].y * sy });
  const alContrario = posa.capo === 'fine';
  const n = p.length;
  const o = n > 0 ? scalato(alContrario ? n - 1 : 0) : { x: 0, y: 0 };
  let giro0: number;
  if (posa.continuita === 'spigolo' || lineaSenzaLunghezza(p, sx, sy)) giro0 = posa.ang - (alContrario ? Math.PI : 0);
  else {
    const capo = alContrario ? [scalato(Math.max(0, n - 3)), scalato(n - 2), scalato(n - 1)].slice(n < 3 ? 1 : 0) : [scalato(0), scalato(1), scalato(Math.min(n - 1, 2))].slice(0, Math.min(n, 3));
    giro0 = posa.ang - (direzioneAlCapo(capo, alContrario) + (alContrario ? Math.PI : 0));
  }
  const c = Math.cos(giro0);
  const z = Math.sin(giro0);
  return {
    avanti: (linea) =>
      linea.map((r) => {
        const x = r.x * sx - o.x;
        const y = r.y * sy - o.y;
        return { ...r, x: posa.pos.x + x * c - y * z, y: posa.pos.y + x * z + y * c };
      }),
    indietro: (linea) =>
      linea.map((r) => {
        const x = r.x - posa.pos.x;
        const y = r.y - posa.pos.y;
        return { ...r, x: (x * c + y * z + o.x) / sx, y: (-x * z + y * c + o.y) / sy };
      }),
  };
}

/**
 * Makes the joint exact on the spine: the attached end leaves precisely in the
 * joint's direction; "pari velocità" matches the parent's speed; "in
 * curvatura" matches its curvature; `morbidezza` stretches or shortens the
 * joining handle. Returns true when the shape changed beyond the tolerance.
 */
function rifinisciIlCapo(spina: CubicBezier[], posa: Posa): boolean {
  if (spina.length === 0 || posa.continuita === 'spigolo') return false;
  const allaFine = posa.capo === 'fine';
  const seg = allaFine ? spina[spina.length - 1] : spina[0];
  // Read the segment as leaving the joint.
  const p0 = allaFine ? seg.p3 : seg.p0;
  let p1 = allaFine ? seg.p2 : seg.p1;
  const p2 = allaFine ? seg.p1 : seg.p2;
  const p3 = allaFine ? seg.p0 : seg.p3;
  let braccio = hypot2(p1.x - p0.x, p1.y - p0.y);
  if (braccio < 1e-9) return false;
  let cambiata = false;
  if (posa.morbidezza !== 1 && posa.morbidezza > 0) {
    braccio *= posa.morbidezza;
    cambiata = true;
  }
  if (posa.continuita === 'liscio-pari-velocita' && posa.velocita && posa.velocita > 1e-9) {
    braccio = posa.velocita / 3;
    cambiata = true;
  }
  const t = { x: Math.cos(posa.ang), y: Math.sin(posa.ang) };
  const n = { x: -t.y, y: t.x };
  p1 = { x: p0.x + t.x * braccio, y: p0.y + t.y * braccio };
  let pezzi: CubicBezier[] = [{ p0, p1, p2, p3 }];
  if (posa.continuita === 'liscio-in-curvatura' && posa.curvatura !== undefined) {
    // The curvature of the parent is taken up in a short stretch of its own: the first half of
    // the first segment. The second half follows it without a corner and reaches the next knot
    // as it did before, in place and in direction: no elbow is born there.
    const [vicino, lontano] = dividiAMeta(pezzi[0]);
    const b = hypot2(vicino.p1.x - vicino.p0.x, vicino.p1.y - vicino.p0.y);
    if (b > 1e-9) {
      // Curvature of a cubic at its start: (2/3) · h / b², with h the side step of p2 from the starting tangent.
      const lungo = (vicino.p2.x - vicino.p1.x) * t.x + (vicino.p2.y - vicino.p1.y) * t.y;
      const h = 1.5 * posa.curvatura * b * b;
      vicino.p2 = { x: vicino.p1.x + t.x * lungo + n.x * h, y: vicino.p1.y + t.y * lungo + n.y * h };
      // The second half leaves the middle in the direction the first half now arrives with.
      const arrivo = { x: vicino.p3.x - vicino.p2.x, y: vicino.p3.y - vicino.p2.y };
      const quanto = hypot2(arrivo.x, arrivo.y);
      const parte = hypot2(lontano.p1.x - lontano.p0.x, lontano.p1.y - lontano.p0.y);
      if (quanto > 1e-9) {
        lontano.p1 = { x: lontano.p0.x + (arrivo.x / quanto) * parte, y: lontano.p0.y + (arrivo.y / quanto) * parte };
      }
      pezzi = [vicino, lontano];
      cambiata = true;
    }
  }
  if (allaFine) {
    const girati = pezzi.map((q) => ({ p0: q.p3, p1: q.p2, p2: q.p1, p3: q.p0 })).reverse();
    spina.splice(spina.length - 1, 1, ...girati);
  } else {
    spina.splice(0, 1, ...pezzi);
  }
  return cambiata;
}

/** The frame a curve arrives with: where, in what direction, turning how much. */
function telaioAllaFine(c: CubicBezier): SocketFrame {
  const d1 = { x: 3 * (c.p3.x - c.p2.x), y: 3 * (c.p3.y - c.p2.y) };
  const d2 = { x: 6 * (c.p3.x - 2 * c.p2.x + c.p1.x), y: 6 * (c.p3.y - 2 * c.p2.y + c.p1.y) };
  const v = hypot2(d1.x, d1.y);
  return {
    pos: { x: c.p3.x, y: c.p3.y },
    tangent: v > 1e-9 ? { x: d1.x / v, y: d1.y / v } : { x: 1, y: 0 },
    curvature: v > 1e-9 ? (d1.x * d2.y - d1.y * d2.x) / (v * v * v) : 0,
    heightClass: 'free',
    continuity: 'G2',
  };
}

/**
 * The joining curve the engine draws when the pen stays down across a gap.
 * One curve when one is enough. For "liscio in curvatura", where no single
 * cubic can leave with the curvature of the parent and still arrive in the
 * right direction (always, when the gap is straight ahead of a curved line),
 * the bridge is two curves. The first lets the curvature of the parent die
 * out: it leaves along the parent, turning as much as the parent was turning,
 * and after a part of the gap it is heading the same way again, a hair to the
 * side. The second goes from there to the arrival. No corner anywhere, the
 * curvature is the parent's at the departure and does not jump in between.
 */
function raccorda(esce: SocketFrame, entra: SocketFrame, continuita: Continuita): CubicBezier[] {
  const sola = connectSocketsFair(esce, entra, SIGLA[continuita]);
  if (continuita !== 'liscio-in-curvatura' || achievedBridgeContinuity(sola, esce, entra) === 'G2') return [sola];
  const k = esce.curvature;
  const corda = hypot2(entra.pos.x - esce.pos.x, entra.pos.y - esce.pos.y);
  const v = hypot2(esce.tangent.x, esce.tangent.y);
  if (!Number.isFinite(k) || Math.abs(k) < 1e-9 || corda < 1e-6 || v < 1e-9) return [sola];
  const t = { x: esce.tangent.x / v, y: esce.tangent.y / v };
  const n = { x: -t.y, y: t.x };
  for (const quota of [1 / 2, 1 / 3, 1 / 4]) {
    const avanti = corda * quota;
    // The handle that gives exactly the curvature `k` for a step aside of `diLato`: diLato = 1.5·k·h².
    // The step aside stays under a twelfth of the way forward, so the first curve never looks like a bump.
    const manico = Math.min(0.4 * avanti, Math.sqrt((avanti / 12) / (1.5 * Math.abs(k))));
    const diLato = 1.5 * k * manico * manico;
    const coda = 0.4 * avanti;
    const fine = { x: esce.pos.x + t.x * avanti + n.x * diLato, y: esce.pos.y + t.y * avanti + n.y * diLato };
    const prima: CubicBezier = {
      p0: { x: esce.pos.x, y: esce.pos.y },
      p1: { x: esce.pos.x + t.x * manico, y: esce.pos.y + t.y * manico },
      p2: { x: fine.x - t.x * coda, y: fine.y - t.y * coda },
      p3: fine,
    };
    const daQui = telaioAllaFine(prima);
    const poi = connectSocketsFair(daQui, entra, 'G2');
    if (achievedBridgeContinuity(poi, daQui, entra) !== 'G2') continue;
    return [prima, poi];
  }
  return [sola];
}

/** How long, in mm, an attached line takes to go from the curvature of its parent back to its own, when the joint is as soft as 1. */
const PASSAGGIO_DI_CURVATURA_MM = 5;

/**
 * "Liscio in curvatura", the way a hand does it: the line leaves the joint
 * turning as much as its parent was turning, and comes back to its own turning
 * a little at a time over a short stretch. The attached end stays where it is;
 * the rest of the line keeps its shape and is carried by that small turn, so
 * no wave and no elbow is born after the joint. The stretch is as long as the
 * joint is soft (`morbidezza`), half the line at most, and never turns the
 * line by more than an eighth of a turn.
 */
function prendeLaCurvatura(p: PuntoLinea[], posa: Posa): PuntoLinea[] {
  if (posa.continuita !== 'liscio-in-curvatura' || posa.curvatura === undefined || p.length < 3) return p;
  const allaFine = posa.capo === 'fine';
  // Read the line as leaving the joint.
  const q = allaFine ? [...p].reverse() : p;
  const propria = spinaDa(q.map((r) => ({ x: r.x, y: r.y, spigolo: r.spigolo })))[0];
  if (!propria) return p;
  const d1 = { x: 3 * (propria.p1.x - propria.p0.x), y: 3 * (propria.p1.y - propria.p0.y) };
  const d2 = { x: 6 * (propria.p2.x - 2 * propria.p1.x + propria.p0.x), y: 6 * (propria.p2.y - 2 * propria.p1.y + propria.p0.y) };
  const v = hypot2(d1.x, d1.y);
  if (v < 1e-9) return p;
  const scarto = posa.curvatura - (d1.x * d2.y - d1.y * d2.x) / (v * v * v);
  if (!Number.isFinite(scarto) || Math.abs(scarto) < 1e-6) return p;
  const L = lunghezza(q);
  const lungo = Math.min(L / 2, PASSAGGIO_DI_CURVATURA_MM * Math.max(0.2, posa.morbidezza), (3 * Math.PI) / 4 / Math.abs(scarto));
  if (lungo < 1e-6) return p;
  // The extra turning fades as (1 − s/ℓ)²: so far the line has turned by its integral.
  const girato = (s: number): number => {
    const resto = Math.max(0, 1 - s / lungo);
    return ((scarto * lungo) / 3) * (1 - resto * resto * resto);
  };
  const fuori: PuntoLinea[] = [{ ...q[0] }];
  let s = 0;
  for (let i = 1; i < q.length; i++) {
    const dx = q[i].x - q[i - 1].x;
    const dy = q[i].y - q[i - 1].y;
    const passo = hypot2(dx, dy);
    const a = girato(s + passo / 2);
    s += passo;
    const c = Math.cos(a);
    const z = Math.sin(a);
    fuori.push({ ...q[i], x: fuori[i - 1].x + dx * c - dy * z, y: fuori[i - 1].y + dx * z + dy * c });
  }
  return allaFine ? fuori.reverse() : fuori;
}

/** De Casteljau at the middle: the same curve as two cubics. */
function dividiAMeta(c: CubicBezier): [CubicBezier, CubicBezier] {
  const m = (a: Punto, b: Punto): Punto => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const a = m(c.p0, c.p1);
  const b = m(c.p1, c.p2);
  const d = m(c.p2, c.p3);
  const ab = m(a, b);
  const bd = m(b, d);
  const mezzo = m(ab, bd);
  return [
    { p0: { ...c.p0 }, p1: a, p2: ab, p3: mezzo },
    { p0: { ...mezzo }, p1: bd, p2: d, p3: { ...c.p3 } },
  ];
}

function cerchio(punti: Punto[]): { centro: Punto; raggio: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of punti) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  const centro = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  let raggio = 0;
  for (const p of punti) raggio = Math.max(raggio, hypot2(p.x - centro.x, p.y - centro.y));
  return { centro, raggio };
}

// --- Linea -------------------------------------------------------------------

/** Where the k-th opening of a group sits along its line (0…1, not yet clamped): regular, then irregular, then placed by hand. */
function postoDellApertura(k: number, n: number, da: number, a: number, irregolarita: number, sola: AperturaSingola | undefined, ctxK: Contesto, base: string): number {
  let u = n === 1 ? (da + a) / 2 : da + ((a - da) * k) / (n - 1);
  if (irregolarita && n > 1) u += ((irregolarita / 100) * (a - da) * (caso01(ctxK, 'irregolarita') * 2 - 1)) / (n - 1);
  if (sola?.dove !== undefined) u = val(sola.dove, ctxK, `${base}/singole/dove`, u * 100) / 100;
  return u;
}

/** A point of a line with a circle (`Gruppo.area`): one opening that may move, read before the line is placed. */
interface Cerchio {
  gruppo: Gruppo;
  k: number;
  /** Where it sits along the line with no circle, 0…1. */
  u: number;
  /** On the sheet, mm. */
  raggio: number;
  schiacciata: number;
  alCentro: number;
  portata: number;
  ctxK: Contesto;
  base: string;
  /** Where it sits along the line once it has moved. */
  uDopo?: number;
}

function valutaLinea(giro: Giro, def: Linea, posa: Posa, ctx0: Contesto, rits: Rits): Parziale {
  const qui = `Linea «${def.nome}»`;
  const seme0 = new Lettore(giro, rits, ctx0, qui).fisso('oggetto/seme', def.seme, ctx0.seme);
  const ctx: Contesto = { ...ctx0, seme: seme0 };
  const lettore = new Lettore(giro, rits, ctx, qui);
  const dove = ctx.percorso;

  // 1. Forma
  // A retouch can give this copy other points, another family, or one parameter the line did not write.
  let p: PuntoLinea[];
  const puntiSuoi = 'punti' in def.forma ? def.forma.punti : undefined;
  const famigliaSua = 'famiglia' in def.forma ? def.forma.famiglia : undefined;
  const punti = lettore.crudo<PuntoForma[] | undefined>('forma/punti', puntiSuoi).v;
  const famiglia = lettore.crudo<string | undefined>('forma/famiglia', famigliaSua).v;
  const daPunti = lettore.ha('forma/punti') || (!lettore.ha('forma/famiglia') && puntiSuoi !== undefined);
  if (daPunti || famiglia === undefined) {
    p = formaDaPunti(Array.isArray(punti) ? punti : []);
  } else {
    const scritti = ('famiglia' in def.forma ? def.forma.parametri : undefined) ?? {};
    const parametri: Record<string, unknown> = {};
    const chiavi = new Set([...Object.keys(scritti), ...lettore.nomiSotto('forma/')]);
    chiavi.delete('punti');
    chiavi.delete('famiglia');
    for (const chiave of chiavi) {
      const indirizzo = `forma/${chiave}`;
      const proprio = scritti[chiave];
      const crudo = lettore.crudo<unknown>(indirizzo, proprio).v;
      if (crudo === undefined || crudo === null) continue;
      if (typeof crudo === 'string' || typeof crudo === 'boolean') parametri[chiave] = lettore.fisso<string | boolean>(indirizzo, undefined, crudo);
      else if (typeof crudo === 'number' || eUnValore(crudo)) parametri[chiave] = lettore.num(indirizzo, proprio as Num, 0);
      // Graphs, points and lists of stretches (the chain drawn with graphs, the points of a spline) go to the
      // family as they are: they are not numbers that change from copy to copy, they are the drawing itself.
      else if (typeof crudo === 'object') parametri[chiave] = lettore.fisso<unknown>(indirizzo, undefined, crudo);
      else problema(giro, dove, `Il parametro «${chiave}» di «${def.nome}» non si legge: la famiglia usa il suo valore di partenza.`);
    }
    try {
      const nata = formaDaFamiglia(famiglia, parametri, `${ctx.seme}|${dadiDi(ctx)}`);
      p = nata.punti;
      if (nata.avviso) problema(giro, dove, `La formula di «${def.nome}» non si legge (${nata.avviso}): la linea tiene una forma buona finché non la correggi.`);
    } catch (errore) {
      problema(giro, dove, `La famiglia «${famiglia}» non ha dato una linea: ${(errore as Error).message}`);
      p = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    }
  }
  if (p.length < 2 || p.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y))) {
    problema(giro, dove, `La forma di «${def.nome}» non si può disegnare (servono almeno due punti, con numeri veri): al suo posto c'è un trattino dritto.`);
    p = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
  }

  // Size and mirror are variables of every object; the steps on the sheet need them already.
  const grandezza = lettore.num('oggetto/grandezza', def.grandezza, 1) * posa.scala;
  const specchiato = lettore.scelta('oggetto/specchiato', def.specchiato, false);
  const specchio = posa.specchio * (specchiato ? -1 : 1);

  // 2. Passaggi, in the order written. Every step of the registry is there for a retouch even when not written.
  for (const pronto of preparaPassaggi(giro, lettore, def.passaggi, 'linea', 'passaggi', dove)) {
    if (!pronto.def.linea) continue;
    let dopo: PuntoLinea[];
    if (pronto.def.spazio === 'foglio') {
      const messa = messaSulGiunto(p, grandezza || 1, specchio, posa);
      dopo = messa.indietro(pronto.def.linea(messa.avanti(p), pronto.valori, pronto.aiuti));
    } else {
      dopo = pronto.def.linea(p, pronto.valori, pronto.aiuti);
    }
    // An impossible result is said with its reason; the line keeps the shape it had.
    if (dopo.length < 2 || dopo.some((q) => !Number.isFinite(q.x) || !Number.isFinite(q.y))) {
      problema(giro, dove, `Il passaggio «${pronto.def.nome}» su «${def.nome}» ha dato una linea che non si può disegnare: la linea tiene la forma che aveva.`);
    } else p = dopo;
  }

  // The groups of openings: "inizio" and "fine" are always there (they can be switched off), then the line's own.
  const gruppi: Gruppo[] = [];
  if (def.inizio !== false) gruppi.push({ etichetta: 'inizio', quante: 1, da: 0, a: 0, direzione: 180, ...(def.inizio ?? {}) });
  for (const g of def.aperture ?? []) gruppi.push(g);
  if (def.fine !== false) gruppi.push({ etichetta: 'fine', quante: 1, da: 100, a: 100, direzione: 0, ...(def.fine ?? {}) });

  // I cerchi: which points of the line may move in an area, and where each sits along it.
  // A line with no circle skips all of this and is read exactly as before.
  const cerchi: Cerchio[] = [];
  for (const g of gruppi) {
    const base = `aperture/${g.etichetta}`;
    const singole = lettore.crudo<Gruppo['singole']>(`${base}/singole`, g.singole).v;
    const unCerchio = g.area !== undefined || lettore.ha(`${base}/area`) || (singole !== undefined && Object.values(singole).some((q) => q?.area !== undefined));
    if (!unCerchio) continue;
    // Where the openings are is read here without leaving a trace: the openings read it again, in their own place.
    const leggi = (variabile: 'quante' | 'da' | 'a' | 'irregolarita', partenza: number): number =>
      val(lettore.crudo<Num | undefined>(`${base}/${variabile}`, g[variabile]).v, ctx, `${base}/${variabile}`, partenza);
    const n = Math.max(0, Math.round(leggi('quante', 0)));
    const da = leggi('da', 0) / 100;
    const a = leggi('a', 100) / 100;
    const irregolarita = leggi('irregolarita', 0);
    const portataScritta = lettore.crudo<Num | undefined>(`${base}/areaPortata`, g.areaPortata).v;
    const portata = portataScritta === undefined ? Infinity : Math.max(0, lettore.num(`${base}/areaPortata`, g.areaPortata, 0)) * Math.abs(grandezza);
    const schiacciata = lettore.num(`${base}/areaSchiacciata`, g.areaSchiacciata, 0);
    const alCentro = lettore.num(`${base}/areaAlCentro`, g.areaAlCentro, 1);
    for (let k = 0; k < n; k++) {
      const ctxK: Contesto = { ...ctx, percorso: `${ctx.percorso}/${base}/${k}`, dadi: `${dadiDi(ctx)}/${base}/${k}`, ord: { k, n } };
      const sola = singole?.[k + 1];
      const raggio = lettore.num(`${base}/area`, sola?.area ?? g.area, 0, ctxK) * Math.abs(grandezza);
      if (!(raggio > 0) || !Number.isFinite(raggio)) continue;
      const u = postoDellApertura(k, n, da, a, irregolarita, sola, ctxK, base);
      if (!Number.isFinite(u)) continue;
      cerchi.push({ gruppo: g, k, u: Math.max(0, Math.min(1, u)), raggio, schiacciata, alCentro, portata, ctxK, base });
    }
  }

  // 3. Placement on the joint.
  const formaSua = p;
  p = messaSulGiunto(formaSua, grandezza, specchio, posa).avanti(formaSua);
  // A line that continues from a point moved in its circle starts there and comes back to where it would have been.
  if (posa.attaccata && posa.naturale) {
    const alSuoPosto = messaSulGiunto(formaSua, grandezza, specchio, { ...posa, pos: posa.naturale.pos, ang: posa.naturale.ang }).avanti(formaSua);
    p = tornaAlPosto(p, alSuoPosto, posa.portata ?? Infinity, posa.capo === 'fine');
  }
  if (posa.attaccata) p = prendeLaCurvatura(p, posa);

  // I cerchi, on the sheet: each point moves by its own throw, and the line with it.
  let senzaCerchi: { p: PuntoLinea[]; spina: CubicBezier[]; lut: ReturnType<typeof buildSpineArcLut> } | undefined;
  if (cerchi.length > 0) {
    const s = lunghezze(p);
    const L = s[s.length - 1];
    // The end by which the line is attached is its parent's point: it does not move from here.
    const fermo = posa.attaccata ? (posa.capo === 'fine' ? 1 : 0) : -1;
    const vivi = cerchi.filter((c) => {
      if (fermo < 0 || Math.abs(c.u - fermo) > 1e-9) return true;
      problema(giro, dove, `Il punto «${c.gruppo.etichetta}» di «${def.nome}» è quello con cui la linea è attaccata: il suo cerchio non lo sposta (lo sposta il cerchio del punto a cui è attaccata).`);
      return false;
    });
    if (vivi.length > 0 && L > 1e-9) {
      const spinaPrima = spinaDa(p);
      if (posa.attaccata) rifinisciIlCapo(spinaPrima, posa);
      senzaCerchi = { p, spina: spinaPrima, lut: buildSpineArcLut(spinaPrima, PASSI_DELLA_MISURA) };
      // Each point adapts the line as far as its neighbours with a circle, or the ends: so it lands in its own circle whatever the others do.
      const posti = [...new Set(vivi.map((c) => c.u * L))].sort((x, y) => x - y);
      const spostati: PuntoSpostato[] = vivi.map((c) => {
        const s0 = c.u * L;
        const i = posti.indexOf(s0);
        const t = direzioneIn(p, s, s0);
        const verso = caso01(c.ctxK, `${c.base}/area/verso`) * 2 * Math.PI;
        // 0.5: anywhere in the circle with the same chance; above, more often near the centre.
        const quanto = Math.pow(caso01(c.ctxK, `${c.base}/area/dove`), 0.5 + 0.5 * Math.max(0, c.alCentro));
        const q = Math.max(-1, Math.min(1, c.schiacciata));
        const lungo = c.raggio * (1 - Math.max(0, q)) * quanto * Math.cos(verso);
        const diLato = c.raggio * (1 - Math.max(0, -q)) * quanto * Math.sin(verso) * specchio;
        return {
          s: s0,
          dx: Math.cos(t) * lungo - Math.sin(t) * diLato,
          dy: Math.sin(t) * lungo + Math.cos(t) * diLato,
          prima: Math.min(c.portata, s0 - (i > 0 ? posti[i - 1] : 0)),
          dopo: Math.min(c.portata, (i < posti.length - 1 ? posti[i + 1] : L) - s0),
        };
      });
      const mossa = spostaIPunti(p, s, spostati);
      const sDopo = lunghezze(mossa);
      const LDopo = sDopo[sDopo.length - 1] || 1;
      vivi.forEach((c, j) => {
        // Where the moved point is along the line as it is now.
        const s0 = spostati[j].s;
        let i = 1;
        while (i < s.length - 1 && s[i] < s0) i++;
        const f = (s0 - s[i - 1]) / Math.max(1e-12, s[i] - s[i - 1]);
        c.uDopo = Math.max(0, Math.min(1, (sDopo[i - 1] + (sDopo[i] - sDopo[i - 1]) * f) / LDopo));
      });
      p = mossa;
    }
  }
  const spina = spinaDa(p);
  // When the joint reshapes the attached end, the spine is the truth and the dense line follows it.
  if (posa.attaccata && rifinisciIlCapo(spina, posa)) p = campionaSpina(spina);
  const alContrario = posa.capo === 'fine';
  const lut = buildSpineArcLut(spina, PASSI_DELLA_MISURA);
  const primo = spina[0];
  const ultimo = spina[spina.length - 1];
  const braccio = (a: Punto, b: Punto, riserva: number): number =>
    hypot2(b.x - a.x, b.y - a.y) > 1e-9 ? Math.atan2(b.y - a.y, b.x - a.x) : riserva;
  const inizioSpina = braccio(primo.p0, primo.p1, direzioneAlCapo(p));
  const fineSpina = braccio(ultimo.p2, ultimo.p3, direzioneAlCapo(p, true) );

  // 4. Penna and "lungo la linea".
  const penna = lettore.fisso<PenStrategyId | 'nessuna'>('penna/penna', def.penna?.penna, giro.penna);
  const costruzione = penna === 'nessuna';
  const tratto: Tratto = {
    id: ctx.percorso,
    linea: def.nome,
    percorso: ctx.percorso,
    punti: p.map((q) => ({ x: q.x, y: q.y })),
    legatoInizio: posa.legato && !alContrario,
    legatoFine: posa.legato && alContrario,
    costruzione,
  };
  if (!costruzione) {
    const stroke: Stroke = {
      id: ctx.percorso,
      spine: spina,
      direction: lettore.fisso('penna/verso', def.penna?.verso, 'avanti') === 'indietro' ? -1 : 1,
      order: 0,
      seed: `${ctx.seme}|${dadiDi(ctx)}`,
      penId: penna,
      inkColor: lettore.fisso('penna/colore', def.penna?.colore, giro.colore),
      penUpBefore: !tratto.legatoInizio,
      meta: { role: def.nome },
    };
    // A channel is there when the line writes it or when someone retouches it; with no graph it is flat (1 everywhere),
    // so a retouch of the scale alone makes a copy thicker or thinner without drawing anything first.
    const canali = new Set<Canale>(Object.keys(def.lungo ?? {}) as Canale[]);
    for (const c of CANALI_LUNGO) if (lettore.ha(`lungo/${c}/scala`) || lettore.ha(`lungo/${c}/grafico`)) canali.add(c);
    for (const canale of canali) {
      const lungo: Partial<LungoLaLinea> = def.lungo?.[canale] ?? {};
      const scala = lettore.num(`lungo/${canale}/scala`, lungo.scala, 1);
      const nodi = lettore.crudo<Grafico | undefined>(`lungo/${canale}/grafico`, lungo.grafico).v ?? GRAFICO_PIATTO;
      stroke.envelopes ??= { channels: {} };
      stroke.envelopes.channels[canale] = {
        ...createDefaultEnvelope(canale, 'manual'),
        knots: nodi.map((k) => ({ ...k, v: k.v * scala })),
      };
    }
    const tremolio = lettore.num('penna/tremolio', def.penna?.tremolio, 0);
    if (tremolio > 0) stroke.wobble = { normalAmpMm: tremolio };
    // The pen's own numbers: the whole set, or one at a time (`penna/ritocchi/<campo>`).
    const dellaPenna = {
      ...(lettore.crudo<Partial<PenParams> | undefined>('penna/ritocchi', def.penna?.ritocchi).v ?? {}),
      ...lettore.sotto('penna/ritocchi/'),
    };
    if (Object.keys(dellaPenna).length > 0) stroke.penOverrides = dellaPenna as Partial<PenParams>;
    tratto.stroke = stroke;
    if (posa.genitore && tratto.legatoInizio) giro.legami.push({ da: posa.genitore.id, a: stroke.id, valori: posa.genitore.valori });
  }

  const fuori = vuoto();
  fuori.tratti.push(tratto);

  // 5. Aperture: the groups listed above.
  const capiNaturali = senzaCerchi
    ? {
        inizio: braccio(senzaCerchi.spina[0].p0, senzaCerchi.spina[0].p1, direzioneAlCapo(senzaCerchi.p)),
        fine: braccio(senzaCerchi.spina[senzaCerchi.spina.length - 1].p2, senzaCerchi.spina[senzaCerchi.spina.length - 1].p3, direzioneAlCapo(senzaCerchi.p, true)),
      }
    : undefined;
  for (const g of gruppi) {
    const base = `aperture/${g.etichetta}`;
    const n = Math.max(0, Math.round(lettore.num(`${base}/quante`, g.quante, 0)));
    // Every number of the group is a Valore, read once for the copy of the line.
    const da = lettore.num(`${base}/da`, g.da, 0) / 100;
    const a = lettore.num(`${base}/a`, g.a, 100) / 100;
    const irregolarita = lettore.num(`${base}/irregolarita`, g.irregolarita, 0);
    const capienza = Math.max(0, Math.round(lettore.num(`${base}/attacchi`, g.attacchi, 1)));
    const visibile = lettore.crudo<boolean | undefined>(`${base}/visibile`, g.visibile).v ?? true;
    const permesse = lettore.crudo<Continuita[] | undefined>(`${base}/continuitaPermesse`, g.continuitaPermesse).v;
    const singole = lettore.crudo<Gruppo['singole']>(`${base}/singole`, g.singole).v;
    const giuntoDaFuori = lettore.sotto(`${base}/giunto/`) as Partial<Giunto>;
    const giuntoDelGruppo: Partial<Giunto> | undefined =
      g.giunto || Object.keys(giuntoDaFuori).length > 0 ? { ...(g.giunto ?? {}), ...giuntoDaFuori } : undefined;
    let nuove: AperturaPosata[] = [];
    for (let k = 0; k < n; k++) {
      // Order is counted inside the nearest repetition: here, the group.
      const ctxK: Contesto = { ...ctx, percorso: `${ctx.percorso}/${base}/${k}`, dadi: `${dadiDi(ctx)}/${base}/${k}`, ord: { k, n } };
      const sola = singole?.[k + 1];
      let u = postoDellApertura(k, n, da, a, irregolarita, sola, ctxK, base);
      if (!Number.isFinite(u)) {
        problema(giro, dove, `L'apertura ${k + 1} di «${g.etichetta}» su «${def.nome}» ha un posto che non è un numero: la metto a metà linea.`);
        u = 0.5;
      }
      u = Math.max(0, Math.min(1, u));
      // The side is read from the regular direction of the group, before any randomness.
      const scritta = lettore.crudo<Num | undefined>(`${base}/direzione`, sola?.direzione ?? g.direzione).v;
      const regolare = val(typeof scritta === 'object' ? { ...scritta, caso: 0 } : scritta, ctxK, `${base}/direzione`, 0);
      const gradi = lettore.num(`${base}/direzione`, sola?.direzione ?? g.direzione, 0, ctxK) * specchio;
      const seno = Math.sin(regolare * specchio * RAD);
      const lato: Lato | 'centro' = Math.abs(seno) < 1e-6 ? 'centro' : seno > 0 ? 'sinistra' : 'destra';
      // A point that has moved in its circle is read where it is now; where it would have been goes with it.
      const cerchio = senzaCerchi ? cerchi.find((c) => c.gruppo === g && c.k === k && c.uDopo !== undefined) : undefined;
      let naturale: AperturaPosata['naturale'];
      if (cerchio && senzaCerchi && capiNaturali) {
        const era = evalSpineAtArcLength(senzaCerchi.spina, senzaCerchi.lut, u * senzaCerchi.lut.totalLen);
        const tangenteEra = u >= 1 ? capiNaturali.fine : u <= 0 ? capiNaturali.inizio : Math.atan2(era.tangent.y, era.tangent.x);
        naturale = {
          pos: { x: era.pos.x, y: era.pos.y },
          dir: tangenteEra + gradi * RAD,
          tangente: tangenteEra,
          velocita: velocitaIn(senzaCerchi.spina, u, senzaCerchi.lut),
          curvatura: era.curvature,
        };
        u = cerchio.uDopo ?? u;
      }
      // Position, direction and curvature are read on the spine: what the pen will follow.
      const qui = evalSpineAtArcLength(spina, lut, u * lut.totalLen);
      const tangente = u >= 1 ? fineSpina : u <= 0 ? inizioSpina : Math.atan2(qui.tangent.y, qui.tangent.x);
      nuove.push({
        etichetta: g.etichetta,
        numero: k + 1,
        pos: { x: qui.pos.x, y: qui.pos.y },
        dir: tangente + gradi * RAD,
        k,
        n,
        lato,
        capienza: sola?.attacchi !== undefined ? Math.max(0, Math.round(val(sola.attacchi, ctxK, `${base}/singole/attacchi`, capienza))) : capienza,
        usate: 0,
        visibile,
        giunto: sola?.giunto ? { ...(giuntoDelGruppo ?? {}), ...sola.giunto } : giuntoDelGruppo,
        permesse,
        parte: '',
        percorso: ctx.percorso,
        tratto,
        u,
        tangente,
        velocita: velocitaIn(spina, u, lut),
        curvatura: qui.curvature,
        livello: 0,
        ...(naturale ? { naturale, ...(cerchio && Number.isFinite(cerchio.portata) ? { portata: cerchio.portata } : {}) } : {}),
      });
    }
    for (const pronto of preparaPassaggi(giro, lettore, g.passaggi, 'aperture', `${base}/passaggi`, dove)) {
      if (pronto.def.aperture) nuove = pronto.def.aperture(nuove, pronto.valori, pronto.aiuti);
    }
    fuori.aperture.push(...nuove);
  }

  const etichette = lettore.crudo<string[] | undefined>('oggetto/etichette', def.etichette).v;
  if (etichette?.length && !costruzione) {
    const c = cerchio(p);
    const scritto = lettore.crudo<Num | undefined>('oggetto/ingombro', def.ingombro).v;
    if (scritto !== undefined) c.raggio = val(scritto, ctx, 'oggetto/ingombro', c.raggio) * grandezza;
    for (const etichetta of etichette) fuori.ingombri.push({ etichetta, ...c });
  }
  return fuori;
}

// --- Regola: Dove --------------------------------------------------------------

function filtra(aperture: AperturaPosata[], quali: Quali | undefined): AperturaPosata[] {
  if (!quali || quali === 'tutte') return aperture;
  if (quali === 'prima') return aperture.slice(0, 1);
  if (quali === 'ultima') return aperture.slice(-1);
  if (quali === 'interne') return aperture.slice(1, -1);
  if (quali === 'pari') return aperture.filter((_, i) => (i + 1) % 2 === 0);
  if (quali === 'dispari') return aperture.filter((_, i) => (i + 1) % 2 === 1);
  if (Array.isArray(quali)) return aperture.filter((_, i) => quali.includes(i + 1));
  // One every N starting from number k (counted from 1); the numbers are already computed.
  const da = quali.da as number;
  const ogni = Math.max(1, quali.ogni as number);
  return aperture.filter((_, i) => i + 1 >= da && (i + 1 - da) % ogni === 0);
}

/** `quali` with its numbers computed: "one every N" can be a Valore like any other number. */
function qualiInChiaro(quali: Quali | undefined, ctx: Contesto, indirizzo: string): Quali | undefined {
  if (!quali || typeof quali !== 'object' || Array.isArray(quali)) return quali;
  return {
    ogni: Math.max(1, Math.round(val(quali.ogni, ctx, `${indirizzo}/ogni`, 1))),
    da: Math.max(1, Math.round(val(quali.da, ctx, `${indirizzo}/da`, 1))),
  };
}

function qualiInParole(quali: Quali | undefined, tranne?: boolean): string {
  const base =
    !quali || quali === 'tutte'
      ? 'tutte'
      : typeof quali === 'string'
        ? quali
        : Array.isArray(quali)
          ? `le numero ${quali.join(', ')}`
          : `una ogni ${quali.ogni} dalla ${quali.da}`;
  return tranne ? `tutte tranne ${base}` : base;
}

/**
 * Is this opening on that part? `parte` is a part id or the name of the rule that
 * attached the thing, or a path that goes inside: `pianta/foglia` is the part
 * `foglia` of the part `pianta`, `pianta/rami.0.2` one copy a rule of `pianta` attached.
 */
function sta(a: AperturaPosata, radice: string, parte: string): boolean {
  if (!parte.includes('/')) return a.parte === parte;
  if (!a.percorso.startsWith(`${radice}/`)) return false;
  const passi = a.percorso.slice(radice.length + 1).split('/');
  const cercati = parte.split('/');
  return cercati.every((nome, i) => passi[i] === nome || (passi[i] ?? '').startsWith(`${nome}.`));
}

/** What a retouch `parte/<id>/…` says about the part itself, not about what is inside it. */
const DELLA_PARTE = new Set(['x', 'y', 'angolo', 'oggetto', 'tiriDelPadre']);

// --- Oggetto -----------------------------------------------------------------

function valutaOggetto(giro: Giro, def: Oggetto, posa: Posa, ctx0: Contesto, rits: Rits, profondita: number): Parziale {
  const quiDentro = `Oggetto «${def.nome}»`;
  const seme0 = new Lettore(giro, rits, ctx0, quiDentro).fisso('oggetto/seme', def.seme, ctx0.seme);
  const ctx: Contesto = { ...ctx0, seme: seme0 };
  let lettore = new Lettore(giro, rits, ctx, quiDentro);

  // Values with a name: one number for each copy of the object, the same at every
  // address that lists it. A retouch from outside on one of those addresses still wins.
  if (def.valori) {
    const condivisi: Ritocchi = {};
    for (const [nome, v] of Object.entries(def.valori)) {
      const n = lettore.num(`valori/${nome}`, v.valore, 0);
      for (const indirizzo of v.a) condivisi[indirizzo] = n;
    }
    rits = copri(giro, dichiara(giro, condivisi, `${quiDentro}, valori`), rits);
    lettore = new Lettore(giro, rits, ctx, quiDentro);
  }
  const scala = posa.scala * lettore.num('oggetto/grandezza', def.grandezza, 1);
  const specchiato = lettore.scelta('oggetto/specchiato', def.specchiato, false);
  const specchio = (posa.specchio * (specchiato ? -1 : 1)) as 1 | -1;
  const fuori = vuoto();
  const problemiPrima = giro.problemi.length;

  const aggiungi = (sub: Parziale, parte: string): void => {
    for (const a of sub.aperture) {
      // An opening that is not visible from outside stops at the object that owns its line.
      if (a.livello >= 1 && !a.visibile) continue;
      a.parte = parte;
      a.livello += 1;
      fuori.aperture.push(a);
    }
    fuori.tratti.push(...sub.tratti);
    fuori.giunti.push(...sub.giunti);
    fuori.ingombri.push(...sub.ingombri);
  };

  // Object steps: searches that look at the parts among themselves. Two searches add up:
  // an attempt is better only when the sum of what is left is smaller, so none undoes another.
  const ricerche: RicercaOggetto[] = [];
  for (const pronto of preparaPassaggi(giro, lettore, def.passaggi, 'oggetto', 'passaggi', ctx.percorso)) {
    if (pronto.def.oggetto) ricerche.push(pronto.def.oggetto(pronto.valori, pronto.aiuti));
  }
  const tentativi = ricerche.reduce((m, r) => Math.max(m, r.tentativi), 1);
  const costi = (nuovi: Ingombro[]): number[] => ricerche.map((r) => r.costo(nuovi, fuori.ingombri));
  const somma = (c: number[]): number => c.reduce((a, b) => a + b, 0);
  /** Places one new piece, reshuffling its dice while it costs something; what a discarded attempt wrote is thrown away with it. */
  const cerca = (posa1: (tentativo: number) => Parziale): Parziale => {
    const segno = giro.legami.length;
    const segnoCopie = giro.copie.length;
    const segnoValori = giro.valori?.length ?? 0;
    const prendi = (): [Legame[], Copia[], ValoreSpiegato[]] => [
      giro.legami.splice(segno),
      giro.copie.splice(segnoCopie),
      giro.valori?.splice(segnoValori) ?? [],
    ];
    let sub = posa1(ctx.tentativo);
    let suoi = prendi();
    let resta = costi(sub.ingombri);
    for (let t = 1; t < tentativi && somma(resta) > 0; t++) {
      const prova = posa1(ctx.tentativo + t);
      const diProva = prendi();
      const quanto = costi(prova.ingombri);
      if (somma(quanto) < somma(resta)) {
        sub = prova;
        suoi = diProva;
        resta = quanto;
      }
    }
    ricerche.forEach((r, i) => {
      if (resta[i] > 0) problema(giro, quiDentro, r.seResta(resta[i]));
    });
    giro.legami.push(...suoi[0]);
    giro.copie.push(...suoi[1]);
    giro.valori?.push(...suoi[2]);
    return sub;
  };

  // The parts. The first one carries the attachment of the whole object. Where a part
  // sits is a Valore like any other number, and a loose part is searched like an attached one.
  def.parti.forEach((parte, i) => {
    const c = Math.cos(posa.ang);
    const z = Math.sin(posa.ang);
    const qualeOggetto = lettore.crudo<string>(`parte/${parte.id}/oggetto`, parte.oggetto).v;
    const suoi = copri(
      giro,
      dichiara(giro, parte.ritocchi, `${quiDentro}, parte «${parte.id}»`),
      Object.fromEntries(Object.entries(entra(rits, `parte/${parte.id}/`)).filter(([indirizzo]) => !DELLA_PARTE.has(indirizzo))),
    );
    const tiriDelPadre = lettore.fisso(`parte/${parte.id}/tiriDelPadre`, parte.tiriDelPadre, false) === true;
    const posaLa = (tentativo: number): Parziale => {
      // A part that draws "as its parent" has its name on the sheet, not in the dice.
      const ctxP: Contesto = { ...ctx, percorso: `${ctx.percorso}/${parte.id}`, dadi: tiriDelPadre ? dadiDi(ctx) : `${dadiDi(ctx)}/${parte.id}`, tentativo };
      const leggi = (campo: 'x' | 'y' | 'angolo'): number => {
        const n = lettore.num(`parte/${parte.id}/${campo}`, parte[campo], 0, ctxP);
        if (Number.isFinite(n)) return n;
        problema(giro, quiDentro, `La parte «${parte.id}» ha «${campo}» che non è un numero: conto 0.`);
        return 0;
      };
      const x = leggi('x') * scala;
      const y = leggi('y') * scala * specchio;
      return istanzia(
        giro,
        qualeOggetto,
        {
          ...(i === 0 ? posa : { attaccata: false, legato: false, morbidezza: 1 }),
          pos: { x: posa.pos.x + x * c - y * z, y: posa.pos.y + x * z + y * c },
          ang: posa.ang + leggi('angolo') * RAD * specchio,
          continuita: i === 0 ? posa.continuita : 'spigolo',
          capo: i === 0 ? posa.capo : 'inizio',
          scala,
          specchio,
        },
        ctxP,
        suoi,
        profondita + 1,
      );
    };
    aggiungi(ricerche.length > 0 ? cerca(posaLa) : posaLa(ctx.tentativo), parte.id);
  });

  // The rules, in order.
  for (const regola of def.regole) {
    const base = `regole/${regola.nome}`;
    const quiRegola = `${quiDentro}, regola «${regola.nome}»`;
    const volte = Math.max(1, Math.round(lettore.num(`${base}/volte`, regola.volte, 1)));
    // A rule that has taken the place of rules moved into an object of their own (see `Regola.tiriDelPadre`).
    const tiriDelPadre = lettore.fisso(`${base}/tiriDelPadre`, regola.tiriDelPadre, false) === true;
    // Retouches from outside for this rule: `…/come/<variabile>` changes the joint,
    // `…/cosa/<indirizzo>` reaches what the rule attaches.
    const comeDaFuori = entra(rits, `${base}/come/`);
    const cosaDaFuori = entra(rits, `${base}/cosa/`);
    const suoiRitocchi = dichiara(giro, regola.ritocchi, quiRegola);
    // "Dove" and the single openings can be retouched from outside like everything else.
    const dove: Dove = { ...regola.dove, ...(lettore.sotto(`${base}/dove/`) as Dove) };
    const singoli = lettore.crudo<Regola['singoli']>(`${base}/singoli`, regola.singoli).v;
    for (const variabile of Object.keys(regola.come ?? {})) {
      if (!(variabile in GIUNTO_DI_PARTENZA)) {
        problema(giro, quiRegola, `«${variabile}» non è una variabile del giunto (${Object.keys(GIUNTO_DI_PARTENZA).join(', ')}).`);
      }
    }
    let sorgenti = fuori.aperture.filter((a) => !dove.parte || sta(a, ctx.percorso, dove.parte));
    // A rule that finds nothing says why, instead of attaching nothing in silence.
    if (dove.parte && sorgenti.length === 0) {
      const nomi = [...def.parti.map((q) => q.id), ...def.regole.map((q) => q.nome)];
      const primo = dove.parte.split('/')[0].split('.')[0];
      if (!nomi.includes(primo)) {
        problema(giro, quiRegola, `Cerca la parte «${dove.parte}», ma in «${def.nome}» non c'è (ci sono: ${nomi.join(', ') || 'nessuna'}). Non attacca niente.`);
      } else if (giro.problemi.length === problemiPrima) {
        // When something above already went wrong (a missing thing, too many levels) that is the reason, and it is said there.
        problema(giro, quiRegola, `Sulla parte «${dove.parte}» non trova aperture${dove.parte.includes('/') ? ': controlla il percorso, o che siano visibili da fuori' : ''}. Non attacca niente.`);
      }
    }
    for (let volta = 0; volta < volte; volta++) {
      // "Quali" counts the openings with that label, free or not: the number of an
      // opening does not change when another rule takes one.
      const libere = dove.soloLibere ?? true;
      const candidate = sorgenti.filter((a) => !dove.etichetta || a.etichetta === dove.etichetta);
      const quali = qualiInChiaro(dove.quali, ctx, `${base}/dove/quali`);
      let scelte = filtra(candidate, quali);
      if (dove.tranne) scelte = candidate.filter((a) => !scelte.includes(a));
      const prima = scelte.length;
      scelte = scelte.filter((a) => (!dove.lato || a.lato === dove.lato) && (!libere || a.usate < a.capienza));
      if (volta === 0 && sorgenti.length > 0) {
        if (candidate.length === 0) {
          const ci = [...new Set(sorgenti.map((a) => a.etichetta))].join(', ');
          problema(giro, quiRegola, `Non trova aperture «${dove.etichetta}»${dove.parte ? ` sulla parte «${dove.parte}»` : ''} (ci sono: ${ci}). Non attacca niente.`);
        } else if (Array.isArray(quali) && !dove.tranne && quali.some((numero) => numero < 1 || numero > candidate.length)) {
          const fuoriElenco = quali.filter((numero) => numero < 1 || numero > candidate.length).join(', ');
          problema(giro, quiRegola, `Chiede l'apertura numero ${fuoriElenco}, ma le aperture «${dove.etichetta ?? 'di ogni etichetta'}» sono ${candidate.length}.`);
        } else if (prima === 0) {
          problema(giro, quiRegola, `Tra le ${candidate.length} aperture che guarda, nessuna è tra «${qualiInParole(quali, dove.tranne)}». Non attacca niente.`);
        } else if (scelte.length === 0) {
          problema(giro, quiRegola, dove.lato && !candidate.some((a) => a.lato === dove.lato) ? `Nessuna delle aperture che guarda è dal lato «${dove.lato}». Non attacca niente.` : 'Le aperture che guarda sono già tutte occupate. Non attacca niente.');
        }
      }
      const nuove: AperturaPosata[] = [];
      scelte.forEach((ap, k) => {
        // Order: counted inside the nearest repetition. In a chain it is the number of
        // the turn; among sisters it is their order; a rule that attaches one thing only
        // is not a repetition, and the order stays the parent's.
        const ord = volte > 1 ? { k: volta, n: volte } : scelte.length > 1 ? { k, n: scelte.length } : ctx.ord;
        const ctxR: Contesto = { ...ctx, percorso: `${ctx.percorso}/${regola.nome}.${volta}.${k}`, dadi: `${dadiDi(ctx)}/${regola.nome}.${volta}.${k}`, ord };
        const numero = candidate.indexOf(ap) + 1;
        const lettoreR = new Lettore(giro, rits, ctxR, quiDentro);
        const figlio = scegli(lettoreR.crudo<Scelta<string | null>>(`${base}/scelta`, regola.cosa).v, ctxR, 'cosa', null);
        if (figlio === null) return;
        if (!giro.lib[figlio]) {
          problema(giro, quiRegola, `Sceglie «${figlio}», che non è nella libreria.`);
          return;
        }

        // The joint: starting values, then the three steps where it can be written,
        // nearest to the copy last: the group of openings, this rule (as written, then as
        // retouched on the rule from an outer object), this one opening only.
        const diQuestaCopia = dichiara(giro, singoli?.[numero], `${quiRegola}, apertura ${numero}`);
        const soloGiunto = entra(diQuestaCopia, 'giunto/');
        const scritti = (r: Rits): Array<[string, unknown, string]> =>
          Object.entries(r)
            .filter(([chiave]) => chiave in GIUNTO_DI_PARTENZA)
            .map(([chiave, ritocco]) => [chiave, ritocco.v, ritocco.chiave]);
        const usa = (r: Rits): void => {
          for (const [chiave, ritocco] of Object.entries(r)) if (chiave in GIUNTO_DI_PARTENZA) giro.usati.add(ritocco.chiave);
        };
        const delGruppo = `Linea «${ap.tratto?.linea ?? '?'}», aperture «${ap.etichetta}»`;
        const gradini: Array<[Gradino, Array<[string, unknown, string]>]> = [
          ['apertura', Object.entries(ap.giunto ?? {}).map(([chiave, v]) => [chiave, v, delGruppo])],
          ['regola', Object.entries(regola.come ?? {}).map(([chiave, v]) => [chiave, v, quiRegola])],
          ['regola', scritti(comeDaFuori)],
          ['copia', scritti(soloGiunto)],
        ];
        usa(comeDaFuori);
        usa(soloGiunto);
        const g = { ...GIUNTO_DI_PARTENZA } as Giunto;
        const origine: Partial<Record<string, Gradino>> = {};
        const scrittoDa: Record<string, string> = {};
        for (const [gradino, variabili] of gradini) {
          for (const [chiave, v, da] of variabili) {
            if (v === undefined) continue;
            (g as unknown as Record<string, unknown>)[chiave] = v;
            origine[chiave] = gradino;
            scrittoDa[chiave] = da;
          }
        }
        const continuita = scegli(g.continuita, ctxR, 'giunto/continuita', 'liscio' as Continuita);
        const stacco = scegli(g.stacco, ctxR, 'giunto/stacco', false);
        const distanza = val(g.distanza, ctxR, 'giunto/distanza') * scala;
        const angolo = val(g.angolo, ctxR, 'giunto/angolo') * RAD;
        const morbidezza = val(g.morbidezza, ctxR, 'giunto/morbidezza', 1);
        const capo = scegli(g.capo as Scelta<Giunto['capo']>, ctxR, 'giunto/capo', 'inizio' as Giunto['capo']);
        const rispettoA = scegli(g.rispettoA as Scelta<Giunto['rispettoA']>, ctxR, 'giunto/rispettoA', 'apertura' as Giunto['rispettoA']);
        if (![distanza, angolo, morbidezza].every(Number.isFinite)) {
          problema(giro, ctxR.percorso, `Il giunto della regola «${regola.nome}» ha un numero che non si legge (distanza, angolo o morbidezza): questa copia non viene attaccata.`);
          return;
        }
        if (giro.valori) {
          const ricorda = (variabile: string, valore: number | string | boolean): void => {
            giro.valori?.push({
              percorso: ctxR.percorso,
              indirizzo: `giunto/${variabile}`,
              valore,
              da: scrittoDa[variabile] ?? 'partenza',
              gradino: origine[variabile],
            });
          };
          ricorda('continuita', continuita);
          ricorda('stacco', stacco);
          ricorda('distanza', distanza);
          ricorda('angolo', angolo / RAD);
          ricorda('morbidezza', morbidezza);
        }
        if (ap.permesse && !ap.permesse.includes(continuita)) {
          problema(
            giro,
            ctxR.percorso,
            `Il giunto «${continuita}» non è tra quelli che l'apertura «${ap.etichetta}» accetta (${ap.permesse.join(', ')}).`,
          );
        }
        let dir =
          rispettoA === 'foglio' ? angolo : (rispettoA === 'oggetto' ? posa.ang : ap.dir) + angolo * specchio;
        let pos = { x: ap.pos.x + Math.cos(dir) * distanza, y: ap.pos.y + Math.sin(dir) * distanza };
        // The steps of the joint are retouched like the joint: from outside on the rule, then on this one copy.
        const delGiunto: Rits = {};
        for (const r of [comeDaFuori, soloGiunto]) {
          for (const [chiave, ritocco] of Object.entries(r)) if (!(chiave in GIUNTO_DI_PARTENZA) || chiave === 'passaggi') delGiunto[`giunto/${chiave}`] = ritocco;
        }
        // A point that has moved in its circle: a line that carries the line on from its end, pen down, comes back
        // to where the same joint would have put it with no circle, so what follows does not move. A branch from
        // a point along the line, an object, or anything with the pen lifted, goes with the point as it is.
        const inCapo = ap.u >= 0.999 || ap.u <= 0.001;
        const era = !stacco && inCapo && giro.lib[figlio]?.tipo === 'linea' ? ap.naturale : undefined;
        let dirEra = era ? (rispettoA === 'foglio' ? angolo : (rispettoA === 'oggetto' ? posa.ang : era.dir) + angolo * specchio) : dir;
        let posEra = era ? { x: era.pos.x + Math.cos(dirEra) * distanza, y: era.pos.y + Math.sin(dirEra) * distanza } : pos;
        const lettoreG = new Lettore(giro, delGiunto, ctxR, quiRegola);
        for (const pronto of preparaPassaggi(giro, lettoreG, g.passaggi, 'giunto', 'giunto/passaggi', ctxR.percorso)) {
          if (!pronto.def.giunto) continue;
          const mossa = pronto.def.giunto({ pos, dir }, pronto.valori, pronto.aiuti);
          pos = mossa.pos;
          dir = mossa.dir;
          if (era) {
            const mossaEra = pronto.def.giunto({ pos: posEra, dir: dirEra }, pronto.valori, pronto.aiuti);
            posEra = mossaEra.pos;
            dirEra = mossaEra.dir;
          }
        }

        // Pen down and a distance: the engine draws the joining curve itself.
        let ponte: Tratto | undefined;
        // What the attached thing continues: the parent at the opening, or the end of the bridge when there is one.
        let velocitaPrima = ap.velocita;
        let curvaturaPrima = ap.curvatura * (Math.cos(dir - ap.tangente) >= 0 ? 1 : -1);
        if (!stacco && distanza > 1e-6 && ap.tratto && !ap.tratto.costruzione) {
          const telaio = (qui: Punto, verso: number, curvatura: number): SocketFrame => ({
            pos: qui,
            tangent: { x: Math.cos(verso), y: Math.sin(verso) },
            curvature: curvatura,
            heightClass: 'free',
            continuity: SIGLA[continuita],
          });
          // The bridge leaves with the curvature of the parent only when it leaves along the parent's own direction.
          const lungoIlPadre = Math.abs(Math.sin(ap.dir - ap.tangente)) < 1e-6;
          const esce = telaio(ap.pos, ap.dir, lungoIlPadre ? ap.curvatura * (Math.cos(ap.dir - ap.tangente) >= 0 ? 1 : -1) : 0);
          const entra1 = telaio(pos, dir, 0);
          const curve = raccorda(esce, entra1, continuita);
          if (continuita === 'liscio-in-curvatura' && curve.length === 1 && achievedBridgeContinuity(curve[0], esce, entra1) !== 'G2') {
            problema(giro, ctxR.percorso, `Il raccordo «liscio in curvatura» della regola «${regola.nome}» qui non riesce: è liscio (stessa direzione ai due capi), ma la curvatura salta alla partenza.`);
          }
          const curva = curve[curve.length - 1];
          const arrivo = { x: 3 * (curva.p3.x - curva.p2.x), y: 3 * (curva.p3.y - curva.p2.y) };
          const piega = { x: 6 * (curva.p3.x - 2 * curva.p2.x + curva.p1.x), y: 6 * (curva.p3.y - 2 * curva.p2.y + curva.p1.y) };
          const v1 = hypot2(arrivo.x, arrivo.y);
          if (v1 > 1e-9) {
            velocitaPrima = v1;
            curvaturaPrima = (arrivo.x * piega.y - arrivo.y * piega.x) / (v1 * v1 * v1);
          }
          const id = `${ctxR.percorso}/raccordo`;
          ponte = {
            id,
            linea: 'raccordo',
            percorso: id,
            punti: campionaSpina(curve).map((q) => ({ x: q.x, y: q.y })),
            legatoInizio: true,
            legatoFine: true,
            costruzione: false,
            stroke: {
              id,
              spine: curve,
              direction: 1,
              order: 0,
              seed: `${ctx.seme}|${dadiDi(ctxR)}/raccordo`,
              penId: ap.tratto.stroke?.penId ?? giro.penna,
              inkColor: ap.tratto.stroke?.inkColor ?? giro.colore,
              penUpBefore: false,
              meta: { role: 'raccordo' },
            },
          };
        }

        // A construction line leaves no ink: what hangs from it starts with the pen in the air.
        const legato = !stacco && !!ap.tratto && !ap.tratto.costruzione;
        const continua = legato && distanza <= 1e-6 && ap.tratto?.stroke && ap.u >= 0.999;
        const attacca = (tentativo: number): Parziale =>
          istanzia(
            giro,
            figlio,
            {
              pos,
              ang: dir,
              continuita,
              capo,
              attaccata: true,
              legato,
              scala,
              specchio,
              morbidezza,
              velocita: velocitaPrima,
              curvatura: curvaturaPrima,
              genitore: continua && ap.tratto?.stroke ? { id: ap.tratto.stroke.id, valori: g.valori ?? {} } : undefined,
              ...(era ? { naturale: { pos: posEra, ang: dirEra }, ...(ap.portata !== undefined ? { portata: ap.portata } : {}) } : {}),
            },
            // A piece separated from its object throws the dice from where it was: only the first copy, or all would be equal.
            { ...ctxR, dadi: tiriDelPadre && volta === 0 && k === 0 ? dadiDi(ctx) : ctxR.dadi, tentativo },
            copri(giro, copri(giro, suoiRitocchi, cosaDaFuori), Object.fromEntries(Object.entries(diQuestaCopia).filter(([indirizzo]) => !indirizzo.startsWith('giunto/')))),
            profondita + 1,
          );
        const sub = ricerche.length > 0 ? cerca(attacca) : attacca(ctx.tentativo);
        ap.usate++;
        if (legato && ap.tratto) {
          if (ap.u >= 0.999) ap.tratto.legatoFine = true;
          if (ap.u <= 0.001) ap.tratto.legatoInizio = true;
        }
        fuori.giunti.push({
          pos: ap.pos,
          dir,
          stacco,
          continuita,
          distanza,
          regola: regola.nome,
          percorso: ctxR.percorso,
          apertura: numero,
          origine,
          etichetta: ap.etichetta,
          cosa: figlio,
          padre: ctx.percorso,
          oggetto: def.nome,
        });
        if (ponte) fuori.tratti.push(ponte);
        const primaDi = fuori.aperture.length;
        aggiungi(sub, regola.nome);
        nuove.push(...fuori.aperture.slice(primaDi));
      });
      sorgenti = nuove;
      if (sorgenti.length === 0) break;
    }
  }

  const versoFuori = lettore.crudo<string[] | undefined>('oggetto/fuori', def.fuori).v;
  if (versoFuori) fuori.aperture = fuori.aperture.filter((a) => versoFuori.includes(a.etichetta));
  const disegnati = fuori.tratti.filter((t) => !t.costruzione);
  const etichette = lettore.crudo<string[] | undefined>('oggetto/etichette', def.etichette).v;
  if (etichette?.length && disegnati.length > 0) {
    const c = cerchio(disegnati.flatMap((t) => t.punti));
    const scritto = lettore.crudo<Num | undefined>('oggetto/ingombro', def.ingombro).v;
    if (scritto !== undefined) c.raggio = val(scritto, ctx, 'oggetto/ingombro', c.raggio) * scala;
    for (const etichetta of etichette) fuori.ingombri.push({ etichetta, ...c });
  }
  return fuori;
}

function istanzia(giro: Giro, id: string, posa: Posa, ctx: Contesto, rits: Rits, profondita: number): Parziale {
  const def = giro.lib[id];
  if (!def) {
    problema(giro, ctx.percorso, `«${id}» non è nella libreria.`);
    return vuoto();
  }
  if (profondita > LIVELLI_AL_MASSIMO) {
    problema(giro, ctx.percorso, `«${id}»: troppi oggetti uno dentro l'altro, mi fermo.`);
    return vuoto();
  }
  const dentro = def.tipo === 'oggetto' ? giro.pila.filter((q) => q === id).length : 0;
  if (dentro > 0) giro.dentroSeStessi.add(id);
  if (dentro >= giro.giri) return vuoto();
  giro.tutte++;
  if ((dentro > 0 || giro.annidati > 0) && ++giro.fatte > giro.massimo) {
    if (!giro.tronca) throw new TroppeCopie();
    problema(giro, giro.pila[0] ?? id, `Il disegno passa le ${giro.massimo} copie dentro un oggetto attaccato a se stesso: mi fermo qui, il resto non è disegnato.`);
    return vuoto();
  }
  giro.copie.push({ percorso: ctx.percorso, id, tipo: def.tipo });
  if (def.tipo === 'linea') return valutaLinea(giro, def, posa, ctx, rits);
  giro.pila.push(id);
  if (dentro > 0) giro.annidati++;
  try {
    return valutaOggetto(giro, def, posa, ctx, rits, profondita);
  } finally {
    giro.pila.pop();
    if (dentro > 0) giro.annidati--;
  }
}

// --- Values along the line across the joints (#26) -----------------------------

function legaIValori(strokes: Stroke[], legami: Legame[]): void {
  if (legami.length === 0) return;
  const perId = new Map(strokes.map((s) => [s.id, s]));
  const prossimo = new Map<string, Legame>();
  const haPrima = new Set<string>();
  for (const l of legami) {
    if (!perId.has(l.da) || !perId.has(l.a) || prossimo.has(l.da)) continue;
    if (!Object.values(l.valori).some((c) => c && c !== 'libero')) continue;
    prossimo.set(l.da, l);
    haPrima.add(l.a);
  }
  for (const partenza of prossimo.keys()) {
    if (haPrima.has(partenza)) continue;
    const catena: Stroke[] = [];
    const entrate: Array<Legame | null> = [];
    let id: string | undefined = partenza;
    let entrata: Legame | null = null;
    while (id && perId.has(id) && !catena.includes(perId.get(id) as Stroke)) {
      catena.push(perId.get(id) as Stroke);
      entrate.push(entrata);
      entrata = prossimo.get(id) ?? null;
      id = entrata?.a;
    }
    if (catena.length < 2) continue;
    const canali = new Set<Canale>();
    for (const e of entrate) {
      for (const [canale, c] of Object.entries(e?.valori ?? {}) as Array<[Canale, ContinuitaValore]>) {
        if (c && c !== 'libero') canali.add(canale);
      }
    }
    for (const canale of canali) {
      if (!catena.some((st) => st.envelopes?.channels[canale])) continue;
      const pezzi = catena.map((st, i) => ({
        id: st.id,
        lengthMm: Math.max(1e-3, spineArcLength(st.spine)),
        envelope: st.envelopes?.channels[canale] ?? createDefaultEnvelope(canale),
        entryContinuity: i === 0 ? ('none' as EnvelopeContinuity) : DEI_VALORI[entrate[i]?.valori[canale] ?? 'libero'],
      }));
      const risolta = enforceEnvelopeChainContinuity(pezzi);
      catena.forEach((st, i) => {
        st.envelopes ??= { channels: {} };
        st.envelopes.channels[canale] ??= pezzi[i].envelope;
        st.solvedEnvelopeSplines ??= {};
        st.solvedEnvelopeSplines[canale] = risolta.segments[i];
      });
    }
  }
}

/**
 * Evaluates an object of the library: same seed, same drawing.
 *
 * An object attached to itself (A on A, INTENTO #4 and #50) has no end of its
 * own. When the drawing passes the limit of copies the engine looks for the
 * most turns of self-nesting that fit, so every branch stops at the same turn
 * instead of one branch eating the whole limit, and says where it stopped.
 */
export function valuta(lib: Libreria, radice: string, opzioni: Opzioni | string = {}): Risultato {
  const o: Opzioni = typeof opzioni === 'string' ? { seme: opzioni } : opzioni;
  const massimo = Math.max(1, Math.round(o.massimoCopie ?? COPIE_AL_MASSIMO));
  const intero = unGiro(lib, radice, o, massimo, Infinity, false);
  if (intero.risultato) return intero.risultato;
  let buono: Risultato | null = null;
  let giri = 0;
  let prima = 0;
  for (let g = 1; g <= LIVELLI_AL_MASSIMO; g++) {
    const prova = unGiro(lib, radice, o, massimo, g, false);
    if (!prova.risultato) break;
    buono = prova.risultato;
    giri = g;
    // When the next turn would pass the limit for sure (it grows as fast as this one did), it is not tried.
    if (prima > 0 && prova.fatte * (prova.tutte / prima) > massimo * 1.5) break;
    prima = prova.tutte;
  }
  if (buono) {
    const chi = [...intero.dentroSeStessi].map((id) => `«${id}»`).join(', ');
    buono.problemi.unshift({
      dove: radice,
      testo: `${chi} ${intero.dentroSeStessi.size > 1 ? 'sono attaccati' : 'è attaccato'} a se stesso: senza un limite il disegno non finirebbe mai (oltre ${massimo} copie una dentro l'altra). Ne disegno ${giri === 1 ? 'un giro solo' : `${giri} giri, uno dentro l'altro`}. Per andare più in fondo attacca meno copie a ogni giro.`,
    });
    return buono;
  }
  return unGiro(lib, radice, o, massimo, Infinity, true).risultato as Risultato;
}

function unGiro(
  lib: Libreria,
  radice: string,
  o: Opzioni,
  massimo: number,
  giri: number,
  tronca: boolean,
): { risultato: Risultato | null; dentroSeStessi: Set<string>; fatte: number; tutte: number } {
  const giro: Giro = {
    lib,
    problemi: [],
    dichiarati: new Map(),
    usati: new Set(),
    legami: [],
    copie: [],
    valori: o.spiega ? [] : null,
    penna: o.penna ?? PENNA_DI_PARTENZA,
    colore: o.colore ?? COLORE_DI_PARTENZA,
    fatte: 0,
    massimo,
    tutte: 0,
    annidati: 0,
    giri,
    tronca,
    pila: [],
    dentroSeStessi: new Set(),
  };
  let parziale: Parziale;
  try {
    parziale = disegna(giro, radice, o);
  } catch (errore) {
    if (errore instanceof TroppeCopie) return { risultato: null, dentroSeStessi: giro.dentroSeStessi, fatte: giro.fatte, tutte: giro.tutte };
    throw errore;
  }
  return { risultato: chiudi(giro, parziale), dentroSeStessi: giro.dentroSeStessi, fatte: giro.fatte, tutte: giro.tutte };
}

function disegna(giro: Giro, radice: string, o: Opzioni): Parziale {
  return istanzia(
    giro,
    radice,
    {
      pos: { x: 0, y: 0 },
      ang: 0,
      continuita: 'spigolo',
      capo: 'inizio',
      attaccata: false,
      legato: false,
      scala: 1,
      specchio: 1,
      morbidezza: 1,
    },
    { seme: o.seme ?? 'a', percorso: radice, ord: { k: 0, n: 1 }, tentativo: 0 },
    {},
    0,
  );
}

function chiudi(giro: Giro, parziale: Parziale): Risultato {
  const strokes: Stroke[] = [];
  for (const t of parziale.tratti) {
    if (!t.stroke) continue;
    t.stroke.order = strokes.length;
    strokes.push(t.stroke);
  }
  legaIValori(strokes, giro.legami);
  // A retouch that named nothing in any copy is said out loud, never dropped in silence.
  for (const [chiave, dove] of giro.dichiarati) {
    if (!giro.usati.has(chiave)) problema(giro, dove, `Il ritocco «${chiave.slice(dove.length + 3)}» non trova niente da ritoccare.`);
  }
  return {
    strokes,
    tratti: parziale.tratti,
    aperture: parziale.aperture,
    giunti: parziale.giunti,
    ingombri: parziale.ingombri,
    problemi: giro.problemi,
    valori: giro.valori ?? [],
    copie: giro.copie,
  };
}
