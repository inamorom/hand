/** Cosa si puo' attaccare e quali mosse si possono aggiungere: elenchi, non regole. */

import type { Regola } from '../core/grammatica';
import { TASTI as REGOLE } from './modello';
import { CURVE_DEL_REGISTRO, TESTE } from './pezzi';

const DISEGNI_TASTI: Record<string, string> = {
  dritto: 'M12 20V4',
  curva: 'M7 20C7 11 11 6 18 5',
  occhiello: 'M4 19C14 19 19 12 17 7S8 4 8 9s7 7 12 7',
  punto: 'M12 12v.01',
  baffi: 'M12 21v-8M12 13L5 5M12 13V3M12 13l7-8',
  oggetto: 'M12 21v-7M12 14c-6 0-6-8 0-8s6 8 0 8M12 6a4 4 0 0 1 4 4',
};

export const TASTI: Array<{ id: string; nome: string; disegno: string; regola: (dopoG: number) => Omit<Regola, 'nome' | 'dove'> }> = REGOLE.map((t) => ({ ...t, disegno: DISEGNI_TASTI[t.id] ?? '' }));

export { TESTE };
export const TUTTE_LE_COSE: Array<[string, string[]]> = [
  ['pronti', TESTE],
  ['linee', ['Curva', 'Occhiello a goccia', 'Petalo', 'Raggio della stella']],
  ['curve matematiche', Object.keys(CURVE_DEL_REGISTRO)],
];
