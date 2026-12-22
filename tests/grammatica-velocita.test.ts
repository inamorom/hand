/**
 * The engine made faster without changing a drawing: what is remembered between one
 * evaluation and the next (spines found, lengths measured, the beginning of a random seed)
 * gives the very numbers that computing from scratch gives.
 */
import { describe, expect, it } from 'vitest';
import {
  HASH_SEED_START,
  buildSpineArcLut,
  cloneSpineKeepingLengths,
  evalSpineAtArcLength,
  hashSeed,
  hashSeedContinue,
  hypot2,
  mulberry32,
  spinePointAtArcLength,
} from '../src/core';
import type { CubicBezier } from '../src/core';
import { DISEGNI } from '../src/composition/disegni';
import { caso01, spinaDa, valuta, type Contesto, type PuntoLinea, type Risultato } from '../src/core/grammatica';
import { dimenticaLeSpine } from '../src/core/grammatica/forma';

/** Every number of a result, written out in full: two results are the same only if this is. */
const tutto = (r: Risultato): string => JSON.stringify([r.strokes, r.tratti, r.aperture, r.giunti, r.problemi, r.copie]);

const arco = (n: number, raggio: number, gradi: number, dx = 0): PuntoLinea[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((gradi * Math.PI) / 180) * (i / (n - 1));
    return { x: dx + raggio * Math.sin(a), y: raggio * (1 - Math.cos(a)) };
  });

const curva = (dx = 0): CubicBezier => ({ p0: { x: dx, y: 0 }, p1: { x: dx + 10, y: 14 }, p2: { x: dx + 25, y: -9 }, p3: { x: dx + 40, y: 3 } });

describe('le spine già trovate (una linea vista prima non si ricalcola)', () => {
  it('ogni disegno di Gio dà gli stessi numeri da capo, la seconda volta e dopo che la memoria è passata ad altro', () => {
    for (const d of DISEGNI) {
      for (const seme of ['gio', 'altro']) {
        dimenticaLeSpine();
        const daCapo = tutto(valuta(d.libreria, d.radice, seme));
        expect(tutto(valuta(d.libreria, d.radice, seme)), `${d.id} · seconda volta`).toBe(daCapo);
        // Other drawings fill the memory and push this one out.
        for (const altro of DISEGNI) if (altro !== d) valuta(altro.libreria, altro.radice, seme);
        expect(tutto(valuta(d.libreria, d.radice, seme)), `${d.id} · dopo gli altri`).toBe(daCapo);
      }
    }
  });

  it('la spina resa è di chi la chiede: cambiarla non cambia quella della volta dopo', () => {
    dimenticaLeSpine();
    const linea = arco(60, 20, 140);
    const prima = spinaDa(linea);
    const scritta = JSON.stringify(prima);
    prima[0].p1.x += 5;
    prima[prima.length - 1].p3 = { x: 99, y: 99 };
    const dopo = spinaDa(linea);
    expect(JSON.stringify(dopo)).toBe(scritta);
    expect(dopo[0]).not.toBe(prima[0]);
    // And the one after that is again its own.
    dopo[0].p0.x = -7;
    expect(JSON.stringify(spinaDa(linea))).toBe(scritta);
  });

  it('una linea è riconosciuta solo se è la stessa fino all\'ultimo bit, spigoli compresi', () => {
    dimenticaLeSpine();
    const linea = arco(60, 20, 140);
    const sua = JSON.stringify(spinaDa(linea));
    const daCapo = (p: PuntoLinea[]): string => {
      dimenticaLeSpine();
      const s = JSON.stringify(spinaDa(p));
      dimenticaLeSpine();
      spinaDa(linea);
      return s;
    };
    // Moved by the smallest amount a number can move.
    const mossa = linea.map((q, i) => (i === 30 ? { ...q, x: q.x + q.x * Number.EPSILON } : q));
    expect(mossa[30].x).not.toBe(linea[30].x);
    expect(JSON.stringify(spinaDa(mossa))).toBe(daCapo(mossa));
    // The same points with a corner in the middle are another line.
    const conSpigolo = linea.map((q, i) => (i === 30 ? { ...q, spigolo: true } : q));
    const spina = spinaDa(conSpigolo);
    expect(JSON.stringify(spina)).toBe(daCapo(conSpigolo));
    expect(JSON.stringify(spina)).not.toBe(sua);
    // A shorter line that starts the same way is another line too.
    expect(JSON.stringify(spinaDa(linea.slice(0, 40)))).toBe(daCapo(linea.slice(0, 40)));
    // 0 and −0 are kept apart.
    const zero = [{ x: 0, y: 0 }, ...linea.slice(1)];
    const menoZero = [{ x: -0, y: 0 }, ...linea.slice(1)];
    spinaDa(zero);
    expect(Object.is(spinaDa(menoZero)[0].p0.x, -0)).toBe(true);
    expect(Object.is(spinaDa(zero)[0].p0.x, 0)).toBe(true);
  });

  it('la memoria ha un limite: mille linee lunghe passano e l\'ultima vista si ritrova uguale', () => {
    dimenticaLeSpine();
    const prima = JSON.stringify(spinaDa(arco(400, 30, 200, 0)));
    for (let i = 1; i <= 1000; i++) spinaDa(arco(400, 30, 200, i * 0.001));
    dimenticaLeSpine();
    expect(JSON.stringify(spinaDa(arco(400, 30, 200, 0)))).toBe(prima);
  });
});

