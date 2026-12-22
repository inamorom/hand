/**
 * The one grammar of hand's sign editor ("logica ferrea", INTENTO #65).
 *
 * Five things, always the same: LINEA (the only thing that leaves ink),
 * GRUPPO DI APERTURE (points of a line where something can attach), GIUNTO
 * (how it attaches; lives on the connection), REGOLA (which openings, what,
 * how, how many times) and OGGETTO (a name given to lines, other objects and
 * rules; reusable inside other objects at 1:1).
 *
 * One way to write a number: the VALORE (fixed, in turn, by order, by steps,
 * plus "more or less at random"). One way to connect: opening → joint →
 * object. One address per variable (`sezione/variabile`). One precedence: the
 * value nearest to the copy wins and replaces.
 *
 * The identifiers are the Italian words Gio reads in the page, so that the
 * model, the page and the plan use one vocabulary. Units: millimetres and
 * degrees; y points up like everything in hand.
 */

import type { EnvelopeChannelId, EnvelopeKnot } from '../envelopes';
import type { PenParams, PenStrategyId, Stroke, Vec2 } from '../types';

export type Punto = Vec2;

/**
 * A graph is a list of knots of the shared 1D editor (`envelopes.ts`): every
 * knot carries its continuity and every span its mode (CLAUDE.md rule 3).
 */
export type Grafico = EnvelopeKnot[];

// --- Valore ------------------------------------------------------------------

/**
 * The Valore of a number: how it changes from one copy to the next.
 * One of `fisso`, `turno`, `ordine`, `passi`; on top of it, if wanted, `caso`.
 */
export interface ValoreNum {
  fisso?: number;
  /** In turn: the list repeats in order. */
  turno?: number[];
  /** By order: a graph from the first copy (t = 0) to the last (t = 1). */
  ordine?: Grafico;
  /** Ring: the last copy does not repeat the first (t = k/N instead of k/(N−1)). */
  anello?: boolean;
  /** By steps: starts at `da`, every copy adds `passo`, kept between `min` and `max`. */
  passi?: { da: number; passo: number; min?: number; max?: number };
  /** More or less at random: ± this number. */
  caso?: number;
  /** Bias of the randomness: −1 more low values, 0 even, +1 more high values. */
  tendenza?: number;
  intero?: boolean;
}
export type Num = number | ValoreNum;

/** The Valore of a choice: fixed, in turn, by order (bands) or at random with weights. */
export type Scelta<T> =
  | T
  | { turno: T[] }
  | { caso: Array<[T, number]> }
  | { ordine: Array<[number, T]> };

/** Where a thing sits inside the nearest repetition that creates it. */
export interface Ordine {
  k: number;
  n: number;
}

// --- Continuity: one vocabulary ----------------------------------------------

/**
 * Shape continuity at a joint: G0, G1, C1, G2. `liscio` = same direction on the two
 * sides; `liscio-pari-velocita` adds the same speed of the pen's parameter.
 */
export type Continuita = 'spigolo' | 'liscio' | 'liscio-pari-velocita' | 'liscio-in-curvatura';
/** Continuity at a hand-placed point of a line's shape. */
export type ContinuitaPunto = 'spigolo' | 'liscio' | 'liscio-in-curvatura';
/**
 * Continuity of a value (width, pressure…) across a joint. `libero`: the two values
 * ignore each other. `liscio` means the same everywhere: the same slope on the two
 * sides. A value along a line is measured per millimetre of line, so its slope is
 * already "at equal speed": that is why this list has no `liscio-pari-velocita`.
 */
export type ContinuitaValore = 'libero' | 'spigolo' | 'liscio' | 'liscio-in-curvatura';

export type Canale = EnvelopeChannelId;

// --- Passaggi ----------------------------------------------------------------

/** The four places where a behaviour can act. The Regola has none: it only chooses. */
export type Posto = 'linea' | 'aperture' | 'giunto' | 'oggetto';

/**
 * One step of the ordered list "Passaggi" of a line, a group of openings, a
 * joint or an object. `tipo` names an entry of the open step registry
 * (`passaggi.ts`) or, on a line, a behaviour of `NodeBehaviorRegistry`.
 */
export interface Passaggio {
  tipo: string;
  /** Name used in addresses (`passaggi/<nome>/<valore>`); defaults to `tipo`. */
  nome?: string;
  spento?: boolean;
  valori?: Record<string, Num | string | boolean>;
  /** Graphs along the line, by name (Piega: `lungo` = where it turns, `spigoli` = sharp turns). */
  grafici?: Record<string, Grafico>;
}

