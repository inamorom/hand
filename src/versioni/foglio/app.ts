/** Quello che i pezzi del Foglio condividono: lo stato, il risultato, la vista. */
import type { grammatica as G } from '../../core';
import type { Store } from './stato';
import type { Vista } from './vista';

export interface App {
  store: Store;
  /** Il risultato del disegno com'è adesso (con "da dove viene" di ogni valore). */
  ris(): G.Risultato;
  /** Valuta un'altra libreria (fantasmi, maniglie). */
  prova(lib: G.Libreria): G.Risultato;
  vista: Vista;
  /** L'indirizzo della riga sotto il mouse nella schedina: la sua parte si accende sul disegno. */
  luce: string | null;
  /** Una libreria da mostrare in fantasma (passando sopra un'alternativa). */
  fantasma: G.Libreria | null;
  /** Si sta trascinando una maniglia: si vede il vettore veloce. */
  trascinando: boolean;
  /** La vista è stata mossa a mano (zoom, spostamento): allora il foglio non si ri-inquadra da solo. */
  vistaAMano: boolean;
  ridisegna(): void;
  /** Solo il disegno (non la schedina): durante i trascinamenti. */
  ridisegnaFoglio(): void;
  /** La schedina accende la riga di questo indirizzo (dal disegno verso la scheda). */
  accendiRiga(indirizzo: string | null): void;
}
