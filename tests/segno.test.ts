import { describe, expect, it } from 'vitest';
import { arco, arcoVerso } from '../src/segno/arco';
import { area } from '../src/segno/area';
import { calcolaSegno } from '../src/segno/calcolo';
import { TASTI, TUTTE_LE_COSE } from '../src/segno/cose';
import { ESEMPI } from '../src/segno/esempi';
import { POSATE, Tela, calcolaFoglio } from '../src/segno/foglio';
import { leggiGesto } from '../src/segno/mano';
import {
  aggiungi, cheStaFermo, cheVaria, conAttacco, conCaso, conComeVaria, conFerma, conForma, conGrafico, conPassaggio, conRami, conScelte, conValore, conVolte, corona, curva, daElenco, dividi, graficoDi, mosse, riunisci, separa, togli, type Mossa, type Rami,
} from '../src/segno/modello';
import { LIBRERIA } from '../src/segno/pezzi';
import { Memoria, Storia, accogli, foglioNuovo, lavoroNuovo, leggiLavoro, libreriaDi, rinomina, scrivi, usatoDa } from '../src/segno/stato';

const calcola = (o: Parameters<typeof mosse>[1], lib = LIBRERIA) => calcolaSegno(lib, o);
const mossa = (o: Parameters<typeof mosse>[1], id: string): Mossa => mosse(LIBRERIA, o).find((m) => m.id === id) as Mossa;
const punti = (o: Parameters<typeof mosse>[1], lib = LIBRERIA) => calcola(o, lib).tratti.flatMap((t) => t.punti);
const vicini = (a: Array<{ x: number; y: number }>, b: Array<{ x: number; y: number }>, entro = 0.05): void => {
  expect(b.length).toBe(a.length);
  expect(Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)))).toBeLessThan(entro);
};
const RAMI: Rami = { quante: 5, scelte: [['Rosetta', 1]], modo: 'caso', quali: 'tutte', angolo: 55, alterni: true, da: 15, a: 85, grandezza: 1, distanza: 0, casoA: null, casoK: null };
/** Uno stelo con la testa: l'esempio piu' semplice. */
const fiore = () => ESEMPI[0].oggetti()['Fiore aperto'];

