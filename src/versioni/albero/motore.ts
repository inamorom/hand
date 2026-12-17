/**
 * Albero · il motore dietro le tre colonne: valutare la libreria (con memoria),
 * le miniature vive di ogni cosa, e "scrivere dove nasce il valore" (una
 * maniglia sul disegno cambia il numero là dove è scritto, non altrove).
 */

import { grammatica as G } from '../../core';
import { bersaglio, leggiIn, mettiIn, type Selezione } from '../../prove/modello';

export type Libreria = G.Libreria;

const VUOTO: G.Risultato = { strokes: [], tratti: [], aperture: [], giunti: [], ingombri: [], valori: [], copie: [], problemi: [] };

/** Valuta la libreria; un errore diventa un problema scritto, mai una pagina bianca. */
export function valutaSicuro(lib: Libreria, radice: string, seme: string, spiega = true): G.Risultato {
  if (!lib[radice]) return { ...VUOTO, problemi: [{ dove: radice, testo: 'Questa cosa non c\'è più nella libreria.' }] };
  try {
    return G.valuta(lib, radice, { seme, spiega });
  } catch (errore) {
    return { ...VUOTO, problemi: [{ dove: radice, testo: `Non riesco a disegnarlo: ${(errore as Error).message}` }] };
  }
}

// ---------------------------------------------------------------------------
// Miniature vive: ogni cosa disegnata da sola, in un quadratino
// ---------------------------------------------------------------------------

const MINIATURE = new WeakMap<Libreria, Map<string, string>>();

/** Il tracciato SVG (in un quadrato 0..24) di una cosa della libreria disegnata da sola. */
export function miniatura(lib: Libreria, id: string, seme = 'a'): string {
  let m = MINIATURE.get(lib);
  if (!m) MINIATURE.set(lib, (m = new Map()));
  const gia = m.get(id);
  if (gia !== undefined) return gia;
  const ris = valutaSicuro(lib, id, seme, false);
  let tratti = ris.tratti.filter((t) => !t.costruzione);
  if (tratti.length === 0) tratti = ris.tratti;
  const tutti = tratti.flatMap((t) => t.punti);
  let d = '';
  if (tutti.length > 0) {
    const xs = tutti.map((p) => p.x);
    const ys = tutti.map((p) => p.y);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const w = Math.max(...xs) - x0;
    const h = Math.max(...ys) - y0;
    const k = 19 / Math.max(w, h, 0.5);
    const ox = 2.5 + (19 - w * k) / 2;
    const oy = 2.5 + (19 - h * k) / 2;
    const X = (p: G.Punto) => (ox + (p.x - x0) * k).toFixed(1);
    const Y = (p: G.Punto) => (24 - (oy + (p.y - y0) * k)).toFixed(1);
    for (const t of tratti) {
      if (lunghezzaDi(t.punti) * k < 0.8) {
        d += `M${X(t.punti[0])} ${Y(t.punti[0])}h0.01`;
        continue;
      }
      const passo = Math.max(1, Math.floor(t.punti.length / 60));
      t.punti.forEach((p, i) => {
        if (i % passo !== 0 && i !== t.punti.length - 1) return;
        d += `${i === 0 ? 'M' : 'L'}${X(p)} ${Y(p)}`;
      });
    }
  }
  m.set(id, d);
  return d;
}

// ---------------------------------------------------------------------------
// Da dove viene un valore, e scriverlo là
// ---------------------------------------------------------------------------

/** Lo stato di un valore, come lo mostra il segnetto accanto alla riga. */
export type Provenienza = 'partenza' | 'cambiata' | 'ereditata' | 'guidata';

export function eGuidato(v: unknown): boolean {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return 'turno' in o || 'ordine' in o || 'passi' in o || ('caso' in o && !!o.caso);
}

/** Il valore spiegato di una copia per un indirizzo (dalla valutazione con `spiega`). */
export function spiegato(ris: G.Risultato, percorso: string | null, indirizzo: string): G.ValoreSpiegato | undefined {
  if (!percorso) return undefined;
  return ris.valori.find((v) => v.percorso === percorso && v.indirizzo === indirizzo);
}

/** Il "da" di un valore spiegato dice proprio questa cosa (o nessuno)? */
export function daQuestaCosa(lib: Libreria, id: string, da: string): boolean {
  if (da === 'partenza') return true;
  const def = lib[id];
  if (!def) return false;
  const tipo = def.tipo === 'linea' ? 'Linea' : 'Oggetto';
  return da === `${tipo} «${def.nome}»` || da.startsWith(`${tipo} «${def.nome}», aperture`);
}

export const chiaveDi = (lib: Libreria, nome: string, tipo: 'Linea' | 'Oggetto'): string | undefined =>
  Object.keys(lib).find((k) => lib[k].nome === nome && (lib[k].tipo === 'linea') === (tipo === 'Linea'));

