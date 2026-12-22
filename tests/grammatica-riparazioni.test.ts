/**
 * Repairs of the grammar engine, one test per breakdown of the unified list
 * of problems (numbers of the list, with the codes of the six searches).
 * Each test is the proof that found the breakdown, turned into a check.
 */
import { describe, expect, it } from 'vitest';
import { achievedBridgeContinuity, carryCommonCurveParams, commonCurveParam, connectSocketsFair, evalCubicCurvature, evalCubicDeriv1, generateCurve, hashSeed, listCurveGenerators, mulberry32, spineArcLength, spineChains } from '../src/core';
import type { CubicBezier, SocketFrame } from '../src/core';
import { tutteLeRighe } from '../src/prove/modello';
import * as spineRules from '../src/core/spineRules';
import { fitChainToLine, refitChainLink, spineDeviationMm, unlockLineIntoChain, unlockedLinkPrefix } from '../src/core/spineChainFit';
import type { DerivativeDriveOrder } from '../src/core/spineChains';
import { DISEGNI } from '../src/composition/disegni';
import {
  COPIE_AL_MASSIMO,
  continuitaAlNodo,
  grafico,
  indirizzoNoto,
  leggiGrafico,
  lettoreDiGrafico,
  lunghezza,
  valuta,
  type Libreria,
  type Linea,
  type Oggetto,
  type Risultato,
} from '../src/core/grammatica';

const GRADI = 180 / Math.PI;
const dritta = (nome: string, mm = 10, altro: Partial<Linea> = {}): Linea => ({
  tipo: 'linea',
  nome,
  forma: { punti: [{ x: 0, y: 0 }, { x: mm, y: 0 }] },
  ...altro,
});
const oggetto = (nome: string, o: Partial<Oggetto>): Oggetto => ({ tipo: 'oggetto', nome, parti: [], regole: [], ...o });
const giro = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * GRADI;
const direzione = (c: CubicBezier, t: number): number => {
  const d = evalCubicDeriv1(c, t);
  return Math.atan2(d.y, d.x);
};
/** The sharpest turn between two segments of a spine, in degrees. */
const gomito = (spina: CubicBezier[]): number => {
  let m = 0;
  for (let i = 1; i < spina.length; i++) m = Math.max(m, giro(direzione(spina[i], 0), direzione(spina[i - 1], 1)));
  return m;
};
const interi = (r: Risultato): boolean =>
  r.strokes.every((s) => s.spine.every((c) => [c.p0, c.p1, c.p2, c.p3].every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)))) &&
  r.aperture.every((a) => Number.isFinite(a.pos.x) && Number.isFinite(a.pos.y) && Number.isFinite(a.dir));
const testi = (r: Risultato): string => r.problemi.map((p) => p.testo).join(' | ');

describe('94 (E21) · attaccare un oggetto a se stesso finisce, e dice dove si è fermato', () => {
  it('ogni disegno di Gio attaccato a se stesso: un disegno, un avviso, niente blocco', () => {
    for (const d of DISEGNI) {
      const lib = structuredClone(d.libreria) as Libreria;
      const radice = lib[d.radice];
      if (radice.tipo !== 'oggetto') continue;
      radice.regole = [...radice.regole, { nome: 'ancora', dove: {}, cosa: d.radice }];
      const r = valuta(lib, d.radice, { massimoCopie: 300 });
      expect(r.strokes.length, d.id).toBeGreaterThan(0);
      expect(interi(r), d.id).toBe(true);
      expect(r.problemi[0].testo, d.id).toContain('a se stesso');
      expect(r.problemi[0].testo, d.id).toContain(`«${radice.nome}»`);
    }
  });

  it('ogni ramo si ferma allo stesso giro: il limite non lo mangia il primo ramo', () => {
    const lib: Libreria = {
      Y: dritta('Y', 10, { fine: false, aperture: [{ etichetta: 'punta', quante: 2, da: 100, a: 100, direzione: { turno: [30, -30] } }] }),
      Albero: oggetto('Albero', {
        parti: [{ id: 'tronco', oggetto: 'Y' }],
        regole: [{ nome: 'rami', dove: { parte: 'tronco', etichetta: 'punta' }, cosa: 'Albero', come: { continuita: 'spigolo' } }],
      }),
    };
    const r = valuta(lib, 'Albero', { massimoCopie: 200 });
    // A binary tree cut at the same turn on every branch: 2^k − 1 lines.
    expect(Math.log2(r.strokes.length + 1) % 1).toBeCloseTo(0, 9);
    expect(r.strokes.length).toBeGreaterThanOrEqual(15);
    expect(r.problemi[0].testo).toMatch(/Ne disegno \d+ giri/);
    // More room, more turns.
    expect(valuta(lib, 'Albero', { massimoCopie: 2000 }).strokes.length).toBeGreaterThan(r.strokes.length);
  });

  it('A dopo A in fila (#4, #50) resta com\'era: 1:1 fino ai 16 livelli, senza toccare il limite', () => {
    const lib: Libreria = {
      L: dritta('L'),
      Fila: oggetto('Fila', { parti: [{ id: 'l', oggetto: 'L' }], regole: [{ nome: 'ancora', dove: { parte: 'l', etichetta: 'fine' }, cosa: 'Fila' }] }),
    };
    const r = valuta(lib, 'Fila');
    expect(r.strokes.length).toBe(16);
    for (const t of r.tratti) expect(lunghezza(t.punti)).toBeCloseTo(10, 6);
    expect(testi(r)).toContain('troppi oggetti');
    expect(testi(r)).not.toContain('a se stesso');
  });

  it('un disegno senza oggetti dentro se stessi non viene mai tagliato', () => {
    const lib: Libreria = {
      P: dritta('P', 2),
      Riga: dritta('Riga', 400, { aperture: [{ etichetta: 'g', quante: COPIE_AL_MASSIMO + 50, direzione: 90 }] }),
      Pettine: oggetto('Pettine', { parti: [{ id: 'r', oggetto: 'Riga' }], regole: [{ nome: 'denti', dove: { etichetta: 'g' }, cosa: 'P', come: { stacco: true } }] }),
    };
    const r = valuta(lib, 'Pettine');
    expect(r.strokes.length).toBe(COPIE_AL_MASSIMO + 51);
    expect(r.problemi).toEqual([]);
  });
});

describe('92 (G34) · "più o meno a caso" vale per ogni numero', () => {
  const V = { fisso: 20, caso: 5 };
  const base = (gruppo: object = {}, parte: object = {}, linea: Partial<Linea> = {}): Libreria => ({
    L: dritta('L', 50, { aperture: [{ etichetta: 'g', quante: 3, direzione: 90, ...gruppo }], ...linea }),
    M: dritta('M', 7),
    O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L', ...parte }], regole: [{ nome: 'r', dove: { etichetta: 'g' }, cosa: 'M' }] }),
  });

  it('da, a, irregolarità, attacchi, il posto di una sola apertura, x, y e angolo di una parte, ingombro', () => {
    const casi: Array<[string, Libreria]> = [
      ['da', base({ da: V })],
      ['a', base({ a: { fisso: 80, caso: 10 } })],
      ['irregolarita', base({ irregolarita: V })],
      ['attacchi', base({ attacchi: { fisso: 2 } })],
      ['singole.dove', base({ singole: { 2: { dove: V } } })],
      ['singole.attacchi', base({ singole: { 2: { attacchi: { fisso: 2 } } } })],
      ['parte.x', base({}, { x: V })],
      ['parte.y', base({}, { y: V })],
      ['parte.angolo', base({}, { angolo: V })],
      ['ingombro', base({}, {}, { etichette: ['t'], ingombro: V })],
      ['ritocco da fuori', base({}, { ritocchi: { 'aperture/g/da': V } })],
    ];
    for (const [nome, lib] of casi) {
      const r = valuta(lib, 'O', 'seme');
      expect(interi(r), nome).toBe(true);
      expect(r.strokes.length, nome).toBe(4);
      expect(r.problemi, nome).toEqual([]);
      expect(r.ingombri.every((i) => Number.isFinite(i.raggio)), nome).toBe(true);
    }
  });

  it('il numero cambia davvero da un seme all\'altro, e resta lo stesso con lo stesso seme', () => {
    const dove = (seme: string) => valuta(base({ da: V }), 'O', seme).aperture.filter((a) => a.etichetta === 'g')[0].pos.x;
    expect(dove('a')).toBe(dove('a'));
    expect(new Set(['a', 'b', 'c', 'd'].map(dove)).size).toBeGreaterThan(2);
    for (const s of ['a', 'b', 'c', 'd']) {
      expect(dove(s)).toBeGreaterThanOrEqual(7.5 - 1e-9);
      expect(dove(s)).toBeLessThanOrEqual(12.5 + 1e-9);
    }
    const x = (seme: string) => valuta(base({}, { x: V }), 'O', seme).tratti[0].punti[0].x;
    expect(new Set(['a', 'b', 'c', 'd'].map(x)).size).toBeGreaterThan(2);
  });

  it('"una ogni N" con N scritto come Valore, capo e "rispetto a" scritti a turno', () => {
    const ogni = base();
    (ogni.O as Oggetto).regole[0].dove = { etichetta: 'g', quali: { ogni: { fisso: 2 }, da: 1 } };
    expect(valuta(ogni, 'O').giunti.map((g) => g.apertura)).toEqual([1, 3]);
    const capo = base();
    (capo.O as Oggetto).regole[0].come = { continuita: 'spigolo', capo: { turno: ['inizio', 'fine'] } as never };
    const r = valuta(capo, 'O');
    // The first copy leaves the line from its start; the second is attached by its end, so it arrives there.
    expect(r.tratti[1].punti[0].y).toBeCloseTo(0, 6);
    expect(r.tratti[1].punti.at(-1)!.y).toBeCloseTo(7, 6);
    expect(r.tratti[2].punti[0].y).toBeCloseTo(7, 6);
    expect(r.tratti[2].punti.at(-1)!.y).toBeCloseTo(0, 6);
  });

  it('un numero che non è un numero viene detto con il motivo, e il resto del disegno c\'è', () => {
    const storta: Libreria = { O: { tipo: 'linea', nome: 'O', forma: { punti: [{ x: 0, y: 0 }, { x: V as never, y: 3 }] } } };
    const r = valuta(storta, 'O');
    expect(interi(r)).toBe(true);
    expect(r.strokes.length).toBe(1);
    expect(testi(r)).toContain('non si può disegnare');
    const giunto = base();
    (giunto.O as Oggetto).regole[0].come = { distanza: Number.NaN };
    const q = valuta(giunto, 'O');
    expect(interi(q)).toBe(true);
    expect(testi(q)).toContain('non si legge');
  });
});

