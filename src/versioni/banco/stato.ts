/**
 * Lo stato del Banco: una sola libreria della grammatica (come la pagina di
 * prova, `src/prove/stato.ts`, da cui è copiato) più quello che serve ai
 * cinque banchi: quale banco è davanti, quale linea e quale oggetto sono "in
 * mano", e le scelte del Tratto (penna, carta, rompi la penna).
 *
 * La cosa scelta viaggia da un banco all'altro: è nello stato, non nel banco.
 * Annulla e Ripeti valgono per la libreria e per il Tratto.
 */

import { grammatica } from '../../core';
import type { PaperKind, PaperSheetTone, PenParams, PenStrategyId } from '../../core/types';
import { DISEGNI } from '../../composition/disegni';
import type { Selezione } from '../../prove/modello';
import { DEFAULT_SIMPLE_PEN, type SimplePenParams } from '../../prove/penna';
import { INVENTATI } from './inventati';

type Libreria = grammatica.Libreria;

export type Banco = 'linea' | 'oggetto' | 'scena' | 'tratto' | 'uscita';
export const BANCHI: Banco[] = ['linea', 'oggetto', 'scena', 'tratto', 'uscita'];

export interface SceltaTratto {
  penna: PenStrategyId;
  carta: PaperKind;
  tono: PaperSheetTone;
  /** Rompi la penna: i limiti fisici si aprono (CLAUDE.md regola 8). */
  rompi: boolean;
  /** Parametri della penna cambiati a mano, solo quelli toccati. */
  ritocchi: Partial<PenParams>;
}

export interface Disegnabile {
  id: string;
  nome: string;
  radice: string;
  libreria: Libreria;
  /** Da dove viene: una foto di Gio o inventato in questa versione. */
  da: string;
}

/** I disegni che si possono aprire: quelli di Gio e quelli fatti col Banco. */
export const APRIBILI: Disegnabile[] = [
  ...DISEGNI.map((d) => ({ id: d.id, nome: d.nome, radice: d.radice, libreria: d.libreria, da: `foto ${d.foto}` })),
  ...INVENTATI.map((d) => ({ ...d, da: 'fatto col Banco' })),
];

export interface Stato {
  libreria: Libreria;
  radice: string;
  esempio: string;
  seme: string;
  /** Per i pezzi della pagina di prova che si riusano (scheda completa). */
  penna: SimplePenParams;
  selezione: Selezione | null;
  copia: string | null;
  mostraAperture: boolean;
  mostraCostruzione: boolean;
  mostraChi: boolean;
  // --- del Banco ---
  banco: Banco;
  /** La linea sul banco Linea. */
  linea: string | null;
  /** L'oggetto sul banco Oggetto. */
  oggetto: string;
  tratto: SceltaTratto;
  /** Pettine di curvatura sulla linea. */
  pettine: boolean;
}

export interface Store {
  get(): Stato;
  set(patch: Partial<Stato>, opts?: { storia?: boolean }): void;
  modifica(change: (lib: Libreria) => Libreria, gruppo?: string): void;
  /** Cambia le scelte del Tratto (con annulla). */
  tratto(patch: Partial<SceltaTratto>, gruppo?: string): void;
  ascolta(fn: (s: Stato) => void): () => void;
  annulla(): void;
  ripeti(): void;
  puoAnnullare(): boolean;
  puoRipetere(): boolean;
  apri(esempio: string): void;
}

/** Tutte le cose che una scelta di "che cosa attacca" può dare. */
export function candidatiDi(c: unknown): Array<string | null> {
  if (typeof c === 'string' || c === null) return [c as string | null];
  if (c && typeof c === 'object') {
    const o = c as { turno?: Array<string | null>; caso?: Array<[string | null, number]>; ordine?: Array<[number, string | null]> };
    if (o.turno) return o.turno;
    if (o.caso) return o.caso.map(([x]) => x);
    if (o.ordine) return o.ordine.map(([, x]) => x);
  }
  return [];
}

/** Le cose raggiunte dalla radice, nell'ordine in cui si incontrano. */
export function raggiunte(lib: Libreria, radice: string): string[] {
  const visti: string[] = [];
  const coda = [radice];
  while (coda.length) {
    const id = coda.shift() as string;
    if (visti.includes(id) || !lib[id]) continue;
    visti.push(id);
    const d = lib[id];
    if (d.tipo === 'linea') continue;
    for (const p of d.parti) coda.push(p.oggetto);
    for (const r of d.regole) for (const x of candidatiDi(r.cosa)) if (x) coda.push(x);
  }
  return visti;
}

/** La prima linea che lascia inchiostro, per avere sempre una linea sul banco. */
export function primaLinea(lib: Libreria, radice: string): string | null {
  const r = raggiunte(lib, radice);
  const conInchiostro = r.filter((id) => lib[id].tipo === 'linea' && (lib[id] as grammatica.Linea).penna?.penna !== 'nessuna');
  // La prima linea che si vede davvero (un puntino di 1 mm non è una buona linea da mettere sul banco).
  let migliore: string | null = null;
  let lung = -1;
  for (const id of conInchiostro) {
    let l = 0;
    try {
      const t = grammatica.valuta(lib, id, { seme: 'a' }).tratti[0];
      for (let i = 1; i < (t?.punti.length ?? 0); i++) l += Math.hypot(t.punti[i].x - t.punti[i - 1].x, t.punti[i].y - t.punti[i - 1].y);
    } catch {
      l = 0;
    }
    if (l >= 8) return id;
    if (l > lung) (lung = l), (migliore = id);
  }
  return migliore ?? Object.keys(lib).find((k) => lib[k].tipo === 'linea') ?? null;
}

