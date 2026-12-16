/**
 * Prototipo della grammatica unica: cinque fiori inventati (chiesti da Gio il
 * 16/12, rifatti più astratti dopo il suo primo parere). Non vengono da una
 * foto: provano che con i pezzi dei suoi disegni se ne fanno altri.
 */
import { describe, expect, it } from 'vitest';
import { INVENTATI } from '../src/prove/grammatica/disegni/inventati';
import { valuta } from '../src/prove/grammatica/valuta';

const SEMI = ['a', 'b', 'c', 'd'];
const conta = (r: ReturnType<typeof valuta>, linea: string) => r.tratti.filter((t) => t.linea === linea).length;

describe('grammatica: cinque fiori inventati', () => {
  it('si valutano tutti senza avvisi, su più semi', () => {
    for (const nome of ['Nodo', 'Saetta', 'Scoppio', 'Morse', 'Due ricci']) {
      for (const seme of SEMI) {
        const r = valuta(INVENTATI, nome, seme);
        expect(r.avvisi, `${nome} ${seme}`).toEqual([]);
        expect(r.tratti.length).toBeGreaterThan(1);
      }
    }
  });

  it('nodo: una linea sola, lo stelo e poi le pieghe del nastro in ordine casuale', () => {
    const ordini = new Set<string>();
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Nodo', seme);
      expect(r.tratti[0].linea).toBe('Stelo a S');
      expect(r.tratti.at(-1)!.linea).toBe('Coda (ricalco)');
      expect(r.giunti.every((g) => !g.stacco)).toBe(true);
      ordini.add(r.tratti.map((t) => t.linea).join('|'));
    }
    expect(ordini.size).toBeGreaterThanOrEqual(3);
  });

  it('saetta: solo giunti a spigolo lungo lo stelo, poi stacco, puntino e tre raggi', () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Saetta', seme);
      const scatti = r.giunti.filter((g) => g.regola === 'scatti');
      expect(scatti.length).toBeGreaterThanOrEqual(4);
      expect(scatti.every((g) => g.continuita === 'spigolo' && !g.stacco)).toBe(true);
      expect(conta(r, 'Puntino')).toBe(1);
      expect(conta(r, 'Raggio')).toBe(3);
      // Sale: la cima sta sopra la base.
      const ys = r.tratti.flatMap((t) => t.punti.map((p) => p.y));
      expect(Math.max(...ys)).toBeGreaterThan(60);
    }
  });

  it("scoppio: un oggetto dentro l'altro, più puntini che bracci non ce ne sono", () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Scoppio', seme);
      const puntini = conta(r, 'Puntino');
      expect(puntini).toBeGreaterThanOrEqual(3);
      // Ogni scintilla ha i suoi viticci: ce ne sono più dei sette bracci.
      expect(conta(r, 'Viticcio')).toBeGreaterThan(7 + (puntini - 1));
    }
  });

  it('morse: file di trattini tutti staccati, nessuno stelo', () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Morse', seme);
      expect(conta(r, 'Trattino')).toBeGreaterThan(12);
      expect(r.giunti.every((g) => g.stacco)).toBe(true);
      expect(conta(r, 'Stelo a S')).toBe(0);
    }
  });

  it('due ricci: due spirali dallo stesso nodo, una per parte, grandi diverse', () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Due ricci', seme);
      expect(r.tratti.map((t) => t.linea)).toEqual(['Stelo a due', 'Spirale', 'Spirale']);
      const [a, b] = r.giunti;
      expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeLessThan(1e-9);
      const lungo = (i: number) => r.tratti[i].punti.length;
      expect(lungo(1)).toBeGreaterThan(lungo(2));
    }
  });
});
