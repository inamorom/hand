// Albero (versione dell'interfaccia): i disegni fatti con l'interfaccia si
// valutano senza problemi, e "attaccare una cosa a se stessa" fa B = A + A, 1:1.
import { describe, expect, it } from 'vitest';
import { DISEGNI_INVENTATI } from '../src/versioni/albero/inventati';
import { rinominaCosa, valutaSicuro } from '../src/versioni/albero/motore';
import { creaRegola } from '../src/versioni/albero/albero';

describe('versione Albero', () => {
  it('i disegni salvati si aprono e lasciano inchiostro', () => {
    expect(DISEGNI_INVENTATI.length).toBeGreaterThanOrEqual(2);
    for (const d of DISEGNI_INVENTATI) {
      const r = valutaSicuro(d.libreria, d.radice, 'a', false);
      expect(r.problemi).toEqual([]);
      expect(r.strokes.length).toBeGreaterThan(2);
    }
  });

  it('attaccare una linea alle sue aperture crea un oggetto nuovo, sempre 1:1', () => {
    const lib = DISEGNI_INVENTATI[0].libreria;
    const fatto = creaRegola(lib, 'Girandola', 'Ricciolo', undefined, undefined, 'fine', 'Ricciolo');
    const nuovo = fatto.lib['Ricciolo su se stesso'];
    expect(nuovo?.tipo).toBe('oggetto');
    if (nuovo?.tipo !== 'oggetto') return;
    expect(nuovo.parti).toEqual([{ id: 'ricciolo', oggetto: 'Ricciolo' }]);
    expect(nuovo.regole[0].cosa).toBe('Ricciolo');
    expect(JSON.stringify(nuovo.regole[0])).not.toMatch(/grandezza|scala/);
    const r = valutaSicuro(fatto.lib, 'Ricciolo su se stesso', 'a', false);
    expect(r.problemi).toEqual([]);
    expect(r.strokes.length).toBe(3);
  });

  it('rinominare una cosa aggiorna chi la usa', () => {
    const lib = DISEGNI_INVENTATI[0].libreria;
    const fatto = rinominaCosa(lib, 'Ricciolo', 'Spirale');
    expect(fatto.id).toBe('Spirale');
    expect(fatto.lib['Ricciolo']).toBeUndefined();
    const g = fatto.lib['Girandola'];
    expect(JSON.stringify(g)).toContain('"Spirale"');
    expect(JSON.stringify(g)).not.toContain('"Ricciolo"');
    expect(valutaSicuro(fatto.lib, 'Girandola', 'a', false).problemi).toEqual([]);
  });
});
