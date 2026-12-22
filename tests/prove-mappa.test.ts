/**
 * S2 · La pagina di prova come mappa, sul motore nuovo (`src/core/grammatica`).
 *
 * Qui non c'è schermo: si prova l'unico elenco di variabili che mappa, disegno
 * e scheda usano (`src/prove/modello.ts`). Tre cose:
 *   1. la "logica ferrea" (#65): ogni variabile che il motore usa ha una riga,
 *      ogni riga dice chi l'ha voluta, e scrivere una riga cambia il disegno;
 *   2. le capacità che la pagina vecchia aveva restano tutte (#50, #52, #65);
 *   3. tra virgolette, accanto a un numero di messaggio, solo parole di Gio.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grammatica as G, spineArcLength } from '../src/core';
import { DISEGNI } from '../src/composition/disegni';
import * as M from '../src/prove/modello';
import { creaStore, statoIniziale } from '../src/prove/stato';
import { DEFAULT_SIMPLE_PEN, simplePenOutline } from '../src/prove/penna';

type Libreria = G.Libreria;

const disegno = (id: string) => DISEGNI.find((d) => d.id === id)!;
const ANEMONE = disegno('anemone');

/** La riga di una variabile, cercata per indirizzo nella cosa dove vive. */
function riga(lib: Libreria, id: string, indirizzo: string): M.Riga {
  const r = M.tutteLeRighe(lib, id).find((x) => x.indirizzo === indirizzo);
  if (!r) throw new Error(`«${id}» non ha la riga ${indirizzo}`);
  return r;
}
const scrivi = (lib: Libreria, id: string, indirizzo: string, v: unknown): Libreria => riga(lib, id, indirizzo).scrivi(lib, v);
const valuta = (lib: Libreria, radice: string, seme = 'a') => G.valuta(lib, radice, { seme, spiega: true });
const azione = (lib: Libreria, sel: M.Selezione, sezione: string, nome: string): M.Azione =>
  M.scheda(lib, sel)!.sezioni.find((s) => s.nome === sezione)!.azioni.find((a) => a.nome === nome)!;

