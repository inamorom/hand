/**
 * Prototipo della grammatica unica: il prato intero (foto 23.15). Festone di
 * archi con le cuspidi, un fiore per cuspide, teste che non si toccano.
 */
import { describe, expect, it } from 'vitest';
import { PRATO } from '../src/prove/grammatica/disegni/prato';
import { valuta } from '../src/prove/grammatica/valuta';

const SEMI = ['a', 'b', 'c', 'd', 'e', 'f'];
const conta = (r: ReturnType<typeof valuta>, nome: string) => r.tratti.filter((t) => t.linea === nome).length;

describe('grammatica: il prato intero', () => {
  it('festone: sette archi doppi in catena, sette cuspidi alla stessa altezza', () => {
    const r = valuta(PRATO, 'Festone', 'a');
    expect(r.avvisi).toEqual([]);
    expect(conta(r, 'Arco')).toBe(7);
    expect(conta(r, 'Arco fondo')).toBe(7);
    const cuspidi = r.aperture.filter((a) => a.etichetta === 'cuspide');
    expect(cuspidi.length).toBe(7);
    // Gli archi vanno da sinistra a destra e sono sempre appesi: le cuspidi restano in riga.
    for (let i = 1; i < cuspidi.length; i++) expect(cuspidi[i].pos.x).toBeGreaterThan(cuspidi[i - 1].pos.x);
    for (const c of cuspidi) expect(Math.abs(c.pos.y)).toBeLessThan(6);
    // L'arco di sotto parte e arriva dove parte e arriva quello di sopra.
    const sopra = r.tratti.filter((t) => t.linea === 'Arco');
    const sotto = r.tratti.filter((t) => t.linea === 'Arco fondo');
    sopra.forEach((t, i) => {
      const a = t.punti.at(-1)!;
      const b = sotto[i].punti.at(-1)!;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.01);
    });
  });

  it('prato: steli staccati dalle cuspidi, teste da due a quattro lobi, nessuna testa sopra l’altra', () => {
    for (const seme of SEMI) {
      const r = valuta(PRATO, 'Prato', seme);
      // L'unico avviso ammesso è quello delle teste (vedi la prova qui sotto).
      for (const avviso of r.avvisi) expect(avviso).toMatch(/«testa» tocca ancora/);
      const steli = r.tratti.filter((t) => t.linea === 'Stelo di prato');
      expect(steli.length).toBeGreaterThanOrEqual(5);
      expect(steli.length).toBeLessThanOrEqual(8);
      expect(conta(r, 'Occhiello di prato')).toBe(steli.length);
      const giri = conta(r, 'Giro di prato');
      expect(giri).toBeGreaterThanOrEqual(steli.length);
      expect(giri).toBeLessThanOrEqual(steli.length * 3);
      // Lo stelo non tocca la cuspide (piccolo stacco) e sale.
      for (const s of steli) {
        expect(s.legatoInizio).toBe(false);
        expect(s.punti.at(-1)!.y).toBeGreaterThan(s.punti[0].y + 10);
      }
    }
  });

  it('prato: le teste trovano posto quasi sempre; quando no, lo dice un avviso', () => {
    // LIMITE SEGNATO: a sinistra le cuspidi sono fitte e le teste sono larghe quanto tre archi.
    // Ogni copia cerca posto da sola, con le altre già ferme, e a volte non lo trova:
    // su 48 semi provati il 16/12 circa un prato su quattro tiene una testa che ne tocca
    // un'altra per 2–6 mm. Più tentativi aiutano poco (da 120 a 400: da 14 a 7 su 48).
    let puliti = 0;
    const semi = Array.from({ length: 24 }, (_, i) => `s${i}`);
    for (const seme of semi) {
      const { avvisi } = valuta(PRATO, 'Prato', seme);
      if (avvisi.length === 0) puliti++;
      for (const avviso of avvisi) {
        const mm = /«testa» tocca ancora le altre \((\d+(?:\.\d+)?) mm\)/.exec(avviso);
        expect(mm, avviso).not.toBeNull();
        expect(Number(mm![1])).toBeLessThan(10);
      }
    }
    expect(puliti).toBeGreaterThanOrEqual(semi.length / 2);
  });

  it('prato: i fiori girano da tutte e due le parti', () => {
    // Specchiato è a caso, metà e metà; poi "non si toccano" tiene più spesso i fiori
    // che pendono verso destra, dove gli archi sono larghi e c'è posto. Restano tutti e due i versi.
    let sinistra = 0;
    let destra = 0;
    for (const seme of SEMI) {
      for (const t of valuta(PRATO, 'Prato', seme).tratti) {
        if (t.linea !== 'Occhiello di prato') continue;
        const p = t.punti;
        let girato = 0;
        for (let i = 2; i < p.length; i++) {
          const prima = Math.atan2(p[i - 1].y - p[i - 2].y, p[i - 1].x - p[i - 2].x);
          let d = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x) - prima;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          girato += d;
        }
        if (girato > 0) sinistra++;
        else destra++;
      }
    }
    expect(sinistra).toBeGreaterThanOrEqual(5);
    expect(destra).toBeGreaterThanOrEqual(5);
  });
});