describe('la partitura e\' una vista sulla grammatica', () => {
  it('ogni tasto, ogni esempio e ogni cosa pronta disegna senza problemi', () => {
    for (const e of ESEMPI) expect(calcola(e.oggetti()[e.nome], { ...LIBRERIA, ...e.oggetti() }).problemi, e.nome).toEqual([]);
    for (const t of TASTI) expect(calcola(daElenco([curva(30, 20), t.regola(20)])).problemi, t.nome).toEqual([]);
    for (const [, nomi] of TUTTE_LE_COSE) for (const n of nomi) {
      const s = calcola(daElenco([curva(30, 20), { cosa: n }]));
      expect(s.problemi, n).toEqual([]);
      expect(s.tratti.length, n).toBeGreaterThan(1);
    }
  });

  it('una mossa si rilegge come e\' stata scritta', () => {
    const s = daElenco([curva(40, 35)]);
    const id = s.regole[0].nome;
    const t = conForma(LIBRERIA, s, mossa(s, id), 62, -110);
    expect(mossa(t, id).l).toBeCloseTo(62, 4);
    expect(mossa(t, id).g).toBeCloseTo(-110, 4);
  });

  it('cambiare una mossa lascia stare tutto quello che la pagina non mostra', () => {
    let s = daElenco([curva(40, 35)]);
    const id = s.regole[0].nome;
    s = conValore(s, mossa(s, id), 'passaggi/sconosciuto/valore', 7);
    s = { ...s, regole: s.regole.map((r) => ({ ...r, singoli: { 1: { 'oggetto/seme': 'mio' } } })) };
    for (const fn of [(o: typeof s) => conForma(LIBRERIA, o, mossa(o, id), 50, 10), (o: typeof s) => conPassaggio(o, mossa(o, id), 'spigolo'), (o: typeof s) => conRami(o, mossa(o, id), RAMI), (o: typeof s) => conVolte(o, mossa(o, id), 2)]) {
      const r = fn(s).regole.find((q) => q.nome === id);
      expect(r?.ritocchi?.['passaggi/sconosciuto/valore']).toBe(7);
      expect(r?.singoli).toEqual({ 1: { 'oggetto/seme': 'mio' } });
    }
  });

  it('togliere una mossa in mezzo riattacca quelle dopo', () => {
    const s = daElenco([curva(20, 0), curva(20, 90), { cosa: 'Rosetta' }]);
    const t = togli(s, mosse(LIBRERIA, s)[1]);
    expect(mosse(LIBRERIA, t).length).toBe(mosse(LIBRERIA, s).length - 1);
    expect(calcola(t).problemi).toEqual([]);
  });

  it('dividere non cambia la forma; separare e riunire nemmeno', () => {
    const s = daElenco([curva(50, 120), curva(30, -40), curva(12, 280)]);
    const [a, b] = mosse(LIBRERIA, s);
    const d = dividi(LIBRERIA, s, a, 0.5);
    expect(d).not.toBeNull();
    if (d) {
      const f0 = calcola(s).capi.get(b.id)?.fine;
      const f1 = calcola(d.segno).capi.get(b.id)?.fine;
      expect(Math.hypot((f0?.x ?? 0) - (f1?.x ?? 9), (f0?.y ?? 0) - (f1?.y ?? 9))).toBeLessThan(0.1);
    }
    const r = separa(s, b, 'Pezzo');
    expect(r).not.toBeNull();
    if (!r) return;
    const lib = { ...LIBRERIA, Pezzo: r.pezzo };
    vicini(punti(s), punti(r.resto, lib));
    const m = mosse(lib, r.resto).find((q) => q.cosa === 'Pezzo') as Mossa;
    const u = riunisci(r.resto, m, r.pezzo);
    expect(u).not.toBeNull();
    if (u) vicini(punti(s), punti(u));
  });

  it('un pezzo che varia a caso resta com\'era quando lo separi e quando lo riunisci', () => {
    let s = daElenco([curva(50, 120), curva(30, -40), curva(12, 280)]);
    for (const m of mosse(LIBRERIA, s)) s = conValore(s, m, 'passaggi/piega/gradi', { valore: m.g, caso: 30 });
    s = conRami(s, mosse(LIBRERIA, s)[1], { ...RAMI, scelte: [['Rosetta', 1], ['Lobi', 1]] });
    const r = separa(s, mosse(LIBRERIA, s)[1], 'Pezzo');
    expect(r).not.toBeNull();
    if (!r) return;
    const lib = { ...LIBRERIA, Pezzo: r.pezzo };
    // Entro il puntino da cui parte ogni segno (0,01 mm).
    vicini(punti(s), punti(r.resto, lib), 0.011);
    const m = mosse(lib, r.resto).find((q) => q.cosa === 'Pezzo') as Mossa;
    const u = riunisci(r.resto, m, r.pezzo);
    expect(u).not.toBeNull();
    if (u) vicini(punti(s), punti(u), 1e-6);
  });

  it('i grafici si scrivono e si tolgono per ogni corsia', () => {
    const s = daElenco([curva(40, 35)]);
    const m = mosse(LIBRERIA, s)[0];
    const g = [{ u: 0, v: 1, continuity: 'C1' as const }, { u: 0.4, v: 3, continuity: 'step' as const }, { u: 1, v: 1, continuity: 'C0' as const }];
    for (const c of ['piega', 'width', 'pressure'] as const) {
      const t = conGrafico(s, m, c, g);
      expect(graficoDi(LIBRERIA, t, m, c)).toEqual(g);
      expect(calcola(t).problemi).toEqual([]);
      expect(graficoDi(LIBRERIA, conGrafico(t, m, c, undefined), m, c)).toEqual(graficoDi(LIBRERIA, s, m, c));
    }
  });
});

