/**
 * Gio's drawings written with the five things of the one grammar
 * (`src/composition/disegni/`), evaluated by `src/core/grammatica`.
 * Ported from the tests of the architecture prototype (PR 6). They check that
 * the drawings are stable and made of the expected pieces; they do not replace
 * looking at the render beside the photo (CLAUDE.md rule 5).
 */
import { describe, expect, it } from 'vitest';
import { lunghezza, scartoDallaSpina, valuta, type Risultato } from '../src/core/grammatica';
import { CORONE } from '../src/composition/disegni/corone';
import { FIORI } from '../src/composition/disegni/fiori';
import { NASTRO } from '../src/composition/disegni/nastro';

const disegnati = (r: Risultato) => r.tratti.filter((t) => !t.costruzione);
const conta = (r: Risultato) => {
  const per: Record<string, number> = {};
  for (const t of disegnati(r)) per[t.linea] = (per[t.linea] ?? 0) + 1;
  return per;
};
/** Largest gap between the end of a piece and the start of the next, on the Bézier spines. */
const strappo = (r: Risultato) => {
  let m = 0;
  for (let i = 1; i < r.strokes.length; i++) {
    const a = r.strokes[i - 1].spine.at(-1)!.p3;
    const b = r.strokes[i].spine[0].p0;
    m = Math.max(m, Math.hypot(a.x - b.x, a.y - b.y));
  }
  return m;
};

describe('grammatica · i fiori della cascata (foto 23.15_#2)', () => {
  it('stesso seme, stesso disegno; nessun problema', () => {
    const a = valuta(FIORI, 'Cascata');
    const b = valuta(FIORI, 'Cascata');
    expect(a.problemi).toEqual([]);
    expect(JSON.stringify(a.strokes)).toBe(JSON.stringify(b.strokes));
  });

  it('regola A: stelo, occhiello, giro; regola B: linea lunga, puntino, tre baffi', () => {
    const per = conta(valuta(FIORI, 'Cascata'));
    expect(per).toEqual({
      Stelo: 2,
      Occhiello: 2,
      Giro: 2,
      'Stelo a S': 1,
      'Occhiello doppio': 1,
      Coda: 1,
      Puntino: 1,
      Baffo: 3,
    });
    // The base is a construction line: it leaves no ink but it is there, with its openings.
    const r = valuta(FIORI, 'Cascata');
    expect(r.tratti.filter((t) => t.costruzione).map((t) => t.linea)).toEqual(['Base']);
    expect(r.strokes).toHaveLength(13);
  });

  it('i pezzi di un fiore si toccano ai nodi, sulla spina che la penna segue', () => {
    const r = valuta(FIORI, 'Cascata');
    const fiore = r.strokes.filter((s) => s.id.includes('fiori.0.1'));
    expect(fiore.map((s) => s.meta?.role)).toEqual(['Stelo', 'Occhiello', 'Giro']);
    for (let i = 1; i < fiore.length; i++) {
      const fine = fiore[i - 1].spine.at(-1)!.p3;
      const inizio = fiore[i].spine[0].p0;
      expect(Math.hypot(fine.x - inizio.x, fine.y - inizio.y)).toBeLessThan(1e-6);
    }
    expect(fiore.map((s) => s.penUpBefore)).toEqual([true, false, false]);
  });

  it('il fiore di sinistra è lo stesso oggetto, specchiato', () => {
    const r = valuta(FIORI, 'Cascata');
    const gira = (percorso: string) => {
      const p = disegnati(r).find((t) => t.percorso.includes(percorso) && t.linea === 'Occhiello')!.punti;
      let somma = 0;
      for (let i = 2; i < p.length; i++) {
        const a = Math.atan2(p[i - 1].y - p[i - 2].y, p[i - 1].x - p[i - 2].x);
        const b = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x);
        somma += Math.atan2(Math.sin(b - a), Math.cos(b - a));
      }
      return (somma * 180) / Math.PI;
    };
    expect(gira('fiori.0.0')).toBeLessThan(-400);
    expect(gira('fiori.0.1')).toBeGreaterThan(400);
  });

  it('la regola A da sola fa fiori diversi a ogni seme, senza numeri a mano', () => {
    const a = valuta(FIORI, 'Fila di fiori', 'a');
    const b = valuta(FIORI, 'Fila di fiori', 'b');
    expect(a.problemi).toEqual([]);
    expect(a.strokes).toHaveLength(21);
    expect(JSON.stringify(a.strokes)).not.toBe(JSON.stringify(b.strokes));
  });

  it('il fiore alto del prato (foto 23.15) è la stessa regola A', () => {
    const r = valuta(FIORI, 'Fiore del prato');
    expect(r.problemi).toEqual([]);
    expect(r.strokes.map((s) => s.meta?.role)).toEqual(['Stelo', 'Occhiello', 'Giro']);
  });
});

