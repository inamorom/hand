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
import { buildSpineArcLut, evalSpineAtArcLength, spineArcLength } from '../geometry';
import { connectSocketsFair } from '../socket';
import type { Continuity, CubicBezier, PenStrategyId, SocketFrame, Stroke } from '../types';
import {
  campionaSpina,
  direzioneAlCapo,
  formaDaFamiglia,
  formaDaPunti,
  lunghezza,
  spinaDa,
  velocitaIn,
  type PuntoLinea,
} from './forma';
import {
  PASSAGGI_DI_OGNI_LINEA,
  passaggio,
  type AiutiPassaggio,
  type RicercaOggetto,
  type ValoriPassaggio,
} from './passaggi';
import type {
  AperturaPosata,
  Canale,
  Continuita,
  ContinuitaValore,
  Copia,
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
  Quali,
  Risultato,
  Ritocchi,
  Scelta,
  Tratto,
  ValoreSpiegato,
} from './tipi';
import { caso01, scegli, val, type Contesto } from './valore';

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
}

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
    giro.dichiarati.set(chiave, dove);
    fuori[indirizzo] = { v, chiave };
  }
  return fuori;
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
  for (const scritto of lista ?? []) {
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

/**
 * How the joint places a line: size and mirror, then turned and moved so that
 * the attached end sits on the joint. "Liscio": the line leaves in the
 * direction of the joint. "Spigolo": the drawing axis follows the direction
 * and the line makes the angle it has.
 */
function messaSulGiunto(p: PuntoLinea[], grandezza: number, specchio: number, posa: Posa): Messa {
  const sx = grandezza;
  const sy = grandezza * specchio;
  const q = p.map((r) => ({ x: r.x * sx, y: r.y * sy }));
  const alContrario = posa.capo === 'fine';
  const o = alContrario ? q[q.length - 1] : q[0];
  const L = lunghezza(q);
  let giro0: number;
  if (posa.continuita === 'spigolo' || L < 1e-9) giro0 = posa.ang - (alContrario ? Math.PI : 0);
  else giro0 = posa.ang - (direzioneAlCapo(q, alContrario) + (alContrario ? Math.PI : 0));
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
  let p2 = allaFine ? seg.p1 : seg.p2;
  let braccio = Math.hypot(p1.x - p0.x, p1.y - p0.y);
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
  if (posa.continuita === 'liscio-in-curvatura' && posa.curvatura !== undefined) {
    // Curvature of a cubic at its start: (2/3) · cross(p1−p0, p2−p1) / |p1−p0|³.
    const lungo = (p2.x - p1.x) * t.x + (p2.y - p1.y) * t.y;
    const h = 1.5 * posa.curvatura * braccio * braccio;
    p2 = { x: p1.x + t.x * lungo + n.x * h, y: p1.y + t.y * lungo + n.y * h };
    cambiata = true;
  }
  if (allaFine) {
    seg.p2 = p1;
    seg.p1 = p2;
  } else {
    seg.p1 = p1;
    seg.p2 = p2;
  }
  return cambiata;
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
  for (const p of punti) raggio = Math.max(raggio, Math.hypot(p.x - centro.x, p.y - centro.y));
  return { centro, raggio };
}

// --- Linea -------------------------------------------------------------------

function valutaLinea(giro: Giro, def: Linea, posa: Posa, ctx0: Contesto, rits: Rits): Parziale {
  const qui = `Linea «${def.nome}»`;
  const seme0 = new Lettore(giro, rits, ctx0, qui).fisso('oggetto/seme', def.seme, ctx0.seme);
  const ctx: Contesto = { ...ctx0, seme: seme0 };
  const lettore = new Lettore(giro, rits, ctx, qui);
  const dove = ctx.percorso;

  // 1. Forma
  let p: PuntoLinea[];
  if ('punti' in def.forma) {
    p = formaDaPunti(def.forma.punti);
  } else {
    const parametri: Record<string, unknown> = {};
    for (const [chiave, proprio] of Object.entries(def.forma.parametri ?? {})) {
      const indirizzo = `forma/${chiave}`;
      const crudo = lettore.crudo(indirizzo, proprio).v;
      parametri[chiave] =
        typeof crudo === 'string' || typeof crudo === 'boolean'
          ? lettore.fisso<string | boolean>(indirizzo, undefined, crudo)
          : lettore.num(indirizzo, proprio as Num, 0);
    }
    try {
      const nata = formaDaFamiglia(def.forma.famiglia, parametri, `${ctx.seme}|${ctx.percorso}`);
      p = nata.punti;
      if (nata.avviso) problema(giro, dove, `La formula di «${def.nome}» non si legge (${nata.avviso}): la linea tiene una forma buona finché non la correggi.`);
    } catch (errore) {
      problema(giro, dove, `La famiglia «${def.forma.famiglia}» non ha dato una linea: ${(errore as Error).message}`);
      p = [{ x: 0, y: 0 }, { x: 10, y: 0 }];
    }
  }

  // Size and mirror are variables of every object; the steps on the sheet need them already.
  const grandezza = lettore.num('oggetto/grandezza', def.grandezza, 1) * posa.scala;
  const specchiato = lettore.scelta('oggetto/specchiato', def.specchiato, false);
  const specchio = posa.specchio * (specchiato ? -1 : 1);

  // 2. Passaggi, in the order written. The four every line has are there even when not written.
  const lista: Passaggio[] = [...(def.passaggi ?? [])];
  for (const tipo of PASSAGGI_DI_OGNI_LINEA) {
    const scritto = lista.some((q) => (q.nome ?? q.tipo) === tipo);
    if (!scritto && Object.keys(rits).some((indirizzo) => indirizzo.startsWith(`passaggi/${tipo}/`))) lista.push({ tipo });
  }
  // Any other step of the registry can be switched on from outside the same way: writing one of its values is enough.
  for (const indirizzo of Object.keys(rits)) {
    const tipo = /^passaggi\/([^/]+)\/[^/]+$/.exec(indirizzo)?.[1];
    if (tipo && !lista.some((q) => (q.nome ?? q.tipo) === tipo) && passaggio(tipo)?.posti.includes('linea')) lista.push({ tipo });
  }
  for (const pronto of preparaPassaggi(giro, lettore, lista, 'linea', 'passaggi', dove)) {
    if (!pronto.def.linea) continue;
    if (pronto.def.spazio === 'foglio') {
      const messa = messaSulGiunto(p, grandezza || 1, specchio, posa);
      p = messa.indietro(pronto.def.linea(messa.avanti(p), pronto.valori, pronto.aiuti));
    } else {
      p = pronto.def.linea(p, pronto.valori, pronto.aiuti);
    }
  }

  // 3. Placement on the joint.
  p = messaSulGiunto(p, grandezza, specchio, posa).avanti(p);
  const spina = spinaDa(p);
  // When the joint reshapes the attached end, the spine is the truth and the dense line follows it.
  if (posa.attaccata && rifinisciIlCapo(spina, posa)) p = campionaSpina(spina);
  const alContrario = posa.capo === 'fine';
  const lut = buildSpineArcLut(spina, 24);
  const primo = spina[0];
  const ultimo = spina[spina.length - 1];
  const braccio = (a: Punto, b: Punto, riserva: number): number =>
    Math.hypot(b.x - a.x, b.y - a.y) > 1e-9 ? Math.atan2(b.y - a.y, b.x - a.x) : riserva;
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
      seed: `${ctx.seme}|${ctx.percorso}`,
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
    if (def.penna?.ritocchi) stroke.penOverrides = { ...def.penna.ritocchi };
    tratto.stroke = stroke;
    if (posa.genitore && tratto.legatoInizio) giro.legami.push({ da: posa.genitore.id, a: stroke.id, valori: posa.genitore.valori });
  }

  const fuori = vuoto();
  fuori.tratti.push(tratto);

  // 5. Aperture: "inizio" and "fine" are always there (they can be switched off), then the groups.
  const gruppi: Gruppo[] = [];
  if (def.inizio !== false) gruppi.push({ etichetta: 'inizio', quante: 1, da: 0, a: 0, direzione: 180, ...(def.inizio ?? {}) });
  for (const g of def.aperture ?? []) gruppi.push(g);
  if (def.fine !== false) gruppi.push({ etichetta: 'fine', quante: 1, da: 100, a: 100, direzione: 0, ...(def.fine ?? {}) });

  for (const g of gruppi) {
    const base = `aperture/${g.etichetta}`;
    const n = Math.max(0, Math.round(lettore.num(`${base}/quante`, g.quante, 0)));
    const da = lettore.fisso(`${base}/da`, g.da, 0) / 100;
    const a = lettore.fisso(`${base}/a`, g.a, 100) / 100;
    const irregolarita = lettore.fisso(`${base}/irregolarita`, g.irregolarita, 0);
    const capienza = lettore.fisso(`${base}/attacchi`, g.attacchi, 1);
    let nuove: AperturaPosata[] = [];
    for (let k = 0; k < n; k++) {
      // Order is counted inside the nearest repetition: here, the group.
      const ctxK: Contesto = { ...ctx, percorso: `${ctx.percorso}/${base}/${k}`, ord: { k, n } };
      const sola = g.singole?.[k + 1];
      let u = n === 1 ? (da + a) / 2 : da + ((a - da) * k) / (n - 1);
      if (irregolarita && n > 1) u += ((irregolarita / 100) * (a - da) * (caso01(ctxK, 'irregolarita') * 2 - 1)) / (n - 1);
      if (sola?.dove !== undefined) u = sola.dove / 100;
      u = Math.max(0, Math.min(1, u));
      // The side is read from the regular direction of the group, before any randomness.
      const scritta = lettore.crudo<Num | undefined>(`${base}/direzione`, sola?.direzione ?? g.direzione).v;
      const regolare = val(typeof scritta === 'object' ? { ...scritta, caso: 0 } : scritta, ctxK, `${base}/direzione`, 0);
      const gradi = lettore.num(`${base}/direzione`, sola?.direzione ?? g.direzione, 0, ctxK) * specchio;
      const seno = Math.sin(regolare * specchio * RAD);
      const lato: Lato | 'centro' = Math.abs(seno) < 1e-6 ? 'centro' : seno > 0 ? 'sinistra' : 'destra';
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
        capienza: sola?.attacchi ?? capienza,
        usate: 0,
        visibile: g.visibile ?? true,
        giunto: sola?.giunto ? { ...(g.giunto ?? {}), ...sola.giunto } : g.giunto,
        permesse: g.continuitaPermesse,
        parte: '',
        percorso: ctx.percorso,
        tratto,
        u,
        tangente,
        velocita: velocitaIn(spina, u, lut),
        curvatura: qui.curvature,
        livello: 0,
      });
    }
    for (const pronto of preparaPassaggi(giro, lettore, g.passaggi, 'aperture', `${base}/passaggi`, dove)) {
      if (pronto.def.aperture) nuove = pronto.def.aperture(nuove, pronto.valori, pronto.aiuti);
    }
    fuori.aperture.push(...nuove);
  }

  if (def.etichette?.length && !costruzione) {
    const c = cerchio(p);
    if (def.ingombro !== undefined) c.raggio = def.ingombro * grandezza;
    for (const etichetta of def.etichette) fuori.ingombri.push({ etichetta, ...c });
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
  // One every N starting from number k (counted from 1).
  return aperture.filter((_, i) => i + 1 >= quali.da && (i + 1 - quali.da) % Math.max(1, quali.ogni) === 0);
}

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

  // The parts. The first one carries the attachment of the whole object.
  def.parti.forEach((parte, i) => {
    const c = Math.cos(posa.ang);
    const z = Math.sin(posa.ang);
    const x = (parte.x ?? 0) * scala;
    const y = (parte.y ?? 0) * scala * specchio;
    const suoi = copri(giro, dichiara(giro, parte.ritocchi, `${quiDentro}, parte «${parte.id}»`), entra(rits, `parte/${parte.id}/`));
    const sub = istanzia(
      giro,
      parte.oggetto,
      {
        ...(i === 0 ? posa : { attaccata: false, legato: false, morbidezza: 1 }),
        pos: { x: posa.pos.x + x * c - y * z, y: posa.pos.y + x * z + y * c },
        ang: posa.ang + (parte.angolo ?? 0) * RAD * specchio,
        continuita: i === 0 ? posa.continuita : 'spigolo',
        capo: i === 0 ? posa.capo : 'inizio',
        scala,
        specchio,
      },
      { ...ctx, percorso: `${ctx.percorso}/${parte.id}` },
      suoi,
      profondita + 1,
    );
    aggiungi(sub, parte.id);
  });

  // Object steps: searches that look at the parts among themselves.
  const ricerche: RicercaOggetto[] = [];
  for (const pronto of preparaPassaggi(giro, lettore, def.passaggi, 'oggetto', 'passaggi', ctx.percorso)) {
    if (pronto.def.oggetto) ricerche.push(pronto.def.oggetto(pronto.valori, pronto.aiuti));
  }

  // The rules, in order.
  for (const regola of def.regole) {
    const base = `regole/${regola.nome}`;
    const quiRegola = `${quiDentro}, regola «${regola.nome}»`;
    const volte = Math.max(1, Math.round(lettore.num(`${base}/volte`, regola.volte, 1)));
    // Retouches from outside for this rule: `…/come/<variabile>` changes the joint,
    // `…/cosa/<indirizzo>` reaches what the rule attaches.
    const comeDaFuori = entra(rits, `${base}/come/`);
    const cosaDaFuori = entra(rits, `${base}/cosa/`);
    const suoiRitocchi = dichiara(giro, regola.ritocchi, quiRegola);
    let sorgenti = fuori.aperture.filter((a) => !regola.dove.parte || a.parte === regola.dove.parte);
    for (let volta = 0; volta < volte; volta++) {
      // "Quali" counts the openings with that label, free or not: the number of an
      // opening does not change when another rule takes one.
      const libere = regola.dove.soloLibere ?? true;
      const candidate = sorgenti.filter((a) => !regola.dove.etichetta || a.etichetta === regola.dove.etichetta);
      let scelte = filtra(candidate, regola.dove.quali);
      if (regola.dove.tranne) scelte = candidate.filter((a) => !scelte.includes(a));
      scelte = scelte.filter((a) => (!regola.dove.lato || a.lato === regola.dove.lato) && (!libere || a.usate < a.capienza));
      const nuove: AperturaPosata[] = [];
      scelte.forEach((ap, k) => {
        // Order: counted inside the nearest repetition. In a chain it is the number of
        // the turn; among sisters it is their order; a rule that attaches one thing only
        // is not a repetition, and the order stays the parent's.
        const ord = volte > 1 ? { k: volta, n: volte } : scelte.length > 1 ? { k, n: scelte.length } : ctx.ord;
        const ctxR: Contesto = { ...ctx, percorso: `${ctx.percorso}/${regola.nome}.${volta}.${k}`, ord };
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
        const diQuestaCopia = dichiara(giro, regola.singoli?.[numero], `${quiRegola}, apertura ${numero}`);
        const soloGiunto = entra(diQuestaCopia, 'giunto/');
        const scritti = (r: Rits): Array<[string, unknown, string]> =>
          Object.entries(r).map(([chiave, ritocco]) => [chiave, ritocco.v, ritocco.chiave]);
        const delGruppo = `Linea «${ap.tratto?.linea ?? '?'}», aperture «${ap.etichetta}»`;
        const gradini: Array<[Gradino, Array<[string, unknown, string]>]> = [
          ['apertura', Object.entries(ap.giunto ?? {}).map(([chiave, v]) => [chiave, v, delGruppo])],
          ['regola', Object.entries(regola.come ?? {}).map(([chiave, v]) => [chiave, v, quiRegola])],
          ['regola', scritti(comeDaFuori)],
          ['copia', scritti(soloGiunto)],
        ];
        for (const r of Object.values(comeDaFuori)) giro.usati.add(r.chiave);
        for (const r of Object.values(soloGiunto)) giro.usati.add(r.chiave);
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
          g.rispettoA === 'foglio' ? angolo : (g.rispettoA === 'oggetto' ? posa.ang : ap.dir) + angolo * specchio;
        let pos = { x: ap.pos.x + Math.cos(dir) * distanza, y: ap.pos.y + Math.sin(dir) * distanza };
        for (const pronto of preparaPassaggi(giro, lettoreR, g.passaggi, 'giunto', 'giunto/passaggi', ctxR.percorso)) {
          if (!pronto.def.giunto) continue;
          const mossa = pronto.def.giunto({ pos, dir }, pronto.valori, pronto.aiuti);
          pos = mossa.pos;
          dir = mossa.dir;
        }

        // Pen down and a distance: the engine draws the joining curve itself.
        let ponte: Tratto | undefined;
        if (!stacco && distanza > 1e-6 && ap.tratto && !ap.tratto.costruzione) {
          const telaio = (qui: Punto, verso: number): SocketFrame => ({
            pos: qui,
            tangent: { x: Math.cos(verso), y: Math.sin(verso) },
            curvature: 0,
            heightClass: 'free',
            continuity: SIGLA[continuita],
          });
          const curva = connectSocketsFair(telaio(ap.pos, ap.dir), telaio(pos, dir), SIGLA[continuita]);
          const id = `${ctxR.percorso}/raccordo`;
          ponte = {
            id,
            linea: 'raccordo',
            percorso: id,
            punti: campionaSpina([curva]).map((q) => ({ x: q.x, y: q.y })),
            legatoInizio: true,
            legatoFine: true,
            costruzione: false,
            stroke: {
              id,
              spine: [curva],
              direction: 1,
              order: 0,
              seed: `${ctx.seme}|${id}`,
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
        const versoConcorde = Math.cos(dir - ap.tangente) >= 0 ? 1 : -1;
        const attacca = (tentativo: number): Parziale =>
          istanzia(
            giro,
            figlio,
            {
              pos,
              ang: dir,
              continuita,
              capo: g.capo,
              attaccata: true,
              legato,
              scala,
              specchio,
              morbidezza,
              velocita: ap.velocita,
              curvatura: ap.curvatura * versoConcorde,
              genitore: continua && ap.tratto?.stroke ? { id: ap.tratto.stroke.id, valori: g.valori ?? {} } : undefined,
            },
            { ...ctxR, tentativo },
            copri(giro, copri(giro, suoiRitocchi, cosaDaFuori), Object.fromEntries(Object.entries(diQuestaCopia).filter(([indirizzo]) => !indirizzo.startsWith('giunto/')))),
            profondita + 1,
          );
        // What a discarded attempt wrote in the lists of the sheet is thrown away with it.
        const segno = giro.legami.length;
        const segnoCopie = giro.copie.length;
        const segnoValori = giro.valori?.length ?? 0;
        let sub = attacca(ctx.tentativo);
        let legamiSuoi = giro.legami.splice(segno);
        let copieSue = giro.copie.splice(segnoCopie);
        let valoriSuoi = giro.valori?.splice(segnoValori) ?? [];
        for (const ricerca of ricerche) {
          let meglio = ricerca.costo(sub.ingombri, fuori.ingombri);
          for (let t = 1; t < ricerca.tentativi && meglio > 0; t++) {
            const prova = attacca(ctx.tentativo + t);
            const legamiDiProva = giro.legami.splice(segno);
            const copieDiProva = giro.copie.splice(segnoCopie);
            const valoriDiProva = giro.valori?.splice(segnoValori) ?? [];
            const quanto = ricerca.costo(prova.ingombri, fuori.ingombri);
            if (quanto < meglio) {
              meglio = quanto;
              sub = prova;
              legamiSuoi = legamiDiProva;
              copieSue = copieDiProva;
              valoriSuoi = valoriDiProva;
            }
          }
          if (meglio > 0) problema(giro, quiDentro, ricerca.seResta(meglio));
        }
        giro.legami.push(...legamiSuoi);
        giro.copie.push(...copieSue);
        giro.valori?.push(...valoriSuoi);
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
        const prima = fuori.aperture.length;
        aggiungi(sub, regola.nome);
        nuove.push(...fuori.aperture.slice(prima));
      });
      sorgenti = nuove;
      if (sorgenti.length === 0) break;
    }
  }

  if (def.fuori) fuori.aperture = fuori.aperture.filter((a) => def.fuori?.includes(a.etichetta));
  const disegnati = fuori.tratti.filter((t) => !t.costruzione);
  if (def.etichette?.length && disegnati.length > 0) {
    const c = cerchio(disegnati.flatMap((t) => t.punti));
    if (def.ingombro !== undefined) c.raggio = def.ingombro * scala;
    for (const etichetta of def.etichette) fuori.ingombri.push({ etichetta, ...c });
  }
  return fuori;
}

function istanzia(giro: Giro, id: string, posa: Posa, ctx: Contesto, rits: Rits, profondita: number): Parziale {
  const def = giro.lib[id];
  if (!def) {
    problema(giro, ctx.percorso, `«${id}» non è nella libreria.`);
    return vuoto();
  }
  if (profondita > 16) {
    problema(giro, ctx.percorso, `«${id}»: troppi oggetti uno dentro l'altro, mi fermo.`);
    return vuoto();
  }
  giro.copie.push({ percorso: ctx.percorso, id, tipo: def.tipo });
  return def.tipo === 'linea' ? valutaLinea(giro, def, posa, ctx, rits) : valutaOggetto(giro, def, posa, ctx, rits, profondita);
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

/** Evaluates an object of the library: same seed, same drawing. */
export function valuta(lib: Libreria, radice: string, opzioni: Opzioni | string = {}): Risultato {
  const o: Opzioni = typeof opzioni === 'string' ? { seme: opzioni } : opzioni;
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
  };
  const parziale = istanzia(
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