describe('cosa cresce lungo una linea', () => {
  const s = daElenco([curva(80, 20)]);
  const m = mosse(LIBRERIA, s)[0];
  const che = (r: Rami): Array<[number, string]> => {
    const nati = new Map<number, string>();
    for (const t of calcola(conRami(s, m, r)).tratti) if (t.ramo && t.punto) nati.set(t.punto, t.percorso);
    return [...nati];
  };
  it('il numero di un ramo e\' quello del suo punto, anche se altri punti sono vuoti', () => {
    expect(che(RAMI).map(([n]) => n)).toEqual([1, 2, 3, 4, 5]);
    expect(che({ ...RAMI, quali: 'pari' }).map(([n]) => n)).toEqual([2, 4]);
    expect(che({ ...RAMI, quali: [1, 5] }).map(([n]) => n)).toEqual([1, 5]);
  });
  it('a caso, a turno, dal primo all\'ultimo si rileggono uguali', () => {
    const due: Rami['scelte'] = [['Rosetta', 1], [null, 1]];
    for (const modo of ['caso', 'turno', 'ordine'] as const) expect(mosse(LIBRERIA, conRami(s, m, { ...RAMI, scelte: due, modo }))[0].rami).toMatchObject({ scelte: due, modo });
    expect(che({ ...RAMI, scelte: due, modo: 'turno' }).map(([n]) => n)).toEqual([1, 3, 5]);
    expect(che({ ...RAMI, quante: 4, scelte: due, modo: 'ordine' }).map(([n]) => n)).toEqual([1, 2]);
    const t = conScelte(daElenco([curva(20, 0), { cosa: 'Stella' }]), { id: '', sede: 'regola', modo: 'turno' } as Mossa, due);
    expect(t.regole.length).toBe(2);
  });
  it('una cosa ripetuta resta grande uguale (1:1)', () => {
    const t = calcola(daElenco([curva(20, 0), { cosa: 'Curva', volte: 3 }]));
    const lunghezze = t.tratti.filter((q) => q.mossa === t.mosse[1].id).map((q) => q.punti.slice(1).reduce((x, p, i) => x + Math.hypot(p.x - q.punti[i].x, p.y - q.punti[i].y), 0));
    expect(lunghezze.length).toBe(3);
    for (const l of lunghezze) expect(l).toBeCloseTo(lunghezze[0], 3);
  });
});

describe('come varia', () => {
  /** Il punto e' dentro il contorno. */
  const dentro = (p: { x: number; y: number }, c: Array<{ x: number; y: number }>): boolean => {
    let si = false;
    for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i].y > p.y !== c[j].y > p.y && p.x < ((c[j].x - c[i].x) * (p.y - c[i].y)) / (c[j].y - c[i].y) + c[i].x) si = !si;
    return si;
  };
  it('l\'area disegnata e\' quella vera: il punto ci cade dentro, e la riempie', () => {
    for (const [l, g] of [[50, 30], [40, -120], [60, 0]]) {
      const s = daElenco([curva(l, g)]);
      const m = mosse(LIBRERIA, s)[0];
      const forma = area(calcola(s), m, 0.6, false)?.forme[0] ?? [];
      const v = cheVaria(LIBRERIA, s, 0.6);
      const p = Array.from({ length: 200 }, (_, i) => calcolaSegno(LIBRERIA, v, undefined, `prova ${i}`).capi.get(m.id)?.fine as { x: number; y: number });
      const [cx, cy] = [forma.reduce((a, q) => a + q.x, 0) / forma.length, forma.reduce((a, q) => a + q.y, 0) / forma.length];
      // Un decimo di mm di margine: il contorno e' fatto di quaranta punti.
      expect(p.filter((q) => dentro(q, forma) || dentro({ x: q.x + (cx - q.x) * 0.02, y: q.y + (cy - q.y) * 0.02 }, forma)).length, `${l} ${g}`).toBe(200);
      const largo = (c: Array<{ x: number; y: number }>): number => Math.max(...c.map((q) => q.x)) - Math.min(...c.map((q) => q.x));
      expect(largo(p)).toBeGreaterThan(largo(forma) * 0.7);
    }
  });
  it('"solo il punto": sta nel suo cerchio, e quello che segue non si muove', () => {
    const s = daElenco([curva(40, 30), curva(30, -50), curva(20, 20)]);
    const [a, b] = mosse(LIBRERIA, s);
    let o = conComeVaria(LIBRERIA, s, a, 'punto', 0.5);
    for (const m of mosse(LIBRERIA, o).slice(1)) o = conComeVaria(LIBRERIA, o, m, 'niente', 0.5);
    const r = mossa(o, a.id).caso.p as number;
    expect(r).toBeGreaterThan(3);
    expect(area(calcola(cheStaFermo(o)), mossa(o, a.id), 0.5, false)?.forme.length).toBe(1);
    const fermo = calcola(s);
    const v = cheVaria(LIBRERIA, o, 0.5);
    let largo = 0;
    for (let i = 0; i < 40; i++) {
      const c = calcolaSegno(LIBRERIA, v, undefined, `cerchio ${i}`);
      const d = (id: string): number => Math.hypot((c.capi.get(id)?.fine.x ?? 0) - (fermo.capi.get(id)?.fine.x ?? 0), (c.capi.get(id)?.fine.y ?? 0) - (fermo.capi.get(id)?.fine.y ?? 0));
      expect(d(a.id)).toBeLessThan(r + 0.01);
      expect(d(b.id)).toBeLessThan(0.05);
      largo = Math.max(largo, d(a.id));
    }
    expect(largo).toBeGreaterThan(r * 0.6);
    // La forma definita non sente il cerchio, e tornare a "segue il resto" lo toglie.
    vicini(calcola(cheStaFermo(o)).tratti.flatMap((t) => t.punti), punti(s));
    expect(mossa(conComeVaria(LIBRERIA, o, mossa(o, a.id), 'segue', 0.5), a.id).caso).toEqual({ l: null, g: null, k: null, a: null, p: null });
  });
  it('la forma definita non si muove; quella che varia cambia', () => {
    const v = cheVaria(LIBRERIA, fiore(), 0.5);
    const con = (o: typeof v, seme: string) => calcolaSegno(LIBRERIA, o, undefined, seme).tratti.map((t) => t.punti);
    expect(con(cheStaFermo(v), 'a')).toEqual(con(cheStaFermo(v), 'b'));
    vicini(con(cheStaFermo(v), 'a').flat(), con(fiore(), 'a').flat());
    expect(con(v, 'a')).not.toEqual(con(v, 'b'));
  });
  it('quello che decide Gio per una mossa vince su quanto varia l\'oggetto, anche zero', () => {
    const s = daElenco([curva(50, 30), curva(20, 10)]);
    const [a, b] = mosse(LIBRERIA, s);
    const fermo = conCaso(LIBRERIA, s, a, { l: 0, g: 0 });
    const v = cheVaria(LIBRERIA, fermo, 1);
    const fini = (id: string) => ['a', 'b', 'c'].map((q) => calcolaSegno(LIBRERIA, v, undefined, q).capi.get(id)?.fine.x ?? 0);
    expect(Math.max(...fini(a.id)) - Math.min(...fini(a.id))).toBeLessThan(1e-6);
    expect(Math.max(...fini(b.id)) - Math.min(...fini(b.id))).toBeGreaterThan(0.1);
    expect(mossa(conCaso(LIBRERIA, fermo, mossa(fermo, a.id), { l: null, g: null }), a.id).caso).toMatchObject({ l: null, g: null });
  });
});