describe('grammatica · il puntino con la corona (foto 23.14 e 23.14_#2)', () => {
  it('anemone fitto: un puntino e al più 25 linee, staccate dal puntino', () => {
    for (const seme of ['a', 'b', 'c']) {
      const r = valuta(CORONE, 'Anemone', seme);
      const per = conta(r);
      expect(r.problemi).toEqual([]);
      expect(per.Puntino).toBe(1);
      const linee = (per.Viticcio ?? 0) + (per['Viticcio con ricciolo'] ?? 0);
      expect(linee).toBeGreaterThanOrEqual(18);
      expect(linee).toBeLessThanOrEqual(25);
      for (const s of r.strokes) {
        if (s.meta?.role === 'Puntino') continue;
        expect(Math.hypot(s.spine[0].p0.x, s.spine[0].p0.y)).toBeGreaterThan(2.5);
        expect(s.penUpBefore).toBe(true);
      }
    }
  });

  it("anemone rado: lo stesso oggetto con 12 aperture e un'altra scelta", () => {
    const r = valuta(CORONE, 'Anemone rado', 'a');
    const per = conta(r);
    expect(r.problemi).toEqual([]);
    expect((per.Ansa ?? 0) + (per.Viticcio ?? 0)).toBe(12);
    expect(per['Viticcio con ricciolo']).toBeUndefined();
  });

  it('soffione: 35 raggi e uno stelo che prende la sua apertura, senza rinumerare le altre', () => {
    const r = valuta(CORONE, 'Soffione', 'a');
    const per = conta(r);
    expect(r.problemi).toEqual([]);
    expect(per.Raggio).toBe(35);
    expect(per['Stelo lungo']).toBe(1);
    expect(r.giunti.find((g) => g.regola === 'stelo')?.apertura).toBe(28);
    expect(r.giunti.filter((g) => g.regola === 'raggi').map((g) => g.apertura)).not.toContain(28);
  });

  it('i viticci portano lo spessore lungo la linea nel tratto', () => {
    const r = valuta(CORONE, 'Anemone', 'a');
    const viticcio = r.strokes.find((s) => s.meta?.role === 'Viticcio')!;
    expect(viticcio.envelopes?.channels.width?.knots.map((k) => k.v)).toEqual([1.15, 1, 0.8]);
  });
});

describe('grammatica · il nastro (foto 23.14_#2)', () => {
  it('ricalcato: undici pezzi, una linea sola lunga come quella della foto', () => {
    const r = valuta(NASTRO, 'Nastro ricalcato', 'a');
    expect(r.problemi).toEqual([]);
    expect(r.strokes).toHaveLength(11);
    expect(strappo(r)).toBeLessThan(1e-6);
    const tutto = r.tratti.reduce((m, t) => m + lunghezza(t.punti), 0);
    expect(tutto).toBeGreaterThan(870);
    expect(tutto).toBeLessThan(905);
    // The pen never lifts; one node only is a corner (the tip of the triangle).
    expect(r.giunti.every((g) => !g.stacco)).toBe(true);
    expect(r.giunti.filter((g) => g.continuita === 'spigolo')).toHaveLength(1);
    expect(r.strokes.slice(1).every((s) => s.penUpBefore === false)).toBe(true);
  });

  it('ricalcato: non dipende dal seme (nessun numero a caso)', () => {
    const a = valuta(NASTRO, 'Nastro ricalcato', 'a').strokes.at(-1)!.spine.at(-1)!.p3;
    const b = valuta(NASTRO, 'Nastro ricalcato', 'zz').strokes.at(-1)!.spine.at(-1)!.p3;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
  });

  it('dalla regola: ingresso, nove giri e la coda, senza staccare la penna', () => {
    for (const seme of ['a', 'b', 'c', 'd']) {
      const r = valuta(NASTRO, 'Nastro', seme);
      expect(r.problemi).toEqual([]);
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
      expect(strappo(r)).toBeLessThan(1e-6);
      expect(r.giunti.every((g) => !g.stacco && g.continuita === 'liscio')).toBe(true);
      expect(lunghezza(r.tratti[1].punti)).toBeGreaterThan(lunghezza(r.tratti[9].punti));
    }
  });
});

describe('grammatica · dalla linea fitta alla spina del tratto', () => {
  it('ogni spina resta entro pochi centesimi di millimetro dalla linea calcolata', () => {
    const casi: Array<[typeof FIORI, string]> = [
      [FIORI, 'Cascata'],
      [FIORI, 'Fila di fiori'],
      [CORONE, 'Anemone'],
      [CORONE, 'Anemone rado'],
      [CORONE, 'Soffione'],
      [NASTRO, 'Nastro ricalcato'],
    ];
    for (const [lib, radice] of casi) {
      for (const t of disegnati(valuta(lib, radice, 'a'))) {
        expect(scartoDallaSpina(t.punti, t.stroke!.spine)).toBeLessThan(0.06);
      }
    }
  });
});