describe('151 (G36) · le variabili della mappa si raggiungono da fuori, e un refuso viene detto', () => {
  const mk = (rit: Record<string, unknown>): Libreria => ({
    L: dritta('L', 20, {
      etichette: ['testa'],
      aperture: [{ etichetta: 'lungo', quante: 4, da: 10, a: 90, direzione: 30, giunto: { distanza: 1, stacco: true } }],
      passaggi: [{ tipo: 'piega', valori: { gradi: 10 } }],
    }),
    F: { tipo: 'linea', nome: 'F', forma: { famiglia: 'cesaro-curvature', parametri: { lengthMm: 30 } } },
    M: dritta('M', 7, { etichette: ['testa'] }),
    O: oggetto('O', {
      etichette: ['corpo'],
      parti: [{ id: 'l', oggetto: 'L' }, { id: 'm', oggetto: 'F', x: 5, y: -30 }],
      regole: [{ nome: 'r', dove: { parte: 'l', etichetta: 'lungo', quali: 'pari' }, cosa: 'M' }],
    }),
    R: oggetto('R', { parti: [{ id: 'o', oggetto: 'O', ritocchi: rit }] }),
  });
  const impronta = (r: Risultato): string =>
    JSON.stringify([r.strokes, r.aperture.map((a) => ({ ...a, tratto: 0 })), r.giunti.map((g) => ({ ...g, origine: 0 })), r.ingombri]);
  const fermo = impronta(valuta(mk({}), 'R'));

  it('gli indirizzi che prima venivano rifiutati ora cambiano il disegno, senza problemi', () => {
    const indirizzi: Array<[string, unknown]> = [
      ['parte/l/oggetto/etichette', ['x']],
      ['parte/l/oggetto/ingombro', 30],
      ['parte/l/forma/punti', [{ x: 0, y: 0 }, { x: 1, y: 9 }]],
      ['parte/m/forma/famiglia', 'hobby-spline'],
      ['parte/l/forma/famiglia', 'cesaro-curvature'],
      ['parte/l/passaggi', []],
      ['parte/m/passaggi/tira-verso-un-lato/forza', 0.5],
      ['parte/l/passaggi/vector-field-warp/strengthMm', 2],
      ['parte/l/penna/ritocchi', { widthMm: 2 }],
      ['parte/l/penna/ritocchi/widthMm', 2],
      ['parte/l/aperture/lungo/da', 30],
      ['parte/l/aperture/lungo/a', 50],
      ['parte/l/aperture/lungo/irregolarita', 30],
      ['parte/l/aperture/lungo/visibile', false],
      ['parte/l/aperture/lungo/singole', { 2: { dove: 55 } }],
      ['parte/l/aperture/lungo/giunto/distanza', 4],
      ['parte/l/aperture/lungo/passaggi/tira-verso-un-lato/forza', 1],
      ['regole/r/dove/parte', 'm'],
      ['regole/r/dove/etichetta', 'fine'],
      ['regole/r/dove/quali', 'dispari'],
      ['regole/r/dove/tranne', true],
      ['regole/r/dove/lato', 'destra'],
      ['regole/r/singoli', { 2: { 'giunto/angolo': 90 } }],
      ['regole/r/come/passaggi/tira-verso-un-lato/forza', 1],
      ['oggetto/etichette', ['k']],
      ['oggetto/ingombro', 50],
      ['oggetto/fuori', ['fine']],
      ['parte/m/x', 50],
      ['parte/m/y', 50],
      ['parte/m/angolo', 50],
      ['parte/m/oggetto', 'M'],
    ];
    const muti: string[] = [];
    for (const [indirizzo, v] of indirizzi) {
      expect(indirizzoNoto(indirizzo), indirizzo).toBe(true);
      const r = valuta(mk({ [indirizzo]: v }), 'R');
      // The part `m` has no openings `lungo`, the line has one `fine` only (none is "pari") and no opening
      // on its right: the rule then attaches nothing and says so. Every other retouch draws without a word.
      if (['regole/r/dove/parte', 'regole/r/dove/etichetta', 'regole/r/dove/lato'].includes(indirizzo)) expect(testi(r), indirizzo).toContain('Non attacca niente');
      else expect(r.problemi, indirizzo).toEqual([]);
      if (impronta(r) === fermo) muti.push(indirizzo);
    }
    expect(muti).toEqual([]);
  });

  it('un refuso nell\'indirizzo viene detto, con l\'indirizzo giusto più vicino', () => {
    expect(indirizzoNoto('regole/r/come/distnza')).toBe('regole/r/come/distanza');
    expect(indirizzoNoto('parte/l/pasaggi/piega/gradi')).toBe('parte/l/passaggi/piega/gradi');
    expect(indirizzoNoto('parte/l/aperture/lungo/quannte')).toBe('parte/l/aperture/lungo/quante');
    expect(indirizzoNoto('una/cosa/che/non/esiste')).toBeNull();
    for (const sbagliato of ['regole/r/come/distnza', 'parte/l/pasaggi/piega/gradi', 'regole/r/cosa/ogetto/grandezza']) {
      const r = valuta(mk({ [sbagliato]: 5 }), 'R');
      expect(impronta(r), sbagliato).toBe(fermo);
      expect(r.problemi, sbagliato).toHaveLength(1);
      expect(r.problemi[0].testo, sbagliato).toContain('forse «');
      expect(r.problemi[0].dove, sbagliato).toContain('parte «o»');
    }
    // Written in the rule itself, the same typo is said too.
    const lib = mk({});
    (lib.O as Oggetto).regole[0].come = { distnza: 5 } as never;
    expect(testi(valuta(lib, 'R'))).toContain('«distnza» non è una variabile del giunto');
  });

  it('un passaggio del registro che la linea non ha scritto si accende con un ritocco, sempre nello stesso ordine', () => {
    const a = valuta(mk({ 'parte/l/passaggi/tira-verso-un-lato/forza': 0.4, 'parte/l/passaggi/allunga/di': 2 }), 'R');
    const b = valuta(mk({ 'parte/l/passaggi/allunga/di': 2, 'parte/l/passaggi/tira-verso-un-lato/forza': 0.4 }), 'R');
    expect(impronta(a)).toBe(impronta(b));
    expect(impronta(a)).not.toBe(fermo);
    expect(testi(valuta(mk({ 'parte/l/passaggi/non-esiste/forza': 1 }), 'R'))).toContain('non trova niente da ritoccare');
  });
});

