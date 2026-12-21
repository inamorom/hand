/** Quello che la pagina ha in mano adesso: non sono decisioni, quindi non finiscono in Annulla ne' nel file. */

import { valuta, type Libreria, type Oggetto } from '../core/grammatica';
import { calcolaFoglio, calcolaSegno, type FoglioCalcolato, type SegnoCalcolato } from './calcolo';
import { PARTENZE, type Corsia, type Mossa } from './modello';
import { Memoria, Storia, lavoroNuovo, libreriaDi, sulFoglio, type Lavoro } from './stato';
import { inquadra, riquadro, strada, type Vista } from './vista';

export type Fase = 'segno' | 'oggetto' | 'foglio' | 'inchiostro' | 'esporta';
export const FASI: Array<{ id: Fase; nome: string; domanda: string }> = [
  { id: 'segno', nome: 'Segno', domanda: 'Che linea è?' },
  { id: 'oggetto', nome: 'Oggetto', domanda: 'Cosa cresce, dove, e come si attacca?' },
  { id: 'foglio', nome: 'Foglio', domanda: 'Quanti, da dove, quanto vicini?' },
  { id: 'inchiostro', nome: 'Inchiostro', domanda: 'Con cosa è disegnato?' },
  { id: 'esporta', nome: 'Esporta', domanda: 'Cosa esce, e in che forma?' },
];

export type Ambito = 'solo' | 'vicini' | 'alterni' | 'tutti';
export type Luogo = { tipo: 'punta' } | { tipo: 'mossa'; id: string } | { tipo: 'lungo'; id: string };

export const ui = {
  fase: 'segno' as Fase,
  mossa: null as string | null,
  giunto: null as string | null,
  nodo: null as number | null,
  /** `null` = la fila delle curve; altrimenti il grafico di quel valore. */
  corsia: null as Corsia | null,
  aperta: false,
  luogo: null as Luogo | null,
  copia: null as number | null,
  /** Quale dei rami e' stato toccato, da 1. */
  ramo: null as number | null,
  ambito: 'solo' as Ambito,
  /** Da dove si e' entrati negli oggetti: "indietro" torna qui. */
  strada: [] as string[],
  cassetto: null as 'lavori' | 'valori' | 'penna' | 'foglio' | null,
  gruppoPenne: 'mie' as string,
  mostra: 'foglio' as 'foglio' | 'segno',
  uscita: { tipo: 'png' as 'png' | 'svg' | 'linee', dpi: 300, carta: true },
  tiri: [] as Array<{ seme: number; svg: string }>,
  provenienza: false,
  messaggio: '' as string,
};

const cassetto = ((): Storage | null => {
  try {
    const s = window.localStorage;
    s.setItem('hand.prova', '1');
    s.removeItem('hand.prova');
    return s;
  } catch {
    return null;
  }
})();
export const memoria = new Memoria(cassetto);

const ultimo = memoria.elenco()[0];
let quandoCambia: (fermo: boolean) => void = () => {};
export const storia = new Storia((ultimo && memoria.apri(ultimo.id)) ?? lavoroNuovo(memoria.miei()), (fermo) => quandoCambia(fermo));
export const ascolta = (fn: (fermo: boolean) => void): void => {
  quandoCambia = fn;
};

export const doc = (): Lavoro => storia.ora;
export const segno = (): Oggetto => doc().oggetti[doc().aperto];
export const lib = (): Libreria => libreriaDi(doc());

// --- Conti tenuti finche' niente cambia ------------------------------------------------

let ultimoSegno: { chiave: unknown[]; r: SegnoCalcolato } | null = null;
let ultimoFoglio: { chiave: unknown[]; r: FoglioCalcolato } | null = null;
const uguali = (a: unknown[], b: unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function S(): SegnoCalcolato {
  const d = doc();
  const chiave = [d.oggetti, d.aperto, d.inchiostro.penna];
  if (!ultimoSegno || !uguali(ultimoSegno.chiave, chiave)) ultimoSegno = { chiave, r: calcolaSegno(lib(), segno(), d.inchiostro.penna) };
  return ultimoSegno.r;
}

export function F(): FoglioCalcolato {
  const d = doc();
  const chiave = [d.oggetti, d.aperto, d.foglio, d.inchiostro.penna];
  if (!ultimoFoglio || !uguali(ultimoFoglio.chiave, chiave)) {
    const segni = sulFoglio(d);
    ultimoFoglio = { chiave, r: Object.keys(segni).length ? calcolaFoglio(lib(), segni, d.foglio, d.inchiostro.penna) : { copie: [], strokes: [], libreria: lib() } };
  }
  return ultimoFoglio.r;
}

export const mossa = (id = ui.mossa): Mossa | undefined => S().mosse.find((m) => m.id === id);

// --- Miniature ----------------------------------------------------------------------

const pronte = new Map<string, string>();
const mie = new WeakMap<object, Map<string, string>>();

/** Il disegnino di una cosa della libreria, girato all'insu'. */
export function miniatura(nome: string, lato = 56): string {
  const d = doc();
  const suo = nome in d.oggetti;
  let casa = pronte;
  if (suo) {
    casa = mie.get(d.oggetti) ?? new Map<string, string>();
    mie.set(d.oggetti, casa);
  }
  const k = `${nome}|${lato}`;
  const gia = casa.get(k);
  if (gia !== undefined) return gia;
  let s = '';
  try {
    const partenza = /^§partenza (\d+)$/.exec(nome);
    const r = valuta(partenza ? { ...lib(), [nome]: PARTENZE[Number(partenza[1])].segno() } : lib(), nome, { seme: 'miniatura' });
    const linee = r.tratti.filter((t) => !t.costruzione).map((t) => t.punti.map((p) => ({ x: -p.y, y: p.x })));
    const b = riquadro(linee);
    if (b) {
      const v = inquadra(b, lato, lato, 5, 3);
      s = `<svg viewBox="0 0 ${lato} ${lato}" class="mini" aria-hidden="true"><path d="${linee.map((l) => strada(l, v)).join('')}"/></svg>`;
    }
  } catch {
    s = '';
  }
  casa.set(k, s);
  return s;
}

export function miniaturaFoglio(f: FoglioCalcolato, l: number, a: number, lato = 58): string {
  const v: Vista = inquadra({ x0: 0, y0: 0, x1: l, y1: a }, lato, lato, 2, 4);
  return `<svg viewBox="0 0 ${lato} ${lato}" class="mini" aria-hidden="true"><path d="${f.copie.map((c) => c.tratti.map((t) => strada(t.punti.filter((_, i) => i % 4 === 0 || i === t.punti.length - 1), v)).join('')).join('')}"/></svg>`;
}
