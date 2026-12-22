/**
 * Dal segno ai tratti: tutto passa da `valuta`, il motore unico della
 * grammatica. Qui si decide solo che cosa chiedergli, e per il foglio si trova
 * dove sta ogni testa.
 */

import { valuta, type Gruppo, type Libreria, type Linea, type Oggetto, type Punto, type Ritocchi, type Tratto } from '../core/grammatica';
import type { PenStrategyId, Stroke } from '../core/types';
import { piegaVerso, percorri, versoTra, type Anello, type Posa } from './arco';
import { indirizzo, mosse, numero, type Mossa } from './modello';

const RAD = Math.PI / 180;

export interface TrattoDelSegno extends Tratto {
  /** Id della mossa che l'ha disegnato. */
  mossa: string;
  /** Cresciuto lungo un'altra mossa (un ramo). */
  ramo: boolean;
  /** Il numero del punto da cui cresce, da 1: resta lo stesso anche se altri punti sono vuoti. */
  punto?: number;
}

export interface SegnoCalcolato {
  mosse: Mossa[];
  tratti: TrattoDelSegno[];
  strokes: Stroke[];
  /** Da che posa parte ogni mossa e dove finisce (dove si attacca la prossima). */
  capi: Map<string, { inizio: Posa; fine: Posa }>;
  problemi: string[];
}

/** `…/m3.0.0/…` → `m3`; `…/stelo/…` → `stelo`. */
function chiE(percorso: string, dopo: string): { mossa: string; ramo: boolean } {
  const resto = percorso.slice(dopo.length).split('/')[0];
  const nudo = resto.replace(/\.\d+\.\d+$/, '');
  return nudo.endsWith(' rami') ? { mossa: nudo.slice(0, -5), ramo: true } : { mossa: nudo, ramo: false };
}

/** Direzione del segno sul tavolo: 90° = verso l'alto. */
export const IN_SU = 90;

export function calcolaSegno(lib: Libreria, segno: Oggetto, penna?: PenStrategyId, seme = 'segno'): SegnoCalcolato {
  const elenco = mosse(lib, segno);
  const tavolo: Oggetto = { tipo: 'oggetto', nome: 'Tavolo', parti: [{ id: 'segno', oggetto: '§segno', angolo: IN_SU }], regole: [] };
  const r = valuta({ ...lib, '§segno': segno, '§tavolo': tavolo }, '§tavolo', { seme, penna });
  const prefisso = '§tavolo/segno/';
  const punti = new Map(r.giunti.filter((g) => g.padre === '§tavolo/segno' && g.regola.endsWith(' rami')).map((g) => [g.percorso, g.apertura]));
  const puntoDi = (percorso: string): number | undefined => punti.get(percorso.split('/').slice(0, 3).join('/'));
  const tratti = r.tratti.map((t) => ({ ...t, ...chiE(t.percorso, prefisso), punto: puntoDi(t.percorso) })).filter((t) => !t.costruzione);
  const capi: SegnoCalcolato['capi'] = new Map();
  const parte = r.tratti.find((t) => t.percorso.startsWith(prefisso));
  let ultima: Posa = { x: parte?.punti[0]?.x ?? 0, y: parte?.punti[0]?.y ?? 0, dir: IN_SU * RAD + numero(segno.parti[0]?.angolo) * RAD };
  for (const m of elenco) {
    // I giunti della catena dicono da dove parte la mossa (dopo lo stacco); con piu' volte conta la prima.
    const g = r.giunti.find((q) => q.padre === '§tavolo/segno' && q.regola === m.id);
    const inizio: Posa = g ? { x: g.pos.x + Math.cos(g.dir) * g.distanza, y: g.pos.y + Math.sin(g.dir) * g.distanza, dir: g.dir } : ultima;
    const fini = r.aperture.filter((a) => a.etichetta === 'fine' && chiE(a.percorso, prefisso).mossa === m.id && !chiE(a.percorso, prefisso).ramo);
    const f = fini[fini.length - 1];
    ultima = f ? { x: f.pos.x, y: f.pos.y, dir: f.dir } : inizio;
    capi.set(m.id, { inizio, fine: ultima });
  }
  return { mosse: elenco, tratti, strokes: r.strokes, capi, problemi: r.problemi.map((p) => p.testo) };
}