describe('un solo elenco di variabili (#65)', () => {
  it('ogni riga di ogni cosa di ogni disegno dice chi l\'ha voluta, e nessuna chiave si ripete', () => {
    for (const d of DISEGNI) {
      for (const id of Object.keys(d.libreria)) {
        const righe = M.tutteLeRighe(d.libreria, id);
        expect(righe.length, `${d.id} · ${id}`).toBeGreaterThan(5);
        for (const r of righe) {
          expect(r.chi, `${d.id} · ${id} · ${r.indirizzo}`).toBeTruthy();
          expect(G.chiInParole(r.chi!).length, r.indirizzo).toBeGreaterThan(3);
          expect(r.nome.length, r.indirizzo).toBeGreaterThan(0);
        }
        const chiavi = righe.map((r) => r.chiave);
        expect(new Set(chiavi).size, `${d.id} · ${id}`).toBe(chiavi.length);
      }
    }
  });

  it('ogni valore che il motore spiega ha la sua riga nella scheda della cosa', () => {
    const senza = new Set<string>();
    for (const d of DISEGNI) {
      const ris = valuta(d.libreria, d.radice);
      const copie = new Map(ris.copie.map((c) => [c.percorso, c.id]));
      for (const v of ris.valori ?? []) {
        const id = copie.get(v.percorso);
        if (!id) {
          senza.add(`${d.id}: nessuna copia per ${v.percorso}`);
          continue;
        }
        const b = M.bersaglio(d.libreria, id, v.indirizzo);
        if (!b) senza.add(`${d.id} · ${id} · ${v.indirizzo}`);
        // E quello che un ritocco ha cambiato davvero si può ritoccare anche dalla pagina.
        else if (v.da.includes(' → ') && !v.indirizzo.startsWith('giunto/') && !b.riga.ritoccabile) senza.add(`non ritoccabile: ${id} · ${v.indirizzo}`);
      }
    }
    expect([...senza]).toEqual([]);
  });

  it('le sezioni di una scheda sono sempre le stesse, nello stesso ordine, e nessuna è nascosta', () => {
    const ordine = (id: string) => M.scheda(ANEMONE.libreria, { tipo: 'cosa', id })!.sezioni.map((s) => s.nome);
    expect(ordine('Viticcio')).toEqual(['Nome e misura', 'Forma', 'Passaggi', 'Lungo la linea', 'Aperture', 'Penna']);
    expect(ordine('Puntino')).toEqual(ordine('Viticcio'));
    expect(ordine('Anemone')).toEqual(['Nome e misura', 'Parti', 'Regole', 'Valori con un nome', 'Passaggi', 'Verso fuori']);
    const regola = M.scheda(ANEMONE.libreria, { tipo: 'regola', id: 'Anemone', nome: 'corona' })!;
    expect(regola.sezioni.map((s) => s.nome.split(':')[0])).toEqual(['Dove', 'Cosa', 'Come', 'Passaggi sul giunto', 'Ritocchi a ciò che attacca', 'Una sola apertura', 'Quante volte']);
    // I passaggi che ogni linea ha ci sono anche se nessuno li ha scritti, ognuno col suo "acceso".
    for (const p of G.PASSAGGI_DI_OGNI_LINEA) expect(riga(ANEMONE.libreria, 'Puntino', `passaggi/${p}/spento`).partenza).toBe(true);
  });

  it('una riga si scrive e si rilegge; tornare alla partenza toglie quello che era scritto', () => {
    const lib = scrivi(ANEMONE.libreria, 'Viticcio', 'oggetto/grandezza', { fisso: 1.4, caso: 0.2 });
    expect(riga(lib, 'Viticcio', 'oggetto/grandezza').leggi(lib)).toEqual({ fisso: 1.4, caso: 0.2 });
    expect(ANEMONE.libreria.Viticcio).not.toHaveProperty('grandezza');
    const dopo = scrivi(lib, 'Viticcio', 'oggetto/grandezza', undefined);
    expect(riga(dopo, 'Viticcio', 'oggetto/grandezza').leggi(dopo)).toBeUndefined();
    expect(dopo.Viticcio).toEqual(ANEMONE.libreria.Viticcio);
  });

  it('i valori si leggono in parole senza aprire niente', () => {
    expect(M.valoreInParole(3.6, 'mm')).toMatch(/^3,6\smm$/);
    expect(M.valoreInParole({ fisso: 3.6, caso: 0.7 }, 'mm')).toMatch(/^3,6 ± 0,7\smm$/);
    expect(M.valoreInParole({ turno: [3, 5, 8] })).toBe('a turno 3, 5, 8');
    expect(M.qualiInParole('pari')).toBe('le pari');
    expect(M.qualiInParole([28])).toBe('le numero 28');
    expect(M.regolaInParole(ANEMONE.libreria, (ANEMONE.libreria.Anemone as G.Oggetto).regole[0])).toContain('niente 8%');
  });
});