describe('come si attacca', () => {
  const s = daElenco([curva(40, 20), curva(20, -30)]);
  const b = mosse(LIBRERIA, s)[1];
  it('in fuori si stacca, girato fa spigolo, rimesso dritto torna liscio', () => {
    const via = conAttacco(s, b, 8, 40);
    expect(mossa(via, b.id)).toMatchObject({ passaggio: 'stacco', distanza: 8, angolo: 40 });
    const spigolo = conAttacco(via, mossa(via, b.id), 0, 40);
    expect(mossa(spigolo, b.id)).toMatchObject({ passaggio: 'spigolo', distanza: 0, angolo: 40 });
    const liscio = conAttacco(spigolo, mossa(spigolo, b.id), 0, 2);
    expect(mossa(liscio, b.id)).toMatchObject({ passaggio: 'liscio', angolo: 0 });
    vicini(punti(s), punti(liscio));
  });
  it('attorno a un punto ci sta il numero giusto di oggetti, interi', () => {
    const c = calcola(daElenco([curva(20, 0), corona('Petalo tondo', 7)]));
    expect(c.problemi).toEqual([]);
    expect(new Set(c.tratti.filter((t) => t.ramo).map((t) => t.punto)).size).toBe(7);
  });
});

describe('le mani', () => {
  it('tirare la punta porta la curva sotto il dito', () => {
    const da = { x: 3, y: -2, dir: 1.1 };
    for (const meta of [{ x: 40, y: 30 }, { x: -25, y: 12 }, { x: 5, y: -30 }]) {
      const a = arcoVerso(da, meta);
      const f = arco(da, a.l, a.g);
      expect(Math.hypot(f.x - meta.x, f.y - meta.y)).toBeLessThan(0.05);
    }
  });
  it('un gesto a mano libera diventa poche mosse, vicine alla mano', () => {
    const gesto = Array.from({ length: 90 }, (_, i) => ({ x: 200 + Math.sin(i / 28) * 60, y: 500 - i * 4 }));
    const r = leggiGesto(gesto, 4);
    expect(r).not.toBeNull();
    if (!r) return;
    expect(r.pezzi.length).toBeLessThanOrEqual(5);
    let p = { x: gesto[0].x / 4, y: -gesto[0].y / 4, dir: (r.dir * Math.PI) / 180 };
    for (const q of r.pezzi) p = arco({ ...p, dir: p.dir + (q.a * Math.PI) / 180 }, q.l, q.g);
    const fine = gesto[gesto.length - 1];
    expect(Math.hypot(p.x - fine.x / 4, p.y + fine.y / 4)).toBeLessThan(4);
  });
  it('un tocco non e\' un disegno', () => expect(leggiGesto([{ x: 5, y: 5 }, { x: 6, y: 5 }], 4)).toBeNull());
});