describe('154 (G39) · una regola che non trova niente dice perché', () => {
  const lib: Libreria = {
    S: dritta('S'),
    G: dritta('G', 4),
    P: oggetto('P', { parti: [{ id: 'gambo', oggetto: 'S' }, { id: 'foglia', oggetto: 'S', y: 20 }] }),
  };
  const con = (dove: object, altro: object = {}): Risultato =>
    valuta({ ...lib, O: oggetto('O', { parti: [{ id: 'pianta', oggetto: 'P' }], regole: [{ nome: 'r', dove, cosa: 'G', ...altro }] }) }, 'O');

  it('"dove" accetta una parte interna: solo la punta della foglia', () => {
    expect(con({ parte: 'pianta', etichetta: 'fine' }).giunti).toHaveLength(2);
    const r = con({ parte: 'pianta/foglia', etichetta: 'fine' });
    expect(r.problemi).toEqual([]);
    expect(r.giunti).toHaveLength(1);
    expect(r.giunti[0].pos.x).toBeCloseTo(10, 6);
    expect(r.giunti[0].pos.y).toBeCloseTo(20, 6);
    expect(con({ parte: 'pianta/gambo', etichetta: 'fine' }).giunti[0].pos.y).toBeCloseTo(0, 6);
  });

  it('una copia attaccata da una regola si sceglie allo stesso modo, tutte o una sola', () => {
    const fila: Libreria = {
      ...lib,
      Riga: dritta('Riga', 30, { aperture: [{ etichetta: 'g', quante: 3, direzione: 90 }] }),
      Pettine: oggetto('Pettine', { parti: [{ id: 'riga', oggetto: 'Riga' }], regole: [{ nome: 'denti', dove: { etichetta: 'g' }, cosa: 'S', come: { continuita: 'spigolo' } }] }),
    };
    const con2 = (parte: string): Risultato =>
      valuta({ ...fila, O: oggetto('O', { parti: [{ id: 'p', oggetto: 'Pettine' }], regole: [{ nome: 'r', dove: { parte, etichetta: 'fine' }, cosa: 'G' }] }) }, 'O');
    expect(con2('p/denti').giunti.filter((g) => g.regola === 'r')).toHaveLength(3);
    const uno = con2('p/denti.0.1').giunti.filter((g) => g.regola === 'r');
    expect(uno).toHaveLength(1);
    expect(uno[0].pos.x).toBeCloseTo(15, 6);
  });

  it('parte scritta male, etichetta che non c\'è, apertura numero 7, lato vuoto, tutto occupato', () => {
    const casi: Array<[object, RegExp]> = [
      [{ parte: 'piannta', etichetta: 'fine' }, /Cerca la parte «piannta».*ci sono: pianta/],
      [{ parte: 'foglia', etichetta: 'fine' }, /Cerca la parte «foglia»/],
      [{ parte: 'pianta/fogglia', etichetta: 'fine' }, /Sulla parte «pianta\/fogglia» non trova aperture/],
      [{ etichetta: 'punta' }, /Non trova aperture «punta».*ci sono: inizio, fine/],
      [{ parte: 'pianta', etichetta: 'fine', quali: [7] }, /apertura numero 7.*sono 2/],
      [{ parte: 'pianta', etichetta: 'fine', lato: 'sinistra' }, /Nessuna delle aperture che guarda è dal lato «sinistra»/],
      [{ parte: 'pianta', etichetta: 'fine', quali: 'interne' }, /nessuna è tra «interne»/],
    ];
    for (const [dove, atteso] of casi) {
      const r = con(dove);
      expect(r.giunti, JSON.stringify(dove)).toHaveLength(0);
      expect(r.problemi, JSON.stringify(dove)).toHaveLength(1);
      expect(r.problemi[0].testo, JSON.stringify(dove)).toMatch(atteso);
      expect(r.problemi[0].dove).toContain('regola «r»');
    }
    const due = valuta(
      { ...lib, O: oggetto('O', { parti: [{ id: 's', oggetto: 'S' }], regole: [{ nome: 'a', dove: { etichetta: 'fine' }, cosa: 'G' }, { nome: 'b', dove: { parte: 's', etichetta: 'fine' }, cosa: 'G' }] }) },
      'O',
    );
    expect(testi(due)).toContain('già tutte occupate');
  });

  it('scegliere "niente" non è un guasto, e i disegni di Gio restano senza problemi', () => {
    expect(con({ parte: 'pianta', etichetta: 'fine' }, { cosa: null }).problemi).toEqual([]);
    for (const d of DISEGNI) expect(valuta(d.libreria, d.radice).problemi, d.id).toEqual([]);
  });
});

describe('153 (G38) · due "non si toccano" si sommano, in qualsiasi ordine', () => {
  const T = dritta('T', 6, {
    forma: { punti: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 6 }] },
    etichette: ['testa'],
    passaggi: [{ tipo: 'allunga', valori: { di: { fisso: 3, caso: 2.8 } } }],
  });
  const n1 = { tipo: 'non-si-toccano', nome: 'n1', valori: { etichetta: 'testa', margine: 0, tentativi: 40 } };
  const n2 = { tipo: 'non-si-toccano', nome: 'n2', valori: { etichetta: 'foglia', margine: 0, tentativi: 40 } };
  const foglio = (passaggi: object[], seme: string): Risultato =>
    valuta(
      {
        T,
        F: { ...T, etichette: ['foglia'] },
        B: dritta('B', 90, { aperture: [{ etichetta: 'g', quante: 6, direzione: 90 }] }),
        C1: oggetto('C1', { parti: [{ id: 't', oggetto: 'T' }], regole: [{ nome: 'f', dove: { etichetta: 'inizio' }, cosa: 'F', come: { continuita: 'spigolo' } }] }),
        O: oggetto('O', { parti: [{ id: 'b', oggetto: 'B' }], regole: [{ nome: 'r', dove: { etichetta: 'g' }, cosa: 'C1' }], passaggi: passaggi as never }),
      },
      'O',
      { seme },
    );
  const toccano = (r: Risultato): number => {
    const teste = r.ingombri.filter((q) => q.etichetta === 'testa');
    let c = 0;
    for (let a = 0; a < teste.length; a++) {
      for (let b = 0; b < a; b++) c += Math.max(0, teste[a].raggio + teste[b].raggio - Math.hypot(teste[a].centro.x - teste[b].centro.x, teste[a].centro.y - teste[b].centro.y));
    }
    return c;
  };

  it('la seconda ricerca non disfa la prima, e quel che resta viene detto', () => {
    const semi = Array.from({ length: 16 }, (_, i) => `s${i}`);
    let senzaNiente = 0;
    for (const seme of semi) {
      if (toccano(foglio([], seme)) > 0.05) senzaNiente++;
      for (const ordine of [[n1, n2], [n2, n1]]) {
        const r = foglio(ordine, seme);
        if (toccano(r) > 0.05) expect(testi(r), seme).toContain('«testa»');
      }
    }
    // Without the search the heads do touch: the search is doing the work.
    expect(senzaNiente).toBeGreaterThan(semi.length / 2);
    const ancora = (ordine: object[]) => semi.filter((seme) => toccano(foglio(ordine, seme)) > 0.05).length;
    expect(ancora([n1, n2])).toBeLessThanOrEqual(1);
    expect(ancora([n2, n1])).toBeLessThanOrEqual(1);
  });

  it('due parti sciolte che si toccano vengono dette (prima tacevano)', () => {
    const r = valuta(
      { T, O: oggetto('O', { parti: [{ id: 'a', oggetto: 'T' }, { id: 'b', oggetto: 'T', x: 1 }], passaggi: [{ tipo: 'non-si-toccano', valori: { margine: 2 } }] }) },
      'O',
    );
    expect(testi(r)).toContain('«testa» tocca ancora');
  });

  it('una parte sciolta con un posto a caso viene rimescolata finché non tocca', () => {
    const r = valuta(
      {
        T: dritta('T', 6, { etichette: ['testa'] }),
        O: oggetto('O', {
          parti: [{ id: 'a', oggetto: 'T' }, { id: 'b', oggetto: 'T', x: { fisso: 0, caso: 40 }, y: { fisso: 0, caso: 40 } }],
          passaggi: [{ tipo: 'non-si-toccano', valori: { margine: 1, tentativi: 40 } }],
        }),
      },
      'O',
    );
    expect(r.problemi).toEqual([]);
    expect(toccano(r)).toBe(0);
  });
});

describe('155 (G41) · un comportamento del registro non cancella gli spigoli', () => {
  const conSpigolo = (passaggi: object[]): Libreria => ({
    L: {
      tipo: 'linea',
      nome: 'L',
      forma: { punti: [{ x: 0, y: 0 }, { x: 12, y: 8, continuita: 'spigolo' }, { x: 25, y: 0 }, { x: 40, y: 6 }] },
      passaggi: passaggi as never,
    },
  });
  const prima = gomito(valuta(conSpigolo([]), 'L').strokes[0].spine);

  it('"tira verso un lato": lo spigolo tiene il suo angolo a ogni forza', () => {
    expect(prima).toBeGreaterThan(85);
    for (const forza of [0.01, 0.05, 0.2, 0.8]) {
      const r = valuta(conSpigolo([{ tipo: 'tira-verso-un-lato', valori: { forza } }]), 'L');
      expect(r.problemi, String(forza)).toEqual([]);
      expect(gomito(r.strokes[0].spine), String(forza)).toBeCloseTo(prima, 0);
    }
  });

  it('la linea si piega comunque verso il lato, e parte dallo stesso punto', () => {
    const fine = (forza: number) => valuta(conSpigolo(forza ? [{ tipo: 'tira-verso-un-lato', valori: { forza, verso: 90 } }] : []), 'L').tratti[0].punti.at(-1)!;
    expect(fine(0.8).y).toBeGreaterThan(fine(0).y + 3);
    expect(valuta(conSpigolo([{ tipo: 'tira-verso-un-lato', valori: { forza: 0.8 } }]), 'L').tratti[0].punti[0]).toMatchObject({ x: 0, y: 0 });
  });

  it('una linea senza spigoli resta com\'era', () => {
    const liscia = (passaggi: object[]): Libreria => ({
      L: { tipo: 'linea', nome: 'L', forma: { punti: [{ x: 0, y: 0 }, { x: 12, y: 8 }, { x: 25, y: 0 }, { x: 40, y: 6 }] }, passaggi: passaggi as never },
    });
    const r = valuta(liscia([{ tipo: 'tira-verso-un-lato', valori: { forza: 0.3 } }]), 'L');
    expect(gomito(r.strokes[0].spine)).toBeLessThan(2.5);
  });
});