// --- Giunto ------------------------------------------------------------------

/** How an object attaches to an opening. Always the same variables. */
export interface Giunto {
  continuita: Scelta<Continuita>;
  stacco: Scelta<boolean>;
  /** mm between the opening and the start of what attaches. */
  distanza: Num;
  /** Degrees. */
  angolo: Num;
  /**
   * What the angle is measured from: the direction of the opening, the sheet (90 = up),
   * or the direction of the object that owns the rule (so a whole drawing attached askew
   * keeps its own "up").
   */
  rispettoA: 'apertura' | 'foglio' | 'oggetto';
  /** Which end of the attached object meets the opening. */
  capo: 'inizio' | 'fine';
  /** How taut (below 1) or soft (above 1) the joining curve is when the joint is smooth. */
  morbidezza: Num;
  /** Continuity of the values along the line across the joint, per channel (#26). */
  valori: Partial<Record<Canale, ContinuitaValore>>;
  passaggi: Passaggio[];
}

// --- Gruppo di aperture --------------------------------------------------------

/** What can be retouched for one opening of a group (number from 1). */
export interface AperturaSingola {
  /** % of the line's length. */
  dove?: Num;
  direzione?: Num;
  attacchi?: Num;
  giunto?: Partial<Giunto>;
  /** The circle of this one point (see `Gruppo.area`). */
  area?: Num;
}

/** A group of openings on a line. Always the same variables. */
export interface Gruppo {
  etichetta: string;
  quante: Num;
  /** From … to, in % of the line's length. Every number of the group is a Valore. */
  da?: Num;
  a?: Num;
  /** ± % of the gap between two openings. */
  irregolarita?: Num;
  /** Degrees from the direction of the line at that point. */
  direzione?: Num;
  /** How many attachments each opening holds. */
  attacchi?: Num;
  /** Visible from outside the object that owns the line. */
  visibile?: boolean;
  /** Starting joint for whatever attaches here (first step of the joint's precedence). */
  giunto?: Partial<Giunto>;
  /** Joint continuities this group accepts; anything else is reported, not corrected. */
  continuitaPermesse?: Continuita[];
  passaggi?: Passaggio[];
  singole?: Record<number, AperturaSingola>;
  /**
   * The circle (Gio, 22/12: «un cerchio che posso rendere più grande intorno ad ogni punto per
   * dire a questo punto si può spostare in quest'area»). Radius, in mm, of the area each point
   * of the group may move in; 0, or not written, and the point stays where it is. Only that
   * point moves: the line adapts before and after it without a corner (direction and curvature
   * at the point are kept). A line that carries the line on from its end, pen down, comes back
   * to where it would have been, so what follows does not move. A branch from a point along
   * the line, an object, or anything attached with the pen lifted, goes with the point, in its
   * own shape. The point by which a line is attached is its parent's to move, not its own.
   */
  area?: Num;
  /**
   * How far (mm) before and after the point the line adapts. Not written: as far as the next
   * point with a circle on each side, or the end of the line; then every point lands exactly
   * in its own circle, whatever the others do.
   */
  areaPortata?: Num;
  /** Shape of the area: 0 round; towards 1 flat along the line (the point moves across it); towards −1 the other way. */
  areaSchiacciata?: Num;
  /** Where in the area: 1 more often near the centre, 0 anywhere in the circle, more than 1 closer and closer to the centre. */
  areaAlCentro?: Num;
}

// --- Linea -------------------------------------------------------------------

export interface PuntoForma extends Punto {
  /** Continuity at this point (default: smooth in curvature). */
  continuita?: ContinuitaPunto;
}

/**
 * A parameter of a family of curves: a number (a Valore, so it can change from copy to
 * copy), a text, a yes/no, or a piece of the drawing itself that the family reads as it
 * is: a graph, a list of points, the stretches of a chain drawn with graphs (#80).
 */
export type ParametroDiFamiglia = Num | string | boolean | readonly unknown[] | { readonly [chiave: string]: unknown };

/** Where the shape comes from: points placed by hand, or a family of the curve registry. */
export type Forma =
  | { punti: PuntoForma[] }
  | { famiglia: string; parametri?: Record<string, ParametroDiFamiglia> };

/** A value that lives along the line: a graph (u from 0 to 1) and a per-copy multiplier. */
export interface LungoLaLinea {
  /** With no graph the channel is flat: 1 everywhere, so only `scala` counts. */
  grafico?: Grafico;
  /** Multiplies the whole graph for this copy (a Valore: fixed, ± at random…). */
  scala?: Num;
}