describe('la mappa a nodi dell\'anemone', () => {
  const m = M.mappa(ANEMONE.libreria, ANEMONE.radice);

  it('una scatola per cosa, una porta per gruppo di aperture, un filo per regola', () => {
    expect(m.nodi.map((n) => n.id)).toEqual(['Anemone', 'Puntino', 'Viticcio a tre onde', 'Viticcio', 'Viticcio con ricciolo']);
    expect(m.nodi[0].parti).toEqual([{ id: 'puntino', oggetto: 'Puntino', ritocchi: 2 }]);
    expect(m.nodi[1].porte.map((p) => p.etichetta)).toEqual(['corona']);
    expect(m.fili).toHaveLength(1);
    expect(m.fili[0].da).toEqual([{ nodo: 'Puntino', porta: 'corona' }]);
  });

  it('il filo si apre a ventaglio coi pesi in percentuale, "niente" compreso, e fanno 100', () => {
    const filo = m.fili[0];
    expect(filo.modo).toBe('a caso');
    expect(filo.a.map((x) => x.nodo)).toEqual(['Viticcio a tre onde', 'Viticcio', 'Viticcio con ricciolo', null]);
    expect(filo.a.reduce((s, x) => s + (x.peso ?? 0), 0)).toBe(100);
  });

  it('ogni disegno di Gio ha la sua mappa: la radice per prima e tutti i fili che arrivano a una scatola', () => {
    for (const d of DISEGNI) {
      const mm = M.mappa(d.libreria, d.radice);
      expect(mm.nodi[0].id, d.id).toBe(d.radice);
      const ids = new Set(mm.nodi.map((n) => n.id));
      for (const f of mm.fili) {
        for (const a of f.a) if (a.nodo !== null) expect(ids.has(a.nodo), `${d.id} · ${f.regola}`).toBe(true);
        for (const da of f.da) expect(ids.has(da.nodo), `${d.id} · ${f.regola}`).toBe(true);
      }
    }
  });
});

describe('dal disegno alla variabile: la copia toccata', () => {
  const ris = valuta(ANEMONE.libreria, ANEMONE.radice);

  it('una copia attaccata dice la sua regola e il numero dell\'apertura; una parte dice di chi è parte', () => {
    const g = ris.giunti[0];
    const c = M.spiegaCopia(ANEMONE.libreria, ris, g.percorso)!;
    expect(c.id).toBe(g.cosa);
    expect(c.regola).toEqual({ oggetto: 'Anemone', nome: 'corona', apertura: g.apertura, etichetta: 'corona' });
    expect(M.spiegaCopia(ANEMONE.libreria, ris, 'Anemone/puntino')).toEqual({ id: 'Puntino', parte: { oggetto: 'Anemone', id: 'puntino' }, regola: undefined });
    expect(M.spiegaCopia(ANEMONE.libreria, ris, 'non/esiste')).toBeNull();
  });

  it('prima di cambiare si sa quante copie cambiano', () => {
    const viticci = ris.copie.filter((c) => c.id === 'Viticcio').length;
    expect(viticci).toBeGreaterThan(2);
    expect(M.quanteCopie(ANEMONE.libreria, ris, { tipo: 'cosa', id: 'Viticcio' })).toBe(viticci);
    expect(M.quanteCopie(ANEMONE.libreria, ris, { tipo: 'regola', id: 'Anemone', nome: 'corona' })).toBe(ris.giunti.length);
    expect(M.quanteCopie(ANEMONE.libreria, ris, { tipo: 'cosa', id: 'Anemone' })).toBe(1);
  });

  it('"ereditato da…" porta alla scheda dove quel valore è scritto', () => {
    const allunga = ris.valori!.find((v) => v.indirizzo === 'passaggi/allunga/di' && v.percorso.startsWith('Anemone/corona'))!;
    expect(allunga.da).toContain('Oggetto «Anemone», regola «corona»');
    expect(M.selezioneDa(ANEMONE.libreria, allunga.da)).toEqual({ tipo: 'regola', id: 'Anemone', nome: 'corona' });
    expect(M.selezioneDa(ANEMONE.libreria, 'Linea «Viticcio»')).toEqual({ tipo: 'cosa', id: 'Viticcio' });
    expect(M.selezioneDa(ANEMONE.libreria, 'Linea «Puntino», aperture «corona»')).toEqual({ tipo: 'gruppo', id: 'Puntino', etichetta: 'corona' });
    expect(M.selezioneDa(ANEMONE.libreria, 'partenza')).toBeNull();
  });

  it('un ritocco si legge in parole, fino alla variabile che tocca', () => {
    const b = M.bersaglio(ANEMONE.libreria, 'Anemone', 'regole/corona/cosa/passaggi/allunga/di')!;
    expect(b.parole.startsWith('ciò che attacca «corona» › ')).toBe(true);
    expect(b.riga.unita).toBe(riga(ANEMONE.libreria, 'Viticcio a tre onde', 'passaggi/allunga/di').unita);
    expect(M.bersaglio(ANEMONE.libreria, 'Anemone', 'parte/puntino/aperture/corona/quante')!.parole).toContain('parte «puntino» › aperture «corona»');
    expect(M.bersaglio(ANEMONE.libreria, 'Anemone', 'parte/puntino/niente/di/simile')).toBeNull();
    // Quello che si può ritoccare da fuori è un elenco, non un indirizzo da scrivere a mano.
    const voci = M.ritoccabili(ANEMONE.libreria, 'Anemone').map((x) => x.indirizzo);
    expect(voci).toContain('parte/puntino/aperture/corona/quante');
    expect(voci).toContain('regole/corona/cosa/passaggi/piega/gradi');
  });
});

