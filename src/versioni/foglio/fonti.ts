/**
 * Da dove viene un valore di una copia, e come riscriverlo proprio lì.
 *
 * La grammatica dice per ogni valore risolto dove è scritto (`ValoreSpiegato.da`):
 * nella cosa stessa, in un ritocco di una parte o di una regola, nel ritocco di
 * una sola apertura, nel giunto di un gruppo di aperture. Una maniglia sul segno
 * scrive dove il valore vince: così quello che trascini si muove davvero, e il
 * cartellino dice dove è andato a scrivere.
 */

import { grammatica as G } from '../../core';
import { leggiIn, mettiIn, tutteLeRighe, type Selezione, type Via } from '../../prove/modello';

type Libreria = G.Libreria;

export interface Fonte {
  /** In parole corte, per il cartellino della maniglia. */
  parole: string;
  /** La cosa da aprire per vedere dove è scritto. */
  sel: Selezione | null;
  leggi: (lib: Libreria) => unknown;
  scrivi: (lib: Libreria, v: unknown) => Libreria;
  /** Il valore risolto su questa copia. */
  ora: number | string | boolean | null;
}

const idPerNome = (lib: Libreria, nome: string, tipo?: 'linea' | 'oggetto'): string | undefined =>
  Object.keys(lib).find((k) => lib[k].nome === nome && (!tipo || lib[k].tipo === tipo));

const viaFonte = (via: Via, parole: string, sel: Selezione | null, ora: Fonte['ora']): Fonte => ({
  parole,
  sel,
  ora,
  leggi: (lib) => leggiIn(lib, via),
  scrivi: (lib, v) => mettiIn(lib, via, v),
});

/** La riga di una cosa con questo indirizzo, se c'è (scrive nella cosa stessa). */
function fontePropria(lib: Libreria, id: string, indirizzo: string, ora: Fonte['ora']): Fonte | null {
  const r = tutteLeRighe(lib, id).find((x) => x.indirizzo === indirizzo);
  if (!r) return null;
  return { parole: `${lib[id].nome}`, sel: { tipo: 'cosa', id }, ora, leggi: r.leggi, scrivi: r.scrivi };
}

export function fonte(lib: Libreria, ris: G.Risultato, percorso: string, indirizzo: string): Fonte | null {
  const v = ris.valori.find((x) => x.percorso === percorso && x.indirizzo === indirizzo);
  const ora = v?.valore ?? null;
  const da = v?.da ?? 'partenza';
  const giunto = /^giunto\/(.+)$/.exec(indirizzo);
  const freccia = da.indexOf(' → ');
  if (freccia >= 0) {
    const sinistra = da.slice(0, freccia);
    const indirizzoScritto = da.slice(freccia + 3);
    const m = /^Oggetto «([^»]+)»(?:, (parte|regola) «([^»]+)»(?:, apertura (\d+))?)?$/.exec(sinistra);
    if (!m) return null;
    const ogg = idPerNome(lib, m[1], 'oggetto');
    if (!ogg) return null;
    const def = lib[ogg] as G.Oggetto;
    if (m[2] === 'parte') {
      const i = def.parti.findIndex((p) => p.id === m[3]);
      if (i < 0) return null;
      return viaFonte([ogg, 'parti', i, 'ritocchi', indirizzoScritto], `${def.nome} › parte ${m[3]}`, { tipo: 'cosa', id: ogg }, ora);
    }
    if (m[2] === 'regola') {
      const i = def.regole.findIndex((r) => r.nome === m[3]);
      if (i < 0) return null;
      if (m[4]) return viaFonte([ogg, 'regole', i, 'singoli', Number(m[4]), indirizzoScritto], `${def.nome} › ${m[3]} › n. ${m[4]}`, { tipo: 'regola', id: ogg, nome: m[3] }, ora);
      return viaFonte([ogg, 'regole', i, 'ritocchi', indirizzoScritto], `${def.nome} › ${m[3]}`, { tipo: 'regola', id: ogg, nome: m[3] }, ora);
    }
    return null;
  }
  if (giunto) {
    const variabile = giunto[1];
    // Il giunto di un gruppo di aperture.
    const gr = /^Linea «([^»]+)», aperture «([^»]+)»$/.exec(da);
    if (gr) {
      const id = idPerNome(lib, gr[1], 'linea');
      if (!id) return null;
      const def = lib[id] as G.Linea;
      const capo = gr[2] === 'inizio' || gr[2] === 'fine';
      const i = (def.aperture ?? []).findIndex((x) => x.etichetta === gr[2]);
      const via: Via = capo ? [id, gr[2], 'giunto', variabile] : [id, 'aperture', i, 'giunto', variabile];
      return viaFonte(via, `${def.nome} › aperture ${gr[2]}`, { tipo: 'gruppo', id, etichetta: gr[2] }, ora);
    }
    // La regola che ha attaccato questa copia (scritto lì, o non scritto: si scrive lì).
    const g = ris.giunti.find((x) => x.percorso === percorso);
    const nomeOgg = /^Oggetto «([^»]+)», regola «([^»]+)»$/.exec(da)?.[1] ?? g?.oggetto;
    const nomeRegola = /^Oggetto «([^»]+)», regola «([^»]+)»$/.exec(da)?.[2] ?? g?.regola;
    if (!nomeOgg || !nomeRegola) return null;
    const ogg = idPerNome(lib, nomeOgg, 'oggetto');
    if (!ogg) return null;
    const i = (lib[ogg] as G.Oggetto).regole.findIndex((r) => r.nome === nomeRegola);
    if (i < 0) return null;
    return viaFonte([ogg, 'regole', i, 'come', variabile], `${nomeOgg} › ${nomeRegola}`, { tipo: 'regola', id: ogg, nome: nomeRegola }, ora);
  }
  const propria = /^(Linea|Oggetto) «([^»]+)»$/.exec(da);
  const id = propria ? idPerNome(lib, propria[2], propria[1] === 'Linea' ? 'linea' : 'oggetto') : ris.copie.find((c) => c.percorso === percorso)?.id;
  if (!id) return null;
  return fontePropria(lib, id, indirizzo, ora);
}