describe('il foglio', () => {
  const segno = fiore();
  const f = { ...foglioNuovo(), quante: 6 };
  const calc = (x: typeof f, o = segno) => calcolaFoglio({ ...LIBRERIA, Segno: o }, ['Segno'], x);
  it('le teste non si toccano, e con "dentro il foglio" nessuna esce', () => {
    const c = calc({ ...f, dentro: true }).copie;
    expect(c.length).toBe(6);
    for (const a of c) {
      expect(a.testa.x - a.testa.r).toBeGreaterThan(0);
      expect(a.testa.x + a.testa.r).toBeLessThan(210);
      for (const b of c) if (a !== b) expect(Math.hypot(a.testa.x - b.testa.x, a.testa.y - b.testa.y)).toBeGreaterThan(a.testa.r + b.testa.r - 0.5);
    }
  });
  it('ricalcolare poco alla volta arriva allo stesso foglio', () => {
    const lib = { ...LIBRERIA, Segno: segno };
    const t = new Tela();
    let giri = 0;
    do t.aggiorna(lib, segno, ['Segno'], f, undefined, 0);
    while (t.daFinire && ++giri < 50);
    expect(t.daFinire).toBe(false);
    expect(giri).toBeGreaterThan(0);
    expect(t.copie.map((c) => c.tratti.map((q) => q.punti))).toEqual(calc(f).copie.map((c) => c.tratti.map((q) => q.punti)));
  });
  it('una copia posata a mano sta dove l\'ho messa, e le altre non cambiano', () => {
    const c = calc({ ...f, siScansano: false, copie: { [POSATE]: { posata: { oggetto: 'Segno', x: 400, y: -50 } } } }).copie;
    expect(c.length).toBe(7);
    expect(c.find((q) => q.k === POSATE)?.base).toMatchObject({ x: 400, y: -50 });
    expect(c.slice(0, 6).map((q) => q.testa)).toEqual(calc({ ...f, siScansano: false }).copie.map((q) => q.testa));
  });
  it('una testa messa a mano ci resta, anche se cambiano il numero e i vicini', () => {
    const mano = { ...f, copie: { 2: { base: 80, testa: [100, 240] as [number, number] } } };
    for (const quante of [6, 7, 11]) {
      const c = calc({ ...mano, quante }).copie.find((q) => q.k === 2);
      expect(c?.base.x).toBeCloseTo(80, 1);
      const tratti = c?.tratti.flatMap((t) => (t.mossa === c.tratti[c.tratti.length - 1].mossa ? t.punti : [])) ?? [];
      const [x0, x1] = [Math.min(...tratti.map((p) => p.x)), Math.max(...tratti.map((p) => p.x))];
      expect(Math.abs((x0 + x1) / 2 - 100)).toBeLessThan(6);
    }
  });
  it('una parte rigida non si piega: la testa resta della sua forma', () => {
    const [prima, ...resto] = mosse(LIBRERIA, segno);
    const rigido = conFerma(segno, prima, true);
    const c = calc({ ...f, diversi: 0, siScansano: false, quante: 1, copie: { 0: { testa: [120, 200] } } }, rigido).copie[0];
    const l = (ts: typeof c.tratti): number => ts.filter((t) => t.mossa === prima.id).flatMap((t) => t.punti.slice(1).map((p, i) => Math.hypot(p.x - t.punti[i].x, p.y - t.punti[i].y))).reduce((a, b) => a + b, 0);
    expect(l(c.tratti)).toBeCloseTo(prima.l, 0);
    expect(resto.length).toBeGreaterThan(0);
  });
  it('lo stesso seme da\' lo stesso foglio', () => expect(calc(f).copie.map((c) => c.testa)).toEqual(calc(f).copie.map((c) => c.testa)));
});