describe('le capacità della pagina di prima restano, sul motore nuovo', () => {
  it('cambiare il numero di aperture cambia il numero di viticci', () => {
    const lib = scrivi(ANEMONE.libreria, 'Anemone', 'parte/puntino/aperture/corona/quante', 7);
    const ris = valuta(lib, 'Anemone');
    expect(ris.problemi).toEqual([]);
    expect(ris.strokes.length).toBeLessThanOrEqual(8);
    expect(ris.strokes.length).toBeGreaterThan(3);
    expect(ris.giunti.every((g) => g.apertura <= 7)).toBe(true);
    expect(valuta(ANEMONE.libreria, 'Anemone').strokes.length).toBeGreaterThan(15);
  });

  it('"le pari" attacca solo alle aperture pari', () => {
    const lib = scrivi(ANEMONE.libreria, 'Anemone', 'regole/corona/dove/quali', 'pari');
    const ris = valuta(lib, 'Anemone');
    expect(ris.giunti.length).toBeGreaterThan(5);
    expect(ris.giunti.every((g) => g.apertura % 2 === 0)).toBe(true);
  });

  it('lo spazio vuoto e lo stacco di penna del giunto arrivano nel disegno', () => {
    let lib = scrivi(ANEMONE.libreria, 'Anemone', 'regole/corona/come/distanza', 6);
    lib = scrivi(lib, 'Anemone', 'regole/corona/come/stacco', false);
    const ris = valuta(lib, 'Anemone');
    for (const g of ris.giunti) expect(g.distanza).toBeCloseTo(6, 6);
    expect(ris.giunti.every((g) => g.stacco === false)).toBe(true);
    expect(ris.giunti.every((g) => g.origine.distanza === 'regola' && g.origine.stacco === 'regola')).toBe(true);
  });

  it('le scelte si cambiano; "niente" lascia l\'apertura vuota', () => {
    const solo = (cosa: unknown) => valuta(scrivi(ANEMONE.libreria, 'Anemone', 'regole/corona/scelta', cosa), 'Anemone');
    expect(solo(null).strokes).toHaveLength(1);
    expect(solo({ caso: [[null, 1]] }).strokes).toHaveLength(1);
    expect(solo('Viticcio').strokes).toHaveLength(26);
    const turno = solo({ turno: ['Viticcio', null] });
    expect(turno.strokes).toHaveLength(14);
    expect(M.candidati({ caso: [['Viticcio', 1], [null, 2]] })).toEqual(['Viticcio', null]);
  });

  it('il ritocco scritto su una regola vale per ciò che la regola attacca, e si toglie', () => {
    const lunghi = (lib: Libreria) => valuta(lib, 'Anemone').strokes.filter((s) => s.meta?.role !== 'Puntino').map((s) => spineArcLength(s.spine));
    const media = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    const prima = media(lunghi(ANEMONE.libreria));
    const corti = scrivi(ANEMONE.libreria, 'Anemone', 'regole/corona/cosa/passaggi/allunga/di', 1);
    expect(riga(corti, 'Anemone', 'regole/corona/cosa/passaggi/allunga/di').ritocco).toBe(true);
    expect(media(lunghi(corti))).toBeLessThan(prima * 0.6);
    // La linea non è cambiata: il ritocco vive sulla regola.
    expect(corti.Viticcio).toBe(ANEMONE.libreria.Viticcio);
    // Tolto il ritocco torna il valore della linea.
    const senza = scrivi(corti, 'Anemone', 'regole/corona/cosa/passaggi/allunga/di', undefined);
    expect((senza.Anemone as G.Oggetto).regole[0].ritocchi).not.toHaveProperty('passaggi/allunga/di');
  });

  it('"+ ritocco" parte dal valore che c\'è, così aggiungerlo non cambia il disegno', () => {
    const sch = M.scheda(ANEMONE.libreria, { tipo: 'cosa', id: 'Anemone' })!;
    const piu = sch.sezioni.find((s) => s.nome === 'Parti')!.blocchi[0].azioni.find((a) => a.nome === '+ ritocco')!;
    expect(piu.opzioni!.some((o) => o.v === 'penna/colore')).toBe(true);
    const lib = piu.fai(ANEMONE.libreria, 'aperture/corona/da').lib;
    expect((lib.Anemone as G.Oggetto).parti[0].ritocchi).toHaveProperty('aperture/corona/da');
    expect(valuta(lib, 'Anemone').strokes.map((s) => s.spine)).toEqual(valuta(ANEMONE.libreria, 'Anemone').strokes.map((s) => s.spine));
  });

  it('lo spessore lungo la linea: anche senza grafico, "quanto per questa copia" fa copie più spesse e più sottili', () => {
    // Una linea senza grafico, attaccata sei volte in catena.
    const a = M.nuovaLinea({});
    const linea = a.selezione.id;
    const o = M.nuovoOggetto(a.lib, linea);
    const oid = o.selezione.id;
    let base = azione(o.lib, o.selezione, 'Regole', '+ regola').fai(o.lib, linea).lib;
    base = scrivi(base, oid, 'regole/regola/volte', 6);
    expect(base[linea]).not.toHaveProperty('lungo');
    // Senza toccare niente il tratto non porta nessun grafico in più.
    expect(valuta(base, oid).strokes.every((s) => s.envelopes === undefined)).toBe(true);

    const lib = scrivi(base, linea, 'lungo/width/scala', { fisso: 1.5, caso: 0.4 });
    const ris = valuta(lib, oid);
    expect(ris.problemi).toEqual([]);
    const scale = ris.strokes.map((s) => s.envelopes!.channels.width!.knots[0].v);
    expect(scale).toHaveLength(7);
    expect(new Set(scale.map((v) => v.toFixed(3))).size).toBeGreaterThan(3);
    for (const v of scale) expect(Math.abs(v - 1.5)).toBeLessThanOrEqual(0.4 + 1e-9);

    // E da fuori: il ritocco della scala scritto sulla regola vale solo per ciò che la regola attacca.
    const piu = M.scheda(base, { tipo: 'regola', id: oid, nome: 'regola' })!.sezioni.find((s) => s.nome === 'Ritocchi a ciò che attacca')!;
    const conRitocco = [...piu.azioni, ...piu.blocchi.flatMap((b) => b.azioni)].find((x) => x.nome === '+ ritocco')!.fai(base, 'lungo/width/scala').lib;
    const spessi = valuta(scrivi(conRitocco, oid, 'regole/regola/cosa/lungo/width/scala', 2), oid).strokes;
    expect(spessi[0].envelopes).toBeUndefined();
    for (const s of spessi.slice(1)) expect(s.envelopes!.channels.width!.knots.every((k) => k.v === 2)).toBe(true);
  });
});

