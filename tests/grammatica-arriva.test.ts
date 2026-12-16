/**
 * Prototipo della grammatica unica: "Arriva a". Una linea attaccata finisce su
 * un'altra apertura. Esatta (due numeri ritoccati) per archi e linee semplici;
 * "entro N mm" per i giri interi, che non si possono tirare fino a un punto.
 */
import { describe, expect, it } from 'vitest';
import { lineaPiegata } from '../src/prove/grammatica/disegni/pezzi';
import { lunghezze } from '../src/prove/grammatica/forma';
import type { Continuita, Libreria } from '../src/prove/grammatica/tipi';
import { valuta } from '../src/prove/grammatica/valuta';

const libreria = (continuita: Continuita): Libreria => ({
  // Una guida senza inchiostro, con cinque tappe a distanze irregolari.
  Guida: {
    ...lineaPiegata('Guida', 8, 20),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 5, da: 0, a: 100, irregolarita: 35 }],
  },
  Arco: lineaPiegata('Arco', 2, -140),
  Ponte: {
    tipo: 'oggetto',
    nome: 'Ponte',
    parti: [{ id: 'guida', oggetto: 'Guida' }],
    regole: [
      {
        nome: 'archi',
        // A ogni tappa un arco che arriva alla tappa dopo; dall'ultima non parte niente.
        dove: { parte: 'guida', etichetta: 'tappa' },
        cosa: 'Arco',
        arrivaA: { parte: 'guida', etichetta: 'tappa' },
        come: { continuita, angolo: 65 },
      },
    ],
  },
});

describe('grammatica: arriva a', () => {
  for (const continuita of ['liscio', 'spigolo'] as const) {
    it(`esatto, giunto ${continuita}: quattro archi, ognuno finisce sulla tappa dopo`, () => {
      for (const seme of ['a', 'b', 'c', 'd']) {
        const r = valuta(libreria(continuita), 'Ponte', seme);
        expect(r.avvisi).toEqual([]);
        const tappe = r.aperture.filter((a) => a.etichetta === 'tappa');
        const archi = r.tratti.filter((t) => t.linea === 'Arco');
        expect(tappe.length).toBe(5);
        expect(archi.length).toBe(4);
        archi.forEach((arco, i) => {
          const da = arco.punti[0];
          const a = arco.punti.at(-1)!;
          expect(Math.hypot(da.x - tappe[i].pos.x, da.y - tappe[i].pos.y)).toBeLessThan(0.01);
          expect(Math.hypot(a.x - tappe[i + 1].pos.x, a.y - tappe[i + 1].pos.y)).toBeLessThan(0.05);
        });
        // Le tappe sono irregolari, quindi gli archi non sono tutti lunghi uguali.
        const lunghi = archi.map((t) => lunghezze(t.punti).at(-1) ?? 0);
        expect(Math.max(...lunghi)).toBeGreaterThan(Math.min(...lunghi) + 1);
      }
    });
  }

  it('entro N mm: non ritocca niente, sceglie tra i tentativi quello che finisce più vicino', () => {
    // A spigolo: un giunto liscio non ha angolo, e senza i 65° di partenza l'arco non sale.
    const lib = libreria('spigolo');
    const ponte = lib.Ponte;
    if (ponte.tipo !== 'oggetto') throw new Error('Ponte è un oggetto');
    const regola = ponte.regole[0];
    const conEntro: Libreria = {
      ...lib,
      Ponte: {
        ...ponte,
        regole: [
          {
            ...regola,
            arrivaA: { parte: 'guida', etichetta: 'tappa', entroMm: 4 },
            ritocchi: { 'passaggi/allunga/di': { fisso: 2, caso: 1.5 }, 'passaggi/piega/gradi': { fisso: -140, caso: 60 } },
          },
        ],
      },
    };
    for (const seme of ['a', 'b', 'c', 'd']) {
      const r = valuta(conEntro, 'Ponte', seme);
      const tappe = r.aperture.filter((a) => a.etichetta === 'tappa');
      const archi = r.tratti.filter((t) => t.linea === 'Arco');
      expect(archi.length).toBe(4);
      archi.forEach((arco, i) => {
        const a = arco.punti.at(-1)!;
        expect(Math.hypot(a.x - tappe[i + 1].pos.x, a.y - tappe[i + 1].pos.y)).toBeLessThan(7);
      });
    }
  });
});
