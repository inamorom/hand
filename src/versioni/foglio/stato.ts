/**
 * Lo stato del Foglio: una libreria della grammatica, con annulla e ripeti.
 * Copia adattata di `src/prove/stato.ts`: qui i disegni sono quelli di Gio più
 * quelli fatti col Foglio (`inventati.ts`), e lo stato sa anche la penna vera.
 */

import type { grammatica } from '../../core';
import type { PaperKind, PaperSheetTone, PenStrategyId } from '../../core/types';
import { DISEGNI } from '../../composition/disegni';
import type { Selezione } from '../../prove/modello';
import { INVENTATI } from './inventati';

type Libreria = grammatica.Libreria;

export interface VoceCatalogo {
  id: string;
  nome: string;
  radice: string;
  libreria: Libreria;
  /** Da dove viene: una foto di Gio o il Foglio. */
  fonte: string;
}

export function catalogo(): VoceCatalogo[] {
  return [
    ...DISEGNI.map((d) => ({ id: d.id, nome: d.nome, radice: d.radice, libreria: d.libreria, fonte: `foto ${d.foto}` })),
    ...INVENTATI.map((d) => ({ id: d.id, nome: d.nome, radice: d.radice, libreria: d.libreria, fonte: d.come })),
  ];
}

export interface Stato {
  libreria: Libreria;
  radice: string;
  esempio: string;
  /** Il nome del disegno (quello del catalogo, o quello dato a mano). */
  titolo: string;
  seme: string;
  selezione: Selezione | null;
  /** La copia toccata sul disegno (il suo percorso). */
  copia: string | null;
  mostraAperture: boolean;
  mostraCostruzione: boolean;
  mostraChi: boolean;
  /** Inchiostro vero: la penna del Tratto sullo stesso disegno. */
  inchiostro: boolean;
  penna: PenStrategyId;
  carta: PaperKind;
  tono: PaperSheetTone;
}

export interface Store {
  get(): Stato;
  set(patch: Partial<Stato>, opts?: { storia?: boolean }): void;
  modifica(change: (lib: Libreria) => Libreria, gruppo?: string, patch?: Partial<Stato>): void;
  ascolta(fn: (s: Stato) => void): () => void;
  annulla(): void;
  ripeti(): void;
  puoAnnullare(): boolean;
  puoRipetere(): boolean;
  apri(esempio: string): void;
  /** Un foglio nuovo, con questa libreria e questa radice (si può annullare). */
  nuovo(lib: Libreria, radice: string, titolo: string): void;
}

export function statoIniziale(esempio = 'cascata'): Stato {
  const voci = catalogo();
  const e = voci.find((x) => x.id === esempio) ?? voci[0];
  return {
    libreria: e.libreria,
    radice: e.radice,
    esempio: e.id,
    titolo: e.nome,
    seme: 'a',
    selezione: null,
    copia: null,
    mostraAperture: true,
    mostraCostruzione: false,
    mostraChi: false,
    inchiostro: false,
    penna: 's1-fineliner-308',
    carta: 'smooth',
    tono: 'white',
  };
}

interface Passo {
  libreria: Libreria;
  radice: string;
  esempio: string;
  titolo: string;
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
  const passo = (): Passo => ({ libreria: stato.libreria, radice: stato.radice, esempio: stato.esempio, titolo: stato.titolo, seme: stato.seme });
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
  const selezioneValida = (lib: Libreria, sel: Selezione | null): Selezione | null => (sel && lib[sel.id] ? sel : null);

  return {
    get: () => stato,
    set(patch, opts) {
      if (opts?.storia) ricorda();
      stato = { ...stato, ...patch };
      avvisa();
    },
    modifica(change, gruppo, patch) {
      const next = change(stato.libreria);
      if (next === stato.libreria && !patch) return;
      ricorda(gruppo);
      stato = { ...stato, ...(patch ?? {}), libreria: next };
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
      stato = { ...stato, ...p, selezione: selezioneValida(p.libreria, stato.selezione), copia: null };
      avvisa();
    },
    ripeti() {
      const p = futuro.pop();
      if (!p) return;
      passato.push(passo());
      ultimoGruppo = undefined;
      stato = { ...stato, ...p, selezione: selezioneValida(p.libreria, stato.selezione), copia: null };
      avvisa();
    },
    puoAnnullare: () => passato.length > 0,
    puoRipetere: () => futuro.length > 0,
    apri(esempio) {
      ricorda();
      const n = statoIniziale(esempio);
      stato = { ...stato, libreria: n.libreria, radice: n.radice, esempio: n.esempio, titolo: n.titolo, selezione: null, copia: null };
      avvisa();
    },
    nuovo(lib, radice, titolo) {
      ricorda();
      stato = { ...stato, libreria: lib, radice, esempio: '', titolo, selezione: { tipo: 'cosa', id: radice }, copia: null };
      avvisa();
    },
  };
}
