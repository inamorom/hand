/**
 * Banco (src/versioni/banco): the data it saves and the one-gesture edits it
 * makes. They check the grammar side only; the look is checked with
 * screenshots (CLAUDE.md rule 5).
 */
import { describe, expect, it } from 'vitest';
import { valuta } from '../src/core/grammatica';
import { DISEGNI } from '../src/composition/disegni';
import { INVENTATI } from '../src/versioni/banco/inventati';
import { attaccaASeStesso, nonSiToccano, scenaNuova } from '../src/versioni/banco/azioni';
import { primaLinea, raggiunte } from '../src/versioni/banco/stato';

describe('Banco: fiori salvati', () => {
  it('ci sono il fiore rifatto (regola A) e quello inventato', () => {
    expect(INVENTATI.map((x) => x.id)).toEqual(['banco-fiore-a-occhielli-rifatto', 'banco-germogli-in-croce']);
  });

  for (const f of INVENTATI) {
    it(`«${f.nome}» si disegna senza problemi`, () => {
      const r = valuta(f.libreria, f.radice, { seme: 'a' });
      expect(r.problemi).toEqual([]);
      expect(r.strokes.length).toBeGreaterThan(0);
      // Tutto quello che è salvato serve al disegno.
      expect(raggiunte(f.libreria, f.radice).sort()).toEqual(Object.keys(f.libreria).sort());
    });
  }

  it('la regola A rifatta è stelo → occhiello → giro, con il giro attaccato all\'occhiello', () => {
    const f = INVENTATI[0];
    const r = valuta(f.libreria, f.radice, { seme: 'a' });
    expect(r.strokes.length).toBe(3);
    const def = f.libreria[f.radice];
    expect(def.tipo).toBe('oggetto');
    if (def.tipo !== 'oggetto') return;
    expect(def.regole.map((x) => [x.nome, x.dove.parte ?? null, x.come?.continuita])).toEqual([
      ['occhiello', null, 'liscio'],
      ['giro', 'occhiello', 'spigolo'],
    ]);
  });
});

describe('Banco: gesti', () => {
  const anemone = DISEGNI.find((d) => d.id === 'anemone');
  if (!anemone) throw new Error('anemone mancante');

  it('la linea sul banco all\'inizio si vede (non il puntino)', () => {
    const id = primaLinea(anemone.libreria, anemone.radice);
    expect(id).not.toBeNull();
    const r = valuta(anemone.libreria, id as string, { seme: 'a' });
    const p = r.tratti[0].punti;
    let l = 0;
    for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    expect(l).toBeGreaterThan(8);
  });

  it('attacca a se stesso: 1:1, a caso, senza scrivere dentro l\'originale', () => {
    const lib = INVENTATI[1].libreria;
    const { lib: l2, id } = attaccaASeStesso(lib, {
      cosa: 'Petalo con aperture', etichetta: 'aperture', quali: 'dispari', scelta: [['Petalo con aperture', 1], [null, 1]], volte: 3, nome: 'prova',
    });
    expect(l2['Petalo con aperture']).toBe(lib['Petalo con aperture']);
    const def = l2[id];
    expect(def.tipo === 'oggetto' && def.grandezza).toBeFalsy();
    const r = valuta(l2, id, { seme: 'a' });
    expect(r.problemi).toEqual([]);
    expect(r.strokes.length).toBeGreaterThan(1);
  });

  it('non si toccano: acceso mette il passaggio, spento lo toglie', () => {
    const n = scenaNuova(anemone.libreria, anemone.radice);
    const acceso = nonSiToccano(n.lib, n.id, true, 2);
    const s = acceso[n.id];
    expect(s.tipo === 'oggetto' && s.passaggi?.some((p) => p.tipo === 'non-si-toccano')).toBe(true);
    const spento = nonSiToccano(acceso, n.id, false);
    const s2 = spento[n.id];
    expect(s2.tipo === 'oggetto' && (s2.passaggi ?? []).some((p) => p.tipo === 'non-si-toccano')).toBe(false);
  });
});