describe('le lunghezze già misurate su un segmento', () => {
  const uguale = (a: ReturnType<typeof buildSpineArcLut>, b: ReturnType<typeof buildSpineArcLut>): void => {
    expect(a.totalLen).toBe(b.totalLen);
    expect(Array.from(a.cumS)).toEqual(Array.from(b.cumS));
  };

  it('misurare due volte, con passi diversi, dà quello che dà un segmento mai visto', () => {
    const spina = [curva(), curva(40)];
    for (const passi of [24, 64, 24, 16, 64, 24]) uguale(buildSpineArcLut(spina, passi), buildSpineArcLut([curva(), curva(40)], passi));
  });

  it('un segmento spostato dopo la misura si misura da capo', () => {
    const spina = [curva(), curva(40)];
    buildSpineArcLut(spina, 24);
    spina[0].p1.y += 3;
    spina[1].p3 = { x: 85, y: -2 };
    const fresca = [curva(), curva(40)];
    fresca[0].p1.y += 3;
    fresca[1].p3 = { x: 85, y: -2 };
    uguale(buildSpineArcLut(spina, 24), buildSpineArcLut(fresca, 24));
    // And put back where it was, it is measured as at the start.
    spina[0].p1.y -= 3;
    spina[1].p3 = { x: 80, y: 3 };
    uguale(buildSpineArcLut(spina, 24), buildSpineArcLut([curva(), curva(40)], 24));
  });

  it('la copia di una spina porta con sé le misure ed è un\'altra spina', () => {
    const spina = [curva(), curva(40)];
    const misura = buildSpineArcLut(spina, 24);
    const copia = cloneSpineKeepingLengths(spina);
    expect(copia).toEqual(spina);
    expect(copia[0]).not.toBe(spina[0]);
    expect(copia[0].p0).not.toBe(spina[0].p0);
    uguale(buildSpineArcLut(copia, 24), misura);
    // Reshaping the copy leaves the original and its measure alone.
    copia[0].p2.x -= 6;
    const fresca = [curva(), curva(40)];
    fresca[0].p2.x -= 6;
    uguale(buildSpineArcLut(copia, 24), buildSpineArcLut(fresca, 24));
    uguale(buildSpineArcLut(spina, 24), misura);
  });

  it('il solo punto lungo la spina è quello di evalSpineAtArcLength, capi e spina vuota compresi', () => {
    const spina = [curva(), curva(40), { p0: { x: 80, y: 3 }, p1: { x: 80, y: 3 }, p2: { x: 80, y: 3 }, p3: { x: 80, y: 3 } }, curva(80)];
    const lut = buildSpineArcLut(spina, 24);
    for (let i = -3; i <= 403; i++) {
      const s = (i / 400) * lut.totalLen;
      expect(spinePointAtArcLength(spina, lut, s)).toEqual(evalSpineAtArcLength(spina, lut, s).pos);
    }
    expect(spinePointAtArcLength([], buildSpineArcLut([], 24), 5)).toEqual(evalSpineAtArcLength([], buildSpineArcLut([], 24), 5).pos);
    const fermo = [{ p0: { x: 2, y: 2 }, p1: { x: 2, y: 2 }, p2: { x: 2, y: 2 }, p3: { x: 2, y: 2 } }];
    expect(spinePointAtArcLength(fermo, buildSpineArcLut(fermo, 24), 1)).toEqual(evalSpineAtArcLength(fermo, buildSpineArcLut(fermo, 24), 1).pos);
  });
});

