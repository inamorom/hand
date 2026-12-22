/**
 * Il cerchio (Gio, 22/12): a point of a line may move in an area. Only that point moves: the
 * line adapts before and after it, and what follows stays where it was.
 */
import { describe, expect, it } from 'vitest';
import { indirizzoNoto, lunghezza, valuta, type AperturaPosata, type Libreria, type Linea, type Oggetto, type Regola, type Risultato, type Tratto } from '../src/core/grammatica';

const GRADI = 180 / Math.PI;

/** A bent line as the new page writes its moves: 10 mm stretched and turned a little at a time. */
const curva = (nome: string, mm: number, gradi: number, altro: Partial<Linea> = {}): Linea => ({
  tipo: 'linea',
  nome,
  forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
  passaggi: [{ tipo: 'allunga', valori: { di: mm / 10 } }, { tipo: 'piega', valori: { gradi } }],
  ...altro,
});
const avvio: Linea = { tipo: 'linea', nome: 'Avvio', penna: { penna: 'nessuna' }, forma: { punti: [{ x: 0, y: 0 }, { x: 0.01, y: 0 }] }, inizio: false };
const mossa = (nome: string, dopo: string, cosa: string, altro: Partial<Regola> = {}): Regola => ({ nome, dove: { parte: dopo, etichetta: 'fine', quali: 'ultima' }, cosa, ...altro });

/** A sign of four moves, one after the other without lifting the pen, and a little star at the end that hangs with the pen lifted. */
const BASE: Libreria = {
  Avvio: avvio,
  A: curva('A', 46, -40),
  B: curva('B', 40, 82),
  C: curva('C', 34, -60),
  D: curva('D', 30, 44),
  Punto: { tipo: 'linea', nome: 'Punto', forma: { punti: [{ x: 0, y: 0 }, { x: 0.6, y: 0 }] } },
};
const segno = (ritocchi: Record<string, Record<string, unknown>> = {}, altre: Regola[] = []): Oggetto => ({
  tipo: 'oggetto',
  nome: 'Segno',
  parti: [{ id: 'avvio', oggetto: 'Avvio', angolo: 90 }],
  regole: [
    mossa('a', 'avvio', 'A', { ritocchi: ritocchi.a }),
    mossa('b', 'a', 'B', { ritocchi: ritocchi.b }),
    mossa('c', 'b', 'C', { ritocchi: ritocchi.c }),
    mossa('d', 'c', 'D', { ritocchi: ritocchi.d }),
    mossa('p', 'd', 'Punto', { come: { stacco: true, distanza: 2 } }),
    ...altre,
  ],
});
const disegna = (o: Oggetto, seme = 'gio', lib: Libreria = BASE): Risultato => valuta({ ...lib, Segno: o }, 'Segno', seme);
const tratto = (r: Risultato, regola: string): Tratto => r.tratti.find((t) => t.percorso.endsWith(`/${regola}.0.0`)) as Tratto;
const fine = (r: Risultato, regola: string): AperturaPosata => r.aperture.find((a) => a.percorso.endsWith(`/${regola}.0.0`) && a.etichetta === 'fine') as AperturaPosata;
const dista = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Largest distance between two lines, point by point (Infinity when they have not the same points). */
const scarto = (a: Tratto, b: Tratto): number => (a.punti.length !== b.punti.length ? Infinity : Math.max(...a.punti.map((p, i) => dista(p, b.punti[i]))));
/** Direction of a line at its start or at its end, degrees, over its first or last two points. */
const direzione = (t: Tratto, allaFine = false): number => {
  const n = t.punti.length;
  const [p, q] = allaFine ? [t.punti[n - 2], t.punti[n - 1]] : [t.punti[0], t.punti[1]];
  return Math.atan2(q.y - p.y, q.x - p.x) * GRADI;
};
const giro = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);
const SEMI = Array.from({ length: 30 }, (_, i) => `tiro ${i}`);

