/**
 * La scena della Lente: i disegni in fila sul foglio infinito, con lo spazio
 * tra loro (la regola della scena). Ogni disegno si calcola da solo e si
 * ricalcola solo quando cambia una cosa che usa (o il seme).
 */

import { grammatica as G } from '../../core';
import { candidati } from '../../prove/modello';
import { boxDi, larg, sposta, tocca, unisci, type Box } from './geo';
import type { PostoInScena, Scena } from './stato';

export interface Disposto {
  posto: PostoInScena;
  /** Il risultato del motore, nelle coordinate del disegno. */
  ris: G.Risultato;
  /** L'ingombro, nelle coordinate del disegno. */
  box: Box;
  /** Dove sta il disegno sul foglio: si somma a ogni punto. */
  ox: number;
  oy: number;
  boxFoglio: Box;
  /** Si sovrappone a un altro disegno: la regola della scena lo mostra in rosso, non lo corregge. */
  tocca: boolean;
  ms: number;
}

/** Le cose della libreria che servono a disegnare `radice`. */
export function dipendenze(lib: G.Libreria, radice: string): string[] {
  const visti = new Set<string>();
  const coda = [radice];
  while (coda.length > 0) {
    const id = coda.pop() as string;
    if (visti.has(id) || !lib[id]) continue;
    visti.add(id);
    const def = lib[id];
    if (def.tipo === 'oggetto') {
      for (const p of def.parti) coda.push(p.oggetto);
      for (const r of def.regole) for (const c of candidati(r.cosa)) if (c) coda.push(c);
    }
  }
  return [...visti];
}

interface Memo {
  seme: string;
  radice: string;
  defs: Array<[string, unknown]>;
  ris: G.Risultato;
  ms: number;
}

const VUOTO = (testo: string, dove: string): G.Risultato => ({
  strokes: [],
  tratti: [],
  aperture: [],
  giunti: [],
  ingombri: [],
  valori: [],
  copie: [],
  problemi: [{ dove, testo }],
});

export function valutaUna(lib: G.Libreria, radice: string, seme: string): G.Risultato {
  try {
    return lib[radice] ? G.valuta(lib, radice, { seme, spiega: true }) : VUOTO("Questa cosa non c'è più nella libreria.", radice);
  } catch (e) {
    return VUOTO(`Non riesco a disegnarlo: ${(e as Error).message}`, radice);
  }
}

export function creaCalcolo() {
  const memo = new Map<string, Memo>();

  function calcola(lib: G.Libreria, radice: string, seme: string, chiave: string): { ris: G.Risultato; ms: number } {
    const dip = dipendenze(lib, radice);
    const m = memo.get(chiave);
    if (m && m.seme === seme && m.radice === radice && m.defs.length === dip.length && m.defs.every(([k, d]) => lib[k] === d)) return m;
    const t0 = performance.now();
    const ris = valutaUna(lib, radice, seme);
    const nuovo: Memo = { seme, radice, defs: dip.map((k) => [k, lib[k]]), ris, ms: performance.now() - t0 };
    memo.set(chiave, nuovo);
    return nuovo;
  }

  /** Tutti i disegni della scena, in fila, con lo spazio della scena tra uno e l'altro. */
  function disponi(lib: G.Libreria, scena: Scena, seme: string): Disposto[] {
    const fuori: Disposto[] = [];
    let x = 0;
    for (const posto of scena.disegni) {
      const { ris, ms } = calcola(lib, posto.radice, seme, posto.chiave);
      const punti = ris.tratti.flatMap((t) => t.punti);
      const box = punti.length > 0 ? boxDi(punti) : { x0: 0, y0: 0, x1: 20, y1: 20 };
      const ox = x - box.x0 + (posto.dx ?? 0);
      const oy = -box.y0 + (posto.dy ?? 0);
      const boxFoglio = sposta(box, ox, oy);
      // Un disegno nato qui porta il nome del suo oggetto: se lo rinomini nella scheda, cambia anche sotto il disegno.
      const nome = posto.nome === posto.radice ? lib[posto.radice]?.nome ?? posto.nome : posto.nome;
      fuori.push({ posto: nome === posto.nome ? posto : { ...posto, nome }, ris, box, ox, oy, boxFoglio, tocca: false, ms });
      x += larg(box) + scena.spazio;
    }
    for (const a of fuori) for (const b of fuori) if (a !== b && tocca(a.boxFoglio, b.boxFoglio)) a.tocca = true;
    return fuori;
  }

  return { calcola, disponi };
}

export function boxScena(d: Disposto[]): Box {
  return d.reduce<Box | null>((b, x) => (b ? unisci(b, x.boxFoglio) : x.boxFoglio), null) ?? { x0: 0, y0: 0, x1: 100, y1: 100 };
}

/** Separatore tra la chiave del disegno e il percorso della copia nel risultato unito. */
export const SEP = '::';
export const conChiave = (chiave: string, percorso: string) => `${chiave}${SEP}${percorso}`;
export function divisa(percorso: string): { chiave: string; percorso: string } {
  const i = percorso.indexOf(SEP);
  return i < 0 ? { chiave: '', percorso } : { chiave: percorso.slice(0, i), percorso: percorso.slice(i + SEP.length) };
}

/**
 * Un risultato solo per tutta la scena (per la scheda): i percorsi hanno davanti la chiave del disegno,
 * così una copia è unica anche se lo stesso disegno sta due volte sul foglio.
 */
export function risultatoUnito(d: Disposto[]): G.Risultato {
  const r: G.Risultato = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], problemi: [], valori: [], copie: [] };
  for (const x of d) {
    const k = (p: string) => conChiave(x.posto.chiave, p);
    r.strokes.push(...x.ris.strokes);
    r.tratti.push(...x.ris.tratti.map((t) => ({ ...t, id: k(t.id), percorso: k(t.percorso) })));
    r.aperture.push(...x.ris.aperture.map((a) => ({ ...a, percorso: k(a.percorso) })));
    r.giunti.push(...x.ris.giunti.map((g) => ({ ...g, percorso: k(g.percorso), padre: k(g.padre) })));
    r.problemi.push(...x.ris.problemi);
    r.valori.push(...x.ris.valori.map((v) => ({ ...v, percorso: k(v.percorso) })));
    r.copie.push(...x.ris.copie.map((c) => ({ ...c, percorso: k(c.percorso) })));
  }
  return r;
}