describe('i tiri a caso letti a pezzi', () => {
  it('il seme continuato è il seme della scritta intera, anche con lettere fuori dall\'alfabeto semplice', () => {
    for (const [a, b] of [['gio', '|§tavolo/segno/m3.0.0|passaggi/piega/gradi|0'], ['', 'solo dopo'], ['solo prima', ''], ['«Fiore» · vario', '/日本/è']]) {
      expect(hashSeedContinue(hashSeedContinue(HASH_SEED_START, a), b) >>> 0).toBe(hashSeed(a + b));
    }
  });

  it('caso01 dà il numero di prima, anche passando da una copia all\'altra e tornando', () => {
    const vecchio = (c: Contesto, indirizzo: string): number => {
      const rng = mulberry32(hashSeed(`${c.seme}|${c.dadi ?? c.percorso}|${indirizzo}|${c.tentativo}`));
      rng();
      return rng();
    };
    const copie: Contesto[] = [
      { seme: 'gio', percorso: 'O/a.0.0', ord: { k: 0, n: 1 }, tentativo: 0 },
      { seme: 'gio', percorso: 'O/a.0.1', ord: { k: 1, n: 2 }, tentativo: 0 },
      { seme: 'altro', percorso: 'O/a.0.1', ord: { k: 1, n: 2 }, tentativo: 3 },
      { seme: 'gio', percorso: 'O/pezzo/p', dadi: 'O/a.0.0', ord: { k: 0, n: 1 }, tentativo: 0 },
      { seme: 'gio', percorso: '§foglio/cresce.0.4/segno «è»', ord: { k: 4, n: 7 }, tentativo: 12 },
    ];
    const indirizzi = ['passaggi/piega/gradi', 'oggetto/grandezza', 'aperture/rami/0/irregolarita', ''];
    for (let giro = 0; giro < 3; giro++) {
      for (const c of copie) for (const indirizzo of indirizzi) expect(caso01(c, indirizzo), `${c.percorso} ${indirizzo}`).toBe(vecchio(c, indirizzo));
      for (const indirizzo of indirizzi) for (const c of copie) expect(caso01(c, indirizzo), `${c.percorso} ${indirizzo}`).toBe(vecchio(c, indirizzo));
    }
  });
});

describe('la lunghezza di un passo, contata in linea', () => {
  it('è il numero di Math.hypot fino all\'ultimo bit: mezzo milione di coppie, grandi, piccole e strane', () => {
    const rng = mulberry32(hashSeed('hypot'));
    let diversi = 0;
    for (let i = 0; i < 500_000; i++) {
      const x = (rng() * 2 - 1) * Math.pow(10, Math.floor(rng() * 80) - 40) * (rng() < 0.05 ? 0 : 1);
      const y = (rng() * 2 - 1) * Math.pow(10, Math.floor(rng() * 80) - 40) * (rng() < 0.05 ? 0 : 1);
      if (!Object.is(hypot2(x, y), Math.hypot(x, y))) diversi++;
    }
    expect(diversi).toBe(0);
    // Round lengths, where the last bit decides how many steps a line is cut into.
    for (let a = 0; a <= 60; a++) for (let b = 0; b <= 60; b++) expect(Object.is(hypot2(a / 4, b / 4), Math.hypot(a / 4, b / 4)), `${a / 4}, ${b / 4}`).toBe(true);
    for (const [x, y] of [[NaN, 1], [1, NaN], [Infinity, NaN], [-Infinity, 2], [0, 0], [-0, -0], [-0, 5], [1e308, 1e308], [5e-324, 5e-324], [1e-200, 1e-200]]) {
      expect(Object.is(hypot2(x, y), Math.hypot(x, y)), `${x}, ${y}`).toBe(true);
    }
  });
});
