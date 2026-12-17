/**
 * Lo stato della Lente: una libreria sola (tutti i disegni di Gio più quelli
 * inventati), la scena (quali disegni stanno sul foglio infinito e con che
 * spazio tra loro), la penna vera e la carta. Con annulla e ripeti.
 *
 * Lo stato estende quello della pagina di prova (`src/prove/stato.ts`), così la
 * scheda di `src/prove/scheda.ts` lo legge così com'è: la lista delle variabili
 * resta una sola (`modello.ts`).
 */

import type { PaperKind, PaperSheetTone, PenStrategyId } from '../../core';
import { grammatica as G } from '../../core';
import { CORONE, DISEGNI, FIORI, NASTRO } from '../../composition/disegni';
import type { Stato, Store } from '../../prove/stato';
import { DEFAULT_SIMPLE_PEN } from '../../prove/penna';
import { INVENTATI, DISEGNI_INVENTATI } from './inventati';

export interface PostoInScena {
  /** Unico nella scena. */
  chiave: string;
  /** L'oggetto (o la linea) della libreria che si disegna qui. */
  radice: string;
  /** Il nome scritto sotto il disegno. */
  nome: string;
  /** Spostamento a mano rispetto al posto in fila (mm). */
  dx?: number;
  dy?: number;
}

export interface Scena {
  disegni: PostoInScena[];
  /** Spazio tra un disegno e il successivo, in mm (regola della scena). */
  spazio: number;
}

export interface StatoLente extends Stato {
  scena: Scena;
  /** La scena scelta come cosa in mano (la scheda della scena). */
  scenaScelta: boolean;
  /** La penna vera del Tratto e la carta. */
  pennaVera: PenStrategyId;
  carta: PaperKind;
  tono: PaperSheetTone;
}

export type StoreLente = Omit<Store, 'get' | 'set' | 'ascolta'> & {
  get(): StatoLente;
  set(patch: Partial<StatoLente>, opts?: { storia?: boolean }): void;
  ascolta(fn: (s: StatoLente) => void): () => void;
  /** Cambia la scena (un passo di "annulla", raggruppando i trascinamenti). */
  scena(change: (s: Scena) => Scena, gruppo?: string): void;
  /** Cambia insieme libreria e scena (un passo solo). */
  tutto(change: (lib: G.Libreria, s: Scena) => { lib: G.Libreria; scena: Scena }): void;
};

export const LIBRERIA_INTERA: G.Libreria = { ...CORONE, ...FIORI, ...NASTRO, ...INVENTATI };

export function scenaIniziale(): Scena {
  const disegni: PostoInScena[] = [
    ...DISEGNI.map((d) => ({ chiave: d.id, radice: d.radice, nome: d.nome })),
    ...DISEGNI_INVENTATI.map((d) => ({ chiave: d.id, radice: d.radice, nome: d.nome })),
  ];
  return { disegni, spazio: 24 };
}

export function statoIniziale(): StatoLente {
  return {
    libreria: LIBRERIA_INTERA,
    radice: DISEGNI[0].radice,
    esempio: DISEGNI[0].id,
    seme: 'a',
    penna: { ...DEFAULT_SIMPLE_PEN },
    selezione: null,
    copia: null,
    mostraAperture: true,
    mostraCostruzione: true,
    mostraChi: false,
    scena: scenaIniziale(),
    scenaScelta: false,
    pennaVera: 's1-fineliner-308',
    carta: 'smooth',
    tono: 'white',
  };
}

interface Passo {
  libreria: G.Libreria;
  scena: Scena;
  seme: string;
}

export function creaStore(iniziale: StatoLente = statoIniziale()): StoreLente {
  let stato = iniziale;
  const ascoltatori = new Set<(s: StatoLente) => void>();
  let passato: Passo[] = [];
  let futuro: Passo[] = [];
  let ultimoGruppo: string | undefined;
  let ultimoTempo = 0;

  const avvisa = () => ascoltatori.forEach((fn) => fn(stato));
  const passo = (): Passo => ({ libreria: stato.libreria, scena: stato.scena, seme: stato.seme });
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
  const torna = (p: Passo) => {
    const sel = stato.selezione && p.libreria[stato.selezione.id] ? stato.selezione : null;
    stato = { ...stato, ...p, selezione: sel, copia: sel ? stato.copia : null };
  };

  return {
    get: () => stato,
    set(patch, opts) {
      if (opts?.storia) ricorda();
      // Il seme fa parte della storia: cambiarlo si può annullare.
      if (patch.seme !== undefined && patch.seme !== stato.seme && !opts?.storia) ricorda('seme');
      stato = { ...stato, ...patch };
      avvisa();
    },
    modifica(change, gruppo) {
      const next = change(stato.libreria);
      if (next === stato.libreria) return;
      ricorda(gruppo);
      stato = { ...stato, libreria: next };
      avvisa();
    },
    scena(change, gruppo) {
      const next = change(stato.scena);
      if (next === stato.scena) return;
      ricorda(gruppo);
      stato = { ...stato, scena: next };
      avvisa();
    },
    tutto(change) {
      const fatto = change(stato.libreria, stato.scena);
      ricorda();
      stato = { ...stato, libreria: fatto.lib, scena: fatto.scena };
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
      torna(p);
      avvisa();
    },
    ripeti() {
      const p = futuro.pop();
      if (!p) return;
      passato.push(passo());
      ultimoGruppo = undefined;
      torna(p);
      avvisa();
    },
    puoAnnullare: () => passato.length > 0,
    puoRipetere: () => futuro.length > 0,
    apri(esempio) {
      const d = stato.scena.disegni.find((x) => x.chiave === esempio);
      if (d) stato = { ...stato, radice: d.radice, esempio, selezione: { tipo: 'cosa', id: d.radice }, copia: null };
      avvisa();
    },
  };
}
