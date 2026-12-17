/**
 * Albero · quello che le tre colonne condividono: lo stato (la libreria con
 * annulla/ripeti viene dalla pagina di prova), la vista (penna vera, carta,
 * filtri), la cosa accesa dal passaggio del mouse e l'anteprima fantasma.
 */

import type { grammatica as G, PenStrategyId } from '../../core';
import type { Selezione } from '../../prove/modello';
import type { Store } from './stato';
import type { Carta } from './ponte';

export interface Vista {
  /** La penna del foglio per l'inchiostro vero; `null`: quella scritta in ogni linea. */
  penna: PenStrategyId | null;
  /** Inchiostro vero (raster) invece del segno veloce. */
  inchiostro: boolean;
  carta: Carta;
  /** Vista "chi l'ha voluto" (spenta di base, CLAUDE.md regola 4). */
  mostraChi: boolean;
  soloCambiati: boolean;
  cerca: string;
  /** Il pettine della curvatura sulla linea scelta. */
  pettine: boolean;
}

/** La parte del disegno che si accende quando il mouse passa sopra una riga, un ramo o un grafico. */
export interface Accento {
  /** Indirizzo della variabile (come nella scheda) o un nome di gruppo: 'aperture/<e>', 'giunto', 'forma', 'lungo/width', 'passaggi/allunga'… */
  indirizzo?: string;
  /** Una cosa della libreria da accendere tutta (le sue copie). */
  cosa?: string;
  /** Una regola da accendere (le cose che attacca). */
  regola?: { oggetto: string; nome: string };
  /** Un punto lungo la linea scelta (0..1), dalla striscia dei grafici. */
  u?: number;
}

export interface Ctx {
  store: Store;
  vista: Vista;
  cambiaVista(p: Partial<Vista>): void;
  /** La valutazione della libreria di adesso (con memoria). */
  ris(): G.Risultato;
  /** La copia su cui si lavora: quella toccata, o la prima della cosa scelta. */
  copia(): string | null;
  /** Scegliere una cosa (dal ramo, dal disegno, da un "da"): `null` = la scena. */
  scegli(sel: Selezione | null, copia?: string | null): void;
  accento: Accento | null;
  accendi(a: Accento | null): void;
  /** Anteprima fantasma: una libreria diversa, disegnata tratteggiata sopra quella vera. */
  fantasma: G.Libreria | null;
  mostraFantasma(lib: G.Libreria | null): void;
  /** Le cose scelte col tasto Maiuscole nell'albero (per fare un oggetto). */
  multi: Set<string>;
  aggiornaTutto(): void;
  /** Che cosa si vede nel disegno: la radice del foglio, o la cosa scelta da sola se sul foglio non c'è. */
  radiceVista(): string;
}

export function stessaSelezione(a: Selezione | null, b: Selezione | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.tipo !== b.tipo || a.id !== b.id) return false;
  if (a.tipo === 'gruppo' && b.tipo === 'gruppo') return a.etichetta === b.etichetta;
  if (a.tipo === 'regola' && b.tipo === 'regola') return a.nome === b.nome;
  return true;
}
