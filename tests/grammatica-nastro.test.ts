/**
 * Prototipo della grammatica unica: il nastro (foto 23.14_#2). Una linea sola
 * fatta di pezzi in catena, ricalcata dalla foto e poi nata dalla regola.
 */
import { describe, expect, it } from 'vitest';
import { NASTRO } from '../src/prove/grammatica/disegni/nastro';
import { lunghezze } from '../src/prove/grammatica/forma';
import { valuta } from '../src/prove/grammatica/valuta';

const lungo = (p: Array<{ x: number; y: number }>) => lunghezze(p).at(-1) ?? 0;

/** Distanza più grande tra la fine di un pezzo e l'inizio del prossimo. */
const strappo = (tratti: Array<{ punti: Array<{ x: number; y: number }> }>) => {
  let m = 0;
  for (let i = 1; i < tratti.length; i++) {
    const a = tratti[i - 1].punti.at(-1)!;
    const b = tratti[i].punti[0];
    m = Math.max(m, Math.hypot(a.x - b.x, a.y - b.y));
  }
  return m;
};

describe('grammatica: il nastro', () => {
  it('ricalcato: undici pezzi, una linea sola lunga come quella della foto', () => {
    const r = valuta(NASTRO, 'Nastro ricalcato', 'a');
    expect(r.avvisi).toEqual([]);
    expect(r.tratti.length).toBe(11);
    expect(strappo(r.tratti)).toBeLessThan(0.01);
    const tutto = r.tratti.reduce((m, t) => m + lungo(t.punti), 0);
    expect(tutto).toBeGreaterThan(870);
    expect(tutto).toBeLessThan(905);
    // La penna non si stacca mai; un nodo solo è uno spigolo (la punta del triangolo).
    expect(r.giunti.every((g) => !g.stacco)).toBe(true);
    expect(r.giunti.filter((g) => g.continuita === 'spigolo').length).toBe(1);
  });

  it('ricalcato: non dipende dal seme (nessun numero a caso)', () => {
    const a = valuta(NASTRO, 'Nastro ricalcato', 'a').tratti.at(-1)!.punti.at(-1)!;
    const b = valuta(NASTRO, 'Nastro ricalcato', 'zz').tratti.at(-1)!.punti.at(-1)!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
  });

  it('dalla regola: ingresso, nove giri e la coda, senza staccare la penna', () => {
    for (const seme of ['a', 'b', 'c', 'd']) {
      const r = valuta(NASTRO, 'Nastro', seme);
      expect(r.avvisi).toEqual([]);
      expect(r.tratti.map((t) => t.linea)).toEqual([
        'Ingresso',
        'Occhiello tondo',
        'Occhiello lungo',
        'Occhiello lungo',
        'Gomito',
        'Gomito',
        'Gomito',
        'Gomito',
        'Occhiello tondo',
        'Occhiello tondo',
        'Coda di nastro',
      ]);
      expect(strappo(r.tratti)).toBeLessThan(0.01);
      expect(r.giunti.every((g) => !g.stacco && g.continuita === 'liscio')).toBe(true);
      // Sempre più piccoli: il primo giro è più lungo dell'ultimo.
      expect(lungo(r.tratti[1].punti)).toBeGreaterThan(lungo(r.tratti[9].punti));
    }
  });
});
