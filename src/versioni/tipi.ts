/**
 * Il contratto di ogni versione dell'interfaccia: riceve un elemento vuoto,
 * ci costruisce dentro tutta la sua pagina e restituisce la funzione che la
 * smonta (togliere ascoltatori di finestra, timer, ecc.).
 */
export type Monta = (radice: HTMLElement) => () => void;

export interface Versione {
  id: string;
  nome: string;
  /** Una riga, per chi sceglie: che idea c'è dietro. */
  idea: string;
  carica: () => Promise<{ monta: Monta }>;
}