// --- Il foglio -----------------------------------------------------------------

/** Quello che e' stato deciso a mano per una copia sola. Il resto lo decide il foglio. */
export interface CopiaAMano {
  /** Da dove nasce: x sul foglio, mm. */
  base?: number;
  /** Dove sta la testa, mm. Una testa messa a mano non si sposta piu' da sola. */
  testa?: [number, number];
  grandezza?: number;
  /** Un altro tiro di dado solo per lei. */
  seme?: number;
  /** Tolta dal foglio. */
  via?: boolean;
}

export interface Foglio {
  larghezza: number;
  altezza: number;
  /** L'area di partenza, in mm dall'angolo in basso a sinistra: una linea (`alto` 0) o una fascia. */
  terra: { x0: number; x1: number; y: number; alto: number };
  quante: number;
  seme: number;
  /** Quanto sono diverse tra loro (0 = tutte uguali, 1:1). */
  diversi: number;
  /** Le teste non si toccano. */
  siScansano: boolean;
  /** Quali miei oggetti crescono qui. Vuoto = quello aperto. */
  insieme: string[];
  copie: Record<number, CopiaAMano>;
}

export interface CopiaSulFoglio {
  k: number;
  tratti: TrattoDelSegno[];
  strokes: Stroke[];
  /** Quale dei miei oggetti e'. */
  segno: string;
  /** Dove nasce, e il cerchio della sua testa. */
  base: Punto;
  testa: Punto & { r: number };
}

export interface FoglioCalcolato {
  copie: CopiaSulFoglio[];
  strokes: Stroke[];
  libreria: Libreria;
}

const TERRA = '§terra';
const FOGLIO = '§foglio';
const VARIO = ' · vario';

const cerchio = (punti: Punto[]): Punto & { r: number } => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of punti) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2 };
};

/** Le mosse in cima allo stelo, prima della prima che resta rigida. */
function quanteMorbide(m: Mossa[]): number {
  let n = 0;
  while (n < m.length && m[n].morbida) n++;
  // Un segno fatto di sole curve non ha una testa: l'ultima curva fa da punta.
  return n;
}

/** Quanto cambia una copia dall'altra: si scrive nei Valori delle mosse, e basta. */
function variazione(lib: Libreria, m: Mossa[], quanto: number): Ritocchi {
  const r: Ritocchi = {};
  if (quanto <= 0) return r;
  const morbide = quanteMorbide(m);
  m.forEach((q, i) => {
    if (q.caso) return;
    if (q.tipo === 'curva' || q.tipo === 'occhiello') {
      const def = lib[q.cosa] as Linea;
      const base = 'punti' in def.forma ? Math.hypot(def.forma.punti[1].x - def.forma.punti[0].x, def.forma.punti[1].y - def.forma.punti[0].y) : 10;
      const l = q.l / base;
      r[indirizzo(q, 'passaggi/allunga/di')] = { fisso: l, caso: l * (i < morbide ? 0.5 : 0.3) * quanto };
      r[indirizzo(q, 'passaggi/piega/gradi')] = { fisso: q.g, caso: (Math.abs(q.g) * 0.12 + 14) * quanto };
    } else if (q.tipo === 'oggetto' || q.tipo === 'baffi') {
      r[indirizzo(q, 'oggetto/grandezza')] = { fisso: q.grandezza, caso: q.grandezza * 0.3 * quanto };
    }
  });
  r['oggetto/specchiato'] = { caso: [[true, 1], [false, 1]] };
  return r;
}

