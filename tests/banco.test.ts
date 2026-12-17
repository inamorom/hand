import { describe, expect, it } from 'vitest';
import { libreriaDi, nuovaLinea, nuovaPresa, valutaBanco, type Stato } from '../src/banco/modello';

const disegnate = (s: Stato) => valutaBanco(s, {}).tratti.filter((t) => !t.costruzione);

describe('banco dei pezzi', () => {
  it('un fiore: puntino, corona di 12, un\'onda a ogni apertura', () => {
    const p = nuovaPresa('corona');
    p.cosa = nuovaLinea('onda');
    const r = valutaBanco({ base: nuovaLinea('puntino'), prese: [p], seme: 1 }, {});
    expect(r.problemi).toEqual([]);
    expect(disegnate({ base: nuovaLinea('puntino'), prese: [p], seme: 1 }).length).toBe(13);
  });

  it('solo le aperture pari: la metà delle copie', () => {
    const p = nuovaPresa('corona');
    p.cosa = nuovaLinea('dritta');
    p.quali = 'pari';
    expect(disegnate({ base: nuovaLinea('puntino'), prese: [p], seme: 1 }).length).toBe(1 + 6);
  });

  it('un nastro: catena sul capo, a turno tra due pezzi, con il pezzo vuoto che salta', () => {
    const p = nuovaPresa('capo');
    p.cosa = nuovaLinea('occhiello');
    p.altre = [nuovaLinea('gomito')];
    p.volte = 6;
    const s: Stato = { base: nuovaLinea('dritta'), prese: [p], seme: 1 };
    expect(disegnate(s).length).toBe(1 + 6);
    p.altre = [{ k: 'niente' }];
    expect(disegnate(s).length).toBeLessThan(1 + 6);
  });

  it('annidamento: una linea montata ha prese sue, e le copie restano 1:1', () => {
    const fiore = nuovaPresa('capo');
    fiore.cosa = nuovaLinea('occhiello');
    const stelo = nuovaLinea('arco');
    stelo.prese = [fiore];
    const fila = nuovaPresa('fila');
    fila.cosa = stelo;
    const s: Stato = { base: nuovaLinea('dritta'), prese: [fila], seme: 1 };
    const t = disegnate(s);
    expect(t.length).toBe(1 + 7 * 2);
    const lib = libreriaDi(s, 'r', 'x/', {});
    expect(lib.r.tipo).toBe('oggetto');
    for (const g of valutaBanco(s, {}).giunti) expect(Number.isFinite(g.distanza)).toBe(true);
  });

  it('il banco messo nel cassetto si riusa dentro un altro banco', () => {
    const p = nuovaPresa('corona');
    p.cosa = nuovaLinea('arco');
    const salvati = libreriaDi({ base: nuovaLinea('puntino'), prese: [p], seme: 1 }, 'mio 1', 'mio 1/', {});
    const q = nuovaPresa('capo');
    q.cosa = { k: 'oggetto', nome: 'mio 1' };
    q.volte = 3;
    const r = valutaBanco({ base: nuovaLinea('dritta'), prese: [q], seme: 1 }, salvati);
    expect(r.problemi).toEqual([]);
    expect(r.tratti.filter((t) => !t.costruzione).length).toBeGreaterThan(13);
  });
});