/** Tiene il modo del Valore (± a caso, a passi…) e cambia solo il numero di base. */
export function conNumero(vecchio: unknown, n: number): unknown {
  if (vecchio !== null && typeof vecchio === 'object' && !Array.isArray(vecchio)) {
    const o = vecchio as G.ValoreNum;
    if (o.passi) return { ...o, passi: { ...o.passi, da: n } };
    if (o.turno || o.ordine) return n;
    return { ...o, fisso: n };
  }
  return n;
}

/** Il numero di base di un Valore (per le maniglie). */
export function numeroDi(v: unknown, partenza: number): number {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') {
    const o = v as G.ValoreNum;
    return o.fisso ?? o.passi?.da ?? o.turno?.[0] ?? partenza;
  }
  return partenza;
}

function scriviNellaRegola(lib: Libreria, nomeOggetto: string, nomeRegola: string, via: Array<string | number>, n: number): Libreria {
  const id = chiaveDi(lib, nomeOggetto, 'Oggetto');
  const def = id ? lib[id] : undefined;
  if (!id || def?.tipo !== 'oggetto') return lib;
  const i = def.regole.findIndex((r) => r.nome === nomeRegola);
  if (i < 0) return lib;
  const tutta: Array<string | number> = ['regole', i, ...via];
  return { ...lib, [id]: mettiIn(def, tutta, conNumero(leggiIn(def, tutta), n)) };
}

/**
 * Scrive il numero `n` di una variabile di una copia là dove quel valore nasce:
 * nella cosa stessa, nel ritocco di una parte, nella regola o nella sola
 * apertura. `indirizzo` è quello della variabile nella cosa della copia.
 * Restituisce anche, in parole, dove ha scritto.
 */
export function scriviAllaFonte(lib: Libreria, ris: G.Risultato, idCosa: string, percorso: string | null, indirizzo: string, n: number, regolaDiRiserva?: { oggetto: string; nome: string }): Libreria {
  const sp = spiegato(ris, percorso, indirizzo);
  const da = sp?.da ?? 'partenza';
  const giunto = /^giunto\/(.+)$/.exec(indirizzo);
  if (giunto) {
    const mA = /^Linea «([^»]+)», aperture «([^»]+)»$/.exec(da);
    const mR = /^Oggetto «([^»]+)», regola «([^»]+)»(?:, apertura (\d+))?/.exec(da);
    if (mA) {
      const id = chiaveDi(lib, mA[1], 'Linea');
      const def = id ? lib[id] : undefined;
      if (id && def?.tipo === 'linea') {
        const capo = mA[2] === 'inizio' || mA[2] === 'fine';
        const via: Array<string | number> = capo ? [mA[2]] : ['aperture', (def.aperture ?? []).findIndex((g) => g.etichetta === mA[2])];
        return { ...lib, [id]: mettiIn(def, [...via, 'giunto', giunto[1]], conNumero(leggiIn(def, [...via, 'giunto', giunto[1]]), n)) };
      }
    }
    if (mR && mR[3]) return scriviNellaRegola(lib, mR[1], mR[2], ['singoli', mR[3], indirizzo], n);
    if (mR) {
      const freccia = da.indexOf(' → ');
      if (freccia >= 0) {
        // Ritoccato sulla regola da un oggetto più fuori: si scrive in quel ritocco.
        return scriviRitoccoDaFuori(lib, da, n);
      }
      return scriviNellaRegola(lib, mR[1], mR[2], ['come', giunto[1]], n);
    }
    if (regolaDiRiserva) {
      const def = lib[regolaDiRiserva.oggetto];
      if (def?.tipo === 'oggetto') return scriviNellaRegola(lib, def.nome, regolaDiRiserva.nome, ['come', giunto[1]], n);
    }
    return lib;
  }
  if (daQuestaCosa(lib, idCosa, da)) {
    const r = bersaglio(lib, idCosa, indirizzo);
    if (!r) return lib;
    return r.riga.scrivi(lib, conNumero(r.riga.leggi(lib), n));
  }
  return scriviRitoccoDaFuori(lib, da, n);
}