/** I segni che crescono sul foglio e la regola che li fa nascere, scritti nella grammatica. */
export function componi(lib: Libreria, segni: Record<string, Oggetto>, f: Foglio, singoli: Record<number, Ritocchi> = {}): { lib: Libreria; radice: string } {
  const nuova: Libreria = { ...lib };
  const vari: string[] = [];
  for (const [id, segno] of Object.entries(segni)) {
    nuova[id] = segno;
    const vario = `${id}${VARIO}`;
    nuova[vario] = { tipo: 'oggetto', nome: vario, parti: [{ id: 'segno', oggetto: id, ritocchi: variazione(lib, mosse(lib, segno), f.diversi) }], regole: [] };
    vari.push(vario);
  }
  const n = Math.max(1, Math.round(f.quante));
  const { x0, x1, y, alto } = f.terra;
  const singole: NonNullable<Gruppo['singole']> = {};
  const aMano: Record<number, Ritocchi> = {};
  for (const [chiave, c] of Object.entries(f.copie)) {
    const k = Number(chiave) + 1;
    if (k > n) continue;
    if (c.base !== undefined && x1 !== x0) singole[k] = { dove: Math.max(0, Math.min(100, ((c.base - x0) / (x1 - x0)) * 100)) };
    aMano[k] = { ...(c.grandezza !== undefined ? { 'oggetto/grandezza': c.grandezza } : {}), ...(c.seme !== undefined ? { 'oggetto/seme': `copia ${c.seme}` } : {}) };
  }
  for (const [k, r] of Object.entries(singoli)) aMano[Number(k)] = { ...(aMano[Number(k)] ?? {}), ...r };
  nuova[TERRA] = {
    tipo: 'linea',
    nome: 'Terra',
    penna: { penna: 'nessuna' },
    forma: { punti: [{ x: 0, y: 0 }, { x: Math.max(0.01, x1 - x0), y: 0 }] },
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'attacco', quante: n, da: 50 / n, a: 100 - 50 / n, irregolarita: 35 * f.diversi, direzione: { fisso: IN_SU, caso: 14 * f.diversi }, singole }],
  };
  nuova[FOGLIO] = {
    tipo: 'oggetto',
    nome: 'Foglio',
    parti: [{ id: 'terra', oggetto: TERRA, x: x0, y }],
    regole: [
      {
        nome: 'cresce',
        dove: { parte: 'terra', etichetta: 'attacco' },
        cosa: vari.length === 1 ? vari[0] : { caso: vari.map((v): [string, number] => [v, 1]) },
        come: alto > 0 ? { stacco: true, distanza: { fisso: alto / 2, caso: alto / 2 } } : { continuita: 'liscio' },
        singoli: aMano,
      },
    ],
  };
  return { lib: nuova, radice: FOGLIO };
}