export interface PennaDellaLinea {
  /** A pen of the Tratto, or `nessuna`: a construction line that leaves no ink. */
  penna?: PenStrategyId | 'nessuna';
  colore?: string;
  verso?: 'avanti' | 'indietro';
  ritocchi?: Partial<PenParams>;
  /** Tremor of the stroke in mm (`Stroke.wobble`): it belongs to the pen, not to the shape. */
  tremolio?: Num;
}

export interface Linea {
  tipo: 'linea';
  nome: string;
  etichette?: string[];
  forma: Forma;
  passaggi?: Passaggio[];
  /** Width is the multiplier of the pen's width, as `envelopes.width` (the page shows mm). */
  lungo?: Partial<Record<Canale, LungoLaLinea>>;
  aperture?: Gruppo[];
  /** The two openings every line has; `false` switches one off. */
  inizio?: false | Partial<Gruppo>;
  fine?: false | Partial<Gruppo>;
  penna?: PennaDellaLinea;
  grandezza?: Num;
  specchiato?: Scelta<boolean>;
  seme?: string;
  /** Radius in mm used by "non si toccano"; automatic when missing. */
  ingombro?: Num;
}

// --- Regola ------------------------------------------------------------------

export type Quali =
  | 'tutte'
  | 'prima'
  | 'ultima'
  | 'interne'
  | 'pari'
  | 'dispari'
  /** One every N starting from number `da` (counted from 1). */
  | { ogni: Num; da: Num }
  /** A list of numbers (from 1). */
  | number[];

export type Lato = 'sinistra' | 'destra';

export interface Dove {
  /**
   * A part id, or the name of the rule that attached the thing. Missing: every part.
   * A path goes inside: `pianta/foglia` is the part `foglia` of the part `pianta`.
   */
  parte?: string;
  etichetta?: string;
  quali?: Quali;
  /** All except the ones `quali` names. */
  tranne?: boolean;
  /** Only the openings that look to this side of their line. */
  lato?: Lato;
  /** Default true. */
  soloLibere?: boolean;
}

/** Retouches: address of the variable → value, only for this use. */
export type Ritocchi = Record<string, unknown>;

export interface Regola {
  nome: string;
  dove: Dove;
  cosa: Scelta<string | null>;
  /** The joint, at the step "this rule" of its precedence. */
  come?: Partial<Giunto>;
  ritocchi?: Ritocchi;
  /**
   * Retouches of one opening (number from 1): the last step of the precedence.
   * Addresses that start with `giunto/` retouch the joint of that copy.
   */
  singoli?: Record<number, Ritocchi>;
  /** How many times: repeats the rule on what it has just attached (a chain). */
  volte?: Num;
  /**
   * What this rule attaches draws its random numbers as this object would, as `Parte.tiriDelPadre`
   * does for a part: for rules moved into an object of their own, which keep every throw where it
   * was. It holds for the first copy only: the others need dice of their own.
   */
  tiriDelPadre?: boolean;
}

// --- Oggetto -----------------------------------------------------------------

export interface Parte {
  id: string;
  oggetto: string;
  /** Where the part sits, mm and degrees: Valori, so a loose part can move from copy to copy. */
  x?: Num;
  y?: Num;
  angolo?: Num;
  ritocchi?: Ritocchi;
  /**
   * The part draws its random numbers as its parent would: its name does not enter the path
   * the dice are thrown from. For a piece that was inside an object and becomes an object of
   * its own: written on the one part that holds what was there, it keeps every throw where it
   * was, so separating the piece does not change the drawing. Two parts of one object should
   * not both have it, or they would throw the same dice.
   */
  tiriDelPadre?: boolean;
}

export interface Oggetto {
  tipo: 'oggetto';
  nome: string;
  etichette?: string[];
  parti: Parte[];
  regole: Regola[];
  /** Default 1: nothing shrinks unless asked (CLAUDE.md rule 7). */
  grandezza?: Num;
  specchiato?: Scelta<boolean>;
  seme?: string;
  /** Openings seen from outside: automatic (all the visible ones) or these labels. */
  fuori?: string[];
  ingombro?: Num;
  passaggi?: Passaggio[];
  /**
   * Values of the object with a name: read once for each copy of the object and handed,
   * the same number, to every address listed in `a` (addresses as in `ritocchi`).
   * From outside: `valori/<nome>`.
   */
  valori?: Record<string, ValoreConNome>;
}

/** One number shared by several places of an object, e.g. the width of two arcs drawn one under the other. */
export interface ValoreConNome {
  valore: Num;
  a: string[];
}