describe('come nasce una linea: punti a mano oppure una famiglia di curve (#52)', () => {
  const nuova = M.nuovaLinea({});
  const id = nuova.selezione.id;

  it('una linea nuova ha un nome suo e si disegna subito', () => {
    expect(id).toBe('Linea nuova');
    expect(M.nuovaLinea(nuova.lib).selezione.id).toBe('Linea nuova 2');
    const ris = valuta(nuova.lib, id);
    expect(ris.strokes).toHaveLength(1);
    expect(spineArcLength(ris.strokes[0].spine)).toBeCloseTo(30, 0);
  });

  it('le famiglie vengono dal registro aperto, compresa quella da equazione, coi loro parametri', () => {
    const nasce = riga(nuova.lib, id, 'forma/famiglia');
    const opzioni = (nasce.controllo as { opzioni: M.Opzione[] }).opzioni.map((o) => o.v);
    expect(opzioni[0]).toBe('punti');
    expect(opzioni).toContain('parametric-equation');
    expect(opzioni).toContain('vector-field-streamline');
    expect(opzioni.length).toBeGreaterThanOrEqual(9);
    const lib = nasce.scrivi(nuova.lib, 'parametric-equation');
    const forma = M.tutteLeRighe(lib, id).filter((r) => r.indirizzo.startsWith('forma/')).map((r) => r.indirizzo);
    expect(forma).toContain('forma/preset');
    expect(forma).not.toContain('forma/punti');
    // Le due formule ci sono già, grigie col motivo: nessuna riga compare o sparisce quando si cambia una scelta.
    expect(riga(lib, id, 'forma/exprX').ferma).toContain('Conta solo quando');
    const aMano = scrivi(lib, id, 'forma/preset', 'custom-vector');
    expect(riga(aMano, id, 'forma/exprX').ferma).toBeUndefined();
    expect(M.tutteLeRighe(aMano, id).map((r) => r.indirizzo)).toEqual(M.tutteLeRighe(lib, id).map((r) => r.indirizzo));
    expect(valuta(lib, id).problemi).toEqual([]);
  });

  it('una linea nasce da un\'equazione x(t), y(t) scritta a mano; una formula sbagliata si dice col suo motivo', () => {
    let lib = scrivi(nuova.lib, id, 'forma/famiglia', 'parametric-equation');
    lib = scrivi(lib, id, 'forma/preset', 'custom-vector');
    // Scelto "scritta a mano", compaiono le due formule.
    lib = scrivi(lib, id, 'forma/exprX', '30 * u');
    lib = scrivi(lib, id, 'forma/exprY', '5 * sin(u * tau)');
    const buona = valuta(lib, id);
    expect(buona.problemi).toEqual([]);
    const fine = buona.strokes[0].spine.at(-1)!.p3;
    expect(Math.hypot(fine.x, fine.y)).toBeGreaterThan(10);
    const rotta = valuta(scrivi(lib, id, 'forma/exprX', 'cos(t'), id);
    expect(rotta.problemi.length).toBeGreaterThan(0);
    expect(rotta.problemi[0].testo).toContain('non si legge');
    // La linea c'è lo stesso: tiene una forma buona finché la formula non è corretta.
    expect(rotta.strokes).toHaveLength(1);
  });

  it('tornare ai punti a mano tiene la forma', () => {
    const lib = scrivi(nuova.lib, id, 'forma/famiglia', 'parametric-equation');
    const prima = G.valuta({ [id]: { ...(lib[id] as G.Linea), passaggi: [] } }, id, 'a').tratti[0].punti;
    const mano = scrivi(lib, id, 'forma/famiglia', 'punti');
    const forma = (mano[id] as G.Linea).forma as { punti: G.PuntoForma[] };
    expect(forma.punti.length).toBeGreaterThanOrEqual(5);
    expect(forma.punti[0].x).toBeCloseTo(prima[0].x, 1);
    expect(forma.punti.at(-1)!.x).toBeCloseTo(prima.at(-1)!.x, 1);
    expect(forma.punti.at(-1)!.y).toBeCloseTo(prima.at(-1)!.y, 1);
    expect(riga(mano, id, 'forma/punti').controllo.t).toBe('punti');
    // Già a mano: non cambia niente.
    expect(scrivi(mano, id, 'forma/famiglia', 'punti')).toEqual(mano);
  });
});

