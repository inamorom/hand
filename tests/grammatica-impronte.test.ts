/**
 * Impronte dei disegni di Gio sul motore della grammatica
 * (`src/composition/disegni/` valutati da `src/core/grammatica`).
 *
 * Un numero di un disegno che cambia, anche di poco, cambia l'impronta: o è
 * un errore, o è voluto e allora si rigenera con `npm run test:update` e si
 * spiega nella PR. Le impronte coprono i tratti consegnati al Tratto
 * (`Stroke`), le aperture e i giunti, su tre semi.
 */
import { describe, expect, it } from 'vitest';
import { valuta } from '../src/core/grammatica';
import { CORONE, DISEGNI, FIORI, NASTRO } from '../src/composition/disegni';
import { fingerprint } from './helpers/fingerprint';

const SEMI = ['a', 'b', 'c'];

describe('Impronte dei disegni sul motore della grammatica', () => {
  for (const disegno of DISEGNI) {
    for (const seme of SEMI) {
      it(`${disegno.nome} · seme ${seme}: il disegno non è cambiato`, () => {
        const r = valuta(disegno.libreria, disegno.radice, seme);
        expect({
          tratti: r.strokes.length,
          strokes: fingerprint(r.strokes),
          aperture: fingerprint(r.aperture.map((a) => [a.etichetta, a.numero, a.pos, a.dir, a.usate])),
          giunti: fingerprint(r.giunti.map((g) => [g.regola, g.apertura, g.pos, g.dir, g.continuita, g.stacco, g.distanza])),
          problemi: r.problemi,
        }).toMatchSnapshot();
      });
    }
  }

  // A number of a piece can be covered by a retouch wherever a drawing uses it
  // (the length of Stelo, of Viticcio): the drawings above would not feel it.
  // So every thing of every library is also evaluated on its own.
  for (const [nome, libreria] of [['fiori', FIORI], ['corone', CORONE], ['nastro', NASTRO]] as const) {
    it(`ogni pezzo della libreria «${nome}», da solo: nessun numero è cambiato`, () => {
      const impronte: Record<string, string> = {};
      for (const id of Object.keys(libreria)) {
        const r = valuta(libreria, id, 'a');
        impronte[id] = fingerprint([r.strokes, r.tratti.filter((t) => t.costruzione).map((t) => t.punti), r.aperture.map((a) => [a.etichetta, a.pos, a.dir])]);
      }
      expect(impronte).toMatchSnapshot();
    });
  }

  it('l\'impronta dei pezzi sente la lunghezza di una linea che i disegni ritoccano sempre', () => {
    const lib = structuredClone(FIORI);
    const stelo = lib.Stelo;
    if (stelo.tipo !== 'linea') throw new Error('Stelo deve essere una linea');
    const prima = fingerprint(valuta(lib, 'Stelo', 'a').strokes);
    const allunga = stelo.passaggi?.find((p) => p.tipo === 'allunga');
    if (!allunga?.valori) throw new Error('Stelo deve avere il passaggio Allunga');
    allunga.valori.di = Number(allunga.valori.di) + 0.01;
    expect(fingerprint(valuta(lib, 'Stelo', 'a').strokes)).not.toBe(prima);
  });

  it('l\'impronta sente un numero che cambia di un centesimo', () => {
    const lib = structuredClone(DISEGNI[0].libreria);
    const prima = fingerprint(valuta(lib, 'Anemone', 'a').strokes);
    const anemone = lib.Anemone;
    if (anemone.tipo !== 'oggetto') throw new Error('Anemone deve essere un oggetto');
    // The empty space around the dot: 3.6 mm in the drawing, here 3.61.
    anemone.regole[0].come = { ...anemone.regole[0].come, distanza: { fisso: 3.61, caso: 0.7 } };
    expect(fingerprint(valuta(lib, 'Anemone', 'a').strokes)).not.toBe(prima);
  });
});
