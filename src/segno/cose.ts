/** Cosa si puo' attaccare e quali mosse si possono aggiungere: elenchi, non regole. */

import { TASTI as REGOLE, type MossaNuova } from './modello';
import { CURVE_DEL_REGISTRO } from './pezzi';

const DISEGNI_TASTI: Record<string, string> = {
  dritto: 'M12 20V4',
  curva: 'M7 20C7 11 11 6 18 5',
  occhiello: 'M4 19C14 19 19 12 17 7S8 4 8 9s7 7 12 7',
  punto: 'M12 12v.01',
  corona: 'M12 9.5C9 7 10 3 12 3s3 4 0 6.500M14.500 12c2.500-3 6.500-2 6.500 0s-4 3-6.500 0M12 14.500c3 2.500 2 6.500 0 6.500s-3-4 0-6.500M9.500 12c-2.500 3-6.500 2-6.500 0s4-3 6.500 0',
};

export const TASTI: Array<{ id: string; nome: string; disegno: string; regola: (dopoG: number) => MossaNuova }> = REGOLE.map((t) => ({ ...t, disegno: DISEGNI_TASTI[t.id] ?? '' }));

/** Le linee pronte: quello che si puo' attaccare senza averlo ancora disegnato. */
export const TUTTE_LE_COSE: Array<[string, string[]]> = [
  ['linee pronte', ['Petalo tondo', 'Petalo', 'Raggio', 'Viticcio', 'Viticcio con ricciolo', 'Ansa', 'Curva', 'Occhiello schiacciato', 'Punto']],
  ['curve matematiche', Object.keys(CURVE_DEL_REGISTRO)],
];
