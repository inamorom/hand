/**
 * The one grammar of the sign editor (`src/core/grammatica`): five things,
 * one Valore, one address per variable, one precedence. These tests pin the
 * rules of the logic one by one; the drawings are in `grammatica-disegni`.
 */
import { describe, expect, it } from 'vitest';
import { evalCubicCurvature, evalCubicDeriv1 } from '../src/core';
import {
  GIUNTO_DI_PARTENZA,
  elencoPassaggi,
  fasce,
  grafico,
  leggiGrafico,
  lunghezza,
  pesiInPercento,
  registraPassaggio,
  scegli,
  togliPassaggio,
  val,
  valuta,
  type Contesto,
  type Libreria,
  type Linea,
  type Oggetto,
  type Risultato,
} from '../src/core/grammatica';

const ctx = (k = 0, n = 1, seme = 'a', percorso = 'x'): Contesto => ({ seme, percorso, ord: { k, n }, tentativo: 0 });
const GRADI = 180 / Math.PI;
const dritta = (nome: string, mm = 10, altro: Partial<Linea> = {}): Linea => ({
  tipo: 'linea',
  nome,
  forma: { punti: [{ x: 0, y: 0 }, { x: mm, y: 0 }] },
  ...altro,
});
const arco = (nome: string, mm: number, gradi: number, altro: Partial<Linea> = {}): Linea =>
  dritta(nome, 10, {
    passaggi: [
      { tipo: 'allunga', valori: { di: mm / 10 } },
      { tipo: 'piega', valori: { gradi } },
    ],
    ...altro,
  });
const oggetto = (nome: string, o: Partial<Oggetto>): Oggetto => ({ tipo: 'oggetto', nome, parti: [], regole: [], ...o });
const disegnati = (r: Risultato) => r.tratti.filter((t) => !t.costruzione);
const angolo = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.atan2(b.y - a.y, b.x - a.x) * GRADI;
const diff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin((a - b) / GRADI), Math.cos((a - b) / GRADI)) * GRADI);

describe('Valore: un solo modo di scrivere un numero', () => {
  it('fisso, a turno, per ordine, ad anello, a passi', () => {
    expect(val(3, ctx(), 'v')).toBe(3);
    expect(val(undefined, ctx(), 'v', 7)).toBe(7);
    expect(val({ fisso: 2 }, ctx(4, 9), 'v')).toBe(2);
    expect([0, 1, 2, 3].map((k) => val({ turno: [5, -180] }, ctx(k, 4), 'v'))).toEqual([5, -180, 5, -180]);
    const perOrdine = { ordine: grafico([[0, 0], [1, 360]]) };
    expect([0, 1, 2].map((k) => val(perOrdine, ctx(k, 3), 'v'))).toEqual([0, 180, 360]);
    // Ring: the last copy does not repeat the first.
    expect([0, 1, 2, 3].map((k) => val({ ...perOrdine, anello: true }, ctx(k, 4), 'v'))).toEqual([0, 90, 180, 270]);
    // By steps: the step stays the same however many copies there are.
    const aPassi = { passi: { da: 10, passo: -3, min: 2 } };
    expect([0, 1, 2, 3, 4].map((k) => val(aPassi, ctx(k, 5), 'v'))).toEqual([10, 7, 4, 2, 2]);
    expect([0, 1, 2].map((k) => val(aPassi, ctx(k, 50), 'v'))).toEqual([10, 7, 4]);
    expect(val({ passi: { da: 1, passo: 2, max: 4 } }, ctx(9, 10), 'v')).toBe(4);
    expect(val({ fisso: 2.4, intero: true }, ctx(), 'v')).toBe(2);
  });

  it('più o meno a caso: stabile, entro i limiti, una fila di numeri per variabile', () => {
    const v = { fisso: 10, caso: 2 };
    const a = val(v, ctx(), 'passaggi/piega/gradi');
    expect(val(v, ctx(), 'passaggi/piega/gradi')).toBe(a);
    expect(val(v, ctx(), 'passaggi/allunga/di')).not.toBe(a);
    expect(val(v, ctx(0, 1, 'b'), 'passaggi/piega/gradi')).not.toBe(a);
    expect(val(v, ctx(0, 1, 'a', 'y'), 'passaggi/piega/gradi')).not.toBe(a);
    const tanti = Array.from({ length: 400 }, (_, i) => val(v, ctx(0, 1, 'a', `p${i}`), 'v'));
    expect(Math.min(...tanti)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...tanti)).toBeLessThanOrEqual(12);
    const media = (t: number) =>
      Array.from({ length: 400 }, (_, i) => val({ fisso: 0, caso: 1, tendenza: t }, ctx(0, 1, 'a', `p${i}`), 'v')).reduce((m, x) => m + x, 0) / 400;
    expect(media(-1)).toBeLessThan(-0.4);
    expect(Math.abs(media(0))).toBeLessThan(0.12);
    expect(media(1)).toBeGreaterThan(0.4);
  });

  it('i grafici sono quelli dell\'editor condiviso: tratti dritti tra i nodi, fermi fuori', () => {
    const g = grafico([[0.2, 1], [0.6, 3], [1, -1]]);
    expect(leggiGrafico(g, 0)).toBeCloseTo(1, 9);
    expect(leggiGrafico(g, 0.4)).toBeCloseTo(2, 9);
    expect(leggiGrafico(g, 0.8)).toBeCloseTo(1, 9);
    expect(leggiGrafico(g, 1)).toBeCloseTo(-1, 9);
    const f = fasce([4, 8]);
    expect(leggiGrafico(f, 0.1)).toBeCloseTo(4, 9);
    expect(leggiGrafico(f, 0.5)).toBeCloseTo(6, 9);
    expect(leggiGrafico(f, 0.95)).toBeCloseTo(8, 9);
    // A knot can ask for another continuity: the same graph, smooth through its knots.
    const liscio = g.map((k) => ({ ...k, continuity: 'C2' as const, spanMode: 'auto' as const }));
    expect(leggiGrafico(liscio, 0.6)).toBeCloseTo(3, 6);
    expect(leggiGrafico(liscio, 0.4)).not.toBeCloseTo(2, 3);
  });

  it('Valore di una scelta: fisso, a turno, per ordine a fasce, a caso con i pesi in percentuale', () => {
    expect(scegli('A', ctx(), 's', 'Z')).toBe('A');
    expect(scegli(undefined, ctx(), 's', 'Z')).toBe('Z');
    expect([0, 1, 2].map((k) => scegli({ turno: ['A', 'B'] }, ctx(k, 3), 's', 'Z'))).toEqual(['A', 'B', 'A']);
    const fasceDi = { ordine: [[0.3, 'A'], [1, 'B']] as Array<[number, string]> };
    expect([0, 1, 2, 3].map((k) => scegli(fasceDi, ctx(k, 4), 's', 'Z'))).toEqual(['A', 'B', 'B', 'B']);
    const aCaso = { caso: [['A', 22], ['B', 1], [null, 2]] as Array<[string | null, number]> };
    const quante: Record<string, number> = { A: 0, B: 0, niente: 0 };
    for (let i = 0; i < 2000; i++) quante[scegli(aCaso, ctx(0, 1, 'a', `p${i}`), 's', null) ?? 'niente'] += 1;
    expect(quante.A / 2000).toBeGreaterThan(0.83);
    expect(quante.niente / 2000).toBeGreaterThan(0.05);
    expect(pesiInPercento(aCaso)!.map(([, p]) => Math.round(p))).toEqual([88, 4, 8]);
  });
});

