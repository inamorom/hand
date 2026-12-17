import type { Selezione } from '../../../prove/modello';
import type { Banco as IdBanco, Stato, Store } from '../stato';
import type { Vista } from '../vista';

/** Quello che ogni banco riceve dalla pagina. */
export interface Contesto {
  store: Store;
  /** Porta una cosa davanti: sceglie il banco giusto e la mette in mano. */
  apri(sel: Selezione): void;
  /** Apre la scheda completa (tutte le variabili, dalla pagina di prova) di una cosa. */
  scheda(sel: Selezione): void;
  /** Passa a un altro banco. */
  vai(b: IdBanco): void;
  /** Fine di un trascinamento: le cose lente (penna vera, miniature) si rifanno adesso. */
  rilasciato(): void;
  /** Rifà gli attrezzi del banco davanti. */
  ridisegnaAttrezzi(): void;
}

export interface Banco {
  id: IdBanco;
  /** Il posto grande in mezzo. */
  centro: HTMLElement;
  vista?: Vista;
  attrezzi: HTMLElement;
  aggiorna(st: Stato): void;
  /** Al prossimo aggiorna, ricostruisce gli attrezzi. */
  ridisegna(): void;
  accendi?(): void;
}
