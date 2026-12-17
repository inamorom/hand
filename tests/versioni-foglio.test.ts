/**
 * Versione "Foglio": i pezzi senza DOM (fonti dei valori, attacca qui, i fiori
 * salvati). Le prove dell'interfaccia vera sono gli screenshot Playwright
 * (CLAUDE.md regola 5); qui si controlla che i dati restino giusti.
 */
import { describe, expect, it } from 'vitest';
import '../src/core/spineRules';
import '../src/core/spineChains';
import { grammatica as G } from '../src/core';
import { DISEGNI, PEZZI } from '../src/composition/disegni';
import { attaccaQui, foglioNuovo } from '../src/versioni/foglio/attacca';
import { fonte } from '../src/versioni/foglio/fonti';
import { INVENTATI } from '../src/versioni/foglio/inventati';

const valuta = (lib: G.Libreria, radice: string) => G.valuta(lib, radice, { seme: 'a', spiega: true });

describe('Foglio · i fiori salvati si aprono e si disegnano', () => {
  it('ci sono il fiore rifatto (regola A) e uno inventato', () => {
    expect(INVENTATI.map((d) => d.id)).toEqual(['fiore-rifatto', 'girandola']);
  });
  for (const d of INVENTATI) {
    it(`${d.nome}: si valuta senza problemi`, () => {
      const r = valuta(d.libreria, d.radice);
      expect(r.problemi).toEqual([]);
      expect(r.strokes.length).toBeGreaterThan(2);
    });
  }
  it('il fiore rifatto è stelo → occhiello (liscio) → giro (spigolo, −145° ± 50°)', () => {
    const d = INVENTATI[0];
    const ogg = d.libreria[d.radice] as G.Oggetto;
    expect(ogg.regole.map((r) => [r.nome, r.dove.parte, r.dove.etichetta])).toEqual([
      ['occhiello', 'linea', 'fine'],
      ['giro', 'occhiello', 'fine'],
    ]);
    expect(ogg.regole[0].come?.continuita).toBe('liscio');
    expect(ogg.regole[1].come).toEqual({ continuita: 'spigolo', angolo: { fisso: -145, caso: 50 } });
    const r = valuta(d.libreria, d.radice);
    expect(r.tratti.filter((t) => !t.costruzione).map((t) => t.linea)).toEqual(['Stelo mio', 'Occhiello', 'Giro']);
  });
  it('la girandola attacca se stessa (B = A + A) e alle pari sceglie a caso', () => {
    const d = INVENTATI[1];
    const B = d.libreria[d.radice] as G.Oggetto;
    expect(B.parti[0].oggetto).toBe(B.regole[0].cosa);
    expect(B.parti[0].ritocchi?.['oggetto/grandezza']).toBeUndefined();
    const A = d.libreria[B.parti[0].oggetto] as G.Oggetto;
    const pari = A.regole.find((r) => r.dove.quali === 'pari');
    expect(pari?.cosa).toEqual({ caso: [['Ansa', 1], ['Viticcio', 1]] });
  });
});

describe('Foglio · attacca qui', () => {
  it('un foglio nuovo è una linea dentro un oggetto', () => {
    const n = foglioNuovo({ ...PEZZI });
    const r = valuta(n.lib, n.radice);
    expect(r.tratti.filter((t) => !t.costruzione)).toHaveLength(1);
  });
  it('attaccare una cosa a una «fine» aggiunge una regola liscia nell\'oggetto che la contiene', () => {
    const n = foglioNuovo({ ...PEZZI });
    const r = valuta(n.lib, n.radice);
    const f = attaccaQui(n.lib, r, n.radice, r.tratti[0].percorso, 'fine', '__nuova__');
    expect(f).not.toBeNull();
    const ogg = f!.lib[n.radice] as G.Oggetto;
    expect(ogg.regole).toHaveLength(1);
    expect(ogg.regole[0].come).toEqual({ continuita: 'liscio' });
    expect(valuta(f!.lib, f!.radice).tratti.filter((t) => !t.costruzione)).toHaveLength(2);
  });
  it('attaccare un oggetto a se stesso fa B = A + A, a 1:1, e B diventa il disegno', () => {
    const n = foglioNuovo({ ...PEZZI });
    const r = valuta(n.lib, n.radice);
    const f = attaccaQui(n.lib, r, n.radice, r.tratti[0].percorso, 'fine', n.radice)!;
    expect(f.radice).not.toBe(n.radice);
    const B = f.lib[f.radice] as G.Oggetto;
    expect(B.parti).toEqual([{ id: 'base', oggetto: n.radice }]);
    expect(B.regole[0].cosa).toBe(n.radice);
    const r2 = valuta(f.lib, f.radice);
    expect(r2.problemi).toEqual([]);
    expect(r2.tratti.filter((t) => !t.costruzione)).toHaveLength(2);
  });
});

describe('Foglio · da dove viene un valore (le maniglie scrivono lì)', () => {
  it('l\'occhiello del primo fiore della cascata scrive nei suoi ritocchi singoli', () => {
    const d = DISEGNI.find((x) => x.id === 'cascata')!;
    const r = valuta(d.libreria, d.radice);
    const percorso = r.tratti.find((t) => t.linea === 'Occhiello')!.percorso;
    const f = fonte(d.libreria, r, percorso, 'passaggi/allunga/di');
    expect(f).not.toBeNull();
    expect(typeof f!.ora).toBe('number');
    const lib2 = f!.scrivi(d.libreria, 4.2);
    const r2 = valuta(lib2, d.radice);
    // Cambia solo quella copia: le altre linee restano uguali.
    const prima = r.tratti.filter((t) => t.percorso !== percorso).map((t) => t.punti.length);
    const dopo = r2.tratti.filter((t) => t.percorso !== percorso).map((t) => t.punti.length);
    expect(dopo).toEqual(prima);
    expect(f!.leggi(lib2)).toBe(4.2);
  });
});