describe('Linea: forma, passaggi, aperture, penna', () => {
  it('una linea da sola: un tratto di tipo Stroke, nero, con le due aperture che ci sono sempre', () => {
    const r = valuta({ L: dritta('L', 20) }, 'L');
    expect(r.problemi).toEqual([]);
    expect(r.strokes).toHaveLength(1);
    const s = r.strokes[0];
    expect(s.penId).toBe('s1-fineliner-308');
    expect(s.inkColor).toBe('#111214');
    expect(s.spine[0].p0).toEqual({ x: 0, y: 0 });
    expect(s.spine.at(-1)!.p3.x).toBeCloseTo(20, 9);
    expect(r.aperture.map((a) => [a.etichetta, a.numero, Math.round(a.pos.x), Math.round(a.dir * GRADI)])).toEqual([
      ['inizio', 1, 0, 180],
      ['fine', 1, 20, 0],
    ]);
  });

  it('Allunga e Piega: la lunghezza è quella chiesta, la linea gira quanto chiesto, la partenza non si muove', () => {
    const r = valuta({ A: arco('A', 40, 90) }, 'A');
    const t = r.tratti[0];
    expect(lunghezza(t.punti)).toBeCloseTo(40, 6);
    expect(t.punti[0]).toEqual({ x: 0, y: 0 });
    const s = r.strokes[0].spine;
    expect(diff(angolo(s[0].p0, s[0].p1), 0)).toBeLessThan(0.5);
    expect(diff(angolo(s.at(-1)!.p2, s.at(-1)!.p3), 90)).toBeLessThan(0.5);
    // A quarter of a circle of 40 mm: radius 40 / (π/2).
    const raggio = 40 / (Math.PI / 2);
    expect(s.at(-1)!.p3.x).toBeCloseTo(raggio, 1);
    expect(s.at(-1)!.p3.y).toBeCloseTo(raggio, 1);
  });

  it('Piega con il grafico "dove gira": sotto lo zero gira dall\'altra parte; il totale è la somma di tutto', () => {
    const esse: Linea = {
      ...dritta('S'),
      passaggi: [
        { tipo: 'allunga', valori: { di: 4 } },
        { tipo: 'piega', valori: { gradi: 120 }, grafici: { lungo: grafico([[0, 1], [0.5, 1], [0.5001, -1], [1, -1]]) } },
      ],
    };
    const s = valuta({ S: esse }, 'S').strokes[0].spine;
    // 60° one way, 60° back: it ends pointing where it started.
    expect(diff(angolo(s.at(-1)!.p2, s.at(-1)!.p3), 0)).toBeLessThan(1);
    expect(s.at(-1)!.p3.y).toBeGreaterThan(5);
  });

  it('Piega con uno spigolo: un angolo secco in un punto della linea, la spina si spezza lì', () => {
    const gomito: Linea = {
      ...dritta('G', 20),
      passaggi: [{ tipo: 'piega', valori: { gradi: 0 }, grafici: { spigoli: grafico([[0.5, 90]]) } }],
    };
    const r = valuta({ G: gomito }, 'G');
    const s = r.strokes[0].spine;
    expect(s).toHaveLength(2);
    expect(s[0].p3.x).toBeCloseTo(10, 6);
    expect(s[1].p3.x).toBeCloseTo(10, 6);
    expect(s[1].p3.y).toBeCloseTo(10, 6);
    expect(lunghezza(r.tratti[0].punti)).toBeCloseTo(20, 6);
  });

  it('continuità a ogni punto di forma: spigolo, liscio, liscio in curvatura', () => {
    const con = (c: 'spigolo' | 'liscio' | 'liscio-in-curvatura'): Linea => ({
      tipo: 'linea',
      nome: 'P',
      forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 6, continuita: c }, { x: 20, y: 0 }, { x: 30, y: 8 }] },
    });
    // Measured on the dense line, around the point (10, 6): how much the direction
    // jumps there, and how much the turning per millimetre changes across it.
    const salto = (c: 'spigolo' | 'liscio' | 'liscio-in-curvatura') => {
      const p = valuta({ P: con(c) }, 'P').tratti[0].punti;
      let i = 0;
      for (let k = 1; k < p.length; k++) if (Math.hypot(p[k].x - 10, p[k].y - 6) < Math.hypot(p[i].x - 10, p[i].y - 6)) i = k;
      const gira = (k: number) => diff(angolo(p[k], p[k + 1]), angolo(p[k - 1], p[k])) / Math.hypot(p[k + 1].x - p[k].x, p[k + 1].y - p[k].y);
      return { direzione: diff(angolo(p[i - 1], p[i]), angolo(p[i], p[i + 1])), curvatura: Math.abs(gira(i + 3) - gira(i - 3)) };
    };
    expect(salto('spigolo').direzione).toBeGreaterThan(20);
    expect(salto('liscio').direzione).toBeLessThan(4);
    expect(salto('liscio-in-curvatura').direzione).toBeLessThan(4);
    expect(salto('liscio-in-curvatura').curvatura).toBeLessThan(salto('liscio').curvatura / 2);
  });

  it('la forma può nascere da una famiglia del registro delle curve, con i parametri come Valori', () => {
    const daFamiglia: Linea = {
      tipo: 'linea',
      nome: 'F',
      forma: { famiglia: 'cesaro-curvature', parametri: { preset: 'euler-clothoid', lengthMm: { fisso: 40, caso: 10 } } },
    };
    const a = valuta({ F: daFamiglia }, 'F', 'a');
    const b = valuta({ F: daFamiglia }, 'F', 'b');
    expect(a.problemi).toEqual([]);
    const La = lunghezza(a.tratti[0].punti);
    const Lb = lunghezza(b.tratti[0].punti);
    expect(La).toBeGreaterThan(29);
    expect(La).toBeLessThan(51);
    expect(Math.abs(La - Lb)).toBeGreaterThan(0.01);
    const sbagliata = valuta({ F: { ...daFamiglia, forma: { famiglia: 'non-esiste' } } }, 'F');
    expect(sbagliata.problemi[0].testo).toContain('non-esiste');
  });

  it('gruppo di aperture: quante, da…a, direzione per ordine, a turno; il lato si legge dalla direzione', () => {
    const stelo = dritta('Stelo', 100, {
      aperture: [{ etichetta: 'rami', quante: 4, da: 20, a: 80, direzione: { turno: [50, -50] } }],
    });
    const rami = valuta({ Stelo: stelo }, 'Stelo').aperture.filter((a) => a.etichetta === 'rami');
    expect(rami.map((a) => Math.round(a.pos.x))).toEqual([20, 40, 60, 80]);
    expect(rami.map((a) => Math.round(a.dir * GRADI))).toEqual([50, -50, 50, -50]);
    expect(rami.map((a) => a.lato)).toEqual(['sinistra', 'destra', 'sinistra', 'destra']);
    expect(rami.map((a) => a.numero)).toEqual([1, 2, 3, 4]);
  });

  it('ritocco di una sola apertura del gruppo: posto, direzione, giunto', () => {
    const stelo = dritta('Stelo', 100, {
      aperture: [{ etichetta: 'rami', quante: 3, da: 0, a: 100, direzione: 90, singole: { 2: { dove: 30, direzione: -90 } } }],
    });
    const rami = valuta({ Stelo: stelo }, 'Stelo').aperture.filter((a) => a.etichetta === 'rami');
    expect(rami.map((a) => Math.round(a.pos.x))).toEqual([0, 30, 100]);
    expect(rami.map((a) => Math.round(a.dir * GRADI))).toEqual([90, -90, 90]);
  });

  it('Penna: nessuna = linea di costruzione; penna, colore, verso, tremolio del tratto stanno nella linea', () => {
    const lib: Libreria = {
      Base: dritta('Base', 30, { penna: { penna: 'nessuna' }, inizio: false, fine: false, aperture: [{ etichetta: 'qui', quante: 2 }] }),
      Segno: dritta('Segno', 10, { penna: { penna: 's2-pocket-brush', colore: '#1D4ED8', verso: 'indietro', tremolio: 0.2 } }),
      Tutto: oggetto('Tutto', { parti: [{ id: 'base', oggetto: 'Base' }], regole: [{ nome: 'segni', dove: { etichetta: 'qui' }, cosa: 'Segno', come: { angolo: 90 } }] }),
    };
    const r = valuta(lib, 'Tutto');
    expect(r.problemi).toEqual([]);
    expect(r.tratti.map((t) => t.costruzione)).toEqual([true, false, false]);
    expect(r.strokes).toHaveLength(2);
    expect(r.strokes[0]).toMatchObject({ penId: 's2-pocket-brush', inkColor: '#1D4ED8', direction: -1, penUpBefore: true, wobble: { normalAmpMm: 0.2 } });
    // The sheet's pen is the first step of the precedence.
    expect(valuta({ L: dritta('L') }, 'L', { penna: 's-bic-ballpoint', colore: '#000000' }).strokes[0]).toMatchObject({ penId: 's-bic-ballpoint', inkColor: '#000000' });
  });

  it('lungo la linea: lo spessore è il moltiplicatore della penna, con il suo Valore per copia', () => {
    const fine = dritta('Fine', 10, { lungo: { width: { grafico: grafico([[0, 1.2], [1, 0.8]]), scala: { turno: [1, 0.5] } } } });
    const lib: Libreria = {
      Fine: fine,
      Base: dritta('Base', 10, { penna: { penna: 'nessuna' }, inizio: false, fine: false, aperture: [{ etichetta: 'qui', quante: 2 }] }),
      Due: oggetto('Due', { parti: [{ id: 'base', oggetto: 'Base' }], regole: [{ nome: 'r', dove: { etichetta: 'qui' }, cosa: 'Fine' }] }),
    };
    const r = valuta(lib, 'Due');
    expect(r.strokes.map((s) => s.envelopes!.channels.width!.knots.map((k) => k.v))).toEqual([[1.2, 0.8], [0.6, 0.4]]);
  });
});

