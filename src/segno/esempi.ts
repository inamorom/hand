/**
 * Gli esempi: oggetti fatti con le stesse mosse che ha in mano Gio, quindi si
 * aprono, si guardano dentro e si cambiano. Le forme vengono dai suoi disegni:
 * petali che nascono a punta attorno a un vuoto, occhielli schiacciati su una
 * linea che non si ferma, raggiere dopo uno stacco. I numeri sono a occhio.
 */

import type { Oggetto } from '../core/grammatica';
import { conRami, corona, curva, daElenco, mosse, type MossaNuova } from './modello';
import { LIBRERIA } from './pezzi';

export interface Esempio {
  nome: string;
  /** L'oggetto che porta questo nome e quelli che usa. */
  oggetti: () => Record<string, Oggetto>;
}

const occhiello = (l: number, g: number, cosa = 'Occhiello a goccia'): MossaNuova => ({ cosa, ritocchi: { 'passaggi/allunga/di': l / 10, 'passaggi/piega/gradi': g } });
const punto = (distanza = 2.4): MossaNuova => ({ cosa: 'Punto', come: { stacco: true, distanza } });
const fatto = (nome: string, mosse: MossaNuova[], angolo = 0): Oggetto => ({ ...daElenco(mosse, angolo), nome });

export const ESEMPI: Esempio[] = [
  {
    nome: 'Fiore aperto',
    oggetti: () => ({ 'Fiore aperto': fatto('Fiore aperto', [curva(48, -26), curva(34, 40), corona('Petalo tondo', 6, 360, 2.6, { 'oggetto/grandezza': 1.5 })]) }),
  },
  {
    nome: 'Due lobi',
    oggetti: () => ({ 'Due lobi': fatto('Due lobi', [curva(56, 24), curva(22, -30), corona('Petalo tondo', 2, 118, 1.2, { 'oggetto/grandezza': 1.8 })]) }),
  },
  {
    nome: 'Linea a occhielli',
    oggetti: () => ({ 'Linea a occhielli': fatto('Linea a occhielli', [curva(34, -34), occhiello(58, 330, 'Occhiello schiacciato'), curva(30, 62), occhiello(80, -340, 'Occhiello schiacciato'), curva(26, -58), occhiello(44, 325, 'Occhiello schiacciato'), curva(24, 40)]) }),
  },
  {
    nome: 'Soffione',
    oggetti: () => ({ Soffione: fatto('Soffione', [curva(62, -18), curva(30, 22), punto(), corona('Raggio', 19, 360, 4, { 'oggetto/grandezza': 1.6 })]) }),
  },
  {
    nome: 'Anemone di viticci',
    oggetti: () => ({ 'Anemone di viticci': fatto('Anemone di viticci', [curva(66, 34), punto(2.8), corona('Viticcio', 15, 360, 3, { 'oggetto/grandezza': 1.4 })]) }),
  },
  {
    nome: 'Ramo con foglie',
    oggetti: () => {
      const ramo = fatto('Ramo con foglie', [curva(92, 46)]);
      const m = mosse(LIBRERIA, ramo)[0];
      return {
        'Foglia a punta': fatto('Foglia a punta', [curva(19, 70), curva(19, 70, 110)], -35),
        'Ramo con foglie': conRami(ramo, m, { quante: 9, scelte: [['Foglia a punta', 1]], modo: 'caso', quali: 'tutte', angolo: 44, alterni: true, da: 22, a: 100, grandezza: 1, distanza: 0, casoA: null, casoK: null }),
      };
    },
  },
];