describe('89 (G31) · "liscio in curvatura" non crea un gomito dopo il nodo', () => {
  const famiglie = listCurveGenerators().map((d) => d.id);
  const pezzi: Libreria = {
    'mano-dritta': dritta('mano-dritta'),
    'mano-corta': dritta('mano-corta', 3),
    'mano-S': { tipo: 'linea', nome: 'mano-S', forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 6 }, { x: 20, y: 0 }, { x: 30, y: 5 }] } },
  };
  for (const f of famiglie) pezzi[f] = { tipo: 'linea', nome: f, forma: { famiglia: f } };
  const nomi = Object.keys(pezzi);

  it('ogni linea attaccata a ogni altra, per l\'inizio e per la fine: stessa direzione, stessa curvatura, nessun gomito nuovo', () => {
    expect(nomi.length).toBeGreaterThanOrEqual(11);
    let coppie = 0;
    for (const capo of ['inizio', 'fine'] as const) {
      for (const a of nomi) {
        for (const b of nomi) {
          const lib: Libreria = {
            A: pezzi[a],
            B: pezzi[b],
            O: oggetto('O', { parti: [{ id: 'a', oggetto: 'A' }], regole: [{ nome: 'r', dove: { parte: 'a', etichetta: 'fine' }, cosa: 'B', come: { continuita: 'liscio-in-curvatura', capo } }] }),
          };
          const r = valuta(lib, 'O');
          const [sa, sb] = r.strokes;
          const qui = `${a} → ${b} (${capo})`;
          const daSola = gomito(valuta(lib, 'B').strokes[0].spine);
          // No new elbow inside the attached line (the old proof looked at the knot only).
          expect(gomito(sb.spine) - daSola, qui).toBeLessThan(0.5);
          // At the knot: same direction and same curvature as the parent.
          const fineA = sa.spine[sa.spine.length - 1];
          const capoB = capo === 'inizio' ? sb.spine[0] : sb.spine[sb.spine.length - 1];
          const dirB = capo === 'inizio' ? direzione(capoB, 0) : direzione(capoB, 1) + Math.PI;
          expect(giro(direzione(fineA, 1), dirB), qui).toBeLessThan(0.01);
          const kB = capo === 'inizio' ? evalCubicCurvature(capoB, 0) : -evalCubicCurvature(capoB, 1);
          expect(Math.abs(evalCubicCurvature(fineA, 1) - kB), qui).toBeLessThan(1e-6);
          coppie++;
        }
      }
    }
    expect(coppie).toBe(2 * nomi.length * nomi.length);
  });

  it('la linea attaccata parte dove partiva, è lunga uguale e più in là tiene la sua forma, girata di poco', () => {
    const lib = (continuita: 'liscio' | 'liscio-in-curvatura', morbidezza = 1): Libreria => ({
      A: { tipo: 'linea', nome: 'A', forma: { famiglia: 'cesaro-curvature' } },
      B: pezzi['mano-S'],
      O: oggetto('O', { parti: [{ id: 'a', oggetto: 'A' }], regole: [{ nome: 'r', dove: { parte: 'a', etichetta: 'fine' }, cosa: 'B', come: { continuita, morbidezza } }] }),
    });
    const liscio = valuta(lib('liscio'), 'O').tratti[1].punti;
    const curvo = valuta(lib('liscio-in-curvatura'), 'O').tratti[1].punti;
    expect(curvo[0].x).toBeCloseTo(liscio[0].x, 6);
    expect(curvo[0].y).toBeCloseTo(liscio[0].y, 6);
    expect(lunghezza(curvo) / lunghezza(liscio)).toBeCloseTo(1, 2);
    // Past the short stretch the line is the same shape, carried by one small turn: the far
    // end and the point at two thirds are as far from each other as they were.
    const corda = (p: Array<{ x: number; y: number }>): number => {
      const meta = (lunghezza(p) * 2) / 3;
      let fatto = 0;
      let a = p[0];
      for (let i = 1; i < p.length && fatto < meta; i++) {
        const passo = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
        const f = Math.min(1, (meta - fatto) / Math.max(1e-12, passo));
        a = { x: p[i - 1].x + (p[i].x - p[i - 1].x) * f, y: p[i - 1].y + (p[i].y - p[i - 1].y) * f };
        fatto += passo;
      }
      const b = p[p.length - 1];
      return Math.hypot(b.x - a.x, b.y - a.y);
    };
    expect(Math.abs(corda(curvo) - corda(liscio))).toBeLessThan(0.05);
    const verso = (p: Array<{ x: number; y: number }>): number => Math.atan2(p[p.length - 1].y - p[p.length - 4].y, p[p.length - 1].x - p[p.length - 4].x);
    const girata = giro(verso(curvo), verso(liscio));
    expect(girata).toBeGreaterThan(1);
    expect(girata).toBeLessThanOrEqual(45.5);
    // A softer joint takes longer to come back to its own turning, so the line turns more; a tauter one less.
    const conMorbidezza = (m: number): number => giro(verso(valuta(lib('liscio-in-curvatura', m), 'O').tratti[1].punti), verso(valuta(lib('liscio', m), 'O').tratti[1].punti));
    expect(conMorbidezza(0.4)).toBeLessThan(girata);
  });
});

describe('velocità · un grafico letto a ogni punto della linea si prepara una volta sola', () => {
  it('lettoreDiGrafico dà gli stessi numeri di leggiGrafico, con ogni continuità', () => {
    const grafici = [
      grafico([[0, 0], [0.3, 2], [1, -1]]),
      [{ u: 0, v: 1, continuity: 'C2' as const }, { u: 0.4, v: 3, continuity: 'C1' as const }, { u: 0.7, v: 0, continuity: 'step' as const }, { u: 1, v: 2, continuity: 'C0' as const }],
      [{ u: 0.2, v: 5 }, { u: 0.8, v: -2, spanMode: 'smooth' as const }],
      [{ u: 0.5, v: 4 }],
      [],
    ];
    for (const g of grafici) {
      const leggi = lettoreDiGrafico(g, 7);
      for (let i = -2; i <= 22; i++) expect(leggi(i / 20)).toBe(leggiGrafico(g, i / 20, 7));
    }
  });
});

describe('84 (E26) · i modi C0, C1 e C2 di un nodo cambiano la curva (regola 3)', () => {
  // A graph as the page gives it at birth: straight spans, sharp knots.
  const nato = grafico([[0, 0], [0.5, 1], [1, 0]]);
  const letto = (g: typeof nato): number[] => [0.1, 0.3, 0.45, 0.55, 0.7, 0.9].map((u) => leggiGrafico(g, u));

  it('scegliendo C1 o C2 i due tratti accanto tornano ad "auto", e la curva cambia', () => {
    const spigolo = letto(continuitaAlNodo(nato, 1, 'C0'));
    const liscio = letto(continuitaAlNodo(nato, 1, 'C1'));
    const inCurvatura = letto(continuitaAlNodo(nato, 1, 'C2'));
    expect(spigolo).toEqual(letto(nato));
    expect(liscio).not.toEqual(spigolo);
    expect(inCurvatura).not.toEqual(spigolo);
    expect(inCurvatura).not.toEqual(liscio);
    const fatto = continuitaAlNodo(nato, 1, 'C1');
    expect(fatto.map((k) => k.spanMode)).toEqual(['auto', 'auto', 'linear']);
    expect(fatto.map((k) => k.continuity)).toEqual(['C0', 'C1', 'C0']);
  });

  it('un tratto messo a mano "a gradino" resta com\'è, e il grafico di partenza non viene toccato', () => {
    const conGradino = nato.map((k, i) => (i === 0 ? { ...k, spanMode: 'step' as const } : k));
    expect(continuitaAlNodo(conGradino, 1, 'C2').map((k) => k.spanMode)).toEqual(['step', 'auto', 'linear']);
    expect(nato.map((k) => k.spanMode)).toEqual(['linear', 'linear', 'linear']);
    // The value at the knot itself never moves.
    for (const modo of ['step', 'C0', 'C1', 'C2'] as const) expect(leggiGrafico(continuitaAlNodo(nato, 1, modo), 0.5)).toBeCloseTo(1, 9);
  });
});