describe('di lato: una linea piega da tutte e due le parti', () => {
  const onda: G.Linea = {
    tipo: 'linea',
    nome: 'Onda',
    forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 4 }, { x: 20, y: -3 }, { x: 30, y: 2 }] },
  };
  const punti = (di: number | undefined) => {
    const lib = di === undefined ? { Onda: onda } : scrivi({ Onda: onda }, 'Onda', 'passaggi/di-lato/di', di);
    return valuta(lib, 'Onda').tratti[0].punti;
  };

  it('1 non cambia niente, -1 specchia, 0 raddrizza; la partenza non si sposta', () => {
    const base = punti(undefined);
    const uno = punti(1);
    const meno = punti(-1);
    const zero = punti(0);
    const k = Math.floor(base.length / 3);
    expect(uno[k].y).toBeCloseTo(base[k].y, 6);
    expect(meno[k].y).toBeCloseTo(-base[k].y, 4);
    expect(meno[k].x).toBeCloseTo(base[k].x, 4);
    for (const p of zero) expect(Math.abs(p.y)).toBeLessThan(1e-6);
    for (const p of [uno, meno, zero]) expect(Math.hypot(p[0].x, p[0].y)).toBeLessThan(1e-9);
  });
});

describe('ripetere non rimpicciolisce (#50, regola 7)', () => {
  // Una linea con tre aperture lungo il fianco, e un oggetto che la attacca a se stessa: tutto con le azioni della pagina.
  const a = M.nuovaLinea({});
  const linea = a.selezione.id;
  const conAperture = azione(a.lib, a.selezione, 'Aperture', '+ gruppo di aperture').fai(a.lib);
  const ogg = M.nuovoOggetto(conAperture.lib, linea);
  const oid = ogg.selezione.id;
  const conRegola = azione(ogg.lib, ogg.selezione, 'Regole', '+ regola').fai(ogg.lib, linea);

  it('A attaccato a se stesso alle sole aperture pari resta grande uguale', () => {
    expect(conAperture.selezione).toEqual({ tipo: 'gruppo', id: linea, etichetta: 'aperture' });
    expect(conRegola.selezione).toEqual({ tipo: 'regola', id: oid, nome: 'regola' });
    let lib = scrivi(conRegola.lib, oid, 'regole/regola/dove/etichetta', 'aperture');
    lib = scrivi(lib, oid, 'regole/regola/dove/parte', 'base');
    const tutte = valuta(lib, oid);
    expect(tutte.strokes).toHaveLength(4);
    lib = scrivi(lib, oid, 'regole/regola/dove/quali', 'pari');
    const ris = valuta(lib, oid);
    expect(ris.problemi).toEqual([]);
    expect(ris.giunti.map((g) => g.apertura)).toEqual([2]);
    const lunghe = ris.strokes.map((s) => spineArcLength(s.spine));
    expect(lunghe).toHaveLength(2);
    expect(lunghe[1]).toBeCloseTo(lunghe[0], 6);
  });

  it('la catena continua quanto si vuole, sempre 1:1', () => {
    let lib = scrivi(conRegola.lib, oid, 'regole/regola/volte', 5);
    lib = scrivi(lib, oid, 'regole/regola/dove/parte', 'base');
    const ris = valuta(lib, oid);
    expect(ris.problemi).toEqual([]);
    const lunghe = ris.strokes.map((s) => spineArcLength(s.spine));
    expect(lunghe).toHaveLength(6);
    for (const l of lunghe) expect(l).toBeCloseTo(lunghe[0], 6);
  });

  it('un giro senza fine viene detto, non corretto di nascosto', () => {
    // L'oggetto attacca se stesso alla propria fine: non finisce mai.
    const lib = azione(ogg.lib, ogg.selezione, 'Regole', '+ regola').fai(ogg.lib, oid).lib;
    const ris = valuta(lib, oid);
    expect(ris.problemi.length).toBeGreaterThan(0);
    expect(ris.problemi[0].testo).toContain('troppi oggetti uno dentro l\'altro');
    expect(ris.strokes.length).toBeGreaterThan(1);
  });

  it('una cosa usata non si può eliminare; una copia ha un nome suo', () => {
    expect(M.usataDa(conRegola.lib, linea)).toEqual([oid]);
    const azioni = M.scheda(conRegola.lib, { tipo: 'cosa', id: linea })!.azioni.map((x) => x.nome);
    expect(azioni).toContain('fanne una copia');
    expect(azioni).not.toContain('elimina');
    expect(M.scheda(conRegola.lib, { tipo: 'cosa', id: oid })!.azioni.map((x) => x.nome)).toContain('elimina');
  });
});

