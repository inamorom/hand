/**
 * Stato condiviso delle interfacce di prova: una sola libreria di oggetti,
 * guardata e modificata da tre interfacce diverse. Con annulla e ripeti.
 */

import type { ObjectLibrary } from '../core';
import { ANEMONE_ROOT_ID, buildAnemoneLibrary } from './oggetti/anemone';
import { DEFAULT_SIMPLE_PEN, type SimplePenParams } from './penna';

export type Selezione =
  | { tipo: 'oggetto'; objectId: string }
  | { tipo: 'regola'; objectId: string; ruleId: string }
  | { tipo: 'corona'; objectId: string; tag: string };

export interface Stato {
  libreria: ObjectLibrary;
  /** L'oggetto che si vede nel disegno. */
  radice: string;
  /** Il seme: stesso seme, stesso disegno. */
  seme: string;
  penna: SimplePenParams;
  selezione: Selezione | null;
  mostraAperture: boolean;
  colorCode: boolean;
}

export interface Store {
  get(): Stato;
  /** Cambia lo stato. `storia: true` crea un passo di "annulla". */
  set(patch: Partial<Stato>, opts?: { storia?: boolean }): void;
  /** Cambia solo la libreria (crea sempre un passo di "annulla", raggruppando i trascinamenti). */
  modifica(change: (lib: ObjectLibrary) => ObjectLibrary, gruppo?: string): void;
  ascolta(fn: (s: Stato) => void): () => void;
  annulla(): void;
  ripeti(): void;
  puoAnnullare(): boolean;
  puoRipetere(): boolean;
  ricomincia(): void;
}

export function statoIniziale(): Stato {
  return {
    libreria: buildAnemoneLibrary(),
    radice: ANEMONE_ROOT_ID,
    seme: 'a',
    penna: { ...DEFAULT_SIMPLE_PEN },
    selezione: null,
    mostraAperture: false,
    colorCode: false,
  };
}

interface Passo {
  libreria: ObjectLibrary;
  radice: string;
}

export function creaStore(iniziale: Stato = statoIniziale()): Store {
  let stato = iniziale;
  const ascoltatori = new Set<(s: Stato) => void>();
  let passato: Passo[] = [];
  let futuro: Passo[] = [];
  let ultimoGruppo: string | undefined;
  let ultimoTempo = 0;

  const avvisa = () => ascoltatori.forEach((fn) => fn(stato));
  const passo = (): Passo => ({ libreria: stato.libreria, radice: stato.radice });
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
      stato = { ...stato, ...p, selezione: null };
      avvisa();
    },
    ripeti() {
      const p = futuro.pop();
      if (!p) return;
      passato.push(passo());
      ultimoGruppo = undefined;
      stato = { ...stato, ...p, selezione: null };
      avvisa();
    },
    puoAnnullare: () => passato.length > 0,
    puoRipetere: () => futuro.length > 0,
    ricomincia() {
      ricorda();
      const nuovo = statoIniziale();
      stato = { ...stato, libreria: nuovo.libreria, radice: nuovo.radice, selezione: null };
      avvisa();
    },
  };
}
