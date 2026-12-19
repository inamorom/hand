/**
 * I disegni di Gio scritti come dati della grammatica: l'elenco, con la foto
 * da cui viene ognuno e con chi ha scelto i suoi numeri (INTENTO #65: di ogni
 * valore si deve poter dire da dove viene).
 *
 * Tre casi, mai mescolati: numeri cercati sulle tracce della foto (con lo
 * scarto medio dal tratto di Gio), numeri ricalcati pezzo per pezzo, numeri
 * stimati a occhio dall'agente.
 */

import type { Chi, Libreria } from '../../core/grammatica';
import { CORONE } from './corone';
import { FIORI } from './fiori';
import { NASTRO } from './nastro';

export { CORONE } from './corone';
export { FIORI } from './fiori';
export { NASTRO } from './nastro';
export { PEZZI, lineaPiegata } from './pezzi';

export interface Disegno {
  id: string;
  nome: string;
  /** L'oggetto da valutare. */
  radice: string;
  libreria: Libreria;
  /** La foto di Gio in `HAND / foto_disegni`. */
  foto: string;
  /** Chi ha scelto i numeri di questo disegno. */
  numeri: Chi;
}

export const DISEGNI: Disegno[] = [
  {
    id: 'anemone',
    nome: 'Anemone',
    radice: 'Anemone',
    libreria: CORONE,
    foto: '23.14',
    numeri: { da: 'agente', perche: 'Stessa famiglia della foto, non ricalcato: numeri stimati a occhio sulla foto, con la scala stimata (3,9 px per mm).' },
  },
  {
    id: 'anemone-rado',
    nome: 'Anemone rado',
    radice: 'Anemone rado',
    libreria: CORONE,
    foto: '23.14',
    numeri: { da: 'agente', perche: 'Lo stesso oggetto Anemone con altri numeri e un\'altra scelta; numeri stimati a occhio sulla foto.' },
  },
  {
    id: 'soffione',
    nome: 'Soffione',
    radice: 'Soffione',
    libreria: CORONE,
    foto: '23.14_#2',
    numeri: { da: 'agente', perche: 'Lo stesso puntino con raggi dritti su due file e uno stelo; numeri stimati a occhio sulla foto.' },
  },
  {
    id: 'cascata',
    nome: 'Cascata di fiori',
    radice: 'Cascata',
    libreria: FIORI,
    foto: '23.15_#2',
    numeri: {
      da: 'foto',
      nota: 'Cercati sulle tracce della foto: scarto medio dal tratto di Gio 0,8 mm (fiore di sinistra), 1,3 (centrale), 1,9 (fiore lungo, con i nodi lisci). Stelo a S, baffi e puntino del fiore lungo sono a occhio.',
    },
  },
  {
    id: 'fiore-del-prato',
    nome: 'Fiore del prato',
    radice: 'Fiore del prato',
    libreria: FIORI,
    foto: '23.15',
    numeri: { da: 'foto', nota: 'Cercati sulle tracce della foto: scarto medio dal tratto di Gio 2,3 mm.' },
  },
  {
    id: 'fila-di-fiori',
    nome: 'Fila di fiori',
    radice: 'Fila di fiori',
    libreria: FIORI,
    foto: '23.15',
    numeri: { da: 'agente', perche: 'La regola dei fiori a occhielli ripetuta su una linea di terra, con i numeri più o meno a caso attorno a quelli misurati sui tre fiori di Gio.' },
  },
  {
    id: 'nastro-ricalcato',
    nome: 'Nastro ricalcato',
    radice: 'Nastro ricalcato',
    libreria: NASTRO,
    foto: '23.14_#2',
    numeri: { da: 'foto', nota: 'Ricalcato pezzo per pezzo sulle tracce della foto.' },
  },
  {
    id: 'nastro',
    nome: 'Nastro dalla regola',
    radice: 'Nastro',
    libreria: NASTRO,
    foto: '23.14_#2',
    numeri: { da: 'agente', perche: 'Prima prova. Non segue ancora la regola detta da Gio (#74): le linee si incrociano e le pieghe hanno un ordine fisso.' },
  },
];