describe('88 (G26) · le curve disegnate coi grafici restano tali dentro un fiore', () => {
  const chiavi = Object.keys(spineChains.DERIVATIVE_CHAIN_PRESETS);
  const intera = structuredClone(spineChains.DERIVATIVE_CHAIN_PRESETS[chiavi[chiavi.length - 1]].params) as { startAngleDeg: number; links: Array<{ lengthMm: number }> };
  const linea = (parametri: object): Libreria => ({ L: { tipo: 'linea', nome: 'L', forma: { famiglia: 'derivative-graph-chain', parametri: parametri as never } } });

  it('la catena di grafici è una famiglia del motore, e i suoi tratti arrivano alla famiglia', () => {
    expect(listCurveGenerators().map((d) => d.id)).toContain('derivative-graph-chain');
    const corta = structuredClone(intera);
    corta.links = corta.links.slice(0, 1);
    corta.links[0].lengthMm = 33;
    const r = valuta(linea(corta), 'L');
    expect(r.problemi).toEqual([]);
    // Before, the chain of 33 mm came out as long as the starting one, with no warning.
    expect(lunghezza(r.tratti[0].punti)).toBeCloseTo(33, 0);
    expect(lunghezza(r.tratti[0].punti)).toBeCloseTo(spineArcLength(generateCurve('derivative-graph-chain', corta, {}).spine), 0);
    expect(lunghezza(valuta(linea(intera), 'L').tratti[0].punti)).toBeGreaterThan(60);
  });

  it('anche da fuori, con un ritocco; e i punti di una spline arrivano uguali', () => {
    const corta = structuredClone(intera);
    corta.links = corta.links.slice(0, 1);
    corta.links[0].lengthMm = 33;
    const lib: Libreria = { ...linea(intera), O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L', ritocchi: { 'forma/links': corta.links } }] }) };
    const r = valuta(lib, 'O');
    expect(r.problemi).toEqual([]);
    expect(lunghezza(r.tratti[0].punti)).toBeCloseTo(33, 0);
    const punti = [{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 80, y: 10 }, { x: 120, y: 60 }];
    const hobby: Libreria = { H: { tipo: 'linea', nome: 'H', forma: { famiglia: 'hobby-spline', parametri: { waypoints: punti } } } };
    const dalRegistro = spineArcLength(generateCurve('hobby-spline', { waypoints: punti }, {}).spine);
    expect(lunghezza(valuta(hobby, 'H').tratti[0].punti) / dalRegistro).toBeCloseTo(1, 2);
    expect(dalRegistro).toBeGreaterThan(150);
  });

  it('un numero resta un Valore: cambia da una copia all\'altra, un elenco no', () => {
    const lib: Libreria = { L: { tipo: 'linea', nome: 'L', forma: { famiglia: 'cesaro-curvature', parametri: { lengthMm: { fisso: 30, caso: 10 } } } } };
    const lunghe = ['a', 'b', 'c', 'd'].map((seme) => Math.round(lunghezza(valuta(lib, 'L', seme).tratti[0].punti)));
    expect(new Set(lunghe).size).toBeGreaterThan(2);
  });
});

describe('146 (E39) · un raccordo "in curvatura" non arriva mai con uno spigolo', () => {
  const telaio = (x: number, y: number, a: number, curvatura: number): SocketFrame => ({
    pos: { x, y },
    tangent: { x: Math.cos(a), y: Math.sin(a) },
    curvature: curvatura,
    heightClass: 'free',
    continuity: 'G2',
  });

  it('tremila raccordi a caso: direzione giusta ai due capi sempre; dove la curvatura non riesce, lo si sa', () => {
    const rng = mulberry32(hashSeed('raccordi'));
    let veri = 0;
    let lisci = 0;
    for (let i = 0; i < 3000; i++) {
      const esce = telaio(0, 0, rng() * Math.PI * 2, (rng() * 2 - 1) * 0.3);
      const entra = telaio((rng() * 2 - 1) * 30, (rng() * 2 - 1) * 30, rng() * Math.PI * 2, 0);
      const curva = connectSocketsFair(esce, entra, 'G2');
      const ottenuta = achievedBridgeContinuity(curva, esce, entra);
      expect(ottenuta, `raccordo ${i}`).not.toBe('G0');
      if (ottenuta === 'G2') veri++;
      else lisci++;
    }
    expect(veri).toBeGreaterThan(1500);
    expect(lisci).toBeGreaterThan(0);
  });

  it('nella grammatica: il raccordo parte con la curvatura del padre, la linea attaccata continua il raccordo, e un ripiego viene detto', () => {
    const arco: Linea = dritta('A', 20, { passaggi: [{ tipo: 'piega', valori: { gradi: 60 } }] });
    const con = (angolo: number): Risultato =>
      valuta(
        { A: arco, B: dritta('B', 15), O: oggetto('O', { parti: [{ id: 'a', oggetto: 'A' }], regole: [{ nome: 'r', dove: { parte: 'a', etichetta: 'fine' }, cosa: 'B', come: { continuita: 'liscio-in-curvatura', distanza: 6, angolo } }] }) },
        'O',
      );
    const r = con(0);
    const padre = r.strokes.find((s) => s.id === 'O/a')!.spine;
    const ponte = r.strokes.find((s) => s.meta?.role === 'raccordo')!.spine;
    const figlia = r.strokes.find((s) => s.meta?.role === 'B')!.spine;
    expect(r.problemi).toEqual([]);
    // Parent → bridge: same direction, same curvature.
    expect(giro(direzione(padre[padre.length - 1], 1), direzione(ponte[0], 0))).toBeLessThan(0.01);
    expect(evalCubicCurvature(ponte[0], 0)).toBeCloseTo(evalCubicCurvature(padre[padre.length - 1], 1), 4);
    // Straight ahead of a curved line no single cubic can do it: the bridge is two curves, with no corner between them.
    expect(ponte).toHaveLength(2);
    expect(gomito(ponte)).toBeLessThan(0.01);
    // Bridge → attached line: same direction, same curvature.
    const arrivo = ponte[ponte.length - 1];
    expect(giro(direzione(arrivo, 1), direzione(figlia[0], 0))).toBeLessThan(0.01);
    expect(evalCubicCurvature(figlia[0], 0)).toBeCloseTo(evalCubicCurvature(arrivo, 1), 4);
    expect(gomito(figlia)).toBeLessThan(0.5);
    // Whatever the angle, the bridge never arrives with a corner; when the curvature gives way it is said.
    for (const angolo of [20, 60, 110, 170, -140]) {
      const q = con(angolo);
      const p = q.strokes.find((s) => s.meta?.role === 'raccordo')!.spine;
      const f = q.strokes.find((s) => s.meta?.role === 'B')!.spine;
      expect(giro(direzione(p[p.length - 1], 1), direzione(f[0], 0)), String(angolo)).toBeLessThan(0.01);
      expect(gomito(p), String(angolo)).toBeLessThan(0.01);
      for (const problema of q.problemi) expect(problema.testo).toContain('raccordo «liscio in curvatura»');
    }
  });
});

describe('145 (G25, E38) · un giunto G2 o G3 di una catena di grafici lo è davvero, o dice che cosa ha ottenuto', () => {
  const nodi = (valori: number[]) => valori.map((v, i) => ({ u: i / (valori.length - 1), v, continuity: 'C2' as const, spanMode: 'auto' as const }));
  const catena = (giunto: 'G1' | 'G2' | 'G3', secondo: 'angle' | 'curvature', altro: object = {}) =>
    spineChains.generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        { id: 'a', label: 'a', lengthMm: 40, driveOrder: 'curvature', scale: 1, knots: nodi([10, 30, 45]), joinContinuity: 'G1' },
        { id: 'b', label: 'b', lengthMm: 40, driveOrder: secondo, scale: 1, knots: secondo === 'angle' ? nodi([0, -20, -70]) : nodi([5, -20, 10]), joinContinuity: giunto, ...altro },
      ],
    });
  const salti = (r: ReturnType<typeof catena>): { curvatura: number; tasso: number } => {
    const b = r.linkBoundaries[0];
    return { curvatura: Math.abs(b.kappaRadMm - (b.prevKappaRadMm ?? 0)), tasso: Math.abs(b.dkappaDsRadMm2 - (b.prevDkappaDsRadMm2 ?? 0)) };
  };
  const fine = (r: ReturnType<typeof catena>) => r.telemetry[r.telemetry.length - 1];

  it('tratto guidato dall\'angolo: G1, G2 e G3 non danno più la stessa linea, e la curvatura non salta', () => {
    const [g1, g2, g3] = (['G1', 'G2', 'G3'] as const).map((g) => catena(g, 'angle'));
    // Before: the three joins drew the same line, with the same jump of about 50 °/cm.
    expect(salti(g1).curvatura).toBeGreaterThan(0.05);
    expect(salti(g2).curvatura).toBeLessThan(1e-6);
    expect(salti(g2).tasso).toBeGreaterThan(1e-4);
    expect(salti(g3).curvatura).toBeLessThan(1e-6);
    expect(salti(g3).tasso).toBeLessThan(1e-7);
    expect([g1, g2, g3].map((r) => r.linkBoundaries[0].achievedContinuity)).toEqual(['G1', 'G2', 'G3']);
    expect(Math.hypot(fine(g2).x - fine(g1).x, fine(g2).y - fine(g1).y)).toBeGreaterThan(0.1);
    // The link goes back to its own graph: same direction at the end, whatever the join.
    expect(fine(g2).thetaRad).toBeCloseTo(fine(g1).thetaRad, 6);
    expect(fine(g3).thetaRad).toBeCloseTo(fine(g1).thetaRad, 6);
    // And after the blend (5 mm) the direction along the link is the graph's again.
    const dopo = (r: ReturnType<typeof catena>) => r.telemetry.find((p) => p.linkIndex === 1 && p.sMm >= 40 + 6)!;
    expect(dopo(g3).thetaRad).toBeCloseTo(dopo(g1).thetaRad, 6);
  });

  it('tratto guidato dalla curvatura: chiesto G3, anche il tasso di curvatura continua', () => {
    const g2 = catena('G2', 'curvature');
    const g3 = catena('G3', 'curvature');
    expect(salti(g2).curvatura).toBeLessThan(1e-6);
    expect(salti(g2).tasso).toBeGreaterThan(1e-4);
    expect(g2.linkBoundaries[0].achievedContinuity).toBe('G2');
    expect(salti(g3).tasso).toBeLessThan(1e-7);
    expect(g3.linkBoundaries[0].achievedContinuity).toBe('G3');
  });

  it('dove la linea fa meno di quanto chiesto, il giunto lo dice (anche sul disegno)', () => {
    // The blend switched off: the join keeps only what the graph carries.
    const spenta = catena('G3', 'angle', { joinBlendMm: 0 });
    expect(spenta.linkBoundaries[0].joinContinuity).toBe('G3');
    expect(spenta.linkBoundaries[0].achievedContinuity).toBe('G1');
    // A graph left absolute: the direction itself jumps.
    const assoluta = spineChains.generateDerivativeChainSpine({
      startAngleDeg: 0,
      links: [
        { id: 'a', label: 'a', lengthMm: 40, driveOrder: 'curvature', scale: 1, knots: nodi([10, 30, 45]), joinContinuity: 'G1' },
        { id: 'b', label: 'b', lengthMm: 40, driveOrder: 'angle', scale: 1, knots: nodi([30, 0, -40]), joinContinuity: 'G2', anchorGraphToJoin: false },
      ],
    });
    expect(assoluta.linkBoundaries[0].achievedContinuity).toBe('G0');
    // Never shown higher than asked: a G1 join that happens to be smoother stays G1.
    for (const r of [catena('G1', 'angle'), catena('G1', 'curvature')]) expect(r.linkBoundaries[0].achievedContinuity).toBe('G1');
    // The badge on the drawing carries both: what was asked and what the line does.
    const guide = spenta.guides.filter((g) => g.kind === 'point' && g.role === 'junction');
    expect(guide).toHaveLength(1);
    expect(guide[0]).toMatchObject({ label: 'G3', junctionAchieved: 'G1' });
  });

  it('gli esempi della catena ottengono tutti quello che chiedono', () => {
    for (const [nome, esempio] of Object.entries(spineChains.DERIVATIVE_CHAIN_PRESETS)) {
      for (const b of spineChains.generateDerivativeChainSpine(esempio.params).linkBoundaries) expect(b.achievedContinuity, `${nome}, tratto ${b.linkIndex}`).toBe(b.joinContinuity);
    }
  });
});

