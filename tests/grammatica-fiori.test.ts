/**
 * Prototipo della grammatica unica (src/prove/grammatica): i fiori di Gio
 * scritti con le cinque cose. Controlla che il disegno sia stabile e che le
 * due regole diano i pezzi attesi. Non sostituisce il confronto a occhio con
 * la foto (CLAUDE.md, regola 5).
 */
import { describe, expect, it } from 'vitest';
import { FIORI } from '../src/prove/grammatica/disegni/fiori';
import { valuta } from '../src/prove/grammatica/valuta';

const pezzi = (radice: string, seme = 'a') => valuta(FIORI, radice, seme);

describe('grammatica: i fiori della cascata', () => {
  it('stesso seme, stesso disegno', () => {
    const a = pezzi('Cascata');
    const b = pezzi('Cascata');
    expect(a.avvisi).toEqual([]);
    expect(JSON.stringify(a.tratti)).toBe(JSON.stringify(b.tratti));
  });

  it('regola A: stelo, occhiello, giro; regola B: linea lunga, puntino, tre baffi', () => {
    const r = pezzi('Cascata');
    const conta = (nome: string) => r.tratti.filter((t) => t.linea === nome).length;
    expect(conta('Stelo')).toBe(2);
    expect(conta('Occhiello')).toBe(2);
    expect(conta('Giro')).toBe(2);
    expect(conta('Stelo a S')).toBe(1);
    expect(conta('Occhiello doppio')).toBe(1);
    expect(conta('Coda')).toBe(1);
    expect(conta('Puntino')).toBe(1);
    expect(conta('Baffo')).toBe(3);
    // La base è una linea di costruzione: non lascia segno.
    expect(conta('Base')).toBe(0);
  });

  it('i pezzi di un fiore si toccano ai nodi', () => {
    const r = pezzi('Cascata');
    const fiore = r.tratti.filter((t) => t.percorso.includes('fiori.0.1'));
    expect(fiore.map((t) => t.linea)).toEqual(['Stelo', 'Occhiello', 'Giro']);
    for (let i = 1; i < fiore.length; i++) {
      const fine = fiore[i - 1].punti[fiore[i - 1].punti.length - 1];
      const inizio = fiore[i].punti[0];
      expect(Math.hypot(fine.x - inizio.x, fine.y - inizio.y)).toBeLessThan(1e-6);
    }
  });

  it('il fiore di sinistra è lo stesso oggetto, specchiato', () => {
    const r = pezzi('Cascata');
    const gira = (percorso: string) => {
      const p = r.tratti.find((t) => t.percorso.includes(percorso) && t.linea === 'Occhiello')!.punti;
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
    const a = pezzi('Fila di fiori', 'a');
    const b = pezzi('Fila di fiori', 'b');
    expect(a.avvisi).toEqual([]);
    expect(a.tratti).toHaveLength(21);
    expect(JSON.stringify(a.tratti)).not.toBe(JSON.stringify(b.tratti));
  });
});