describe('il cerchio: un punto si sposta nella sua area', () => {
  const senza = disegna(segno());
  const conCerchio = segno({ b: { 'aperture/fine/area': 6 } });

  it('senza cerchio, o con un cerchio largo zero, il disegno è quello di prima', () => {
    expect(senza.problemi).toEqual([]);
    const zero = disegna(segno({ b: { 'aperture/fine/area': 0 } }));
    expect(zero.problemi).toEqual([]);
    for (const m of ['a', 'b', 'c', 'd', 'p']) expect(scarto(tratto(zero, m), tratto(senza, m)), m).toBe(0);
    expect(fine(zero, 'b').naturale).toBeUndefined();
  });

  it('il punto resta nel suo cerchio e lo usa; "dove sarebbe" è il punto del disegno senza cerchi', () => {
    const lontani: number[] = [];
    for (const seme of SEMI) {
      const r = disegna(conCerchio, seme);
      expect(r.problemi, seme).toEqual([]);
      const punto = fine(r, 'b');
      expect(punto.naturale, seme).toBeDefined();
      expect(dista(punto.naturale?.pos ?? { x: NaN, y: NaN }, fine(senza, 'b').pos), seme).toBeLessThan(1e-9);
      const d = dista(punto.pos, fine(senza, 'b').pos);
      expect(d, seme).toBeLessThanOrEqual(6.05);
      lontani.push(d);
      // The line really ends on the point, and the next one really starts there.
      expect(dista(tratto(r, 'b').punti[tratto(r, 'b').punti.length - 1], punto.pos), seme).toBeLessThan(0.05);
      expect(dista(tratto(r, 'c').punti[0], punto.pos), seme).toBeLessThan(0.05);
    }
    expect(Math.max(...lontani)).toBeGreaterThan(4);
    expect(new Set(lontani.map((d) => d.toFixed(3))).size).toBeGreaterThan(25);
  });

  it('si muove solo quel punto: quello che c\'è prima è identico, quello che segue non si sposta', () => {
    for (const seme of SEMI) {
      const r = disegna(conCerchio, seme);
      expect(scarto(tratto(r, 'a'), tratto(senza, 'a')), seme).toBe(0);
      expect(scarto(tratto(r, 'd'), tratto(senza, 'd')), seme).toBeLessThan(0.05);
      expect(scarto(tratto(r, 'p'), tratto(senza, 'p')), seme).toBeLessThan(0.05);
      // The two lines beside the point keep their far ends: where the first starts, where the second arrives.
      expect(dista(tratto(r, 'b').punti[0], tratto(senza, 'b').punti[0]), seme).toBe(0);
      expect(dista(fine(r, 'c').pos, fine(senza, 'c').pos), seme).toBeLessThan(0.05);
      expect(giro(direzione(tratto(r, 'b')), direzione(tratto(senza, 'b'))), seme).toBeLessThan(0.5);
      expect(giro(direzione(tratto(r, 'c'), true), direzione(tratto(senza, 'c'), true)), seme).toBeLessThan(0.5);
    }
  });

  it('nessuno spigolo: la linea passa per il punto spostato con la direzione che aveva', () => {
    for (const seme of SEMI) {
      const r = disegna(conCerchio, seme);
      const arriva = direzione(tratto(r, 'b'), true);
      const riparte = direzione(tratto(r, 'c'));
      expect(giro(arriva, riparte), seme).toBeLessThan(3);
      expect(giro(arriva, direzione(tratto(senza, 'b'), true)), seme).toBeLessThan(3);
      // And no corner inside the two lines either: no two neighbouring steps turn by more than a few degrees.
      for (const m of ['b', 'c']) {
        const p = tratto(r, m).punti;
        let peggio = 0;
        for (let i = 2; i < p.length; i++) {
          const a = Math.atan2(p[i - 1].y - p[i - 2].y, p[i - 1].x - p[i - 2].x) * GRADI;
          const b = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x) * GRADI;
          peggio = Math.max(peggio, giro(a, b));
        }
        expect(peggio, `${seme} ${m}`).toBeLessThan(6);
      }
    }
  });

  it('tre cerchi su tre punti di fila: ognuno nel suo, e l\'ultimo punto del segno non si muove', () => {
    const tre = segno({ a: { 'aperture/fine/area': 8 }, b: { 'aperture/fine/area': 6 }, c: { 'aperture/fine/area': 5 } });
    for (const seme of SEMI) {
      const r = disegna(tre, seme);
      expect(r.problemi, seme).toEqual([]);
      for (const [m, raggio] of [['a', 8], ['b', 6], ['c', 5]] as const) {
        expect(dista(fine(r, m).pos, fine(senza, m).pos), `${seme} ${m}`).toBeLessThanOrEqual(raggio + 0.1);
        expect(dista(fine(r, m).naturale?.pos ?? { x: NaN, y: NaN }, fine(senza, m).pos), `${seme} ${m}`).toBeLessThan(0.1);
      }
      expect(dista(fine(r, 'd').pos, fine(senza, 'd').pos), seme).toBeLessThan(0.1);
      expect(scarto(tratto(r, 'p'), tratto(senza, 'p')), seme).toBeLessThan(0.1);
    }
  });

  it('la forma dell\'area: di traverso, lungo la linea, più o meno verso il centro', () => {
    const base = fine(senza, 'b');
    const lungo = (r: Risultato): number => {
      const p = fine(r, 'b').pos;
      return (p.x - base.pos.x) * Math.cos(base.tangente) + (p.y - base.pos.y) * Math.sin(base.tangente);
    };
    const diLato = (r: Risultato): number => {
      const p = fine(r, 'b').pos;
      return -(p.x - base.pos.x) * Math.sin(base.tangente) + (p.y - base.pos.y) * Math.cos(base.tangente);
    };
    const traverso = SEMI.map((s) => disegna(segno({ b: { 'aperture/fine/area': 6, 'aperture/fine/areaSchiacciata': 1 } }), s));
    expect(Math.max(...traverso.map((r) => Math.abs(lungo(r))))).toBeLessThan(0.3);
    expect(Math.max(...traverso.map((r) => Math.abs(diLato(r))))).toBeGreaterThan(3);
    const perLungo = SEMI.map((s) => disegna(segno({ b: { 'aperture/fine/area': 6, 'aperture/fine/areaSchiacciata': -1 } }), s));
    expect(Math.max(...perLungo.map((r) => Math.abs(diLato(r))))).toBeLessThan(0.3);
    expect(Math.max(...perLungo.map((r) => Math.abs(lungo(r))))).toBeGreaterThan(3);
    // Near the centre more often, or anywhere: the mean distance says which.
    const tanti = Array.from({ length: 150 }, (_, i) => `t${i}`);
    const media = (alCentro: number): number =>
      tanti.reduce((somma, s) => somma + dista(fine(disegna(segno({ b: { 'aperture/fine/area': 6, 'aperture/fine/areaAlCentro': alCentro } }), s), 'b').pos, base.pos), 0) / tanti.length;
    const ovunque = media(0);
    const versoIlCentro = media(1);
    const moltoAlCentro = media(3);
    expect(ovunque).toBeGreaterThan(3.6);
    expect(ovunque).toBeLessThan(4.4);
    expect(versoIlCentro).toBeGreaterThan(2.6);
    expect(versoIlCentro).toBeLessThan(3.4);
    expect(moltoAlCentro).toBeLessThan(versoIlCentro - 0.5);
  });

  it('la portata: la linea si adatta solo fin lì, prima e dopo', () => {
    const corta = segno({ b: { 'aperture/fine/area': 6, 'aperture/fine/areaPortata': 10 } });
    for (const seme of SEMI.slice(0, 12)) {
      const r = disegna(corta, seme);
      expect(r.problemi, seme).toEqual([]);
      const [b, b0] = [tratto(r, 'b'), tratto(senza, 'b')];
      const [c, c0] = [tratto(r, 'c'), tratto(senza, 'c')];
      expect(b.punti.length).toBe(b0.punti.length);
      // Along B, more than 10 mm before its end nothing has moved; along C, more than 10 mm after its start it is back.
      const L = lunghezza(b0.punti);
      let s = 0;
      b0.punti.forEach((p, i) => {
        if (i > 0) s += dista(p, b0.punti[i - 1]);
        if (s < L - 10.01) expect(dista(b.punti[i], p), `${seme} B ${i}`).toBe(0);
      });
      s = 0;
      c0.punti.forEach((p, i) => {
        if (i > 0) s += dista(p, c0.punti[i - 1]);
        if (s > 10.5) expect(dista(c.punti[i], p), `${seme} C ${i}`).toBeLessThan(0.05);
      });
      expect(dista(fine(r, 'b').pos, fine(senza, 'b').pos), seme).toBeLessThanOrEqual(6.05);
    }
  });

  it('il cerchio è in millimetri sul foglio: una copia grande il doppio ha il cerchio grande il doppio', () => {
    const doppio = (cerchio: number): Libreria => ({
      ...BASE,
      Segno: segno({ b: cerchio ? { 'aperture/fine/area': cerchio } : {} }),
      Foglio: { tipo: 'oggetto', nome: 'Foglio', parti: [{ id: 's', oggetto: 'Segno', ritocchi: { 'oggetto/grandezza': 2 } }], regole: [] },
    });
    const fermo = valuta(doppio(0), 'Foglio', 'gio');
    const lontani = SEMI.map((seme) => dista(fine(valuta(doppio(6), 'Foglio', seme), 'b').pos, fine(fermo, 'b').pos));
    expect(Math.max(...lontani)).toBeLessThanOrEqual(12.1);
    expect(Math.max(...lontani)).toBeGreaterThan(7);
  });

  it('un oggetto o una cosa staccata vanno col punto; il punto con cui una linea è attaccata non è suo da spostare', () => {
    // The little dot hangs 2 mm past the end of D with the pen lifted: it goes where the end goes.
    const inPunta = segno({ d: { 'aperture/fine/area': 5 } });
    let mosso = 0;
    for (const seme of SEMI.slice(0, 12)) {
      const r = disegna(inPunta, seme);
      expect(r.problemi, seme).toEqual([]);
      const d = { x: fine(r, 'd').pos.x - fine(senza, 'd').pos.x, y: fine(r, 'd').pos.y - fine(senza, 'd').pos.y };
      const p = { x: tratto(r, 'p').punti[0].x - tratto(senza, 'p').punti[0].x, y: tratto(r, 'p').punti[0].y - tratto(senza, 'p').punti[0].y };
      expect(dista(d, p), seme).toBeLessThan(0.3);
      mosso = Math.max(mosso, Math.hypot(p.x, p.y));
    }
    expect(mosso).toBeGreaterThan(2);
    // An object attached pen down to a moved end goes with it too, in its own shape.
    const conPezzo: Libreria = { ...BASE, Pezzo: { tipo: 'oggetto', nome: 'Pezzo', parti: [{ id: 'avvio', oggetto: 'Avvio' }], regole: [mossa('c', 'avvio', 'C', { come: { continuita: 'liscio' } })] } };
    const pezzo = (cerchio: number): Oggetto => ({
      ...segno(),
      regole: [mossa('a', 'avvio', 'A'), mossa('b', 'a', 'B', { ritocchi: cerchio ? { 'aperture/fine/area': cerchio } : {} }), mossa('c', 'b', 'Pezzo')],
    });
    const fermo = disegna(pezzo(0), 'gio', conPezzo);
    const lungaC = (r: Risultato): Tratto => r.tratti.find((t) => t.linea === 'C') as Tratto;
    for (const seme of SEMI.slice(0, 8)) {
      const r = disegna(pezzo(6), seme, conPezzo);
      expect(r.problemi, seme).toEqual([]);
      const d = { x: fine(r, 'b').pos.x - fine(fermo, 'b').pos.x, y: fine(r, 'b').pos.y - fine(fermo, 'b').pos.y };
      // Every point of the piece has moved by about what the point has moved by: it has not been bent to come back.
      const ultimo = lungaC(r).punti[lungaC(r).punti.length - 1];
      const ultimoFermo = lungaC(fermo).punti[lungaC(fermo).punti.length - 1];
      expect(dista({ x: ultimo.x - ultimoFermo.x, y: ultimo.y - ultimoFermo.y }, d), seme).toBeLessThan(0.6);
      expect(Math.abs(lunghezza(lungaC(r).punti) - lunghezza(lungaC(fermo).punti)), seme).toBeLessThan(0.05);
    }
    // The start of an attached line is the point of the line before: a circle written there says so and moves nothing.
    const alCapo = disegna(segno({ c: { 'aperture/inizio/area': 6 } }));
    expect(alCapo.problemi.map((q) => q.testo).join(' ')).toMatch(/quello con cui la linea è attaccata/);
    for (const m of ['a', 'b', 'c', 'd']) expect(scarto(tratto(alCapo, m), tratto(senza, m)), m).toBe(0);
  });

  it('punti lungo una linea sola: ognuno nel suo cerchio qualunque cosa facciano gli altri, e i rami vanno col punto', () => {
    const lib = (aree: Record<number, number> | number): Libreria => ({
      Lunga: curva('Lunga', 90, 70, {
        aperture: [
          {
            etichetta: 'nodi',
            quante: 3,
            da: 25,
            a: 75,
            direzione: { turno: [60, -60] },
            giunto: { continuita: 'spigolo' },
            ...(typeof aree === 'number' ? (aree ? { area: aree } : {}) : { singole: Object.fromEntries(Object.entries(aree).map(([k, r]) => [k, { area: r }])) }),
          },
        ],
      }),
      Rametto: curva('Rametto', 16, 30),
      O: { tipo: 'oggetto', nome: 'O', parti: [{ id: 'l', oggetto: 'Lunga', angolo: 60 }], regole: [{ nome: 'rami', dove: { parte: 'l', etichetta: 'nodi' }, cosa: 'Rametto' }] },
    });
    const nodi = (r: Risultato): AperturaPosata[] => r.aperture.filter((a) => a.etichetta === 'nodi');
    const rami = (r: Risultato): Tratto[] => r.tratti.filter((t) => t.linea === 'Rametto');
    const fermo = valuta(lib(0), 'O', 'gio');
    expect(fermo.problemi).toEqual([]);
    for (const seme of SEMI.slice(0, 15)) {
      const tutti = valuta(lib(6), 'O', seme);
      const soloIlSecondo = valuta(lib({ 2: 6 }), 'O', seme);
      expect(tutti.problemi, seme).toEqual([]);
      expect(soloIlSecondo.problemi, seme).toEqual([]);
      nodi(tutti).forEach((n, i) => expect(dista(n.pos, nodi(fermo)[i].pos), `${seme} ${i}`).toBeLessThanOrEqual(6.1));
      // The second point goes to the same place whether or not the other two have a circle.
      expect(dista(nodi(tutti)[1].pos, nodi(soloIlSecondo)[1].pos), seme).toBeLessThan(0.1);
      // The points with no circle stay on the line, which has adapted under them as far as its ends.
      for (const i of [0, 2]) {
        const sullaLinea = Math.min(...soloIlSecondo.tratti[0].punti.map((p) => dista(p, nodi(soloIlSecondo)[i].pos)));
        expect(sullaLinea, `${seme} ${i}`).toBeLessThan(0.3);
        expect(nodi(soloIlSecondo)[i].naturale, `${seme} ${i}`).toBeUndefined();
      }
      // The ends of the long line stay.
      const [l, l0] = [tutti.tratti[0], fermo.tratti[0]];
      expect(dista(l.punti[0], l0.punti[0]), seme).toBe(0);
      expect(dista(l.punti[l.punti.length - 1], l0.punti[l0.punti.length - 1]), seme).toBeLessThan(1e-9);
      // Each twig starts on its point and keeps its length: it goes with the point, it is not bent to come back.
      rami(tutti).forEach((t, i) => {
        expect(dista(t.punti[0], nodi(tutti)[i].pos), `${seme} ${i}`).toBeLessThan(0.05);
        expect(Math.abs(lunghezza(t.punti) - lunghezza(rami(fermo)[i].punti)), `${seme} ${i}`).toBeLessThan(0.05);
      });
    }
  });

  it('stesso seme, stesso disegno; il cerchio ha il suo indirizzo e il motore dice quanto è largo', () => {
    expect(JSON.stringify(disegna(conCerchio, 'x').tratti)).toBe(JSON.stringify(disegna(conCerchio, 'x').tratti));
    expect(JSON.stringify(disegna(conCerchio, 'x').tratti)).not.toBe(JSON.stringify(disegna(conCerchio, 'y').tratti));
    for (const v of ['area', 'areaPortata', 'areaSchiacciata', 'areaAlCentro']) expect(indirizzoNoto(`aperture/fine/${v}`), v).toBe(true);
    const r = valuta({ ...BASE, Segno: conCerchio }, 'Segno', { seme: 'x', spiega: true });
    const detto = r.valori.find((v) => v.indirizzo === 'aperture/fine/area' && v.percorso.endsWith('/b.0.0'));
    expect(detto?.valore).toBe(6);
    // Written on the line itself it is the same as retouched from outside; a Valore, so it can change from copy to copy.
    const scritto: Libreria = { ...BASE, B: { ...(BASE.B as Linea), fine: { area: 6 } } };
    expect(JSON.stringify(disegna(segno(), 'x', scritto).tratti)).toBe(JSON.stringify(disegna(conCerchio, 'x').tratti));
  });
});