describe('Giunto: sul collegamento, sempre le stesse variabili', () => {
  const catena = (come: NonNullable<Oggetto['regole'][number]['come']>, primo = arco('A', 30, 60), secondo = arco('B', 30, -90)): Risultato =>
    valuta(
      {
        A: primo,
        B: secondo,
        AB: oggetto('AB', { parti: [{ id: 'a', oggetto: 'A' }], regole: [{ nome: 'poi', dove: { parte: 'a', etichetta: 'fine' }, cosa: 'B', come }] }),
      },
      'AB',
    );
  const alNodo = (r: Risultato) => {
    const a = r.strokes[0].spine.at(-1)!;
    const b = r.strokes.at(-1)!.spine[0];
    return {
      distanza: Math.hypot(a.p3.x - b.p0.x, a.p3.y - b.p0.y),
      angolo: diff(angolo(a.p2, a.p3), angolo(b.p0, b.p1)),
      velocita: [Math.hypot(evalCubicDeriv1(a, 1).x, evalCubicDeriv1(a, 1).y), Math.hypot(evalCubicDeriv1(b, 0).x, evalCubicDeriv1(b, 0).y)],
      curvatura: [evalCubicCurvature(a, 1), evalCubicCurvature(b, 0)],
    };
  };

  it('la partenza è il giunto che non fa niente: liscio, penna giù, distanza 0, angolo 0', () => {
    expect(GIUNTO_DI_PARTENZA).toMatchObject({ continuita: 'liscio', stacco: false, distanza: 0, angolo: 0, rispettoA: 'apertura', capo: 'inizio', morbidezza: 1 });
    const r = catena({});
    const n = alNodo(r);
    expect(n.distanza).toBeLessThan(1e-9);
    expect(n.angolo).toBeLessThan(1e-6);
    expect(r.strokes[1].penUpBefore).toBe(false);
    expect(r.giunti[0]).toMatchObject({ continuita: 'liscio', stacco: false, distanza: 0, apertura: 1, regola: 'poi' });
  });

  it('spigolo: l\'asse del disegno segue la direzione, con il suo angolo', () => {
    const n = alNodo(catena({ continuita: 'spigolo', angolo: 40 }, arco('A', 30, 60), dritta('B', 20)));
    expect(n.distanza).toBeLessThan(1e-9);
    expect(n.angolo).toBeCloseTo(40, 4);
  });

  it('liscio a pari velocità: la stessa velocità ai due lati del nodo', () => {
    const libero = alNodo(catena({ continuita: 'liscio' }));
    const pari = alNodo(catena({ continuita: 'liscio-pari-velocita' }));
    expect(pari.angolo).toBeLessThan(1e-6);
    expect(pari.velocita[1]).toBeCloseTo(pari.velocita[0], 6);
    expect(Math.abs(libero.velocita[1] - libero.velocita[0])).toBeGreaterThan(Math.abs(pari.velocita[1] - pari.velocita[0]));
  });

  it('liscio in curvatura: la stessa curvatura ai due lati del nodo', () => {
    const liscio = alNodo(catena({ continuita: 'liscio' }));
    const inCurvatura = alNodo(catena({ continuita: 'liscio-in-curvatura' }));
    expect(inCurvatura.angolo).toBeLessThan(1e-6);
    expect(Math.abs(liscio.curvatura[1] - liscio.curvatura[0])).toBeGreaterThan(0.05);
    expect(Math.abs(inCurvatura.curvatura[1] - inCurvatura.curvatura[0])).toBeLessThan(0.005);
  });

  it('morbidezza del raccordo: allunga o accorcia il braccio con cui la linea lascia il nodo', () => {
    const braccio = (r: Risultato) => Math.hypot(r.strokes[1].spine[0].p1.x - r.strokes[1].spine[0].p0.x, r.strokes[1].spine[0].p1.y - r.strokes[1].spine[0].p0.y);
    const uno = braccio(catena({}));
    expect(braccio(catena({ morbidezza: 2 }))).toBeCloseTo(uno * 2, 6);
    expect(braccio(catena({ morbidezza: 0.5 }))).toBeCloseTo(uno * 0.5, 6);
  });

  it('stacco di penna e distanza: lo spazio vuoto è del giunto', () => {
    const r = catena({ stacco: true, distanza: 3.5 });
    expect(alNodo(r).distanza).toBeCloseTo(3.5, 6);
    expect(r.strokes).toHaveLength(2);
    expect(r.strokes[1].penUpBefore).toBe(true);
    expect(r.tratti[0].legatoFine).toBe(false);
  });

  it('penna giù e una distanza: il raccordo lo disegna il motore, senza una variabile in più', () => {
    const r = catena({ distanza: 4, angolo: 30 });
    expect(r.strokes.map((s) => s.meta?.role)).toEqual(['A', 'raccordo', 'B']);
    const ponte = r.strokes[1].spine;
    expect(Math.hypot(ponte[0].p0.x - r.strokes[0].spine.at(-1)!.p3.x, ponte[0].p0.y - r.strokes[0].spine.at(-1)!.p3.y)).toBeLessThan(1e-9);
    expect(Math.hypot(ponte.at(-1)!.p3.x - r.strokes[2].spine[0].p0.x, ponte.at(-1)!.p3.y - r.strokes[2].spine[0].p0.y)).toBeLessThan(1e-9);
    expect(r.strokes.slice(1).every((s) => s.penUpBefore === false)).toBe(true);
  });

  it('angolo rispetto al foglio: 90° è verso l\'alto, comunque sia girata l\'apertura', () => {
    const r = catena({ continuita: 'spigolo', rispettoA: 'foglio', angolo: 90 }, arco('A', 30, 60), dritta('B', 20));
    const b = r.strokes[1].spine[0];
    expect(angolo(b.p0, b.p1)).toBeCloseTo(90, 6);
  });

  it('angolo rispetto all\'oggetto: un disegno attaccato storto tiene il suo "in su"', () => {
    const come = (rispettoA: 'oggetto' | 'foglio') => ({ continuita: 'spigolo' as const, rispettoA, angolo: 90 });
    const lib = (rispettoA: 'oggetto' | 'foglio'): Libreria => ({
      Terra: dritta('Terra', 20),
      Stelo: dritta('Stelo', 15),
      Ciuffo: oggetto('Ciuffo', {
        parti: [{ id: 'terra', oggetto: 'Terra' }],
        regole: [{ nome: 'stelo', dove: { parte: 'terra', etichetta: 'fine' }, cosa: 'Stelo', come: come(rispettoA) }],
      }),
      Pendio: arco('Pendio', 30, 60),
      Storto: oggetto('Storto', {
        parti: [{ id: 'pendio', oggetto: 'Pendio' }],
        regole: [{ nome: 'ciuffo', dove: { parte: 'pendio', etichetta: 'fine' }, cosa: 'Ciuffo', come: { continuita: 'spigolo' } }],
      }),
    });
    const stelo = (r: Risultato) => {
      const b = r.strokes.find((q) => q.id.endsWith('stelo.0.0'))!.spine[0];
      return angolo(b.p0, b.p1);
    };
    // Alone on the sheet the two readings agree.
    expect(stelo(valuta(lib('oggetto'), 'Ciuffo'))).toBeCloseTo(90, 6);
    // Hung on a slope that ends at 60°: the stem stays square to its own ground…
    expect(stelo(valuta(lib('oggetto'), 'Storto'))).toBeCloseTo(150, 4);
    // …while "rispetto al foglio" keeps pointing up on the paper.
    expect(stelo(valuta(lib('foglio'), 'Storto'))).toBeCloseTo(90, 6);
  });

  it('capo: l\'oggetto si può attaccare dalla sua fine', () => {
    const r = catena({ capo: 'fine', continuita: 'spigolo' }, dritta('A', 30), dritta('B', 20));
    const b = r.strokes[1].spine;
    expect(b.at(-1)!.p3.x).toBeCloseTo(30, 6);
    expect(b[0].p0.x).toBeCloseTo(50, 6);
  });

  it('valori al giunto (#26): lo spessore passa liscio da una linea alla prossima', () => {
    const lungo = (da: number, a: number) => ({ width: { grafico: grafico([[0, da], [1, a]]) } });
    const con = (valori: 'libero' | 'liscio') =>
      catena({ valori: { width: valori } }, dritta('A', 30, { lungo: lungo(0.6, 1.4) }), dritta('B', 30, { lungo: lungo(0.7, 1) }));
    expect(con('libero').strokes[1].solvedEnvelopeSplines).toBeUndefined();
    const legati = con('liscio').strokes;
    expect(legati[0].solvedEnvelopeSplines?.width).toBeDefined();
    expect(legati[1].solvedEnvelopeSplines?.width?.entryContinuity).toBe('C1');
  });

  it('un giunto che l\'apertura non ammette resta com\'è e viene detto, col motivo', () => {
    const a = dritta('A', 30, { fine: { continuitaPermesse: ['spigolo'] } });
    const r = catena({ continuita: 'liscio' }, a, dritta('B', 20));
    expect(r.strokes).toHaveLength(2);
    expect(r.giunti[0].continuita).toBe('liscio');
    expect(r.problemi).toHaveLength(1);
    expect(r.problemi[0].testo).toContain('non è tra quelli');
  });
});