describe('il lavoro', () => {
  const pieno = () => {
    const d = lavoroNuovo();
    return { ...d, oggetti: { [d.aperto]: { ...fiore(), nome: d.aperto } } };
  };
  it('salvare e riaprire ridanno lo stesso lavoro', () => {
    const d = pieno();
    expect(leggiLavoro(scrivi(d))).toEqual(d);
    expect(() => leggiLavoro('{}')).toThrow(/non è un lavoro/);
    expect(() => leggiLavoro('ciao')).toThrow(/non si legge/);
  });
  it('un gesto intero e\' un passo di Annulla, e vale per tutto', () => {
    const s = new Storia(pieno());
    const prima = s.ora;
    for (let i = 1; i <= 20; i++) s.segue((d) => ({ ...d, foglio: { ...d.foglio, quante: i } }));
    s.fissa();
    s.cambia((d) => ({ ...d, inchiostro: { ...d.inchiostro, penna: 's-bic-ballpoint' } }));
    s.annulla();
    expect(s.ora.foglio.quante).toBe(20);
    s.annulla();
    expect(s.ora).toEqual(prima);
    s.ripeti();
    s.ripeti();
    expect(s.ora.inchiostro.penna).toBe('s-bic-ballpoint');
    s.segue((d) => ({ ...d, nome: 'a meta\'' }));
    s.lascia();
    expect(s.ora.nome).toBe('Senza nome');
  });
  it('cambiare nome a un pezzo lo cambia dove e\' usato', () => {
    const d = pieno();
    const con = { ...d, oggetti: { ...d.oggetti, Coda: daElenco([curva(10, 0)]), Fiore: { ...daElenco([curva(20, 0), { cosa: 'Coda' }]), nome: 'Fiore' } } };
    expect(usatoDa(con, 'Coda')).toEqual(['Fiore']);
    const r = rinomina(con, 'Coda', 'Coda lunga');
    expect(usatoDa(r, 'Coda lunga')).toEqual(['Fiore']);
    expect(calcolaSegno(libreriaDi(r), r.oggetti.Fiore).problemi).toEqual([]);
  });
  it('un oggetto arrivato con un nome gia\' preso non copre il mio, e chi lo usa lo segue', () => {
    const ramo = ESEMPI[5].oggetti();
    const uno = accogli(pieno(), ramo);
    const due = accogli(uno.d, ramo);
    expect(Object.keys(due.d.oggetti).length).toBe(5);
    expect(due.d.oggetti['Foglia a punta']).toEqual(uno.d.oggetti['Foglia a punta']);
    expect(usatoDa(due.d, due.nomi['Foglia a punta'])).toEqual([due.nomi['Ramo con foglie']]);
  });
  it('la memoria tiene i lavori separati, e dice quando non riesce', () => {
    const c = new Map<string, string>();
    const m = new Memoria({ getItem: (k) => c.get(k) ?? null, setItem: (k, v) => void c.set(k, v), removeItem: (k) => void c.delete(k) });
    const [a, b] = [pieno(), { ...pieno(), id: 'altro', nome: 'Due' }];
    expect(m.salva(a, 1) && m.salva(b, 2)).toBe(true);
    expect(m.elenco().map((v) => v.id)).toEqual(['altro', a.id]);
    expect(m.apri(a.id)).toEqual(a);
    expect(new Memoria(null).salva(a)).toBe(false);
  });
  it('un oggetto dentro un altro si disegna dal vivo', () => {
    const fiore = daElenco([curva(20, 0), { cosa: 'Pezzo' }]);
    const uno = calcolaSegno({ ...LIBRERIA, Pezzo: daElenco([curva(10, 0)]) }, fiore);
    const due = calcolaSegno({ ...LIBRERIA, Pezzo: aggiungi(daElenco([curva(10, 0)]), null, { cosa: 'Rosetta' }).segno }, fiore);
    expect(due.tratti.length).toBeGreaterThan(uno.tratti.length);
  });
});
