/** Quello che la pagina ha in mano adesso: non sono decisioni, quindi non finiscono in Annulla ne' nel file. */

import { valuta, type Libreria, type Oggetto } from '../core/grammatica';
import { calcolaSegno, type SegnoCalcolato } from './calcolo';
import { ESEMPI } from './esempi';
import { Tela } from './foglio';
import { cheStaFermo, cheVaria, mosse, type Corsia, type Mossa } from './modello';
import { Memoria, Storia, lavoroNuovo, libreriaDi, quantoVaria, sulFoglio, usa, type Lavoro } from './stato';
import { inquadra, riquadro, strada } from './vista';

export type Fase = 'oggetto' | 'tela' | 'inchiostro' | 'esporta';
export const FASI: Array<{ id: Fase; nome: string; domanda: string }> = [
  { id: 'oggetto', nome: 'Oggetto', domanda: 'Che forma ha, come varia, cosa ci cresce?' },
  { id: 'tela', nome: 'Tela', domanda: 'Quanti, dove, e cosa inquadra il foglio?' },
  { id: 'inchiostro', nome: 'Inchiostro', domanda: 'Con cosa è disegnato?' },
  { id: 'esporta', nome: 'Esporta', domanda: 'Cosa esce, e in che forma?' },
];

export type Ambito = 'solo' | 'vicini' | 'alterni' | 'tutti';
/** Di cosa parla il pannello della mossa toccata. `grafico` = il valore scelto in `corsia`. */
export type Scheda = 'forma' | 'cosa' | 'cresce' | 'attacco' | 'grafico';