describe('lo stato della pagina', () => {
  it('ogni disegno di Gio si apre senza problemi; annulla e ripeti riportano la libreria', () => {
    const store = creaStore(statoIniziale('anemone'));
    for (const d of DISEGNI) {
      store.apri(d.id);
      const s = store.get();
      expect(s.radice).toBe(d.radice);
      expect(G.valuta(s.libreria, s.radice, { seme: s.seme }).problemi, d.id).toEqual([]);
    }
    store.apri('anemone');
    const prima = store.get().libreria;
    store.modifica((l) => scrivi(l, 'Anemone', 'parte/puntino/aperture/corona/quante', 7));
    expect(store.get().libreria).not.toBe(prima);
    expect(store.puoAnnullare()).toBe(true);
    store.annulla();
    expect(store.get().libreria).toBe(prima);
    store.ripeti();
    expect(riga(store.get().libreria, 'Anemone', 'parte/puntino/aperture/corona/quante').leggi(store.get().libreria)).toBe(7);
  });

  it('la penna semplice disegna i tratti del motore nuovo', () => {
    const ris = valuta(ANEMONE.libreria, 'Anemone');
    for (const s of ris.strokes) expect(simplePenOutline(s, DEFAULT_SIMPLE_PEN).length, s.id).toBeGreaterThan(5);
  });
});