export type Libreria = Record<string, Linea | Oggetto>;

// --- Result ------------------------------------------------------------------

/** What the evaluator knows about one drawn line, beside its `Stroke`. */
export interface Tratto {
  /** Same as `Stroke.id`: the path of the copy. */
  id: string;
  linea: string;
  percorso: string;
  /** Dense polyline on the sheet (about 0.4 mm). */
  punti: Punto[];
  /** Ends tied to another line without lifting the pen. */
  legatoInizio: boolean;
  legatoFine: boolean;
  /** Construction line: no ink, no `Stroke`. */
  costruzione: boolean;
  stroke?: Stroke;
}

export interface AperturaPosata {
  etichetta: string;
  /** Number inside the label, from 1, free or occupied. */
  numero: number;
  pos: Punto;
  /** Direction on the sheet, radians. */
  dir: number;
  /** Order inside the group, from 0, and size of the group. */
  k: number;
  n: number;
  lato: Lato | 'centro';
  capienza: number;
  usate: number;
  visibile: boolean;
  giunto?: Partial<Giunto>;
  permesse?: Continuita[];
  /** Who put it in the object that is looking at it: part id or rule name. */
  parte: string;
  percorso: string;
  tratto?: Tratto;
  /** 0…1 along its line. */
  u: number;
  /** Travel direction (radians), speed and signed curvature of the line at this point, for C1 and G2 joints. */
  tangente: number;
  velocita: number;
  curvatura: number;
  /** How many objects deep it has travelled (internal). */
  livello: number;
  /**
   * For a point that has moved in its circle (`Gruppo.area`): where it would be, and how the
   * line would run there, with no circle. A line that carries the line on from its end comes back to that.
   */
  naturale?: { pos: Punto; dir: number; tangente: number; velocita: number; curvatura: number };
  /** How far (mm) a line that continues from a moved point takes to come back; not there: its whole length. */
  portata?: number;
}

/**
 * The three steps where a joint variable can be written, nearest to the copy last:
 * `apertura` = every opening of the group (the group's joint), `regola` = this rule
 * (written in the rule, or retouched on the rule from an outer object), `copia` =
 * this one opening only. A variable nobody wrote has no step: it is at its starting value.
 */
export type Gradino = 'apertura' | 'regola' | 'copia';

export interface GiuntoPosato {
  pos: Punto;
  /** Direction on the sheet, radians. */
  dir: number;
  stacco: boolean;
  continuita: Continuita;
  distanza: number;
  regola: string;
  percorso: string;
  /** Number of the opening inside its label. */
  apertura: number;
  /** For each variable somebody wrote, the step it came from; missing = starting value. */
  origine: Partial<Record<string, Gradino>>;
  /** Label of the opening and library key of what was attached (`''` when the choice was "nothing"). */
  etichetta: string;
  cosa: string;
  /** The object that owns the rule: the path of its copy and its library key. */
  padre: string;
  oggetto: string;
}

/** One copy on the sheet: which thing of the library it is. Its path says who put it there. */
export interface Copia {
  percorso: string;
  /** Key in the library. */
  id: string;
  tipo: 'linea' | 'oggetto';
}

export interface Ingombro {
  etichetta: string;
  centro: Punto;
  raggio: number;
}

/** Something that could not be done as written: shown in red with its reason, never fixed silently. */
export interface Problema {
  dove: string;
  testo: string;
}

/** One resolved variable of one copy: what the page shows beside the value (#65). */
export interface ValoreSpiegato {
  percorso: string;
  indirizzo: string;
  valore: number | string | boolean | null;
  /**
   * Where the value was written, in words the page can show as they are:
   * `partenza` (nobody wrote it: the starting value), `Linea «Viticcio»` or
   * `Oggetto «Anemone»` (as the thing is defined), `Oggetto «Anemone», regola «viticci»`
   * (the rule's joint), `Linea «Puntino», aperture «corona»` (the group's joint), or the
   * place of the retouch followed by ` → ` and the address it wrote.
   */
  da: string;
  /** For a joint variable: which of the three steps. */
  gradino?: Gradino;
}

export interface Risultato {
  /** Lines that leave ink, in drawing order. */
  strokes: Stroke[];
  /** Every line, construction lines included. */
  tratti: Tratto[];
  aperture: AperturaPosata[];
  giunti: GiuntoPosato[];
  ingombri: Ingombro[];
  problemi: Problema[];
  /** Filled when the evaluation is asked to explain itself. */
  valori: ValoreSpiegato[];
  /** Every copy of a line or of an object, the root first. */
  copie: Copia[];
}