export const ui = {
  fase: 'oggetto' as Fase,
  mossa: null as string | null,
  scheda: 'forma' as Scheda,
  corsia: null as Corsia | null,
  nodo: null as number | null,
  /** Dove il dito ha toccato la linea, 0…1: li' nasce quello che ci si fa crescere. */
  u: 0.5,
  /** Si sta scegliendo cosa mettere in punta. */
  punta: false,
  copia: null as number | null,
  /** Quale dei rami e' stato toccato, da 1. */
  ramo: null as number | null,
  ambito: 'tutti' as Ambito,
  /** Da dove si e' entrati negli oggetti: "indietro" torna qui. */
  strada: [] as string[],
  cassetto: null as 'lavori' | 'oggetti' | 'valori' | 'penna' | 'foglio' | null,
  gruppoPenne: 'mie' as string,
  mostra: 'foglio' as 'foglio' | 'segno',
  /** Sulla tela: l'oggetto che ogni tocco posa. */
  posa: null as string | null,
  /** L'oggetto si vede con la penna vera, anche mentre lo si costruisce. */
  vera: false,
  /** L'anteprima che varia, aperta in grande sul telefono. */
  grande: false,
  ferma: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  uscita: { tipo: 'png' as 'png' | 'svg' | 'linee', dpi: 300, carta: true },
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

/** Un conto tenuto finche' le cose da cui dipende sono le stesse. */
function tieni<T>(da: () => unknown[], fai: () => T): () => T {
  let chiave: unknown[] | null = null;
  let r: T;
  return () => {
    const ora = da();
    if (!chiave || ora.length !== chiave.length || ora.some((x, i) => x !== (chiave as unknown[])[i])) {
      chiave = ora;
      r = fai();
    }
    return r;
  };
}

export const lib = tieni(() => [doc().oggetti], (): Libreria => libreriaDi(doc()));

/** Gli oggetti miei riscritti uno per uno: si rifanno solo quelli cambiati. */
function riscritti(fai: (o: Oggetto, nome: string) => Oggetto, extra: (nome: string) => number): () => Libreria {
  const fatti = new WeakMap<Oggetto, { extra: number; o: Oggetto }>();
  return () => {
    const d = doc();
    const miei: Record<string, Oggetto> = {};
    for (const [nome, o] of Object.entries(d.oggetti)) {
      const x = extra(nome);
      let gia = fatti.get(o);
      if (!gia || gia.extra !== x) {
        gia = { extra: x, o: fai(o, nome) };
        fatti.set(o, gia);
      }
      miei[nome] = gia.o;
    }
    return { ...lib(), ...miei };
  };
}
/** La forma definita, senza niente a caso. */
const libFerma = tieni(() => [doc().oggetti], riscritti((o) => cheStaFermo(o), () => 0));
/** La stessa cosa con la variazione scritta dentro. */
export const libVaria = tieni(() => [doc().oggetti, doc().varia], riscritti((o, nome) => cheVaria(lib(), o, quantoVaria(doc(), nome)), (nome) => quantoVaria(doc(), nome)));

/** L'oggetto aperto, nella sua forma definita. */
export const S = tieni(() => [doc().oggetti, doc().aperto, doc().inchiostro.penna], (): SegnoCalcolato => ({ ...calcolaSegno(libFerma(), libFerma()[doc().aperto] as Oggetto, doc().inchiostro.penna), mosse: mosseDi() }));
const mosseDi = (): Mossa[] => mosse(lib(), segno());

/** Uno dei modi in cui l'oggetto aperto puo' venire. */
const varianti = tieni(() => [libVaria(), doc().aperto, doc().inchiostro.penna], () => new Map<number, SegnoCalcolato>());
export const chiaveVarianti = (): unknown => varianti();
export function variante(i: number): SegnoCalcolato {
  const pronte = varianti();
  let v = pronte.get(i);
  if (!v) {
    v = calcolaSegno(libVaria(), libVaria()[doc().aperto] as Oggetto, doc().inchiostro.penna, `variante ${i}`);
    if (pronte.size > 40) pronte.clear();
    pronte.set(i, v);
  }
  return v;
}

export const tela = new Tela();
/** La tela aggiornata: con un `tempo` non ferma la pagina e puo' restare qualcosa da finire. */
export function F(tempo = Infinity): Tela {
  const d = doc();
  const ora = [libVaria(), d.foglio, d.aperto, d.inchiostro.penna];
  if (tela.daFinire || ora.some((x, i) => x !== ultimaTela[i])) {
    ultimaTela = ora;
    tela.aggiorna(libVaria(), libVaria(), sulFoglio(d), d.foglio, d.inchiostro.penna, tempo);
  }
  return tela;
}
let ultimaTela: unknown[] = [];

export const mossa = (id = ui.mossa): Mossa | undefined => S().mosse.find((m) => m.id === id);
export const eLinea = (m: Mossa | undefined): boolean => m?.tipo === 'curva' || m?.tipo === 'occhiello';

// --- Miniature ----------------------------------------------------------------------

const pronte = new Map<string, string>();
/** Il disegnino di un oggetto mio vale finche' lui e quelli che usa sono gli stessi. */
const mie = new WeakMap<object, { usati: Array<[string, unknown]>; casa: Map<string, string> }>();

/** Il disegnino di una cosa della libreria, girato all'insu'. */
export function miniatura(nome: string, lato = 56): string {
  const d = doc();
  let casa = pronte;
  if (nome in d.oggetti) {
    let suo = mie.get(d.oggetti[nome]);
    if (!suo || suo.usati.some(([n, o]) => d.oggetti[n] !== o)) {
      suo = { usati: [...usa(lib(), nome)].filter((n) => n in d.oggetti).map((n) => [n, d.oggetti[n]]), casa: new Map() };
      mie.set(d.oggetti[nome], suo);
    }
    casa = suo.casa;
  }
  const k = `${nome}|${lato}`;
  const gia = casa.get(k);
  if (gia !== undefined) return gia;
  let s = '';
  try {
    const esempio = ESEMPI.find((e) => `§esempio ${e.nome}` === nome);
    const r = valuta(esempio ? { ...lib(), ...esempio.oggetti(), [nome]: esempio.oggetti()[esempio.nome] } : lib(), nome, { seme: 'miniatura' });
    const linee = r.tratti.filter((t) => !t.costruzione).map((t) => t.punti.map((p) => ({ x: -p.y, y: p.x })));
    const b = riquadro(linee);
    if (b) {
      const v = inquadra(b, lato, lato, 5, lato / 18);
      s = `<svg viewBox="0 0 ${lato} ${lato}" class="mini" aria-hidden="true"><path d="${linee.map((l) => strada(l.filter((_, i) => i % 2 === 0 || i === l.length - 1), v)).join('')}"/></svg>`;
    }
  } catch {
    s = '';
  }
  casa.set(k, s);
  return s;
}
