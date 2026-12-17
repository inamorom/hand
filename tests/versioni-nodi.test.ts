// Versione «Nodi»: la rete costruita dalla grammatica, i fiori fatti coi nodi, le azioni sulla libreria.
import { describe, expect, it } from 'vitest';
import '../src/core/spineRules';
import '../src/core/spineChains';
import { valuta } from '../src/core/grammatica';
import { DISEGNI } from '../src/composition/disegni';
import { INVENTATI } from '../src/versioni/nodi/inventati';
import { costruisciRete, nodoDelPercorso } from '../src/versioni/nodi/rete';
import { attacca, oggettoSuSeStesso, rinominaRegola } from '../src/versioni/nodi/mappa';

describe('versione Nodi', () => {
  it('i fiori fatti coi nodi si disegnano senza problemi', () => {
    expect(INVENTATI.length).toBeGreaterThanOrEqual(2);
    for (const d of INVENTATI) {
      const ris = valuta(d.libreria, d.radice, { seme: d.seme ?? 'a' });
      expect(ris.problemi, d.id).toEqual([]);
      expect(ris.strokes.length, d.id).toBeGreaterThan(2);
    }
  });

  it('ogni disegno di Gio diventa una rete con la catena scena → penna → uscita', () => {
    for (const d of DISEGNI) {
      const rete = costruisciRete(d.libreria, d.radice, true);
      const chiavi = rete.nodi.map((n) => n.key);
      expect(chiavi).toContain('out');
      expect(chiavi).toContain('scena');
      expect(chiavi).toContain('tratto');
      expect(chiavi).toContain('uscita');
      for (const f of rete.fili) {
        expect(chiavi, `${d.id}: ${f.key}`).toContain(f.da);
        expect(chiavi, `${d.id}: ${f.key}`).toContain(f.a);
      }
    }
  });

  it('dal disegno al nodo: ogni tratto ha il suo nodo', () => {
    const d = DISEGNI.find((x) => x.id === 'anemone')!;
    const ris = valuta(d.libreria, d.radice, { seme: 'a' });
    for (const t of ris.tratti) expect(nodoDelPercorso(d.libreria, ris, d.radice, t.percorso), t.percorso).not.toBeNull();
  });

  it('su se stesso: catena 1:1 nella stessa cosa, oppure B = A + A come oggetto nuovo', () => {
    const g = INVENTATI.find((x) => x.id === 'nodi-fiore-a')!;
    const rete = costruisciRete(g.libreria, g.radice, true);
    const stelo = rete.nodi.find((n) => n.key === 'p:stelo')!;
    const a = attacca(g.libreria, g.radice, stelo, 'fine', 'Stelo A', true);
    expect(a).not.toBeNull();
    const r = (a!.lib[g.radice] as { regole: Array<{ nome: string; volte?: unknown; come?: { scala?: unknown } }> }).regole.find((x) => x.nome === a!.nome)!;
    expect(r.volte).toBe(3);
    expect(r.come?.scala).toBeUndefined();
    const b = oggettoSuSeStesso(g.libreria, g.radice, stelo, 'fine');
    expect(b).not.toBeNull();
    const ris = valuta(b!.lib, b!.id, { seme: 'a' });
    expect(ris.problemi).toEqual([]);
    expect(ris.strokes.length).toBe(2 * valuta(g.libreria, g.radice, { seme: 'a' }).strokes.length);
  });

  it('rinominare una regola aggiorna chi parte da lei', () => {
    const g = INVENTATI.find((x) => x.id === 'nodi-fiore-a')!;
    const lib = rinominaRegola(g.libreria, g.radice, 'occhiello', 'nodo');
    const regole = (lib[g.radice] as { regole: Array<{ nome: string; dove: { parte?: string } }> }).regole;
    expect(regole.map((r) => r.nome)).toEqual(['nodo', 'giro']);
    expect(regole[1].dove.parte).toBe('nodo');
    expect(valuta(lib, g.radice, { seme: 'a' }).problemi).toEqual([]);
  });
});
