/**
 * Prototipo della grammatica unica: cinque fiori inventati (chiesti da Gio il
 * 16/12). Non vengono da una foto: provano che con i pezzi dei suoi disegni se
 * ne fanno altri senza aggiungere niente alla grammatica.
 */
import { describe, expect, it } from 'vitest';
import { INVENTATI } from '../src/prove/grammatica/disegni/inventati';
import { valuta } from '../src/prove/grammatica/valuta';

const SEMI = ['a', 'b', 'c', 'd'];
const conta = (r: ReturnType<typeof valuta>, linea: string) => r.tratti.filter((t) => t.linea === linea).length;

describe('grammatica: cinque fiori inventati', () => {
  it('si valutano tutti senza avvisi, su più semi', () => {
    for (const nome of ['Chiocciola', 'Margherita', 'Mughetto', 'Ombrella', 'Rosa']) {
      for (const seme of SEMI) {
        const r = valuta(INVENTATI, nome, seme);
        expect(r.avvisi, `${nome} ${seme}`).toEqual([]);
        expect(r.tratti.length).toBeGreaterThan(1);
      }
    }
  });

  it('chiocciola: stelo e spirale legati, il puntino staccato', () => {
    const r = valuta(INVENTATI, 'Chiocciola', 'a');
    expect(r.tratti.map((t) => t.linea)).toEqual(['Stelo a S', 'Spirale', 'Puntino']);
    expect(r.giunti.map((g) => g.stacco)).toEqual([false, true]);
  });

  it('margherita: uno stelo e dieci petali attorno allo stesso puntino', () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Margherita', seme);
      expect(conta(r, 'Stelo a S')).toBe(1);
      expect(conta(r, 'Petalo')).toBe(10);
    }
  });

  it('mughetto: cinque gocce lungo lo stelo, sempre più piccole verso la punta', () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Mughetto', seme);
      const gocce = r.tratti.filter((t) => t.linea === 'Giro');
      expect(gocce.length).toBe(5);
      const larga = (t: (typeof gocce)[number]) => Math.max(...t.punti.map((p) => p.x)) - Math.min(...t.punti.map((p) => p.x));
      expect(larga(gocce[0])).toBeGreaterThan(larga(gocce[4]));
    }
  });

  it("ombrella: un oggetto dentro l'altro, sette raggi e sette stelline", () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Ombrella', seme);
      // Il puntino in cima allo stelo più uno per stellina.
      expect(conta(r, 'Puntino')).toBe(8);
      expect(conta(r, 'Raggio')).toBeGreaterThan(7 + 7 * 4);
    }
  });

  it('rosa: una linea sola, lo stelo e cinque giri sempre più grandi', () => {
    for (const seme of SEMI) {
      const r = valuta(INVENTATI, 'Rosa', seme);
      expect(r.tratti.map((t) => t.linea)).toEqual(['Stelo a S', 'Giro', 'Giro', 'Giro', 'Giro', 'Giro']);
      expect(r.giunti.every((g) => !g.stacco && g.continuita === 'liscio')).toBe(true);
    }
  });
});