/** Allontana i cerchi che si toccano. Quelle `ferme` non si spostano. */
export function scansa(c: Array<{ x: number; y: number; r: number }>, area: { x0: number; y0: number; x1: number; y1: number }, ferma: (i: number) => boolean, margine = 1.5): void {
  for (let giro = 0; giro < 80; giro++) {
    let mosso = false;
    for (let i = 0; i < c.length; i++) {
      for (let j = i + 1; j < c.length; j++) {
        const [a, b] = [c[i], c[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-3;
        const o = a.r + b.r + margine - d;
        if (o <= 0.01) continue;
        if (ferma(i) && ferma(j)) continue;
        mosso = true;
        const quota = ferma(i) ? 0 : ferma(j) ? 1 : 0.5;
        a.x -= (dx / d) * o * quota;
        a.y -= (dy / d) * o * quota;
        b.x += (dx / d) * o * (1 - quota);
        b.y += (dy / d) * o * (1 - quota);
      }
    }
    for (const [i, q] of c.entries()) {
      if (ferma(i)) continue;
      q.x = area.x1 - area.x0 > 2 * q.r ? Math.min(area.x1 - q.r, Math.max(area.x0 + q.r, q.x)) : (area.x0 + area.x1) / 2;
      q.y = area.y1 - area.y0 > 2 * q.r ? Math.min(area.y1 - q.r, Math.max(area.y0 + q.r, q.y)) : (area.y0 + area.y1) / 2;
    }
    if (!mosso) break;
  }
}

/**
 * Il foglio in due passi. Prima si lascia crescere tutto com'e'. Poi ogni testa
 * va dove l'hanno tirata e dove non tocca le altre, e lo stelo si piega per
 * arrivarci: i suoi numeri nuovi si scrivono come ritocchi di quella copia, il
 * gradino piu' vicino della precedenza. Il risultato e' ancora solo grammatica.
 */
export function calcolaFoglio(lib: Libreria, segni: Record<string, Oggetto>, f: Foglio, penna?: PenStrategyId): FoglioCalcolato {
  const opzioni = { seme: `foglio ${f.seme}`, penna };
  const primo = componi(lib, segni, f);
  const r = valuta(primo.lib, primo.radice, { ...opzioni, spiega: true });
  const nati = r.giunti.filter((g) => g.padre === FOGLIO && !f.copie[g.apertura - 1]?.via);
  const valori = new Map(r.valori.map((v) => [`${v.percorso}|${v.indirizzo}`, v.valore]));
  const singoli: Record<number, Ritocchi> = {};
  const stato = nati.map((g) => {
    const id = g.cosa.slice(0, -VARIO.length);
    const elenco = mosse(lib, segni[id]);
    const dentro = `${g.percorso}/segno`;
    const suoi = r.tratti.filter((t) => t.percorso.startsWith(`${dentro}/`)).map((t) => ({ ...t, ...chiE(t.percorso, `${dentro}/`) }));
    const morbide = quanteMorbide(elenco);
    const specchio = valori.get(`${dentro}|oggetto/specchiato`) === true || segni[id].specchiato === true ? -1 : 1;
    const rigidi = new Set(elenco.slice(morbide).map((m) => m.id));
    const inTesta = suoi.filter((t) => !t.costruzione && rigidi.has(t.mossa));
    const ultimaMorbida = elenco[morbide - 1];
    const punta = suoi.filter((t) => t.mossa === ultimaMorbida?.id && !t.ramo).flatMap((t) => t.punti);
    const testa = inTesta.length ? cerchio(inTesta.flatMap((t) => t.punti)) : { ...(punta[punta.length - 1] ?? g.pos), r: 2 };
    return { g, id, elenco, dentro, suoi, morbide, specchio, testa, haTesta: inTesta.length > 0, punta: punta[punta.length - 1] ?? g.pos };
  });

  const aMano = (s: (typeof stato)[number]) => f.copie[s.g.apertura - 1] ?? {};
  const mete = stato.map((s) => {
    const t = aMano(s).testa;
    return { x: t?.[0] ?? s.testa.x, y: t?.[1] ?? s.testa.y, r: s.testa.r };
  });
  const conTesta = stato.map((s, i) => ({ s, m: mete[i] })).filter(({ s }) => s.haTesta && s.morbide > 0);
  if (f.siScansano && conTesta.length > 0) {
    scansa(conTesta.map(({ m }) => m), { x0: 4, y0: Math.min(f.terra.y + 14, f.altezza / 2), x1: f.larghezza - 4, y1: f.altezza - 4 }, (i) => aMano(conTesta[i].s).testa !== undefined);
  }

  stato.forEach((s, i) => {
    const dx = mete[i].x - s.testa.x;
    const dy = mete[i].y - s.testa.y;
    if (s.morbide === 0 || Math.hypot(dx, dy) < 0.05) return;
    // Quello che il motore ha tirato a sorte per questa copia.
    const letto = (m: Mossa, variabile: string, altrimenti: number): number => {
      const p = m.sede === 'parte' ? `${s.dentro}/${m.id}` : `${s.dentro}/${m.id}.0.0`;
      const v = valori.get(`${p}|${variabile}`);
      return typeof v === 'number' ? v : altrimenti;
    };
    const G = aMano(s).grandezza ?? 1;
    const base = (m: Mossa): number => {
      const def = lib[m.cosa];
      return G * (def?.tipo === 'linea' && 'punti' in def.forma ? Math.hypot(def.forma.punti[1].x - def.forma.punti[0].x, def.forma.punti[1].y - def.forma.punti[0].y) : 10);
    };
    const catena: Array<Anello & { m?: Mossa }> = s.elenco.slice(0, s.morbide).map((m) => ({
      morbida: true as const,
      m,
      l: letto(m, 'passaggi/allunga/di', (m.l * G) / base(m)) * base(m),
      g: letto(m, 'passaggi/piega/gradi', m.g) * s.specchio,
      prima: m.passaggio === 'spigolo' ? m.angolo * RAD * s.specchio : 0,
    }));
    const sola = catena.length === 1;
    if (sola) {
      const a = catena[0] as Extract<Anello, { morbida: true }> & { m?: Mossa };
      catena.splice(0, 1, { ...a, l: a.l / 2, g: a.g / 2 }, { ...a, l: a.l / 2, g: a.g / 2, prima: 0 });
    }
    const da: Posa = { x: s.g.pos.x + Math.cos(s.g.dir) * s.g.distanza, y: s.g.pos.y + Math.sin(s.g.dir) * s.g.distanza, dir: s.g.dir };
    // Si parte da dove il motore la mette davvero: il conto sugli archi serve per lo spostamento.
    const f0 = percorri(da, catena);
    const { catena: nuova } = piegaVerso(da, catena, { x: f0.x + dx, y: f0.y + dy });
    const scritti: Ritocchi = {};
    const scrivi = (m: Mossa, variabile: string, v: unknown): void => {
      scritti[`parte/segno/${indirizzo(m, variabile)}`] = v;
    };
    if (sola) {
      const m = s.elenco[0];
      const [a, b] = nuova as Array<Extract<Anello, { morbida: true }>>;
      const u = a.l / (a.l + b.l);
      // Due meta' che girano diverso: lo stesso "Piega", con il grafico di dove gira.
      const ka = a.g / a.l;
      const kb = b.g / b.l;
      scrivi(m, 'passaggi/allunga/di', (a.l + b.l) / base(m));
      scrivi(m, 'passaggi/piega/gradi', Math.abs(a.g) + Math.abs(b.g));
      scrivi(m, 'passaggi/piega/lungo', [
        { u: 0, v: ka * s.specchio, continuity: 'C0', spanMode: 'linear' },
        { u: Math.max(0.01, u - 0.02), v: ka * s.specchio, continuity: 'C0', spanMode: 'linear' },
        { u: Math.min(0.99, u + 0.02), v: kb * s.specchio, continuity: 'C0', spanMode: 'linear' },
        { u: 1, v: kb * s.specchio, continuity: 'C0', spanMode: 'linear' },
      ]);
    } else {
      nuova.forEach((a, j) => {
        if (!a.morbida) return;
        const m = s.elenco[j];
        scrivi(m, 'passaggi/allunga/di', a.l / base(m));
        scrivi(m, 'passaggi/piega/gradi', a.g * s.specchio);
      });
    }
    singoli[s.g.apertura] = scritti;
  });

  const secondo = componi(lib, segni, f, singoli);
  const v2 = Object.keys(singoli).length ? valuta(secondo.lib, secondo.radice, opzioni) : r;
  const tolte = Object.entries(f.copie).filter(([, c]) => c.via).map(([k]) => Number(k));
  const percorsiVia = r.giunti.filter((g) => g.padre === FOGLIO && tolte.includes(g.apertura - 1)).map((g) => `${g.percorso}/`);
  const copie = stato.map((s, i): CopiaSulFoglio => {
    const suoi = v2.tratti.filter((t) => t.percorso.startsWith(`${s.dentro}/`)).map((t) => ({ ...t, ...chiE(t.percorso, `${s.dentro}/`) })).filter((t) => !t.costruzione);
    return { k: s.g.apertura - 1, tratti: suoi, strokes: suoi.flatMap((t) => (t.stroke ? [t.stroke] : [])), base: { x: s.g.pos.x + Math.cos(s.g.dir) * s.g.distanza, y: s.g.pos.y + Math.sin(s.g.dir) * s.g.distanza }, segno: s.id, testa: s.morbide > 0 ? mete[i] : s.testa };
  });
  return { copie, strokes: v2.strokes.filter((t) => !percorsiVia.some((p) => t.id.startsWith(p))), libreria: secondo.lib };
}

export { numero, versoTra };