/** Il numero "di base" di un Valore: quello che una maniglia può spostare (fisso, con o senza ± a caso). */
export function baseDi(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as G.ValoreNum;
    if (o.turno || o.ordine || o.passi) return null;
    return o.fisso ?? 0;
  }
  return null;
}

/** Riscrive il numero di base tenendo il resto del Valore (± a caso, tendenza). */
export function conBase(v: unknown, n: number): G.Num {
  if (v && typeof v === 'object' && !Array.isArray(v)) return { ...(v as G.ValoreNum), fisso: n };
  return n;
}

/** Il Valore è guidato (a turno, per ordine, a passi) o ha una parte a caso. */
export function guidato(v: unknown): 'caso' | 'turno' | 'ordine' | 'passi' | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as G.ValoreNum & { caso?: unknown };
  if (o.turno) return 'turno';
  if (o.ordine) return 'ordine';
  if (o.passi) return 'passi';
  if (o.caso) return 'caso';
  return null;
}

/** I tratti di una copia (e di tutto quello che le sta dentro). */
export function trattiDi(ris: G.Risultato, percorso: string): G.Tratto[] {
  return ris.tratti.filter((t) => t.percorso === percorso || t.percorso.startsWith(`${percorso}/`));
}

/** La catena delle copie che contengono questa, dalla radice. */
export function catena(ris: G.Risultato, percorso: string): G.Copia[] {
  const fuori: G.Copia[] = [];
  const pezzi = percorso.split('/');
  for (let i = 1; i <= pezzi.length; i++) {
    const p = pezzi.slice(0, i).join('/');
    const c = ris.copie.find((x) => x.percorso === p);
    if (c) fuori.push(c);
  }
  return fuori;
}

export function riquadro(punti: G.Punto[]): { x0: number; y0: number; x1: number; y1: number } | null {
  if (punti.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of punti) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x0, y0, x1, y1 };
}

/** Il punto di una polilinea a una frazione u della sua lunghezza. */
export function puntoA(p: G.Punto[], u: number): G.Punto {
  if (p.length === 0) return { x: 0, y: 0 };
  if (p.length === 1) return p[0];
  const L: number[] = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  const s = Math.max(0, Math.min(1, u)) * L[L.length - 1];
  for (let i = 1; i < p.length; i++) {
    if (L[i] >= s) {
      const t = (s - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1]);
      return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * t, y: p[i - 1].y + (p[i].y - p[i - 1].y) * t };
    }
  }
  return p[p.length - 1];
}

/** La direzione (radianti) di una polilinea a una frazione u. */
export function direzioneA(p: G.Punto[], u: number): number {
  const a = puntoA(p, Math.max(0, u - 0.01));
  const b = puntoA(p, Math.min(1, u + 0.01));
  return Math.atan2(b.y - a.y, b.x - a.x);
}