function scriviRitoccoDaFuori(lib: Libreria, da: string, n: number): Libreria {
  const freccia = da.indexOf(' → ');
  if (freccia < 0) return lib;
  const dove = da.slice(0, freccia);
  const scritto = da.slice(freccia + 3);
  const mApertura = /^Oggetto «([^»]+)», regola «([^»]+)», apertura (\d+)$/.exec(dove);
  if (mApertura) return scriviNellaRegola(lib, mApertura[1], mApertura[2], ['singoli', mApertura[3], scritto], n);
  const mRegola = /^Oggetto «([^»]+)», regola «([^»]+)»$/.exec(dove);
  if (mRegola) return scriviNellaRegola(lib, mRegola[1], mRegola[2], ['ritocchi', scritto], n);
  const mParte = /^Oggetto «([^»]+)», parte «([^»]+)»$/.exec(dove);
  if (mParte) {
    const id = chiaveDi(lib, mParte[1], 'Oggetto');
    const def = id ? lib[id] : undefined;
    if (!id || def?.tipo !== 'oggetto') return lib;
    const i = def.parti.findIndex((p) => p.id === mParte[2]);
    if (i < 0) return lib;
    const resto = scritto.startsWith(`parte/${mParte[2]}/`) ? scritto.slice(`parte/${mParte[2]}/`.length) : scritto;
    return { ...lib, [id]: mettiIn(def, ['parti', i, 'ritocchi', resto], conNumero(def.parti[i].ritocchi?.[resto], n)) };
  }
  const mOggetto = /^Oggetto «([^»]+)»$/.exec(dove);
  if (mOggetto) {
    const id = chiaveDi(lib, mOggetto[1], 'Oggetto');
    if (!id) return lib;
    const r = bersaglio(lib, id, scritto);
    return r ? r.riga.scrivi(lib, conNumero(r.riga.leggi(lib), n)) : lib;
  }
  return lib;
}

/** Dove porta il "da" di un valore spiegato (una selezione da aprire). */
export function selezioneDelDa(lib: Libreria, da: string): Selezione | null {
  const m = /^(Linea|Oggetto) «([^»]+)»(?:, (regola|aperture|parte) «([^»]+)»)?/.exec(da);
  if (!m) return null;
  const id = chiaveDi(lib, m[2], m[1] as 'Linea' | 'Oggetto');
  if (!id) return null;
  if (m[3] === 'regola') return { tipo: 'regola', id, nome: m[4] };
  if (m[3] === 'aperture') return { tipo: 'gruppo', id, etichetta: m[4] };
  return { tipo: 'cosa', id };
}

/** "Oggetto «Cascata», regola «fiori», apertura 1 → …" in parole brevi. */
export function daInParole(da: string): string {
  const freccia = da.indexOf(' → ');
  const dove = freccia >= 0 ? da.slice(0, freccia) : da;
  return dove
    .replace(/^(Oggetto|Linea) /, '')
    .replace(', regola ', ' › regola ')
    .replace(', parte ', ' › parte ')
    .replace(', apertura ', ' › apertura n. ')
    .replace(', aperture ', ' › aperture ');
}

// ---------------------------------------------------------------------------
// Geometria sul foglio
// ---------------------------------------------------------------------------

export interface Posto {
  p: G.Punto;
  /** Direzione della linea (radianti). */
  dir: number;
}

export function lunghezzaDi(punti: G.Punto[]): number {
  let L = 0;
  for (let i = 1; i < punti.length; i++) L += Math.hypot(punti[i].x - punti[i - 1].x, punti[i].y - punti[i - 1].y);
  return L;
}

/** Il punto della spezzata a una frazione `u` della sua lunghezza. */
export function puntoA(punti: G.Punto[], u: number): Posto {
  if (punti.length === 0) return { p: { x: 0, y: 0 }, dir: 0 };
  if (punti.length === 1) return { p: punti[0], dir: 0 };
  const lun: number[] = [0];
  for (let i = 1; i < punti.length; i++) lun.push(lun[i - 1] + Math.hypot(punti[i].x - punti[i - 1].x, punti[i].y - punti[i - 1].y));
  const L = lun[lun.length - 1] || 1;
  const s = Math.max(0, Math.min(1, u)) * L;
  let i = 1;
  while (i < punti.length - 1 && lun[i] < s) i++;
  const a = punti[i - 1];
  const b = punti[i];
  const t = (s - lun[i - 1]) / (lun[i] - lun[i - 1] || 1);
  return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, dir: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** La frazione di lunghezza del punto della spezzata più vicino a `q`, e la distanza. */
export function uVicino(punti: G.Punto[], q: G.Punto): { u: number; d: number } {
  let L = 0;
  const lun: number[] = [0];
  for (let i = 1; i < punti.length; i++) {
    L += Math.hypot(punti[i].x - punti[i - 1].x, punti[i].y - punti[i - 1].y);
    lun.push(L);
  }
  let meglio = { u: 0, d: Infinity };
  for (let i = 1; i < punti.length; i++) {
    const a = punti[i - 1];
    const b = punti[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y);
    if (d < meglio.d) meglio = { u: (lun[i - 1] + t * (lun[i] - lun[i - 1])) / (L || 1), d };
  }
  return meglio;
}

/** Curvatura con segno (1/mm) lungo la spezzata, in `n` campioni da u = 0 a 1. */
export function curvatura(punti: G.Punto[], n = 120): number[] {
  const L = lunghezzaDi(punti);
  if (punti.length < 3 || L <= 0) return new Array(n).fill(0);
  // Finestra di qualche percento della linea: sui punti fitti di una curva liscia
  // tre punti troppo vicini danno solo il rumore della spezzata.
  const h = Math.min(0.08, Math.max(L * 0.03, 0.6) / L);
  const grezza: number[] = [];
  const out = grezza;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const a = puntoA(punti, Math.max(0, u - h)).p;
    const b = puntoA(punti, u).p;
    const c = puntoA(punti, Math.min(1, u + h)).p;
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    const ac = Math.hypot(c.x - a.x, c.y - a.y);
    const area2 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    out.push(ab * bc * ac > 1e-9 ? (2 * area2) / (ab * bc * ac) : 0);
  }
  return grezza.map((_, i) => {
    let t = 0;
    let c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      t += grezza[j];
      c++;
    }
    return t / c;
  });
}

