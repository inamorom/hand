/**
 * I pezzi che tornano in più disegni di Gio.
 *
 * Un meccanismo solo fa steli, occhielli, giri, code, viticci e raggi: una
 * linea dritta di 10 mm, lunga quanto dice "allunga" e girata quanto dice
 * "piega"; il grafico "lungo la linea" dice dove gira stretto, dove largo e,
 * sotto lo zero, dove gira dall'altra parte.
 */

import { grafico, type Grafico, type Libreria, type Linea } from '../../core/grammatica';

export const lineaPiegata = (nome: string, allunga: number, gradi: number, lungo?: Grafico): Linea => ({
  tipo: 'linea',
  nome,
  forma: {
    punti: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
  },
  passaggi: [
    { tipo: 'allunga', valori: { di: allunga } },
    { tipo: 'piega', valori: { gradi }, grafici: lungo ? { lungo } : undefined },
  ],
});


export const PEZZI: Libreria = {
  // Il puntino: la penna tocca e basta. Attorno ha una corona di aperture che guardano in fuori.
  Puntino: {
    tipo: 'linea',
    nome: 'Puntino',
    forma: {
      punti: [
        { x: 0, y: 0 },
        { x: 0.3, y: 0 },
      ],
    },
    inizio: false,
    fine: false,
    aperture: [
      {
        etichetta: 'corona',
        quante: 12,
        da: 50,
        a: 50,
        direzione: { ordine: grafico([[0, 0], [1, 360]]), anello: true },
        giunto: { stacco: true, distanza: 3.5 },
      },
    ],
  },
};