describe('85 (E22) · cambiare il grafico che guida un tratto non cambia la curva', () => {
  const ORDINI: DerivativeDriveOrder[] = ['angle', 'curvature', 'curvature-rate', 'curvature-accel'];

  it('ogni esempio della catena, ogni tratto, verso ogni grafico: la linea resta entro 0,3 mm', () => {
    for (const [nome, esempio] of Object.entries(spineChains.DERIVATIVE_CHAIN_PRESETS)) {
      const prima = spineChains.generateDerivativeChainSpine(esempio.params);
      esempio.params.links.forEach((tratto, i) => {
        for (const ordine of ORDINI) {
          if (ordine === tratto.driveOrder) continue;
          const r = refitChainLink(esempio.params, i, ordine);
          const dopo = spineChains.generateDerivativeChainSpine(r.params);
          expect(r.withinTolerance, `${nome}, tratto ${i}, ${tratto.driveOrder} → ${ordine}: ${r.errorMm.toFixed(2)} mm`).toBe(true);
          expect(r.params.links[i].driveOrder).toBe(ordine);
          // The distance it reports is the distance of the drawing, measured again here.
          expect(spineDeviationMm(prima.telemetry, dopo.telemetry)).toBeLessThanOrEqual(0.3);
          // The chain given is not touched.
          expect(esempio.params.links[i].driveOrder).toBe(tratto.driveOrder);
        }
      });
    }
  });

  it('andata e ritorno (κ″ e poi κ): l\'occhiello resta un occhiello', () => {
    // Before: one click on κ″ and one on κ turned a loop of 288° into a spiral of 647°.
    const esempio = spineChains.DERIVATIVE_CHAIN_PRESETS['teardrop-loop'].params;
    const prima = spineChains.generateDerivativeChainSpine(esempio);
    const andata = refitChainLink(esempio, 0, 'curvature-accel');
    const ritorno = refitChainLink(andata.params, 0, 'curvature');
    const dopo = spineChains.generateDerivativeChainSpine(ritorno.params);
    expect(spineDeviationMm(prima.telemetry, dopo.telemetry)).toBeLessThan(0.6);
    const giro = (r: typeof prima) => Math.abs(r.telemetry[r.telemetry.length - 1].thetaRad - r.telemetry[0].thetaRad);
    expect(giro(dopo)).toBeCloseTo(giro(prima), 1);
  });

  it('quando un grafico non può ridisegnare la linea, lo dice con la distanza e non finge', () => {
    // Two knots only: a loop cannot be an angle graph with two knots.
    const esempio = spineChains.DERIVATIVE_CHAIN_PRESETS['teardrop-loop'].params;
    const r = refitChainLink(esempio, 0, 'angle', { maxKnots: 2 });
    expect(r.withinTolerance).toBe(false);
    expect(r.errorMm).toBeGreaterThan(1);
    expect(Number.isFinite(r.errorMm)).toBe(true);
  });
});

describe('86 (G24, E23) · "Sblocca nel Grafico Libero" dà la stessa curva', () => {
  const linee: Record<string, spineRules.PureSpineResult> = {
    getto: spineRules.generateStartJetSpine(),
    'getto con cinque onde': spineRules.generateStartJetSpine({ swayAmpDegPerCm: 80, swayCycles: 5, kappaRateDegPerCm2: 0, kappaAccelDegPerCm3: 0, lengthMm: 120 }),
    'legge estetica': spineRules.generateAestheticLawSpine(),
    elastica: spineRules.generateHeavyElasticaSpine(),
    'verso un punto': spineRules.generateHomingSteeringSpine(),
    'orbita di 320 mm': spineRules.generateHomingSteeringSpine({ maxLengthMm: 320, orbitBias: 1 }),
    ponte: spineRules.generateTwoEndBridgeSpine(),
    'ponte a due archi': spineRules.generateTwoEndBridgeSpine({ solver: 'biarc' }),
    'tratti di forma': spineRules.generateShapeTraitsSpine(),
    corridoio: spineRules.generateCorridorGlideSpine(),
    'corridoio di 320 mm': spineRules.generateCorridorGlideSpine({ lengthMm: 320 }),
  };
  const lungo = (r: { telemetry: spineRules.SpineTelemetryPoint[] }): number =>
    r.telemetry.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - r.telemetry[i].x, p.y - r.telemetry[i].y), 0);

  it('ogni metodo, dal grafico della curvatura e da quello del suo tasso: la linea resta entro 0,3 mm', () => {
    for (const [nome, linea] of Object.entries(linee)) {
      for (const chiesto of ['curvature', 'curvature-rate'] as const) {
        const r = unlockLineIntoChain(linea.telemetry, chiesto, { id: 'm', label: nome }, null, 'x');
        const dopo = spineChains.generateDerivativeChainSpine(r.params);
        expect(r.withinTolerance, `${nome}, ${chiesto}: ${r.errorMm.toFixed(2)} mm`).toBe(true);
        expect(spineDeviationMm(linea.telemetry, dopo.telemetry), nome).toBeLessThanOrEqual(0.3);
        // Before, a line of 320 mm came out 200 mm long.
        expect(Math.abs(lungo(dopo) - lungo(linea)), nome).toBeLessThan(0.3);
      }
    }
  });

  it('una linea più lunga di un tratto viene tagliata in più tratti, non accorciata', () => {
    const r = unlockLineIntoChain(linee['orbita di 320 mm'].telemetry, 'curvature', { id: 'm', label: 'orbita' }, null, 'x');
    expect(r.params.links).toHaveLength(2);
    for (const tratto of r.params.links) expect(tratto.lengthMm).toBeLessThanOrEqual(240);
    expect(r.params.links.reduce((s, l) => s + l.lengthMm, 0)).toBeCloseTo(lungo(linee['orbita di 320 mm']), 1);
  });

  it('usa il grafico chiesto quando tiene la linea, altrimenti quello che la tiene, e lo dice', () => {
    expect(unlockLineIntoChain(linee.getto.telemetry, 'curvature-rate', { id: 'm', label: 'g' }, null, 'x').order).toBe('curvature-rate');
    const difficile = unlockLineIntoChain(linee['corridoio di 320 mm'].telemetry, 'curvature-rate', { id: 'm', label: 'c' }, null, 'x');
    expect(fitChainToLine(linee['corridoio di 320 mm'].telemetry, 'curvature-rate', { id: 'm', label: 'c' }).withinTolerance).toBe(false);
    expect(difficile.order).not.toBe('curvature-rate');
    expect(difficile.withinTolerance).toBe(true);
  });

  it('la catena già costruita resta, e la linea le si aggiunge dopo con la sua forma', () => {
    const mia = structuredClone(spineChains.DERIVATIVE_CHAIN_PRESETS['chain-g2-g0-g3'].params);
    mia.links = mia.links.slice(0, 2);
    const primaDi = spineChains.generateDerivativeChainSpine(mia);
    const r = unlockLineIntoChain(linee.elastica.telemetry, 'curvature', { id: 'heavy-elastica', label: 'Da Elastica' }, mia, 'a1');
    expect(r.appended).toBe(true);
    expect(r.firstNewLink).toBe(2);
    expect(r.params.links.slice(0, 2)).toEqual(mia.links);
    expect(r.params.startAngleDeg).toBe(mia.startAngleDeg);
    const tutta = spineChains.generateDerivativeChainSpine(r.params);
    // What was there is where it was.
    const vecchia = tutta.telemetry.filter((p) => (p.linkIndex ?? 0) < 2);
    expect(spineDeviationMm(primaDi.telemetry, vecchia)).toBeLessThan(1e-6);
    // The new piece follows the direction of the chain (no corner) and has the shape of the line: same turning along it.
    const b = tutta.linkBoundaries.find((x) => x.linkIndex === 2)!;
    expect(Math.abs(b.thetaDeg - (b.prevThetaRad! * 180) / Math.PI)).toBeLessThan(1e-6);
    const nuova = tutta.telemetry.filter((p) => p.linkIndex === 2);
    const gira = (pp: spineRules.SpineTelemetryPoint[]) => pp[pp.length - 1].thetaRad - pp[0].thetaRad;
    expect(gira(nuova)).toBeCloseTo(gira(linee.elastica.telemetry), 2);
    expect(lungo({ telemetry: nuova })).toBeCloseTo(lungo(linee.elastica), 1);

    // Unlocking again from the same method replaces its piece instead of piling up a copy.
    const ancora = unlockLineIntoChain(linee.elastica.telemetry, 'curvature', { id: 'heavy-elastica', label: 'Da Elastica' }, r.params, 'a2');
    expect(ancora.params.links).toHaveLength(3);
    expect(ancora.params.links[2].id.startsWith(unlockedLinkPrefix('heavy-elastica'))).toBe(true);
    // From another method it is added after: pieces of different methods in one chain (87, in part).
    const poi = unlockLineIntoChain(linee.getto.telemetry, 'curvature', { id: 'start-jet', label: 'Da Getto' }, r.params, 'b1');
    expect(poi.params.links).toHaveLength(4);
    expect(poi.firstNewLink).toBe(3);
  });

  it('un esempio non toccato viene sostituito; una catena piena pure, perché non c\'è posto', () => {
    const r = unlockLineIntoChain(linee.getto.telemetry, 'curvature', { id: 'start-jet', label: 'Da Getto' }, null, 'x');
    expect(r.appended).toBe(false);
    expect(r.firstNewLink).toBe(0);
    const piena = structuredClone(spineChains.DERIVATIVE_CHAIN_PRESETS['chain-g2-g0-g3'].params);
    while (piena.links.length < 6) piena.links.push({ ...structuredClone(piena.links[0]), id: `in-piu-${piena.links.length}` });
    expect(unlockLineIntoChain(linee.getto.telemetry, 'curvature', { id: 'start-jet', label: 'Da Getto' }, piena, 'x').appended).toBe(false);
  });
});