/**
 * La somiglianza (con specchio se serve) che porta la linea disegnata da sola
 * sul suo posto nel foglio: serve a mettere i punti di forma sopra la copia.
 */
export interface Trasformazione {
  a: (p: G.Punto) => G.Punto;
  da: (p: G.Punto) => G.Punto;
}

export function trasformazione(sola: G.Punto[], copia: G.Punto[]): Trasformazione | null {
  if (sola.length < 2 || copia.length < 2) return null;
  const s0 = sola[0];
  const s1 = sola[sola.length - 1];
  const c0 = copia[0];
  const c1 = copia[copia.length - 1];
  const vs = { x: s1.x - s0.x, y: s1.y - s0.y };
  const vc = { x: c1.x - c0.x, y: c1.y - c0.y };
  const ls = Math.hypot(vs.x, vs.y);
  const lc = Math.hypot(vc.x, vc.y);
  if (ls < 1e-6 || lc < 1e-6) return null;
  const k = lc / ls;
  const angS = Math.atan2(vs.y, vs.x);
  const angC = Math.atan2(vc.y, vc.x);
  const ms = sola[Math.floor(sola.length / 2)];
  const mc = copia[Math.floor(copia.length / 2)];
  const lato = (o: G.Punto, v: G.Punto, p: G.Punto) => Math.sign(v.x * (p.y - o.y) - v.y * (p.x - o.x));
  const ls1 = lato(s0, vs, ms);
  const specchio = ls1 !== 0 && ls1 !== lato(c0, vc, mc);
  const ruota = (x: number, y: number, ang: number) => ({ x: x * Math.cos(ang) - y * Math.sin(ang), y: x * Math.sin(ang) + y * Math.cos(ang) });
  return {
    a: (p) => {
      const q = ruota(p.x - s0.x, p.y - s0.y, -angS);
      const r = ruota(q.x * k, (specchio ? -q.y : q.y) * k, angC);
      return { x: c0.x + r.x, y: c0.y + r.y };
    },
    da: (p) => {
      const q = ruota(p.x - c0.x, p.y - c0.y, -angC);
      const r = ruota(q.x / k, (specchio ? -q.y : q.y) / k, angS);
      return { x: s0.x + r.x, y: s0.y + r.y };
    },
  };
}

/** Il nome nuovo di una cosa diventa anche la sua chiave nella libreria, e ogni riferimento la segue. */
export function rinominaCosa(lib: Libreria, id: string, nome: string): { lib: Libreria; id: string } {
  const def = lib[id];
  if (!def) return { lib, id };
  if (lib[nome] && nome !== id) return { lib: { ...lib, [id]: { ...def, nome } }, id };
  const nuovoId = nome;
  const cambiaScelta = (c: G.Scelta<string | null>): G.Scelta<string | null> => {
    if (c === id) return nuovoId;
    if (c !== null && typeof c === 'object') {
      if ('turno' in c) return { turno: c.turno.map((x) => (x === id ? nuovoId : x)) };
      if ('caso' in c) return { caso: c.caso.map(([x, p]) => [x === id ? nuovoId : x, p] as [string | null, number]) };
      if ('ordine' in c) return { ordine: c.ordine.map(([t, x]) => [t, x === id ? nuovoId : x] as [number, string | null]) };
    }
    return c;
  };
  const out: Libreria = {};
  for (const [k, d] of Object.entries(lib)) {
    const chiave = k === id ? nuovoId : k;
    let nd: G.Linea | G.Oggetto = k === id ? { ...d, nome } : d;
    if (nd.tipo === 'oggetto') {
      nd = {
        ...nd,
        parti: nd.parti.map((p) => (p.oggetto === id ? { ...p, oggetto: nuovoId } : p)),
        regole: nd.regole.map((r) => ({ ...r, cosa: cambiaScelta(r.cosa) })),
      };
    }
    out[chiave] = nd;
  }
  return { lib: out, id: nuovoId };
}
