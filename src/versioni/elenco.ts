/**
 * Le versioni dell'interfaccia unica di hand (17/12/2026).
 * Ognuna vive nella sua cartella e non tocca le altre.
 */
import type { Versione } from './tipi';

export const VERSIONI: Versione[] = [
  { id: 'foglio', nome: 'Foglio', idea: 'Tutto sul disegno: tocchi una cosa e i suoi comandi compaiono lì accanto.', carica: () => import('./foglio/main') },
  { id: 'nodi', nome: 'Nodi', idea: 'La mappa a nodi è il centro; ogni nodo mostra il suo pezzo di disegno.', carica: () => import('./nodi/main') },
  { id: 'banco', nome: 'Banco', idea: 'Cinque banchi in fila: linea, oggetto, scena, tratto, uscita. Uno alla volta.', carica: () => import('./banco/main') },
  { id: 'albero', nome: 'Albero', idea: 'A sinistra le cose con un nome una dentro l\'altra, al centro il disegno, a destra la scheda.', carica: () => import('./albero/main') },
  { id: 'lente', nome: 'Lente', idea: 'Un solo foglio: avvicinandoti scendi di livello, dalla scena al fiore, alla linea, all\'inchiostro.', carica: () => import('./lente/main') },
];
