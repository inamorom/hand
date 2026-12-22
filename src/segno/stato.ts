/**
 * Il lavoro: un documento solo, con i miei oggetti, il foglio e l'inchiostro.
 *
 * Tutto quello che si decide sta qui dentro, quindi Annulla vale per tutto e il
 * file salvato riapre tutto. Le cose che non sono decisioni (cosa e' toccato,
 * lo zoom, che fase si guarda) non ci stanno e non riempiono la storia.
 */

import { LIBRERIA } from './pezzi';
import { segnoVuoto } from './modello';
import type { Foglio } from './foglio';
import type { Libreria, Oggetto } from '../core/grammatica';
import type { PaperKind, PaperSheetTone, PenParams, PenStrategyId } from '../core/types';

export interface Inchiostro {
  penna: PenStrategyId;
  /** Ogni penna ricorda le sue regolazioni. */
  ritocchi: Partial<Record<PenStrategyId, Partial<PenParams>>>;
  carta: PaperKind;
  tono: PaperSheetTone;
  /** Tutto nero (regola 2), o il colore di ogni penna. */
  nero: boolean;
  /** Il nero l'ha spento la carta scura, non Gio: torna con la carta chiara. */
  neroSospeso?: boolean;
  /** Limiti fisici tolti. */
  rotta: boolean;
}

export interface Lavoro {
  formato: 'hand-lavoro';
  versione: 1;
  id: string;
  nome: string;
  /** I miei oggetti, per nome. Sono `Oggetto` della grammatica. */
  oggetti: Record<string, Oggetto>;
  /** Quale si sta disegnando. */
  aperto: string;
  /** Quanto varia ogni oggetto da una copia all'altra, 0…1. Vale dove una mossa non dice il suo ±. */
  varia: Record<string, number>;
  foglio: Foglio;
  inchiostro: Inchiostro;
}

export const FOGLI: Array<{ nome: string; l: number; a: number }> = [
  { nome: 'A5', l: 148, a: 210 },
  { nome: 'A4', l: 210, a: 297 },
  { nome: 'A3', l: 297, a: 420 },
  { nome: 'A2', l: 420, a: 594 },
  { nome: 'Quadrato', l: 210, a: 210 },
];

export const foglioNuovo = (): Foglio => ({
  larghezza: 210,
  altezza: 297,
  terra: { x0: 20, x1: 190, y: 38, alto: 0 },
  quante: 7,
  seme: 1,
  diversi: 0.4,
  siScansano: true,
  insieme: [],
  copie: {},
});

/** Quanto varia un oggetto appena nato. */
export const VARIA = 0.35;
export const quantoVaria = (d: Lavoro, nome: string): number => d.varia[nome] ?? VARIA;

export const inchiostroNuovo = (): Inchiostro => ({ penna: 's1-fineliner-308', ritocchi: {}, carta: 'smooth', tono: 'white', nero: true, rotta: false });

