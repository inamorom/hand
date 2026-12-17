/**
 * Stato condiviso della pagina di prova: una sola libreria della grammatica,
 * guardata e modificata dalle due interfacce (nodi, clic sul disegno).
 * Con annulla e ripeti.
 */

import type { grammatica } from '../../core';
import { DISEGNI } from '../../composition/disegni';
import type { Selezione } from '../../prove/modello';
import { DEFAULT_SIMPLE_PEN, type SimplePenParams } from '../../prove/penna';

type Libreria = grammatica.Libreria;

export type { Selezione };

export interface Stato {
  libreria: Libreria;
  /** L'oggetto che si vede nel disegno. */
  radice: string;
  /** Da quale disegno di Gio si è partiti. */
  esempio: string;
  /** Il seme: stesso seme, stesso disegno. */
  seme: string;
  penna: SimplePenParams;
  selezione: Selezione | null;
  /** La copia toccata sul disegno (il suo percorso): la scheda dice i valori di quella copia. */
  copia: string | null;
  mostraAperture: boolean;
  mostraCostruzione: boolean;
  /** Accanto a ogni variabile, chi l'ha voluta. */
  mostraChi: boolean;
}

export interface Store {
  get(): Stato;
  /** Cambia lo stato. `storia: true` crea un passo di "annulla". */
  set(patch: Partial<Stato>, opts?: { storia?: boolean }): void;
  /** Cambia solo la libreria (crea un passo di "annulla", raggruppando i trascinamenti). */
  modifica(change: (lib: Libreria) => Libreria, gruppo?: string): void;
  ascolta(fn: (s: Stato) => void): () => void;
  annulla(): void;
  ripeti(): void;
  puoAnnullare(): boolean;
  puoRipetere(): boolean;
  /** Riparte da un disegno di Gio (si può annullare). */
  apri(esempio: string): void;
}

export function statoIniziale(esempio = DISEGNI[0].id): Stato {
  const e = DISEGNI.find((x) => x.id === esempio) ?? DISEGNI[0];
  return {
    libreria: e.libreria,
    radice: e.radice,
    esempio: e.id,
    seme: 'a',
    penna: { ...DEFAULT_SIMPLE_PEN },
    selezione: { tipo: 'cosa', id: e.radice },
    copia: null,
    mostraAperture: true,
    mostraCostruzione: true,
    mostraChi: false,
  };
}

interface Passo {
  libreria: Libreria;
  radice: string;
  esempio: string;
  // Albero: anche il seme si annulla (copia di src/prove/stato.ts con questo in più).
  seme: string;
}

export function creaStore(iniziale: Stato = statoIniziale()): Store {
  let stato = iniziale;
  const ascoltatori = new Set<(s: Stato) => void>();
  let passato: Passo[] = [];
  let futuro: Passo[] = [];
  let ultimoGruppo: string | undefined;
  let ultimoTempo = 0;

  const avvisa = () => ascoltatori.forEach((fn) => fn(stato));
  const passo = (): Passo => ({ libreria: stato.libreria, radice: stato.radice, esempio: stato.esempio, seme: stato.seme });
  const ricorda = (gruppo?: string) => {
    const ora = Date.now();
    // Un trascinamento continuo sullo stesso controllo è un solo passo.
    if (gruppo && gruppo === ultimoGruppo && ora - ultimoTempo < 900) {
      ultimoTempo = ora;
      return;
    }
    passato.push(passo());
    if (passato.length > 200) passato.shift();
    futuro = [];
    ultimoGruppo = gruppo;
    ultimoTempo = ora;
  };
  /** Dopo annulla o ripeti la scheda resta dov'era, se la cosa esiste ancora. */
  const selezioneValida = (lib: Libreria, radice: string, sel: Selezione | null): Selezione | null =>
    sel && lib[sel.id] ? sel : { tipo: 'cosa', id: radice };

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
      stato = { ...stato, ...p, selezione: selezioneValida(p.libreria, p.radice, stato.selezione), copia: null };
      avvisa();
    },
    ripeti() {
      const p = futuro.pop();
      if (!p) return;
      passato.push(passo());
      ultimoGruppo = undefined;
      stato = { ...stato, ...p, selezione: selezioneValida(p.libreria, p.radice, stato.selezione), copia: null };
      avvisa();
    },
    puoAnnullare: () => passato.length > 0,
    puoRipetere: () => futuro.length > 0,
    apri(esempio) {
      ricorda();
      const nuovo = statoIniziale(esempio);
      stato = { ...stato, libreria: nuovo.libreria, radice: nuovo.radice, esempio: nuovo.esempio, selezione: nuovo.selezione, copia: null };
      avvisa();
    },
  };
}