/** L'oggetto più interessante da mettere sul banco Oggetto: la radice, o il primo oggetto con regole. */
export function primoOggetto(lib: Libreria, radice: string): string {
  const r = raggiunte(lib, radice);
  const conRegole = r.find((id) => id !== radice && lib[id].tipo === 'oggetto' && (lib[id] as grammatica.Oggetto).regole.length > 0);
  const radiceDef = lib[radice];
  // Una scena che fa solo da base (una linea che non lascia segno + una regola) mette sul banco il fiore.
  if (conRegole && radiceDef?.tipo === 'oggetto' && radiceDef.parti.every((p) => lib[p.oggetto]?.tipo === 'linea' && (lib[p.oggetto] as grammatica.Linea).penna?.penna === 'nessuna')) return conRegole;
  return radice;
}

export const TRATTO_DI_PARTENZA: SceltaTratto = { penna: 's1-fineliner-308', carta: 'cold-press', tono: 'white', rompi: false, ritocchi: {} };

export function statoIniziale(esempio = APRIBILI[0].id): Stato {
  const e = APRIBILI.find((x) => x.id === esempio) ?? APRIBILI[0];
  const oggetto = primoOggetto(e.libreria, e.radice);
  return {
    libreria: e.libreria,
    radice: e.radice,
    esempio: e.id,
    seme: 'a',
    penna: { ...DEFAULT_SIMPLE_PEN },
    selezione: { tipo: 'cosa', id: oggetto },
    copia: null,
    mostraAperture: true,
    mostraCostruzione: false,
    mostraChi: false,
    banco: 'oggetto',
    linea: primaLinea(e.libreria, oggetto),
    oggetto,
    tratto: { ...TRATTO_DI_PARTENZA },
    pettine: false,
  };
}

interface Passo {
  libreria: Libreria;
  radice: string;
  esempio: string;
  tratto: SceltaTratto;
  linea: string | null;
  oggetto: string;
}

export function creaStore(iniziale: Stato = statoIniziale()): Store {
  let stato = iniziale;
  const ascoltatori = new Set<(s: Stato) => void>();
  const passato: Passo[] = [];
  let futuro: Passo[] = [];
  let ultimoGruppo: string | undefined;
  let ultimoTempo = 0;

  const avvisa = () => ascoltatori.forEach((fn) => fn(stato));
  const passo = (): Passo => ({ libreria: stato.libreria, radice: stato.radice, esempio: stato.esempio, tratto: stato.tratto, linea: stato.linea, oggetto: stato.oggetto });
  const ricorda = (gruppo?: string) => {
    const ora = Date.now();
    if (gruppo && gruppo === ultimoGruppo && ora - ultimoTempo < 900) {
      ultimoTempo = ora;
      return;
    }
    passato.push(passo());
    if (passato.length > 300) passato.shift();
    futuro = [];
    ultimoGruppo = gruppo;
    ultimoTempo = ora;
  };
  const valida = (p: Passo, s: Stato): Stato => ({
    ...s,
    ...p,
    linea: p.linea && p.libreria[p.linea] ? p.linea : primaLinea(p.libreria, p.radice),
    oggetto: p.libreria[p.oggetto] ? p.oggetto : p.radice,
    selezione: s.selezione && p.libreria[s.selezione.id] ? s.selezione : { tipo: 'cosa', id: p.radice },
    copia: null,
  });

  return {
    get: () => stato,
    set(patch, opts) {
      if (opts?.storia) ricorda();
      stato = { ...stato, ...patch };
      avvisa();
    },
    modifica(change, gruppo) {
      const next = change(stato.libreria);
      if (next === stato.libreria) return;
      ricorda(gruppo);
      stato = { ...stato, libreria: next };
      if (stato.linea && !next[stato.linea]) stato.linea = primaLinea(next, stato.radice);
      if (!next[stato.oggetto]) stato.oggetto = stato.radice;
      if (stato.selezione && !next[stato.selezione.id]) stato.selezione = { tipo: 'cosa', id: stato.oggetto };
      avvisa();
    },
    tratto(patch, gruppo) {
      ricorda(gruppo ? `tratto:${gruppo}` : undefined);
      stato = { ...stato, tratto: { ...stato.tratto, ...patch } };
      avvisa();
    },
    ascolta(fn) {
      ascoltatori.add(fn);
      return () => ascoltatori.delete(fn);
    },
    annulla() {
      const p = passato.pop();
      if (!p) return;
      futuro.push(passo());
      ultimoGruppo = undefined;
      stato = valida(p, stato);
      avvisa();
    },
    ripeti() {
      const p = futuro.pop();
      if (!p) return;
      passato.push(passo());
      ultimoGruppo = undefined;
      stato = valida(p, stato);
      avvisa();
    },
    puoAnnullare: () => passato.length > 0,
    puoRipetere: () => futuro.length > 0,
    apri(esempio) {
      ricorda();
      const n = statoIniziale(esempio);
      stato = { ...stato, libreria: n.libreria, radice: n.radice, esempio: n.esempio, selezione: n.selezione, copia: null, linea: n.linea, oggetto: n.oggetto };
      avvisa();
    },
  };
}
