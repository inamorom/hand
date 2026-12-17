/**
 * Lente (src/versioni/lente): the flowers saved as data, the scene layout and
 * the "where is this value written" helper used by the handles on the drawing.
 * Pure data checks; the interface itself was verified with screenshots.
 */
import { describe, expect, it } from 'vitest';
import { INVENTATI, DISEGNI_INVENTATI } from '../src/versioni/lente/inventati';
import { LIBRERIA_INTERA, scenaIniziale } from '../src/versioni/lente/stato';
import { creaCalcolo, dipendenze, valutaUna } from '../src/versioni/lente/scena';
import { scriviNumero, valoreSullaCopia } from '../src/versioni/lente/scrivi';

describe('Lente', () => {
  it('the rebuilt and the invented flower evaluate without problems and are in the scene', () => {
    expect(DISEGNI_INVENTATI.map((d) => d.radice)).toEqual(['Fiore rifatto (regola A)', 'Girandola']);
    for (const d of DISEGNI_INVENTATI) {
      expect(INVENTATI[d.radice]).toBeDefined();
      const ris = valutaUna(LIBRERIA_INTERA, d.radice, 'a');
      expect(ris.problemi).toEqual([]);
      expect(ris.tratti.filter((t) => !t.costruzione).length).toBeGreaterThan(2);
      expect(scenaIniziale().disegni.some((x) => x.radice === d.radice)).toBe(true);
    }
  });

  it('rule A rebuilt: stem, Occhiello, then Giro with a sharp joint', () => {
    const ris = valutaUna(LIBRERIA_INTERA, 'Fiore rifatto (regola A)', 'a');
    const linee = ris.tratti.filter((t) => !t.costruzione).map((t) => t.linea);
    expect(linee).toEqual(['Stelo rifatto', 'Occhiello', 'Giro']);
    expect(ris.giunti.find((g) => g.regola === 'giro')?.continuita).toBe('spigolo');
  });

  it('the Girandola head attached to itself stays 1:1 (rule 7)', () => {
    const ris = valutaUna(LIBRERIA_INTERA, 'Girandola', 'a');
    const steli = ris.tratti.filter((t) => t.linea === 'Stelo girandola');
    expect(steli.length).toBe(2);
    const lung = steli.map((t) => t.punti.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - t.punti[i].x, p.y - t.punti[i].y), 0));
    expect(Math.abs(lung[0] - lung[1])).toBeLessThan(1e-6 * Math.max(1, lung[0]));
    expect(dipendenze(LIBRERIA_INTERA, 'Girandola')).toEqual(expect.arrayContaining(['Testa girandola', 'Stelo girandola', 'Puntino', 'Giro', 'Occhiello tondo']));
  });

  it('the scene lays drawings in a row without overlaps', () => {
    const d = creaCalcolo().disponi(LIBRERIA_INTERA, scenaIniziale(), 'a');
    expect(d.length).toBe(scenaIniziale().disegni.length);
    expect(d.filter((x) => x.tocca)).toEqual([]);
    for (let i = 1; i < d.length; i++) expect(d[i].boxFoglio.x0).toBeGreaterThan(d[i - 1].boxFoglio.x1);
  });

  it('a handle writes where the value lives: a rule joint angle goes into the rule', () => {
    const ris = valutaUna(LIBRERIA_INTERA, 'Fiore rifatto (regola A)', 'a');
    const gi = ris.giunti.find((g) => g.regola === 'giro');
    expect(gi).toBeDefined();
    const w = scriviNumero(LIBRERIA_INTERA, ris, gi!.percorso, 'giunto/angolo', -120);
    expect(w).not.toBeNull();
    const dopo = valutaUna(w!.lib, 'Fiore rifatto (regola A)', 'a');
    expect(Number(valoreSullaCopia(dopo, gi!.percorso, 'giunto/angolo'))).toBeCloseTo(-120);
  });
});
