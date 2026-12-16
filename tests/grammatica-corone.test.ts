/**
 * Prototipo della grammatica unica: i disegni fatti con il puntino e la
 * corona (anemone fitto, anemone rado, soffione). Stesso oggetto, altri valori.
 */
import { describe, expect, it } from 'vitest';
import { CORONE } from '../src/prove/grammatica/disegni/corone';
import { valuta } from '../src/prove/grammatica/valuta';

const conta = (radice: string, seme: string) => {
  const r = valuta(CORONE, radice, seme);
  const per: Record<string, number> = {};
  for (const t of r.tratti) per[t.linea] = (per[t.linea] ?? 0) + 1;
  return { r, per };
};

describe('grammatica: il puntino con la corona', () => {
  it('anemone fitto: un puntino e al più 25 linee, staccate dal puntino', () => {
    for (const seme of ['a', 'b', 'c']) {
      const { r, per } = conta('Anemone', seme);
      expect(r.avvisi).toEqual([]);
      expect(per.Puntino).toBe(1);
      const linee = (per.Viticcio ?? 0) + (per['Viticcio con ricciolo'] ?? 0);
      expect(linee).toBeGreaterThanOrEqual(18);
      expect(linee).toBeLessThanOrEqual(25);
      for (const t of r.tratti) {
        if (t.linea === 'Puntino') continue;
        expect(Math.hypot(t.punti[0].x, t.punti[0].y)).toBeGreaterThan(2.5);
        expect(t.legatoInizio).toBe(false);
      }
    }
  });

  it("anemone rado: lo stesso oggetto con 12 aperture e un'altra scelta", () => {
    const { r, per } = conta('Anemone rado', 'a');
    expect(r.avvisi).toEqual([]);
    expect((per.Ansa ?? 0) + (per.Viticcio ?? 0)).toBe(12);
    expect(per['Viticcio con ricciolo']).toBeUndefined();
  });

  it('soffione: 35 raggi e uno stelo che prende la sua apertura', () => {
    const { r, per } = conta('Soffione', 'a');
    expect(r.avvisi).toEqual([]);
    expect(per.Raggio).toBe(35);
    expect(per['Stelo lungo']).toBe(1);
  });
});