describe('Regola e Oggetto: dove, cosa, come, quante volte', () => {
  const corona = (quante: number): Linea => ({
    ...dritta('Centro', 0.3),
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'corona', quante, da: 50, a: 50, direzione: { ordine: grafico([[0, 0], [1, 360]]), anello: true }, giunto: { stacco: true, distanza: 5 } }],
  });
  const fiore = (regole: Oggetto['regole'], quante = 8): Libreria => ({
    Centro: corona(quante),
    Raggio: dritta('Raggio', 10),
    Corto: dritta('Corto', 4),
    Fiore: oggetto('Fiore', { parti: [{ id: 'centro', oggetto: 'Centro' }], regole }),
  });
  const numeri = (r: Risultato, regola: string) => r.giunti.filter((g) => g.regola === regola).map((g) => g.apertura);

  it('Quali: tutte, una ogni N a partire da k, pari, dispari, elenco, prima, ultima, interne, tutte tranne', () => {
    const quali = (dove: Oggetto['regole'][number]['dove']) =>
      numeri(valuta(fiore([{ nome: 'r', dove: { etichetta: 'corona', ...dove }, cosa: 'Raggio' }]), 'Fiore'), 'r');
    expect(quali({})).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(quali({ quali: { ogni: 3, da: 2 } })).toEqual([2, 5, 8]);
    expect(quali({ quali: 'pari' })).toEqual([2, 4, 6, 8]);
    expect(quali({ quali: 'dispari' })).toEqual([1, 3, 5, 7]);
    expect(quali({ quali: [1, 3, 6] })).toEqual([1, 3, 6]);
    expect(quali({ quali: 'prima' })).toEqual([1]);
    expect(quali({ quali: 'ultima' })).toEqual([8]);
    expect(quali({ quali: 'interne' })).toEqual([2, 3, 4, 5, 6, 7]);
    expect(quali({ quali: [1, 3, 6], tranne: true })).toEqual([2, 4, 5, 7, 8]);
    // Side: read from the regular direction of the group (0° and 180° look along the line).
    expect(quali({ lato: 'sinistra' })).toEqual([2, 3, 4]);
    expect(quali({ lato: 'destra' })).toEqual([6, 7, 8]);
  });

  it('i numeri delle aperture non cambiano quando un\'altra regola ne occupa una; solo le libere si riempiono', () => {
    const r = valuta(
      fiore([
        { nome: 'uno', dove: { etichetta: 'corona', quali: [3] }, cosa: 'Corto' },
        { nome: 'pari', dove: { etichetta: 'corona', quali: 'pari' }, cosa: 'Raggio' },
        { nome: 'resto', dove: { etichetta: 'corona' }, cosa: 'Corto' },
      ]),
      'Fiore',
    );
    expect(numeri(r, 'uno')).toEqual([3]);
    expect(numeri(r, 'pari')).toEqual([2, 4, 6, 8]);
    expect(numeri(r, 'resto')).toEqual([1, 5, 7]);
  });

  it('Cosa è un Valore di scelta, anche "niente"', () => {
    const r = valuta(fiore([{ nome: 'r', dove: { etichetta: 'corona' }, cosa: { turno: ['Raggio', null, 'Corto', null] } }]), 'Fiore');
    expect(r.strokes.map((s) => s.meta?.role)).toEqual(['Centro', 'Raggio', 'Corto', 'Raggio', 'Corto']);
  });

  it('il giunto si scrive in tre gradini: il gruppo di aperture, la regola, questa sola copia; ogni variabile dice da quale viene', () => {
    const lib: Libreria = {
      ...fiore([
        { nome: 'r', dove: { etichetta: 'corona' }, cosa: 'Raggio', come: { distanza: 2 }, singoli: { 2: { 'giunto/distanza': 9 } } },
      ], 3),
      Fuori: oggetto('Fuori', { parti: [{ id: 'fiore', oggetto: 'Fiore', ritocchi: { 'regole/r/come/angolo': 15 } }] }),
    };
    const dentro = valuta(lib, 'Fiore', { spiega: true });
    expect(dentro.giunti.map((g) => g.distanza)).toEqual([2, 9, 2]);
    expect(dentro.giunti.map((g) => g.stacco)).toEqual([true, true, true]);
    // What nobody wrote has no step: it is at its starting value.
    expect(dentro.giunti[0].origine).toEqual({ stacco: 'apertura', distanza: 'regola' });
    expect(dentro.giunti[1].origine.distanza).toBe('copia');
    // "Spiega" names the place, not only the step: which group, which rule, which opening.
    const di = (percorso: string, variabile: string) =>
      dentro.valori.find((x) => x.percorso === percorso && x.indirizzo === `giunto/${variabile}`)!;
    expect(di('Fiore/r.0.0', 'stacco')).toMatchObject({ gradino: 'apertura', da: 'Linea «Centro», aperture «corona»' });
    expect(di('Fiore/r.0.0', 'distanza')).toMatchObject({ gradino: 'regola', da: 'Oggetto «Fiore», regola «r»' });
    expect(di('Fiore/r.0.1', 'distanza')).toMatchObject({ gradino: 'copia', valore: 9 });
    expect(di('Fiore/r.0.1', 'distanza').da).toBe('Oggetto «Fiore», regola «r», apertura 2 → giunto/distanza');
    expect(di('Fiore/r.0.0', 'angolo')).toMatchObject({ da: 'partenza' });
    expect(di('Fiore/r.0.0', 'angolo').gradino).toBeUndefined();
    // A retouch of the rule's joint from an outer object is still the step "regola", and says where it was written.
    const fuori = valuta(lib, 'Fuori', { spiega: true });
    expect(fuori.problemi).toEqual([]);
    expect(fuori.giunti[0].origine.angolo).toBe('regola');
    const angolo = fuori.valori.find((x) => x.indirizzo === 'giunto/angolo')!;
    expect(angolo.da).toBe('Oggetto «Fuori», parte «fiore» → regole/r/come/angolo');
    expect(diff(fuori.giunti[0].dir * GRADI, 15)).toBeLessThan(1e-6);
  });

  it('ritocchi per indirizzo: vince il più vicino alla copia, e sostituisce', () => {
    const lib: Libreria = {
      Linea: arco('Linea', 10, 0),
      Base: dritta('Base', 30, { penna: { penna: 'nessuna' }, inizio: false, fine: false, aperture: [{ etichetta: 'qui', quante: 3 }] }),
      Fila: oggetto('Fila', {
        parti: [{ id: 'base', oggetto: 'Base' }],
        regole: [
          {
            nome: 'r',
            dove: { etichetta: 'qui' },
            cosa: 'Linea',
            come: { continuita: 'spigolo', angolo: 90 },
            ritocchi: { 'passaggi/allunga/di': 2 },
            singoli: { 3: { 'passaggi/allunga/di': 5 } },
          },
        ],
      }),
      Sopra: oggetto('Sopra', { parti: [{ id: 'fila', oggetto: 'Fila', ritocchi: { 'regole/r/cosa/passaggi/allunga/di': 3, 'parte/base/aperture/qui/quante': 4 } }] }),
    };
    const lunghi = (r: Risultato) => disegnati(r).map((t) => Math.round(lunghezza(t.punti)));
    expect(lunghi(valuta(lib, 'Linea'))).toEqual([10]);
    expect(lunghi(valuta(lib, 'Fila'))).toEqual([20, 20, 50]);
    // From outside: the retouch enters the rule and replaces the rule's own; the single copy still wins.
    expect(lunghi(valuta(lib, 'Sopra'))).toEqual([30, 30, 50, 30]);
    expect(valuta(lib, 'Sopra').problemi).toEqual([]);
  });

  it('valori dell\'oggetto con un nome: un numero solo per copia, lo stesso in tutti i posti collegati', () => {
    const lib: Libreria = {
      Sopra: dritta('Sopra', 10),
      Sotto: dritta('Sotto', 10, { inizio: false, fine: false }),
      Doppio: oggetto('Doppio', {
        parti: [
          { id: 'sopra', oggetto: 'Sopra' },
          { id: 'sotto', oggetto: 'Sotto', y: -4 },
        ],
        valori: {
          larghezza: { valore: { fisso: 2, caso: 1 }, a: ['parte/sopra/passaggi/allunga/di', 'parte/sotto/passaggi/allunga/di'] },
        },
      }),
      Fila: oggetto('Fila', {
        parti: [{ id: 'primo', oggetto: 'Doppio' }],
        regole: [{ nome: 'poi', dove: { parte: 'primo', etichetta: 'fine' }, cosa: 'Doppio', volte: 5 }],
      }),
    };
    const coppie = (r: Risultato) => {
      const mm = (fine: string) => r.tratti.filter((t) => t.id.endsWith(fine)).map((t) => lunghezza(t.punti));
      return mm('/sopra').map((sopra, i) => [sopra, mm('/sotto')[i]]);
    };
    const r = valuta(lib, 'Fila');
    expect(r.problemi).toEqual([]);
    const fila = coppie(r);
    expect(fila).toHaveLength(6);
    // Inside each copy the two lines read the same number, random as it is…
    for (const [sopra, sotto] of fila) expect(sopra).toBeCloseTo(sotto, 6);
    // …and each copy draws its own.
    expect(new Set(fila.map(([sopra]) => sopra.toFixed(3))).size).toBeGreaterThan(3);
    for (const [sopra] of fila) expect(sopra).toBeGreaterThan(10 - 1e-6), expect(sopra).toBeLessThan(30 + 1e-6);

    // From outside the value has one address, `valori/<nome>`, and takes any Valore.
    const larghi = structuredClone(lib);
    (larghi.Fila as Oggetto).regole[0].ritocchi = { 'valori/larghezza': { ordine: grafico([[0, 1], [1, 3]]) } };
    (larghi.Fila as Oggetto).parti[0].ritocchi = { 'valori/larghezza': 1 };
    expect(coppie(valuta(larghi, 'Fila')).map(([sopra, sotto]) => [Math.round(sopra), Math.round(sotto)])).toEqual([
      [10, 10],
      [10, 10],
      [15, 15],
      [20, 20],
      [25, 25],
      [30, 30],
    ]);
    // A retouch nearer to the copy on one of the linked places still wins, and is the only one that moves.
    const unoSolo = structuredClone(lib);
    (unoSolo.Fila as Oggetto).parti[0].ritocchi = { 'parte/sotto/passaggi/allunga/di': 0.5 };
    const prima = coppie(valuta(unoSolo, 'Fila'))[0];
    expect(prima[1]).toBeCloseTo(5, 6);
    expect(prima[0]).toBeCloseTo(fila[0][0], 6);
    // A linked address that reaches nothing is said, like any retouch.
    const rotto = structuredClone(lib);
    (rotto.Doppio as Oggetto).valori!.larghezza.a.push('parte/sopra/passaggi/non-esiste/di');
    expect(valuta(rotto, 'Fila').problemi.some((q) => q.testo.includes('non-esiste'))).toBe(true);
  });

  it('un ritocco che non trova niente viene detto, non buttato in silenzio', () => {
    const lib: Libreria = {
      L: dritta('L'),
      O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L', ritocchi: { 'aperture/corona/quante': 3, 'passaggi/allunga/di': 2 } }] }),
    };
    const r = valuta(lib, 'O');
    expect(lunghezza(r.tratti[0].punti)).toBeCloseTo(20, 6);
    expect(r.problemi).toHaveLength(1);
    expect(r.problemi[0].testo).toContain('aperture/corona/quante');
    expect(r.problemi[0].dove).toContain('parte «l»');
  });

  it('Quante volte: la catena, 1:1, che alterna oggetti e giunti', () => {
    const lib: Libreria = {
      A: arco('A', 20, 40),
      B: dritta('B', 8),
      Catena: oggetto('Catena', {
        parti: [{ id: 'primo', oggetto: 'A' }],
        regole: [{ nome: 'poi', dove: { parte: 'primo', etichetta: 'fine' }, cosa: { turno: ['B', 'A'] }, volte: 6, come: { continuita: { turno: ['spigolo', 'liscio'] }, angolo: { turno: [30, 0] } } }],
      }),
    };
    const r = valuta(lib, 'Catena');
    expect(r.strokes.map((s) => s.meta?.role)).toEqual(['A', 'B', 'A', 'B', 'A', 'B', 'A']);
    // Rule 7: nothing shrinks unless asked.
    expect(r.tratti.filter((t) => t.linea === 'A').map((t) => lunghezza(t.punti).toFixed(6))).toEqual(Array(4).fill('20.000000'));
    expect(r.giunti.map((g) => g.continuita)).toEqual(['spigolo', 'liscio', 'spigolo', 'liscio', 'spigolo', 'liscio']);
    for (let i = 1; i < r.strokes.length; i++) {
      const a = r.strokes[i - 1].spine.at(-1)!.p3;
      const b = r.strokes[i].spine[0].p0;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
    }
    // `regole/<nome>/volte` is a variable like any other.
    const corta = valuta({ ...lib, Corta: oggetto('Corta', { parti: [{ id: 'c', oggetto: 'Catena', ritocchi: { 'regole/poi/volte': 2 } }] }) }, 'Corta');
    expect(corta.strokes).toHaveLength(3);
  });

  it('grandezza: parte da 1 e, dentro un\'altra copia, è geometria (0,5 dentro 0,5 misura 0,25)', () => {
    const lib: Libreria = {
      L: dritta('L', 40),
      Mezzo: oggetto('Mezzo', { parti: [{ id: 'l', oggetto: 'L', ritocchi: { 'oggetto/grandezza': 0.5 } }] }),
      Quarto: oggetto('Quarto', { grandezza: 0.5, parti: [{ id: 'm', oggetto: 'Mezzo' }] }),
    };
    expect(lunghezza(valuta(lib, 'L').tratti[0].punti)).toBeCloseTo(40, 6);
    expect(lunghezza(valuta(lib, 'Mezzo').tratti[0].punti)).toBeCloseTo(20, 6);
    expect(lunghezza(valuta(lib, 'Quarto').tratti[0].punti)).toBeCloseTo(10, 6);
  });

  it('Specchiato vale per ogni oggetto, a tutti i livelli, attorno alla direzione di attacco', () => {
    const lib: Libreria = {
      Stelo: arco('Stelo', 30, 50, { aperture: [{ etichetta: 'rami', quante: 2, da: 40, a: 80, direzione: 60 }] }),
      Foglia: arco('Foglia', 12, -70),
      Ramo: oggetto('Ramo', {
        parti: [{ id: 'stelo', oggetto: 'Stelo' }],
        regole: [{ nome: 'foglie', dove: { parte: 'stelo', etichetta: 'rami' }, cosa: 'Foglia', come: { continuita: 'spigolo', angolo: 10 } }],
      }),
      Specchio: oggetto('Specchio', { parti: [{ id: 'ramo', oggetto: 'Ramo', ritocchi: { 'oggetto/specchiato': true } }] }),
    };
    const dritto = valuta(lib, 'Ramo');
    const specchiato = valuta(lib, 'Specchio');
    expect(specchiato.problemi).toEqual([]);
    dritto.tratti.forEach((t, i) => {
      const s = specchiato.tratti[i];
      for (const k of [0, Math.floor(t.punti.length / 2), t.punti.length - 1]) {
        expect(s.punti[k].x).toBeCloseTo(t.punti[k].x, 6);
        expect(s.punti[k].y).toBeCloseTo(-t.punti[k].y, 6);
      }
    });
    // Left and right of the openings swap.
    expect(dritto.aperture.filter((a) => a.etichetta === 'rami').map((a) => a.lato)).toEqual(['sinistra', 'sinistra']);
    expect(specchiato.aperture.filter((a) => a.etichetta === 'rami').map((a) => a.lato)).toEqual(['destra', 'destra']);
  });

  it('ordine: una regola che attacca una cosa sola non è una ripetizione', () => {
    // Three stems on a base; each carries ONE head. The head's size goes by order:
    // it must follow the stems (first, middle, last), not restart at every stem.
    const lib: Libreria = {
      Base: dritta('Base', 60, { penna: { penna: 'nessuna' }, inizio: false, fine: false, aperture: [{ etichetta: 'qui', quante: 3 }] }),
      Stelo: dritta('Stelo', 20),
      Testa: dritta('Testa', 10),
      Fiore: oggetto('Fiore', {
        parti: [{ id: 'stelo', oggetto: 'Stelo' }],
        regole: [{ nome: 'testa', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Testa', ritocchi: { 'passaggi/allunga/di': { ordine: grafico([[0, 1], [1, 3]]) } } }],
      }),
      Prato: oggetto('Prato', { parti: [{ id: 'base', oggetto: 'Base' }], regole: [{ nome: 'fiori', dove: { etichetta: 'qui' }, cosa: 'Fiore', come: { continuita: 'spigolo', angolo: 90 } }] }),
    };
    const teste = disegnati(valuta(lib, 'Prato')).filter((t) => t.linea === 'Testa').map((t) => Math.round(lunghezza(t.punti)));
    expect(teste).toEqual([10, 20, 30]);
  });

  it('un\'apertura non visibile da fuori si ferma all\'oggetto che possiede la sua linea', () => {
    const lib: Libreria = {
      L: dritta('L', 10, { aperture: [{ etichetta: 'dentro', quante: 1, visibile: false }] }),
      O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L' }] }),
      P: oggetto('P', { parti: [{ id: 'o', oggetto: 'O' }] }),
    };
    expect(valuta(lib, 'O').aperture.map((a) => a.etichetta)).toContain('dentro');
    expect(valuta(lib, 'P').aperture.map((a) => a.etichetta)).toEqual(['inizio', 'fine']);
  });

  it('il seme è dell\'oggetto: un oggetto col suo seme non si rimescola quando cambia quello del foglio', () => {
    const lib: Libreria = {
      L: arco('L', 20, 0, { passaggi: [{ tipo: 'piega', valori: { gradi: { fisso: 0, caso: 90 } } }] }),
      Libero: oggetto('Libero', { parti: [{ id: 'l', oggetto: 'L' }] }),
      Fermo: oggetto('Fermo', { seme: 'mio', parti: [{ id: 'l', oggetto: 'L' }] }),
    };
    const fine = (radice: string, seme: string) => JSON.stringify(valuta(lib, radice, seme).strokes[0].spine.at(-1)!.p3);
    expect(fine('Libero', 'a')).not.toBe(fine('Libero', 'b'));
    expect(fine('Fermo', 'a')).toBe(fine('Fermo', 'b'));
  });

  it('cose che mancano o che non finiscono: dette, mai un errore', () => {
    const lib: Libreria = {
      L: dritta('L'),
      O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L' }, { id: 'x', oggetto: 'Manca' }], regole: [{ nome: 'r', dove: { etichetta: 'fine' }, cosa: 'Fantasma' }] }),
      Senza_fine: oggetto('Senza_fine', { parti: [{ id: 'l', oggetto: 'L' }], regole: [{ nome: 'ancora', dove: { parte: 'l', etichetta: 'fine' }, cosa: 'Senza_fine' }] }),
    };
    expect(valuta(lib, 'O').problemi.map((p) => p.testo).join(' ')).toMatch(/Manca.*Fantasma/);
    const r = valuta(lib, 'Senza_fine');
    expect(r.strokes.length).toBeGreaterThan(5);
    expect(r.problemi.at(-1)!.testo).toContain('troppi oggetti');
  });

  it('spiega: ogni valore calcolato dice dove è scritto (partenza, la cosa col suo nome, o il ritocco che l\'ha cambiato)', () => {
    const lib: Libreria = {
      L: arco('L', 20, 30),
      O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L', ritocchi: { 'passaggi/piega/gradi': 45 } }] }),
    };
    const v = valuta(lib, 'O', { spiega: true }).valori.filter((x) => x.percorso === 'O/l');
    const di = (indirizzo: string) => v.find((x) => x.indirizzo === indirizzo)!;
    expect(di('passaggi/piega/gradi')).toMatchObject({ valore: 45 });
    expect(di('passaggi/piega/gradi').da).toContain('parte «l»');
    expect(di('passaggi/piega/gradi').da).toBe('Oggetto «O», parte «l» → passaggi/piega/gradi');
    expect(di('passaggi/allunga/di')).toMatchObject({ valore: 2, da: 'Linea «L»' });
    expect(di('oggetto/grandezza')).toMatchObject({ valore: 1, da: 'partenza' });
    expect(valuta(lib, 'O').valori).toEqual([]);
  });
});