describe('149 (G28) · cambiando famiglia la linea tiene lunghezza e direzione di partenza', () => {
  const famiglie = listCurveGenerators().map((d) => d.id);
  const lunga = (id: string, parametri: Record<string, unknown>): number => spineArcLength(generateCurve(id, parametri, {}).spine);
  const parteA = (id: string, parametri: Record<string, unknown>): number => {
    const c = generateCurve(id, parametri, {}).spine[0];
    return (Math.atan2(c.p1.y - c.p0.y, c.p1.x - c.p0.x) * 180) / Math.PI;
  };

  it('ogni famiglia dice qual è il suo numero per "quanto è lunga", qualunque nome gli dia', () => {
    for (const id of famiglie) expect(commonCurveParam(id, 'length'), id).not.toBeNull();
    expect(new Set(famiglie.map((id) => commonCurveParam(id, 'length'))).size).toBeGreaterThan(3);
    expect(commonCurveParam('start-jet', 'startAngle')).toBe('startAngleDeg');
    expect(commonCurveParam('heavy-elastica', 'startAngle')).toBe('rootAngleDeg');
    expect(commonCurveParam('hobby-spline', 'startAngle')).toBeNull();
    expect(commonCurveParam('famiglia-che-non-esiste', 'length')).toBeNull();
  });

  it('da un getto di 42 mm a 65°: ogni altra famiglia esce lunga 42 mm, e a 65° se ha una direzione di partenza', () => {
    for (const id of famiglie) {
      const tenuti = carryCommonCurveParams('start-jet', { lengthMm: 42, startAngleDeg: 65 }, id);
      // Before, the new family started from its own numbers: 38 to 147 mm instead of 42.
      expect(lunga(id, tenuti), id).toBeCloseTo(42, 0);
      if (commonCurveParam(id, 'startAngle')) expect(parteA(id, tenuti), id).toBeCloseTo(65, 0);
    }
  });

  it('da una famiglia che ha un\'ampiezza e non una lunghezza: conta la lunghezza sul foglio', () => {
    const partenza = { scaleMm: 30 };
    const sulFoglio = lunga('hobby-spline', partenza);
    for (const id of ['start-jet', 'shape-traits', 'cesaro-curvature', 'two-end-bridge']) {
      expect(lunga(id, carryCommonCurveParams('hobby-spline', partenza, id)), id).toBeCloseTo(sulFoglio, 0);
    }
    // A family resized whole keeps its shape: the two measures of the arch stay in the same ratio.
    const arco = carryCommonCurveParams('start-jet', { lengthMm: 42 }, 'shape-traits') as { spanMm: number; archHeightMm: number };
    const diSuo = Object.fromEntries(listCurveGenerators().find((d) => d.id === 'shape-traits')!.paramSchema.map((f) => [f.key, f.default])) as { spanMm: number; archHeightMm: number };
    expect(arco.archHeightMm / arco.spanMm).toBeCloseTo(diSuo.archHeightMm / diSuo.spanMm, 2);
  });

  it('un valore che cambia da una copia all\'altra passa com\'è, e niente viene inventato', () => {
    const cheVaria = { fisso: 50, caso: 10 };
    expect(carryCommonCurveParams('start-jet', { lengthMm: cheVaria }, 'aesthetic-law')).toMatchObject({ lengthMm: cheVaria });
    expect(carryCommonCurveParams('start-jet', { lengthMm: 42 }, 'famiglia-che-non-esiste')).toEqual({});
    // Only length and direction are carried: nothing else of the old family leaks into the new one.
    expect(Object.keys(carryCommonCurveParams('start-jet', { lengthMm: 42, swayCycles: 5 }, 'aesthetic-law')).sort()).toEqual(['lengthMm', 'startAngleDeg']);
  });

  it('nella pagina di prova: cambiare famiglia a una linea non le fa perdere lunghezza e direzione', () => {
    const lib: Libreria = { L: { tipo: 'linea', nome: 'L', forma: { famiglia: 'start-jet', parametri: { lengthMm: 42, startAngleDeg: 65 } } } };
    const riga = tutteLeRighe(lib, 'L').find((r) => r.indirizzo === 'forma/famiglia')!;
    const dopo = riga.scrivi(lib, 'heavy-elastica');
    const linea = dopo.L as Linea;
    expect('famiglia' in linea.forma && linea.forma.famiglia).toBe('heavy-elastica');
    expect('famiglia' in linea.forma && linea.forma.parametri).toMatchObject({ lengthMm: 42, rootAngleDeg: 65 });
    expect(lunghezza(valuta(dopo, 'L').tratti[0].punti)).toBeCloseTo(42, 0);
  });
});