describe('tra virgolette solo le parole esatte di Gio', () => {
  const radice = join(__dirname, '..');
  const intento = readFileSync(join(radice, 'INTENTO.md'), 'utf8').replace(/’/g, "'");
  const dentro = (cartella: string) => readdirSync(join(radice, cartella)).filter((f) => f.endsWith('.ts')).map((f) => join(radice, cartella, f));
  const file = [
    ...dentro('src/prove'),
    ...dentro('src/composition/disegni'),
    join(radice, 'src', 'core', 'grammatica', 'variabili.ts'),
    join(radice, 'src', 'core', 'pieces.ts'),
    join(radice, 'tests', 'helpers', 'anemone-vecchio.ts'),
  ];

  it('ogni citazione accanto a un numero di messaggio (#N) si trova in INTENTO.md', () => {
    const sbagliate: string[] = [];
    for (const f of file) {
      readFileSync(f, 'utf8').split('\n').forEach((testo, i) => {
        if (!/#\d/.test(testo)) return;
        for (const m of testo.matchAll(/"([^"]{6,})"/g)) {
          const citazione = m[1].replace(/\\'/g, "'").replace(/’/g, "'");
          if (!intento.includes(citazione)) sbagliate.push(`${f}:${i + 1} «${citazione}»`);
        }
      });
    }
    expect(sbagliate).toEqual([]);
  });
});