describe('Passaggi: un registro aperto, quattro posti', () => {
  it('ogni linea ha Allunga, Piega, Di lato e Tremolio della forma anche quando non sono scritti', () => {
    const lib: Libreria = {
      L: dritta('L', 10),
      O: oggetto('O', { parti: [{ id: 'l', oggetto: 'L', ritocchi: { 'passaggi/allunga/di': 3, 'passaggi/piega/gradi': 90, 'passaggi/tremolio/mm': 0.4 } }] }),
    };
    const r = valuta(lib, 'O');
    expect(r.problemi).toEqual([]);
    expect(lunghezza(r.tratti[0].punti)).toBeGreaterThan(29.5);
    expect(r.tratti[0].punti[0]).toEqual({ x: 0, y: 0 });
    expect(r.tratti[0].punti.at(-1)!.y).toBeGreaterThan(15);
  });

  it('i comportamenti del registro dei nodi sono passaggi di una linea così come sono; il capo attaccato non si muove', () => {
    const lib: Libreria = {
      Base: dritta('Base', 10, { penna: { penna: 'nessuna' }, inizio: false, fine: false, aperture: [{ etichetta: 'qui', quante: 1, da: 100, a: 100 }] }),
      Ramo: dritta('Ramo', 40, { passaggi: [{ tipo: 'tropism-vector', valori: { tx: 0, ty: 1, strength: { fisso: 1.2, caso: 0.2 } } }] }),
      Dritto: dritta('Dritto', 40),
      Pianta: oggetto('Pianta', { parti: [{ id: 'base', oggetto: 'Base' }], regole: [{ nome: 'r', dove: { etichetta: 'qui' }, cosa: { turno: ['Ramo'] }, come: { continuita: 'spigolo' } }] }),
    };
    const r = valuta(lib, 'Pianta');
    expect(r.problemi).toEqual([]);
    const p = disegnati(r)[0].punti;
    expect(p[0].x).toBeCloseTo(10, 9);
    expect(p[0].y).toBeCloseTo(0, 9);
    // Pulled towards the top of the sheet: the far end rises.
    expect(p.at(-1)!.y).toBeGreaterThan(5);
    expect(elencoPassaggi('linea').map((d) => d.tipo)).toEqual(expect.arrayContaining(['allunga', 'piega', 'di-lato', 'tremolio', 'tira-verso-un-lato', 'tropism-vector', 'vector-field-warp', 'curve-transform']));
  });

  it('un comportamento può dichiarare più posti: "tira verso un lato" su aperture e su giunto', () => {
    const def = elencoPassaggi().find((d) => d.tipo === 'tira-verso-un-lato')!;
    expect(def.posti).toEqual(['linea', 'aperture', 'giunto']);
    const tira = { tipo: 'tira-verso-un-lato', valori: { verso: 90, forza: 1 } };
    const lib: Libreria = {
      Stelo: dritta('Stelo', 30, { aperture: [{ etichetta: 'rami', quante: 2, direzione: { turno: [40, -40] }, passaggi: [tira] }] }),
      Foglia: dritta('Foglia', 8),
      SulleAperture: oggetto('SulleAperture', { parti: [{ id: 's', oggetto: 'Stelo' }], regole: [{ nome: 'r', dove: { etichetta: 'rami' }, cosa: 'Foglia' }] }),
      Stelo2: dritta('Stelo2', 30, { aperture: [{ etichetta: 'rami', quante: 2, direzione: { turno: [40, -40] } }] }),
      SulGiunto: oggetto('SulGiunto', { parti: [{ id: 's', oggetto: 'Stelo2' }], regole: [{ nome: 'r', dove: { etichetta: 'rami' }, cosa: 'Foglia', come: { passaggi: [{ ...tira, valori: { verso: 90, forza: 0.5 } }] } }] }),
    };
    const su = valuta(lib, 'SulleAperture');
    expect(su.problemi).toEqual([]);
    expect(su.giunti.map((g) => Math.round(g.dir * GRADI))).toEqual([90, 90]);
    expect(valuta(lib, 'SulGiunto').giunti.map((g) => Math.round(g.dir * GRADI))).toEqual([65, 25]);
  });

  it('il registro è aperto: un passaggio nuovo si aggiunge senza toccare il motore', () => {
    registraPassaggio({
      tipo: 'prova-alza',
      nome: 'Alza',
      descrizione: 'Alza la fine della linea.',
      posti: ['linea'],
      spazio: 'linea',
      valori: [{ chiave: 'mm', nome: 'quanto', unita: 'mm', partenza: 0 }],
      linea: (p, v) => p.map((q, i) => ({ ...q, y: q.y + (Number(v.mm) * i) / (p.length - 1) })),
    });
    try {
      const r = valuta({ L: dritta('L', 10, { passaggi: [{ tipo: 'prova-alza', valori: { mm: 4 } }] }) }, 'L');
      expect(r.problemi).toEqual([]);
      expect(r.strokes[0].spine.at(-1)!.p3.y).toBeCloseTo(4, 6);
    } finally {
      togliPassaggio('prova-alza');
    }
    const senza = valuta({ L: dritta('L', 10, { passaggi: [{ tipo: 'prova-alza' }] }) }, 'L');
    expect(senza.problemi[0].testo).toContain('non è nel registro');
    const fuoriPosto = valuta({ L: dritta('L', 10, { passaggi: [{ tipo: 'non-si-toccano' }] }) }, 'L');
    expect(fuoriPosto.problemi[0].testo).toContain('non agisce su');
  });

  it('passaggio d\'oggetto "non si toccano": una parte nuova che ne tocca un\'altra viene rimescolata', () => {
    const lib = (conPassaggio: boolean): Libreria => ({
      Terra: dritta('Terra', 36, { penna: { penna: 'nessuna' }, inizio: false, fine: false, aperture: [{ etichetta: 'qui', quante: 4, direzione: 90 }] }),
      Stelo: dritta('Stelo', 20),
      Testa: arco('Testa', 30, 330, { etichette: ['testa'] }),
      Fiore: oggetto('Fiore', {
        parti: [{ id: 'stelo', oggetto: 'Stelo', ritocchi: { 'passaggi/allunga/di': { fisso: 1.6, caso: 1 }, 'passaggi/piega/gradi': { fisso: 0, caso: 60 } } }],
        regole: [{ nome: 'testa', dove: { parte: 'stelo', etichetta: 'fine' }, cosa: 'Testa' }],
      }),
      Prato: oggetto('Prato', {
        parti: [{ id: 'terra', oggetto: 'Terra' }],
        regole: [{ nome: 'fiori', dove: { etichetta: 'qui' }, cosa: 'Fiore' }],
        passaggi: conPassaggio ? [{ tipo: 'non-si-toccano', valori: { etichetta: 'testa', margine: 1, tentativi: 40 } }] : [],
      }),
    });
    const sovrapposte = (r: Risultato) => {
      let somma = 0;
      const teste = r.ingombri.filter((i) => i.etichetta === 'testa');
      for (let i = 0; i < teste.length; i++) {
        for (let j = i + 1; j < teste.length; j++) {
          somma += Math.max(0, teste[i].raggio + teste[j].raggio - Math.hypot(teste[i].centro.x - teste[j].centro.x, teste[i].centro.y - teste[j].centro.y));
        }
      }
      return somma;
    };
    let prima = 0;
    let dopo = 0;
    for (const seme of ['a', 'b', 'c', 'd']) {
      prima += sovrapposte(valuta(lib(false), 'Prato', seme));
      dopo += sovrapposte(valuta(lib(true), 'Prato', seme));
    }
    expect(prima).toBeGreaterThan(1);
    expect(dopo).toBeLessThan(prima / 2);
  });
});