describe('i tiri a caso restano fermi quando un pezzo diventa un oggetto a sé (chiesto dalla pagina nuova)', () => {
  // A stem with five openings; on each a twig that changes from copy to copy in every way the
  // engine can throw dice: a value "± a caso", a step with its own randomness, a family with a seed.
  const stelo: Linea = dritta('S', 60, { aperture: [{ etichetta: 'ramo', quante: 5, da: 0.15, a: 0.9, irregolarita: 40 }] });
  const rametto: Linea = {
    tipo: 'linea',
    nome: 'R',
    forma: { famiglia: 'start-jet', parametri: { lengthMm: { fisso: 14, caso: 6 }, swayAmpDegPerCm: 30 } },
    passaggi: [{ tipo: 'piega', valori: { gradi: { fisso: 20, caso: 40 } } }, { tipo: 'tremolio', valori: { forza: 0.4 } }],
    aperture: [{ etichetta: 'punta', quante: 1, da: 1, a: 1 }],
  };
  const foglia: Linea = dritta('F', 4, { passaggi: [{ tipo: 'piega', valori: { gradi: { fisso: 0, caso: 80 } } }] });
  const come = { angolo: { fisso: 40, caso: 25 }, distanza: 0 };
  const insieme: Libreria = {
    S: stelo,
    R: rametto,
    F: foglia,
    O: oggetto('O', {
      parti: [{ id: 's', oggetto: 'S' }],
      regole: [{ nome: 'rami', dove: { parte: 's', etichetta: 'ramo' }, cosa: 'R', come }],
    }),
  };
  /** The same drawing with the twig taken out into an object of its own, as "da qui è un pezzo" does. */
  const separato = (tiriDelPadre: boolean | undefined): Libreria => ({
    ...insieme,
    P: oggetto('P', { parti: [{ id: 'p', oggetto: 'R', ...(tiriDelPadre === undefined ? {} : { tiriDelPadre }) }] }),
    O: oggetto('O', {
      parti: [{ id: 's', oggetto: 'S' }],
      regole: [{ nome: 'rami', dove: { parte: 's', etichetta: 'ramo' }, cosa: 'P', come }],
    }),
  });
  const punti = (r: Risultato): number[][] => r.tratti.filter((t) => !t.costruzione).map((t) => t.punti.flatMap((p) => [p.x, p.y]));
  const scarto = (a: Risultato, b: Risultato): number => {
    const pa = punti(a);
    const pb = punti(b);
    if (pa.length !== pb.length) return Infinity;
    let peggio = 0;
    pa.forEach((t, i) => {
      if (t.length !== pb[i].length) peggio = Infinity;
      else t.forEach((v, j) => (peggio = Math.max(peggio, Math.abs(v - pb[i][j]))));
    });
    return peggio;
  };

  it('senza dirlo, separare il pezzo lo cambia: è il guasto', () => {
    expect(valuta(insieme, 'O').problemi).toEqual([]);
    expect(scarto(valuta(insieme, 'O'), valuta(separato(undefined), 'O'))).toBeGreaterThan(1);
  });

  it('con "tira come il padre" il disegno è lo stesso punto per punto, con ogni seme', () => {
    for (const seme of ['a', 'b', 'gio', '7']) {
      const prima = valuta(insieme, 'O', seme);
      const dopo = valuta(separato(true), 'O', seme);
      expect(dopo.problemi).toEqual([]);
      expect(scarto(prima, dopo), seme).toBeLessThan(1e-9);
      // The grain of the pen is thrown from the same dice too.
      expect(dopo.strokes.map((s) => s.seed)).toEqual(prima.strokes.map((s) => s.seed));
      // The copies keep their own names on the sheet: the piece is there, one level down.
      expect(dopo.copie.some((c) => c.percorso.endsWith('/p'))).toBe(true);
      expect(new Set(dopo.strokes.map((s) => s.id)).size).toBe(dopo.strokes.length);
    }
  });

  it('si può dire anche da fuori, e spento torna a tirare per conto suo', () => {
    const daFuori: Libreria = { ...separato(undefined), X: oggetto('X', { parti: [{ id: 'o', oggetto: 'O', ritocchi: { 'regole/rami/cosa/parte/p/tiriDelPadre': true } }] }) };
    const dentro: Libreria = { ...insieme, X: oggetto('X', { parti: [{ id: 'o', oggetto: 'O' }] }) };
    expect(valuta(daFuori, 'X').problemi).toEqual([]);
    expect(scarto(valuta(dentro, 'X'), valuta(daFuori, 'X'))).toBeLessThan(1e-9);
    expect(scarto(valuta(separato(false), 'O'), valuta(separato(undefined), 'O'))).toBeLessThan(1e-9);
  });

  it('quello che il pezzo porta con sé (una foglia in punta) tira ancora per conto suo, e resta fermo cambiando altro', () => {
    const conFoglia = (lib: Libreria, dove: 'O' | 'P'): Libreria => {
      const o = lib[dove] as Oggetto;
      const parte = dove === 'P' ? 'p' : 'rami';
      return { ...lib, [dove]: { ...o, regole: [...o.regole, { nome: 'foglie', dove: { parte, etichetta: 'punta' }, cosa: 'F', come: { angolo: { fisso: 0, caso: 60 } } }] } };
    };
    const dopo = valuta(conFoglia(separato(true), 'P'), 'O');
    expect(dopo.problemi).toEqual([]);
    // Five twigs, five leaves, all different from each other.
    const foglie = dopo.tratti.filter((t) => t.percorso.includes('foglie'));
    expect(foglie).toHaveLength(5);
    const angoli = foglie.map((t) => Math.round(Math.atan2(t.punti[t.punti.length - 1].y - t.punti[0].y, t.punti[t.punti.length - 1].x - t.punti[0].x) * 100));
    expect(new Set(angoli).size).toBeGreaterThan(3);
    // The twigs are where they were without leaves.
    const senza = valuta(separato(true), 'O');
    const rami = (r: Risultato) => ({ ...r, tratti: r.tratti.filter((t) => !t.percorso.includes('foglie')) });
    expect(scarto(rami(dopo) as Risultato, senza)).toBeLessThan(1e-9);
  });
});

describe('i tiri a caso restano fermi quando una catena di regole diventa un oggetto a sé (scritto dalla pagina nuova)', () => {
  // What the new page does with "da qui è un pezzo": the rules from one point on move into an
  // object of their own, which starts from a tiny invisible start, and one rule with the same name
  // takes their place and says `tiriDelPadre`.
  const punta = [{ etichetta: 'punta', quante: 1, da: 1, a: 1 }];
  const avvio: Linea = { tipo: 'linea', nome: 'Avvio', forma: { punti: [{ x: 0, y: 0 }, { x: 0.01, y: 0 }] }, aperture: punta };
  const pezzo: Linea = {
    tipo: 'linea',
    nome: 'R',
    forma: { famiglia: 'start-jet', parametri: { lengthMm: { fisso: 14, caso: 6 }, swayAmpDegPerCm: 30 } },
    passaggi: [{ tipo: 'piega', valori: { gradi: { fisso: 20, caso: 40 } } }, { tipo: 'tremolio', valori: { forza: 0.4 } }],
    aperture: punta,
  };
  const foglia: Linea = dritta('F', 6, { passaggi: [{ tipo: 'piega', valori: { gradi: { fisso: 0, caso: 80 } } }] });
  const gira = { angolo: { fisso: 25, caso: 30 } };
  const a = { nome: 'a', dove: { parte: 'avvio', etichetta: 'punta' }, cosa: 'R', come: gira };
  const b = { nome: 'b', dove: { parte: 'a', etichetta: 'punta' }, cosa: 'R', come: gira };
  const c = { nome: 'c', dove: { parte: 'b', etichetta: 'punta' }, cosa: 'F', come: gira };
  const base = { Avvio: avvio, R: pezzo, F: foglia };
  const insieme: Libreria = { ...base, O: oggetto('O', { parti: [{ id: 'avvio', oggetto: 'Avvio' }], regole: [a, b, c] }) };
  const separato = (tiriDelPadre: boolean | undefined): Libreria => ({
    ...base,
    P: oggetto('P', { parti: [{ id: 'avvio', oggetto: 'Avvio' }], regole: [{ ...b, dove: { parte: 'avvio', etichetta: 'punta' }, come: { continuita: 'liscio' } }, c] }),
    O: oggetto('O', {
      parti: [{ id: 'avvio', oggetto: 'Avvio' }],
      regole: [a, { nome: 'b', dove: b.dove, cosa: 'P', come: gira, ...(tiriDelPadre === undefined ? {} : { tiriDelPadre }) }],
    }),
  });
  /** The drawn lines, without the tiny starts; the start of the piece moves everything by its own hundredth of a millimetre. */
  const linee = (r: Risultato): { x: number; y: number }[][] => r.tratti.filter((t) => !t.costruzione && lunghezza(t.punti) > 1).map((t) => t.punti);
  const scarto = (p: Risultato, q: Risultato): number => {
    const lp = linee(p);
    const lq = linee(q);
    if (lp.length !== lq.length) return Infinity;
    let peggio = 0;
    lp.forEach((t, i) => {
      if (t.length !== lq[i].length) peggio = Infinity;
      else t.forEach((v, j) => (peggio = Math.max(peggio, Math.hypot(v.x - lq[i][j].x, v.y - lq[i][j].y))));
    });
    return peggio;
  };

  it('senza dirlo la catena separata cambia; con "tira come il padre" resta dov\'era, con ogni seme', () => {
    for (const seme of ['a', 'b', 'gio', '7']) {
      const prima = valuta(insieme, 'O', seme);
      expect(prima.problemi).toEqual([]);
      expect(linee(prima)).toHaveLength(3);
      const dopo = valuta(separato(true), 'O', seme);
      expect(dopo.problemi).toEqual([]);
      expect(scarto(prima, dopo), seme).toBeLessThan(0.05);
    }
    expect(scarto(valuta(insieme, 'O'), valuta(separato(undefined), 'O'))).toBeGreaterThan(1);
  });

  it('si può dire anche da fuori, con un ritocco', () => {
    const fuori = (lib: Libreria, ritocchi?: Record<string, unknown>): Libreria => ({ ...lib, X: oggetto('X', { parti: [{ id: 'o', oggetto: 'O', ...(ritocchi ? { ritocchi } : {}) }] }) });
    const prima = valuta(fuori(insieme), 'X');
    const dopo = valuta(fuori(separato(undefined), { 'regole/b/tiriDelPadre': true }), 'X');
    expect(dopo.problemi).toEqual([]);
    expect(scarto(prima, dopo)).toBeLessThan(0.05);
  });

  it('vale per la prima copia: su più aperture le altre tirano per conto loro e non vengono uguali', () => {
    const stelo: Linea = dritta('S', 60, { aperture: [{ etichetta: 'punta', quante: 4, da: 0.2, a: 0.9 }] });
    const lib: Libreria = {
      ...base,
      S: stelo,
      P: oggetto('P', { parti: [{ id: 'avvio', oggetto: 'Avvio' }], regole: [{ nome: 'b', dove: { parte: 'avvio', etichetta: 'punta' }, cosa: 'R', come: { continuita: 'liscio' } }] }),
      O: oggetto('O', { parti: [{ id: 's', oggetto: 'S' }], regole: [{ nome: 'b', dove: { parte: 's', etichetta: 'punta' }, cosa: 'P', come: { angolo: 40 }, tiriDelPadre: true }] }),
    };
    const r = valuta(lib, 'O');
    expect(r.problemi).toEqual([]);
    const rami = r.tratti.filter((t) => t.percorso.includes('/b') && lunghezza(t.punti) > 1);
    expect(rami).toHaveLength(4);
    expect(new Set(rami.map((t) => lunghezza(t.punti).toFixed(3))).size).toBe(4);
  });
});
