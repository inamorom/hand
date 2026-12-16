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

  it('dalla regola: le pieghe di Gio in ordine casuale, una linea sola che avanza', () => {
    const ordini = new Set<string>();
    for (const seme of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const r = valuta(NASTRO, 'Nastro', seme);
      expect(r.avvisi).toEqual([]);
      // Ingresso, nove pieghe, coda; la strada non lascia inchiostro.
      expect(r.tratti.length).toBe(11);
      expect(r.tratti.some((t) => t.linea === 'Strada')).toBe(false);
      expect(strappo(r.tratti)).toBeLessThan(0.01);
      expect(r.giunti.every((g) => !g.stacco)).toBe(true);
      ordini.add(r.tratti.map((t) => t.linea).join('|'));
      // Avanza da sinistra a destra e resta in una fascia, come il nastro della foto (175 × 83 mm con la coda).
      const xs = r.tratti.flatMap((t) => t.punti.map((p) => p.x));
      const ys = r.tratti.flatMap((t) => t.punti.map((p) => p.y));
      const larga = Math.max(...xs) - Math.min(...xs);
      const alta = Math.max(...ys) - Math.min(...ys);
      expect(larga).toBeGreaterThan(140);
      expect(alta).toBeLessThan(larga * 0.7);
      const fine = r.tratti.at(-2)!.punti.at(-1)!;
      expect(fine.x).toBeGreaterThan(120);
    }
    // L'ordine delle pieghe cambia da un nastro all'altro.
    expect(ordini.size).toBeGreaterThanOrEqual(5);
  });

  it('dalla regola: le linee tengono le distanze (meno linea appiccicata che senza la regola)', () => {
    // Millimetri di linea a meno di 4 mm da un altro pezzo della linea, lontano almeno 12 mm lungo il nastro.
    const appiccicata = (lib: typeof NASTRO, seme: string): number => {
      const r = valuta(lib, 'Nastro', seme);
      const q: Array<{ x: number; y: number }> = [];
      for (const t of r.tratti) {
        for (const p of t.punti) {
          const u = q.at(-1);
          if (!u || Math.hypot(p.x - u.x, p.y - u.y) >= 1) q.push(p);
        }
      }
      let mm = 0;
      for (let i = 0; i < q.length; i++) {
        for (let j = 0; j < q.length; j++) {
          if (Math.abs(i - j) > 12 && Math.hypot(q[i].x - q[j].x, q[i].y - q[j].y) < 4) {
            mm++;
            break;
          }
        }
      }
      return mm;
    };
    const nastro = NASTRO.Nastro;
    if (nastro.tipo !== 'oggetto') throw new Error('Nastro è un oggetto');
    // Lo stesso nastro senza tenere le distanze (resta solo la strada).
    const SENZA = { ...NASTRO, Nastro: { ...nastro, nonSiToccano: undefined } };
    let con = 0;
    let senza = 0;
    for (const seme of ['a', 'b', 'c', 'd', 'e', 'f']) {
      con += appiccicata(NASTRO, seme);
      senza += appiccicata(SENZA, seme);
    }
    expect(con).toBeLessThan(senza * 0.8);
  });
});