export function lavoroNuovo(oggetti: Record<string, Oggetto> = {}): Lavoro {
  const aperto = nomeLibero('Segno', oggetti);
  return {
    formato: 'hand-lavoro',
    versione: 1,
    id: `l${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    nome: 'Senza nome',
    oggetti: { ...oggetti, [aperto]: { ...segnoVuoto(), nome: aperto } },
    aperto,
    varia: {},
    foglio: foglioNuovo(),
    inchiostro: inchiostroNuovo(),
  };
}

/** Un nome che non c'e' ancora, ne' tra i miei ne' tra quelli pronti. */
export function nomeLibero(base: string, oggetti: Record<string, unknown>): string {
  const pulito = base.replace(/[/§·.]/g, ' ').replace(/\s+/g, ' ').trim() || 'Segno';
  const preso = (n: string): boolean => n in oggetti || n in LIBRERIA;
  if (!preso(pulito) && !/^(Segno|Avvio)$/.test(pulito)) return pulito;
  const radice = pulito.replace(/ \d+$/, '');
  let i = 1;
  while (preso(`${radice} ${i}`)) i++;
  return `${radice} ${i}`;
}

export const libreriaDi = (d: Lavoro): Libreria => ({ ...LIBRERIA, ...d.oggetti });

export const eVuoto = (o: Oggetto | undefined): boolean => !o || (o.regole.length === 0 && o.parti.every((p) => p.oggetto === 'Avvio'));

/** I nomi degli oggetti che un oggetto usa, uno dentro l'altro. */
export function usa(lib: Libreria, id: string, visti = new Set<string>()): Set<string> {
  const def = lib[id];
  if (!def || def.tipo !== 'oggetto') return visti;
  const nomi: string[] = def.parti.map((p) => p.oggetto);
  for (const r of def.regole) {
    const c = r.cosa as unknown;
    if (typeof c === 'string') nomi.push(c);
    else if (c && typeof c === 'object') for (const v of Object.values(c)) for (const q of v as unknown[]) for (const n of Array.isArray(q) ? q : [q]) if (typeof n === 'string') nomi.push(n);
  }
  for (const n of nomi) {
    if (visti.has(n)) continue;
    visti.add(n);
    usa(lib, n, visti);
  }
  return visti;
}

/** Chi, tra i miei, usa questo oggetto. */
export const usatoDa = (d: Lavoro, id: string): string[] => Object.keys(d.oggetti).filter((k) => k !== id && usa(libreriaDi(d), k).has(id));

const cambiaNomi = (v: unknown, da: string, a: string): unknown =>
  v === da ? a : Array.isArray(v) ? v.map((x) => cambiaNomi(x, da, a)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cambiaNomi(x, da, a)])) : v;

/** Cambia nome dappertutto: un fiore e' un fiore ovunque lo si tocchi. */
export function rinomina(d: Lavoro, da: string, voluto: string): Lavoro {
  const { [da]: _via, ...resto } = d.oggetti;
  const a = nomeLibero(voluto, resto);
  if (a === da) return d;
  return {
    ...d,
    aperto: d.aperto === da ? a : d.aperto,
    varia: Object.fromEntries(Object.entries(d.varia).map(([k, v]) => [k === da ? a : k, v])),
    foglio: {
      ...d.foglio,
      insieme: d.foglio.insieme.map((n) => (n === da ? a : n)),
      copie: Object.fromEntries(Object.entries(d.foglio.copie).map(([k, c]) => [k, c.posata?.oggetto === da ? { ...c, posata: { ...c.posata, oggetto: a } } : c])),
    },
    oggetti: Object.fromEntries(
      Object.entries(d.oggetti).map(([k, o]) => {
        const parti = o.parti.map((p) => (p.oggetto === da ? { ...p, oggetto: a } : p));
        const regole = o.regole.map((r) => ({ ...r, cosa: cambiaNomi(r.cosa, da, a) as typeof r.cosa }));
        return [k === da ? a : k, { ...o, nome: k === da ? a : o.nome, parti, regole }];
      }),
    ),
  };
}

/** Fa posto a oggetti arrivati da fuori (un esempio, un pezzo pronto): chi ha un nome gia' preso ne prende un altro, dappertutto. */
export function accogli(d: Lavoro, nuovi: Record<string, Oggetto>): { d: Lavoro; nomi: Record<string, string> } {
  const oggetti = { ...d.oggetti };
  const nomi: Record<string, string> = {};
  for (const k of Object.keys(nuovi)) {
    nomi[k] = nomeLibero(k, oggetti);
    oggetti[nomi[k]] = nuovi[k];
  }
  for (const [k, a] of Object.entries(nomi)) {
    let o: unknown = nuovi[k];
    for (const [da, x] of Object.entries(nomi)) o = cambiaNomi(o, da, x);
    oggetti[a] = { ...(o as Oggetto), nome: a };
  }
  return { d: { ...d, oggetti }, nomi };
}

/** Gli oggetti che la regola fa crescere sulla tela: quelli scelti, o quello aperto. */
export function sulFoglio(d: Lavoro): string[] {
  const scelti = d.foglio.insieme.filter((n) => !eVuoto(d.oggetti[n]));
  return scelti.length ? scelti : eVuoto(d.oggetti[d.aperto]) ? [] : [d.aperto];
}

// --- File ----------------------------------------------------------------------

export const scrivi = (d: Lavoro): string => JSON.stringify(d, null, 1);

/** Rilegge un file. Quello che manca prende il valore di partenza; un file di altro tipo si rifiuta con una frase. */
export function leggiLavoro(testo: string): Lavoro {
  let v: Partial<Lavoro>;
  try {
    v = JSON.parse(testo) as Partial<Lavoro>;
  } catch {
    throw new Error('Questo file non si legge: non è un lavoro di hand.');
  }
  if (!v || v.formato !== 'hand-lavoro' || typeof v.oggetti !== 'object' || !v.oggetti) throw new Error('Questo file non è un lavoro di hand.');
  if ((v.versione ?? 1) > 1) throw new Error('Questo lavoro viene da una versione più nuova di hand.');
  const buoni = Object.fromEntries(Object.entries(v.oggetti).filter(([, o]) => o && o.tipo === 'oggetto' && Array.isArray(o.parti) && Array.isArray(o.regole)));
  const base = lavoroNuovo(buoni);
  const f = (v.foglio ?? {}) as Partial<Foglio>;
  const aperto = v.aperto && v.aperto in buoni ? v.aperto : Object.keys(buoni)[0];
  return {
    ...base,
    id: v.id ?? base.id,
    nome: v.nome ?? base.nome,
    oggetti: aperto ? buoni : base.oggetti,
    aperto: aperto ?? base.aperto,
    // Prima "quanto diversi" era uno solo per tutto il foglio.
    varia: v.varia ?? (aperto && typeof f.diversi === 'number' ? Object.fromEntries(Object.keys(buoni).map((n) => [n, f.diversi as number])) : {}),
    foglio: { ...base.foglio, ...f, terra: { ...base.foglio.terra, ...(f.terra ?? {}) } },
    inchiostro: { ...base.inchiostro, ...(v.inchiostro ?? {}) },
  };
}

// --- Storia --------------------------------------------------------------------

export class Storia {
  ora: Lavoro;
  private prima: Lavoro[] = [];
  private dopo: Lavoro[] = [];
  /** Il lavoro com'era quando il dito si e' appoggiato. */
  private appoggio: Lavoro | null = null;

  constructor(inizio: Lavoro, private readonly avvisa: (fermo: boolean) => void = () => {}) {
    this.ora = inizio;
  }

  /** Una decisione, un passo di Annulla. */
  cambia(fn: (d: Lavoro) => Lavoro): void {
    this.fissa();
    this.segue(fn);
    this.fissa();
  }

  /** Mentre il dito si muove: si vede subito, ma e' ancora la stessa decisione. */
  segue(fn: (d: Lavoro) => Lavoro): void {
    const nuovo = fn(this.ora);
    if (nuovo === this.ora) return;
    this.appoggio ??= this.ora;
    this.ora = nuovo;
    this.avvisa(false);
  }

  /** Il dito si alza: dal premere al lasciare e' un passo solo. */
  fissa(): void {
    if (!this.appoggio) return;
    this.prima.push(this.appoggio);
    if (this.prima.length > 300) this.prima.shift();
    this.appoggio = null;
    this.dopo = [];
    this.avvisa(true);
  }

  /** Il gesto e' stato interrotto: si torna a quando il dito si e' appoggiato. */
  lascia(): void {
    if (!this.appoggio) return;
    this.ora = this.appoggio;
    this.appoggio = null;
    this.avvisa(true);
  }

  get puoAnnullare(): boolean {
    return this.prima.length > 0 || this.appoggio !== null;
  }
  get puoRipetere(): boolean {
    return this.dopo.length > 0;
  }

  annulla(): void {
    if (this.appoggio) return this.lascia();
    const p = this.prima.pop();
    if (!p) return;
    this.dopo.push(this.ora);
    this.ora = p;
    this.avvisa(true);
  }

  ripeti(): void {
    const p = this.dopo.pop();
    if (!p) return;
    this.prima.push(this.ora);
    this.ora = p;
    this.avvisa(true);
  }

  /** Apre un altro lavoro: la storia ricomincia. */
  apri(d: Lavoro): void {
    this.ora = d;
    this.prima = [];
    this.dopo = [];
    this.appoggio = null;
    this.avvisa(true);
  }
}

// --- Memoria del browser ---------------------------------------------------------

type Cassetto = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const ELENCO = 'hand.lavori';
const MIEI = 'hand.miei-oggetti';
const chiave = (id: string): string => `hand.lavoro.${id}`;

export interface VoceLavoro {
  id: string;
  nome: string;
  quando: number;
}

/** Ogni lavoro ha il suo posto: due schede aperte su due lavori non si pestano i piedi. */
export class Memoria {
  constructor(private readonly c: Cassetto | null) {}

  private leggi<T>(k: string, altrimenti: T): T {
    try {
      const t = this.c?.getItem(k);
      return t ? (JSON.parse(t) as T) : altrimenti;
    } catch {
      return altrimenti;
    }
  }

  elenco(): VoceLavoro[] {
    return this.leggi<VoceLavoro[]>(ELENCO, []).sort((a, b) => b.quando - a.quando);
  }

  /** `false` quando il browser non lascia salvare: la pagina lo dice, non fa finta. */
  salva(d: Lavoro, quando = Date.now()): boolean {
    if (!this.c) return false;
    try {
      this.c.setItem(chiave(d.id), JSON.stringify(d));
      this.c.setItem(ELENCO, JSON.stringify([{ id: d.id, nome: d.nome, quando }, ...this.elenco().filter((v) => v.id !== d.id)]));
      const pieni = Object.fromEntries(Object.entries(d.oggetti).filter(([, o]) => !eVuoto(o)));
      if (Object.keys(pieni).length) this.c.setItem(MIEI, JSON.stringify({ ...this.miei(), ...pieni }));
      return true;
    } catch {
      return false;
    }
  }

  apri(id: string): Lavoro | null {
    const t = this.c?.getItem(chiave(id));
    if (!t) return null;
    try {
      return leggiLavoro(t);
    } catch {
      return null;
    }
  }

  /** Gli oggetti fatti finora, in tutti i lavori: un foglio nuovo li ritrova. */
  miei(): Record<string, Oggetto> {
    return this.leggi<Record<string, Oggetto>>(MIEI, {});
  }

  dimentica(nome: string): void {
    const { [nome]: _via, ...resto } = this.miei();
    try {
      this.c?.setItem(MIEI, JSON.stringify(resto));
    } catch {
      // Senza memoria non c'e' niente da dimenticare.
    }
  }

  butta(id: string): void {
    try {
      this.c?.removeItem(chiave(id));
      this.c?.setItem(ELENCO, JSON.stringify(this.elenco().filter((v) => v.id !== id)));
    } catch {
      // Idem.
    }
  }
}
