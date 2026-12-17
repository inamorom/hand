/**
 * Il foglio: il disegno a tutta finestra, il clic sulle cose, l'alone di quella
 * in mano, le maniglie sul segno, la banda dello spessore, i fantasmi.
 *
 * Le maniglie sono tutte uguali sotto: una variabile (un numero) e un punto del
 * disegno che si muove quando la variabile cambia. Trascinando, il numero
 * cambia quanto serve perché quel punto segua il mouse (si misura di quanto si
 * sposta il punto per un piccolo cambio, e si corregge a ogni passo). Così
 * qualunque numero che sposta qualcosa sul foglio diventa una maniglia, e la
 * maniglia scrive proprio dove quel valore vince per la copia toccata.
 */

import { grammatica as G } from '../../core';
import { s, puntoIn } from '../../prove/kit';
import { coloreDi, nomeCosa, tutteLeRighe, type Selezione } from '../../prove/modello';
import { simplePenPathD, DEFAULT_SIMPLE_PEN } from '../../prove/penna';
import type { App } from './app';
import { baseDi, conBase, direzioneA, fonte, guidato, puntoA, riquadro, trattiDi, type Fonte } from './fonti';

type Punto = G.Punto;

interface Sessione {
  muovi(p: Punto, ev: PointerEvent): void;
  fine(): void;
}

export interface Maniglia {
  chiave: string;
  /** L'indirizzo della riga della schedina che cambia (per accendere l'una dall'altra). */
  indirizzo: string;
  icona: string;
  nome: string;
  pos: Punto;
  /** Il punto del disegno che la maniglia muove (se diverso da dove è disegnata, un filo li unisce). */
  ancora?: Punto;
  /** Dove scrive, in parole. */
  dove: string;
  valore: string;
  ferma?: string;
  forma: 'tondo' | 'quadro' | 'rombo' | 'piu' | 'meno';
  inizia(): Sessione | null;
  /** Tasto destro. */
  altro?: (ev: MouseEvent) => void;
}

const num = (n: number, d = 2): string => (Math.round(n * 10 ** d) / 10 ** d).toString().replace('.', ',');
export const piatto = (p: Punto[]): string => p.map((q, i) => `${i === 0 ? 'M' : 'L'}${q.x.toFixed(2)} ${(-q.y).toFixed(2)}`).join('');

/** Le copie che la selezione cambia (per l'alone). */
export function copieScelte(lib: G.Libreria, ris: G.Risultato, sel: Selezione | null): Set<string> {
  const out = new Set<string>();
  if (!sel) return out;
  if (sel.tipo === 'cosa' || sel.tipo === 'gruppo') for (const c of ris.copie) if (c.id === sel.id) out.add(c.percorso);
  if (sel.tipo === 'regola') for (const g of ris.giunti) if (g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome) out.add(g.percorso);
  return out;
}

export const dentro = (percorso: string, insieme: Set<string>): boolean => {
  for (const c of insieme) if (percorso === c || percorso.startsWith(`${c}/`)) return true;
  return false;
};

export function coloreSel(lib: G.Libreria, sel: Selezione | null): string {
  if (!sel) return '#888';
  return coloreDi(sel.tipo === 'cosa' ? (lib[sel.id]?.tipo ?? 'linea') : sel.tipo);
}

// ---------------------------------------------------------------------------
// Sessioni di trascinamento
// ---------------------------------------------------------------------------

/** Un numero che sposta un punto: il numero segue il mouse. */
function sessioneNumero(app: App, f: Fonte, ancora: (r: G.Risultato) => Punto | null, o: { min?: number; max?: number; intero?: boolean; gruppo: string }): Sessione | null {
  const lib0 = app.store.get().libreria;
  const crudo = f.leggi(lib0);
  let v = baseDi(crudo);
  if (v === null) {
    if (crudo !== undefined) return null;
    v = typeof f.ora === 'number' ? f.ora : 0;
  }
  let P = ancora(app.ris());
  if (!P) return null;
  const tondo = (x: number) => (o.intero ? Math.round(x) : Math.round(x * 100) / 100);
  const stretto = (x: number) => Math.max(o.min ?? -Infinity, Math.min(o.max ?? Infinity, x));
  let eps = Math.max(o.intero ? 1 : 0.02, Math.abs(v) * 0.04);
  let d: Punto | null = null;
  for (const segno of [1, -1]) {
    for (const k of [1, 4]) {
      const prova = stretto(v + segno * eps * k);
      if (prova === v) continue;
      const P1 = ancora(app.prova(f.scrivi(lib0, conBase(crudo, prova))));
      if (!P1) continue;
      const dd = { x: (P1.x - P.x) / (prova - v), y: (P1.y - P.y) / (prova - v) };
      if (Math.hypot(dd.x, dd.y) > 1e-5) {
        d = dd;
        eps = Math.abs(prova - v);
        break;
      }
    }
    if (d) break;
  }
  if (!d) return null;
  return {
    muovi(T) {
      if (!d || !P) return;
      const n2 = d.x * d.x + d.y * d.y;
      let dv = ((T.x - P.x) * d.x + (T.y - P.y) * d.y) / n2;
      // Un passo alla volta non troppo lungo: la relazione non è dritta.
      const massimo = Math.max(eps * 40, Math.abs(v as number) * 0.6 + eps * 10);
      dv = Math.max(-massimo, Math.min(massimo, dv));
      const nuovo = tondo(stretto((v as number) + dv));
      if (nuovo === v) return;
      app.store.modifica((l) => f.scrivi(l, conBase(f.leggi(l) ?? crudo, nuovo)), o.gruppo);
      const vPrima = v as number;
      const Pprima = P;
      v = nuovo;
      P = ancora(app.ris());
      if (P && Math.abs(v - vPrima) > 1e-9) {
        const sec = { x: (P.x - Pprima.x) / (v - vPrima), y: (P.y - Pprima.y) / (v - vPrima) };
        if (Math.hypot(sec.x, sec.y) > 1e-5) d = { x: d.x * 0.4 + sec.x * 0.6, y: d.y * 0.4 + sec.y * 0.6 };
      }
    },
    fine() {},
  };
}

/** Un punto di forma della linea: il punto segue il mouse (due numeri insieme). */
function sessionePunto(app: App, idLinea: string, k: number, ancora: (r: G.Risultato, lib: G.Libreria) => Punto | null): Sessione | null {
  const riga = tutteLeRighe(app.store.get().libreria, idLinea).find((r) => r.indirizzo === 'forma/punti');
  if (!riga) return null;
  const leggi = (l: G.Libreria) => (riga.leggi(l) as G.PuntoForma[] | undefined) ?? [];
  const lib0 = app.store.get().libreria;
  const p0 = leggi(lib0);
  if (!p0[k]) return null;
  let P = ancora(app.ris(), lib0);
  if (!P) return null;
  const con = (l: G.Libreria, x: number, y: number) => riga.scrivi(l, leggi(l).map((q, i) => (i === k ? { ...q, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 } : q)));
  const e = 0.3;
  const lx = con(lib0, p0[k].x + e, p0[k].y);
  const ly = con(lib0, p0[k].x, p0[k].y + e);
  const Px = ancora(app.prova(lx), lx);
  const Py = ancora(app.prova(ly), ly);
  if (!Px || !Py) return null;
  let a = (Px.x - P.x) / e;
  let c = (Px.y - P.y) / e;
  let b = (Py.x - P.x) / e;
  let dd = (Py.y - P.y) / e;
  let det = a * dd - b * c;
  if (Math.abs(det) < 1e-6) {
    a = 1;
    dd = 1;
    b = 0;
    c = 0;
    det = 1;
  }
  return {
    muovi(T) {
      if (!P) return;
      const rx = T.x - P.x;
      const ry = T.y - P.y;
      const dx = (dd * rx - b * ry) / det;
      const dy = (-c * rx + a * ry) / det;
      const ora = leggi(app.store.get().libreria)[k];
      if (!ora) return;
      app.store.modifica((l) => con(l, ora.x + dx, ora.y + dy), `punto|${idLinea}|${k}`);
      P = ancora(app.ris(), app.store.get().libreria);
    },
    fine() {},
  };
}

// ---------------------------------------------------------------------------
// Il foglio
// ---------------------------------------------------------------------------

export interface Foglio {
  svg: SVGSVGElement;
  disegna(): void;
  /** Il riquadro sullo schermo della cosa in mano (per mettere la schedina accanto). */
  riquadroScelto(): DOMRect | null;
  /** Il riquadro sullo schermo di tutto il disegno. */
  riquadroTutto(): DOMRect | null;
  maniglie(): Maniglia[];
}

const GHOST: G.Grafico = [{ u: 0, v: 1, continuity: 'C1' }, { u: 0.5, v: 1, continuity: 'C1' }, { u: 1, v: 1, continuity: 'C1' }];

export function creaFoglio(app: App, quandoVuoto: () => void): Foglio {
  const svg = s('svg', { class: 'foglio-svg', role: 'img', 'aria-label': 'Il disegno' });
  let sessione: Sessione | null = null;
  /** Dalla presa al punto che si muove: così la maniglia non salta quando la prendi. */
  let scarto: Punto = { x: 0, y: 0 };
  let ultimeManiglie: Maniglia[] = [];
  let sopraManiglia: string | null = null;
  let pan: { x: number; y: number; cx: number; cy: number; mosso: boolean } | null = null;
  let attesaBanda = 0;

  const scegli = (sel: Selezione | null, copia: string | null) => app.store.set({ selezione: sel, copia });

  // --- Le maniglie della cosa in mano ------------------------------------------------
  function calcolaManiglie(): Maniglia[] {
    const st = app.store.get();
    const lib = st.libreria;
    const sel = st.selezione;
    const ris = app.ris();
    const fuori: Maniglia[] = [];
    if (!sel) return fuori;
    const px = 1 / app.vista.scala;
    const copia = st.copia;
    const trattoDi = (r: G.Risultato, percorso: string | null): G.Tratto | undefined =>
      percorso ? (r.tratti.find((t) => t.percorso === percorso) ?? trattiDi(r, percorso)[0]) : undefined;

    const numero = (m: Pick<Maniglia, 'chiave' | 'indirizzo' | 'icona' | 'nome' | 'pos' | 'forma' | 'ancora'>, percorso: string, indirizzo: string, ancora: (r: G.Risultato) => Punto | null, o: { min?: number; max?: number; intero?: boolean; unita?: string }) => {
      const f = fonte(lib, ris, percorso, indirizzo);
      if (!f) return;
      const crudo = f.leggi(lib);
      const g = guidato(crudo);
      const ferma = g === 'turno' || g === 'ordine' || g === 'passi' ? `${g === 'turno' ? 'a turno' : g === 'ordine' ? 'per ordine' : 'a passi'}: si cambia nella schedina` : undefined;
      const valore = typeof f.ora === 'number' ? `${num(f.ora)}${o.unita ? ` ${o.unita}` : ''}${g === 'caso' ? ' (± a caso)' : ''}` : '';
      fuori.push({
        ...m,
        valore,
        dove: f.parole,
        ferma,
        inizia: () => (ferma ? null : sessioneNumero(app, f, ancora, { ...o, gruppo: `${m.chiave}|${percorso}` })),
      });
    };

    if (sel.tipo === 'cosa' && lib[sel.id]?.tipo === 'linea' && copia) {
      const t = ris.tratti.find((x) => x.percorso === copia);
      const def = lib[sel.id] as G.Linea;
      if (t && t.punti.length > 1) {
        const L = G.lunghezza(t.punti);
        const a = (u: number) => (r: G.Risultato) => {
          const q = r.tratti.find((x) => x.percorso === copia);
          return q ? puntoA(q.punti, u) : null;
        };
        if (L > 1.5) {
          const fine = puntoA(t.punti, 1);
          const dirFine = direzioneA(t.punti, 0.995);
          numero({ chiave: 'allunga', indirizzo: 'passaggi/allunga/di', icona: '↔', nome: 'lunghezza', pos: { x: fine.x + Math.cos(dirFine + 2.2) * 24 * px, y: fine.y + Math.sin(dirFine + 2.2) * 24 * px }, ancora: fine, forma: 'tondo' }, copia, 'passaggi/allunga/di', a(1), { min: 0.02, unita: '×' });
          numero({ chiave: 'piega', indirizzo: 'passaggi/piega/gradi', icona: '↻', nome: 'quanto gira', pos: puntoA(t.punti, 0.62), forma: 'tondo' }, copia, 'passaggi/piega/gradi', a(0.62), { unita: '°' });
          numero({ chiave: 'di-lato', indirizzo: 'passaggi/di-lato/di', icona: '⇅', nome: 'di lato', pos: puntoA(t.punti, 0.3), forma: 'tondo' }, copia, 'passaggi/di-lato/di', a(0.3), { unita: '×' });
        }
        // I punti di forma, sulla linea.
        if ('punti' in def.forma && def.forma.punti.length >= 2 && def.forma.punti.length <= 24) {
          const uDi = (l: G.Libreria, k: number): number => {
            const d = l[sel.id];
            if (!d || d.tipo !== 'linea' || !('punti' in d.forma)) return 0;
            const nuda: G.Linea = { tipo: 'linea', nome: 'f', forma: d.forma, inizio: false, fine: false };
            const c = G.valuta({ f: nuda }, 'f', 'f').tratti[0]?.punti ?? [];
            const q = d.forma.punti[k];
            if (!q || c.length < 2) return k / Math.max(1, d.forma.punti.length - 1);
            let meglio = 0;
            let dist = Infinity;
            for (let i = 0; i < c.length; i++) {
              const dd = Math.hypot(c[i].x - q.x, c[i].y - q.y);
              if (dd < dist) {
                dist = dd;
                meglio = i;
              }
            }
            let s0 = 0;
            let tot = 0;
            for (let i = 1; i < c.length; i++) {
              const seg = Math.hypot(c[i].x - c[i - 1].x, c[i].y - c[i - 1].y);
              tot += seg;
              if (i <= meglio) s0 += seg;
            }
            return tot > 0 ? s0 / tot : 0;
          };
          if (def.forma.punti.length >= 3) def.forma.punti.forEach((q, k) => {
            const u = uDi(lib, k);
            fuori.push({
              chiave: `punto-${k}`,
              indirizzo: 'forma/punti',
              icona: '',
              nome: `punto di forma ${k + 1}`,
              pos: puntoA(t.punti, u),
              forma: q.continuita === 'spigolo' ? 'rombo' : 'quadro',
              dove: def.nome,
              valore: `${num(q.x, 1)}; ${num(q.y, 1)} mm · ${q.continuita ?? 'liscio in curvatura'}`,
              inizia: () => sessionePunto(app, sel.id, k, (r, l) => {
                const tt = r.tratti.find((x) => x.percorso === copia);
                return tt ? puntoA(tt.punti, uDi(l, k)) : null;
              }),
              altro: () => {
                // Il tasto destro gira la continuità del punto: liscio in curvatura → liscio → spigolo.
                const giro: Array<G.ContinuitaPunto | undefined> = [undefined, 'liscio', 'spigolo'];
                const ora = giro.indexOf(q.continuita === 'liscio-in-curvatura' ? undefined : q.continuita);
                const dopo = giro[(ora + 1) % giro.length];
                app.store.modifica((l) => {
                  const d = l[sel.id] as G.Linea;
                  if (!('punti' in d.forma)) return l;
                  const punti = d.forma.punti.map((x, i) => (i === k ? (dopo ? { ...x, continuita: dopo } : { x: x.x, y: x.y }) : x));
                  return { ...l, [sel.id]: { ...d, forma: { punti } } };
                });
              },
            });
          });
          // Tra due punti, un "+": tirandolo nasce un punto nuovo lì (come in un programma di disegno vettoriale).
          const punti0 = def.forma.punti;
          for (let k = 0; k + 1 < punti0.length; k++) {
            const ua = uDi(lib, k);
            const ub = uDi(lib, k + 1);
            fuori.push({
              chiave: `nuovo-punto-${k}`,
              indirizzo: 'forma/punti',
              icona: '+',
              nome: 'un punto di forma in più',
              pos: puntoA(t.punti, (ua + ub) / 2),
              forma: 'piu',
              dove: def.nome,
              valore: `${punti0.length} punti`,
              inizia: () => {
                const gruppo = `punto|${sel.id}|${k + 1}`;
                app.store.modifica((l) => {
                  const d = l[sel.id] as G.Linea;
                  if (!('punti' in d.forma)) return l;
                  const a0 = d.forma.punti[k];
                  const b0 = d.forma.punti[k + 1];
                  const punti = [...d.forma.punti.slice(0, k + 1), { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, ...d.forma.punti.slice(k + 1)];
                  return { ...l, [sel.id]: { ...d, forma: { punti } } };
                }, gruppo);
                return sessionePunto(app, sel.id, k + 1, (r, l) => {
                  const tt = r.tratti.find((x) => x.percorso === copia);
                  return tt ? puntoA(tt.punti, uDi(l, k + 1)) : null;
                });
              },
            });
          }
        }
      }
    }

    if (sel.tipo === 'gruppo') {
      const lineaNome = lib[sel.id]?.nome;
      const tutte = ris.aperture.filter((a) => a.etichetta === sel.etichetta && a.tratto?.linea === lineaNome);
      const percorso = copia && tutte.some((a) => a.tratto?.percorso === copia) ? copia : tutte[0]?.tratto?.percorso;
      const mie = tutte.filter((a) => a.tratto?.percorso === percorso).sort((x, y) => x.k - y.k);
      if (percorso && mie.length > 0 && sel.etichetta !== 'inizio' && sel.etichetta !== 'fine') {
        const e = sel.etichetta;
        const ap = (k: 'primo' | 'ultimo') => (r: G.Risultato) => {
          const q = r.aperture.filter((a) => a.etichetta === e && a.tratto?.percorso === percorso).sort((x, y) => x.k - y.k);
          const a = k === 'primo' ? q[0] : q[q.length - 1];
          return a ? a.pos : null;
        };
        if (mie.length >= 2 && Math.hypot(mie[0].pos.x - mie[mie.length - 1].pos.x, mie[0].pos.y - mie[mie.length - 1].pos.y) > 2) {
          numero({ chiave: 'da', indirizzo: `aperture/${e}/da`, icona: '⇤', nome: 'da', pos: mie[0].pos, forma: 'tondo' }, percorso, `aperture/${e}/da`, ap('primo'), { min: 0, max: 100, unita: '%' });
          numero({ chiave: 'a', indirizzo: `aperture/${e}/a`, icona: '⇥', nome: 'a', pos: mie[mie.length - 1].pos, forma: 'tondo' }, percorso, `aperture/${e}/a`, ap('ultimo'), { min: 0, max: 100, unita: '%' });
        }
        // La direzione: una freccia che esce dalla prima apertura.
        const L = 34 * px;
        const primo = mie[0];
        numero(
          { chiave: 'direzione', indirizzo: `aperture/${e}/direzione`, icona: '➚', nome: 'direzione', pos: { x: primo.pos.x + Math.cos(primo.dir) * L, y: primo.pos.y + Math.sin(primo.dir) * L }, forma: 'tondo' },
          percorso,
          `aperture/${e}/direzione`,
          (r) => {
            const q = r.aperture.filter((a) => a.etichetta === e && a.tratto?.percorso === percorso).sort((x, y) => x.k - y.k)[0];
            return q ? { x: q.pos.x + Math.cos(q.dir) * L, y: q.pos.y + Math.sin(q.dir) * L } : null;
          },
          { unita: '°' },
        );
        // Quante: più e meno, accanto all'ultima.
        const f = fonte(lib, ris, percorso, `aperture/${e}/quante`);
        const ultimo = mie[mie.length - 1];
        if (f) {
          const base = baseDi(f.leggi(lib)) ?? (typeof f.ora === 'number' ? f.ora : mie.length);
          const scrivi = (n: number) => app.store.modifica((l) => f.scrivi(l, conBase(f.leggi(l), Math.max(0, n))));
          const lato = ultimo.dir + Math.PI / 2;
          const vicino = (k: number): Punto => ({ x: ultimo.pos.x + Math.cos(lato) * (26 + k * 22) * px, y: ultimo.pos.y + Math.sin(lato) * (26 + k * 22) * px });
          const ferma = guidato(f.leggi(lib)) && guidato(f.leggi(lib)) !== 'caso' ? 'si cambia nella schedina' : undefined;
          fuori.push({ chiave: 'quante+', indirizzo: `aperture/${e}/quante`, icona: '+', nome: 'una apertura in più', pos: vicino(0), forma: 'piu', dove: f.parole, ferma, valore: `${mie.length}`, inizia: () => { if (!ferma) scrivi(base + 1); return null; } });
          fuori.push({ chiave: 'quante-', indirizzo: `aperture/${e}/quante`, icona: '−', nome: 'una apertura in meno', pos: vicino(1), forma: 'meno', dove: f.parole, ferma, valore: `${mie.length}`, inizia: () => { if (!ferma) scrivi(base - 1); return null; } });
        }
      }
    }

    if (sel.tipo === 'regola' && copia) {
      const t = trattoDi(ris, copia);
      const g = ris.giunti.find((x) => x.percorso === copia);
      if (t && g && t.punti.length > 1) {
        const a = (u: number) => (r: G.Risultato) => {
          const q = trattoDi(r, copia);
          return q ? puntoA(q.punti, u) : null;
        };
        numero({ chiave: 'distanza', indirizzo: 'giunto/distanza', icona: '⟷', nome: 'distanza dal punto di attacco', pos: puntoA(t.punti, 0.12), forma: 'tondo' }, copia, 'giunto/distanza', a(0.12), { min: 0, unita: 'mm' });
        numero({ chiave: 'angolo', indirizzo: 'giunto/angolo', icona: '∠', nome: 'angolo', pos: puntoA(t.punti, 0.75), forma: 'tondo' }, copia, 'giunto/angolo', a(0.75), { unita: '°' });
      }
    }

    if (sel.tipo === 'cosa' && lib[sel.id]?.tipo === 'oggetto' && copia) {
      const r = riquadro(trattiDi(ris, copia).flatMap((t) => t.punti));
      if (r) {
        numero({ chiave: 'grandezza', indirizzo: 'oggetto/grandezza', icona: '⤡', nome: 'grandezza', pos: { x: r.x1, y: r.y1 }, forma: 'quadro' }, copia, 'oggetto/grandezza', (rr) => {
          const q = riquadro(trattiDi(rr, copia).flatMap((t) => t.punti));
          return q ? { x: q.x1, y: q.y1 } : null;
        }, { min: 0.05, unita: '×' });
      }
    }
    return fuori;
  }

  // --- La banda dello spessore lungo la linea -------------------------------------------
  const B = () => 10 / app.vista.scala;
  const rigaSpessore = (lib: G.Libreria, id: string) => tutteLeRighe(lib, id).find((r) => r.indirizzo === 'lungo/width/grafico');
  const nodiDi = (lib: G.Libreria, id: string): { nodi: G.Grafico; fantasma: boolean } => {
    const r = rigaSpessore(lib, id);
    const k = ((r?.leggi(lib) as G.Grafico | undefined) ?? []).slice().sort((a, b) => a.u - b.u);
    return k.length > 0 ? { nodi: k, fantasma: false } : { nodi: GHOST, fantasma: true };
  };

  function banda(): SVGElement[] {
    const st = app.store.get();
    const sel = st.selezione;
    const lib = st.libreria;
    if (!sel || sel.tipo !== 'cosa' || lib[sel.id]?.tipo !== 'linea' || !st.copia) return [];
    const t = app.ris().tratti.find((x) => x.percorso === st.copia);
    if (!t || t.costruzione || t.punti.length < 2 || G.lunghezza(t.punti) < 1.5) return [];
    const def = lib[sel.id] as G.Linea;
    const { nodi, fantasma } = nodiDi(lib, sel.id);
    const scala = typeof def.lungo?.width?.scala === 'number' ? def.lungo.width.scala : 1;
    const N = 90;
    const sx: Punto[] = [];
    const dx: Punto[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = puntoA(t.punti, u);
      const a = direzioneA(t.punti, u);
      const w = Math.max(0.05, G.leggiGrafico(fantasma ? undefined : nodi, u, 1) * scala) * B();
      sx.push({ x: p.x - Math.sin(a) * w, y: p.y + Math.cos(a) * w });
      dx.push({ x: p.x + Math.sin(a) * w, y: p.y - Math.cos(a) * w });
    }
    const accesa = app.luce?.startsWith('lungo/width') ? ' accesa' : '';
    const fuori: SVGElement[] = [s('path', { d: `${piatto(sx)}L${piatto(dx.reverse()).slice(1)}Z`, class: `foglio-banda${accesa}`, 'data-banda': '1' }, s('title', {}, 'Spessore lungo la linea'))];
    const SEGNI: Record<string, string> = { step: '■', C0: '◆', C1: '●', C2: '◎' };
    nodi.forEach((k, j) => {
      const p = puntoA(t.punti, k.u);
      const a = direzioneA(t.punti, k.u);
      const w = Math.max(0.05, k.v * scala) * B();
      const q = { x: p.x - Math.sin(a) * w, y: p.y + Math.cos(a) * w };
      const r = 5.5 / app.vista.scala;
      fuori.push(s('g', { class: `foglio-nodo-banda${fantasma ? ' fantasma' : ''}${accesa}`, 'data-nodo': j, transform: `translate(${q.x} ${-q.y})` },
        s('circle', { r, 'stroke-width': 1.3 / app.vista.scala }),
        s('text', { y: 3 / app.vista.scala, 'font-size': 8.5 / app.vista.scala, 'text-anchor': 'middle' }, SEGNI[k.continuity ?? 'C1'] ?? '●'),
        s('title', {}, `spessore al ${num(k.u * 100, 0)}%: ×${num(k.v)} (${num(k.v * DEFAULT_SIMPLE_PEN.widthMm)} mm). Continuità ${k.continuity ?? 'C1'}`)));
    });
    return fuori;
  }

  function sessioneBanda(j: number): Sessione | null {
    const st = app.store.get();
    const sel = st.selezione;
    if (!sel || !st.copia) return null;
    const riga = rigaSpessore(st.libreria, sel.id);
    if (!riga) return null;
    const copia = st.copia;
    const def = st.libreria[sel.id] as G.Linea;
    const scala = typeof def.lungo?.width?.scala === 'number' ? def.lungo.width.scala : 1;
    return {
      muovi(T) {
        const t = app.ris().tratti.find((x) => x.percorso === copia);
        if (!t) return;
        const knots = nodiDi(app.store.get().libreria, sel.id).nodi;
        const k = knots[j];
        if (!k) return;
        // Lungo la linea si sposta il punto (non il primo né l'ultimo); di traverso cambia lo spessore.
        let u = k.u;
        if (j > 0 && j < knots.length - 1) {
          let meglio = k.u;
          let dist = Infinity;
          for (let i = 0; i <= 120; i++) {
            const p = puntoA(t.punti, i / 120);
            const dd = Math.hypot(p.x - T.x, p.y - T.y);
            if (dd < dist) {
              dist = dd;
              meglio = i / 120;
            }
          }
          u = Math.max(knots[j - 1].u + 0.01, Math.min(knots[j + 1].u - 0.01, meglio));
        }
        const p = puntoA(t.punti, u);
        const v = Math.max(0, Math.round((Math.hypot(T.x - p.x, T.y - p.y) / B() / scala) * 100) / 100);
        app.store.modifica((l) => riga.scrivi(l, nodiDi(l, sel.id).nodi.map((x, i) => (i === j ? { ...x, u: Math.round(u * 1000) / 1000, v } : x))), `banda|${sel.id}|${j}`);
      },
      fine() {},
    };
  }

  function bandaAggiungi(T: Punto): void {
    const st = app.store.get();
    const sel = st.selezione;
    if (!sel || !st.copia) return;
    const t = app.ris().tratti.find((x) => x.percorso === st.copia);
    const riga = rigaSpessore(st.libreria, sel.id);
    if (!t || !riga) return;
    let meglio = 0;
    let dist = Infinity;
    for (let i = 0; i <= 200; i++) {
      const p = puntoA(t.punti, i / 200);
      const dd = Math.hypot(p.x - T.x, p.y - T.y);
      if (dd < dist) {
        dist = dd;
        meglio = i / 200;
      }
    }
    const { nodi, fantasma } = nodiDi(st.libreria, sel.id);
    const base = fantasma ? [GHOST[0], GHOST[2]] : nodi;
    const v = Math.round(G.leggiGrafico(fantasma ? undefined : nodi, meglio, 1) * 100) / 100;
    app.store.modifica((l) => riga.scrivi(l, [...base, { u: Math.round(meglio * 1000) / 1000, v, continuity: 'C1' as const }].sort((a, b) => a.u - b.u)));
  }

  function bandaContinuita(j: number, togli: boolean): void {
    const st = app.store.get();
    const sel = st.selezione;
    if (!sel) return;
    const riga = rigaSpessore(st.libreria, sel.id);
    if (!riga) return;
    const { nodi } = nodiDi(st.libreria, sel.id);
    if (togli) {
      app.store.modifica((l) => riga.scrivi(l, nodi.length <= 2 ? undefined : nodi.filter((_, i) => i !== j)));
      return;
    }
    const giro = ['C1', 'C2', 'step', 'C0'] as const;
    const k = nodi[j];
    const dopo = giro[(giro.indexOf((k.continuity ?? 'C1') as (typeof giro)[number]) + 1) % giro.length];
    app.store.modifica((l) => riga.scrivi(l, nodi.map((x, i) => (i === j ? { ...x, continuity: dopo, handleMode: 'auto' as const } : x))));
  }

  // --- Disegno ---------------------------------------------------------------------
  function disegna(): void {
    const st = app.store.get();
    const lib = st.libreria;
    const ris = app.ris();
    const v = app.vista;
    const px = 1 / v.scala;
    svg.setAttribute('viewBox', `${v.mx(0)} ${-v.my(0)} ${v.larghezza * px} ${v.altezza * px}`);
    svg.setAttribute('width', String(v.larghezza));
    svg.setAttribute('height', String(v.altezza));
    const sel = st.selezione;
    const scelte = copieScelte(lib, ris, sel);
    const colore = coloreSel(lib, sel);
    const qualcosa = scelte.size > 0;
    const aloni: SVGElement[] = [];
    const inchiostro: SVGElement[] = [];
    const prese: SVGElement[] = [];
    const vero = st.inchiostro && !app.trascinando;
    const accesoTutto = app.luce !== null && !app.luce.startsWith('aperture/') && !app.luce.includes('giunto') && !app.luce.includes('/come/');
    const toccate = st.copia ? new Set([st.copia]) : new Set<string>();
    for (const t of ris.tratti) {
      const d = piatto(t.punti);
      const mia = dentro(t.percorso, scelte);
      const toccata = dentro(t.percorso, toccate);
      if (toccata) aloni.push(s('path', { d, class: `foglio-alone toccata${accesoTutto ? ' accesa' : ''}`, stroke: colore, 'stroke-width': 12 * px }));
      else if (mia) aloni.push(s('path', { d, class: `foglio-alone${accesoTutto ? ' accesa' : ''}`, stroke: colore, 'stroke-width': 8 * px }));
      if (t.costruzione) {
        if (st.mostraCostruzione) inchiostro.push(s('path', { d, class: 'foglio-costruzione', 'stroke-width': 1.2 * px, 'stroke-dasharray': `${5 * px} ${4 * px}` }));
      } else if (t.stroke) {
        const fuoco = !qualcosa || mia || toccata;
        inchiostro.push(s('path', { d: simplePenPathD(t.stroke, DEFAULT_SIMPLE_PEN), fill: t.stroke.inkColor || '#111214', class: `foglio-segno${fuoco ? '' : ' da-parte'}` }));
      }
      if (t.costruzione && !st.mostraCostruzione) continue;
      prese.push(s('path', { d, class: 'foglio-presa', 'stroke-width': Math.max(14 * px, 1.2), 'data-percorso': t.percorso }));
    }
    const strati: SVGElement[] = [
      s('g', { class: 'foglio-aloni' }, ...aloni),
      s('g', { class: `foglio-inchiostro-vettore${vero ? ' sotto-il-vero' : ''}${app.fantasma ? ' con-fantasma' : ''}` }, ...inchiostro),
    ];

    // Fantasma: l'alternativa sotto il mouse, tratteggiata.
    if (app.fantasma) {
      let r: G.Risultato | null = null;
      try {
        r = app.prova(app.fantasma);
      } catch {
        r = null;
      }
      if (r) {
        // Solo quello che cambia: le linee uguali a ora non si ripetono in fantasma.
        const ora = new Map(ris.tratti.map((t) => [t.percorso, t.punti]));
        const uguale = (a: Punto[] | undefined, b: Punto[]) => !!a && a.length === b.length && a.every((q, i) => Math.abs(q.x - b[i].x) < 0.05 && Math.abs(q.y - b[i].y) < 0.05);
        const cambiate = r.tratti.filter((t) => !t.costruzione && !uguale(ora.get(t.percorso), t.punti));
        strati.push(s('g', { class: 'foglio-fantasma', stroke: colore }, ...cambiate.map((t) => s('path', { d: piatto(t.punti), 'stroke-width': 1.8 * px, 'stroke-dasharray': `${4 * px} ${3 * px}` }))));
      }
    }
    strati.push(s('g', { class: 'foglio-prese' }, ...prese));

    strati.push(s('g', { class: 'foglio-banda-strato' }, ...banda()));
    // Aperture, poi giunti sopra (i rombi restano sempre cliccabili).
    if (st.mostraAperture) {
      const segni: SVGElement[] = [];
      const regolaSel = sel?.tipo === 'regola' ? (lib[sel.id] as G.Oggetto | undefined)?.regole?.find((r) => r.nome === sel.nome) : undefined;
      const selEt = sel?.tipo === 'gruppo' ? sel.etichetta : regolaSel?.dove.etichetta;
      const linNome = sel?.tipo === 'gruppo' ? lib[sel.id]?.nome : undefined;
      // Per una regola: solo le aperture che quella regola può prendere (nelle copie dell'oggetto che la ha, sulla parte che dice).
      const padri = sel?.tipo === 'regola' ? [...new Set(ris.giunti.filter((g) => g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome).map((g) => g.padre))] : [];
      const dellaRegola = (a: G.AperturaPosata): boolean => {
        if (!regolaSel || !a.tratto) return true;
        return padri.some((p) => {
          if (!a.tratto!.percorso.startsWith(`${p}/`)) return false;
          if (!regolaSel.dove.parte) return true;
          const seg = a.tratto!.percorso.slice(p.length + 1).split('/')[0];
          return seg === regolaSel.dove.parte || seg.startsWith(`${regolaSel.dove.parte}.`);
        });
      };
      const luceAp = app.luce !== null && (app.luce.startsWith('aperture/') || app.luce.includes('/dove/'));
      const eCapo = (a: G.AperturaPosata) => a.etichetta === 'inizio' || a.etichetta === 'fine';
      const visibili = ris.aperture.filter((a) => {
        const delGruppo = a.etichetta === selEt && (!linNome || a.tratto?.linea === linNome) && dellaRegola(a);
        const dellaCopia = st.copia !== null && a.tratto?.percorso === st.copia;
        if (eCapo(a)) return delGruppo || (dellaCopia && a.usate < a.capienza);
        return true;
      });
      const mucchi: Array<{ x: number; y: number; chi: G.AperturaPosata[] }> = [];
      for (const a of visibili) {
        const m = mucchi.find((q) => Math.hypot(q.x - a.pos.x, q.y - a.pos.y) < 10 * px);
        if (m) m.chi.push(a);
        else mucchi.push({ x: a.pos.x, y: a.pos.y, chi: [a] });
      }
      const spostata = new Map<G.AperturaPosata, Punto>();
      for (const m of mucchi) {
        if (m.chi.length < 2) continue;
        const raggio = Math.max(15, (m.chi.length * 13) / (2 * Math.PI)) * px;
        for (const a of m.chi) spostata.set(a, { x: m.x + Math.cos(a.dir) * raggio, y: m.y + Math.sin(a.dir) * raggio });
      }
      // Un'apertura sotto un rombo (già usata da un giunto): il pallino si sposta un poco indietro, legato da un filo,
      // così si toccano tutti e due: il rombo (il giunto) e il pallino (il gruppo di aperture).
      const posGiunti = ris.giunti.map((g) => g.pos);
      const sottoRombo = (a: G.AperturaPosata) => posGiunti.some((q) => Math.hypot(q.x - a.pos.x, q.y - a.pos.y) < 8 * px);
      for (const a of visibili) {
        const mio = a.etichetta === selEt && (!linNome || a.tratto?.linea === linNome) && dellaRegola(a);
        const grande = mio || (st.copia !== null && a.tratto?.percorso === st.copia);
        const indietro = !(grande && spostata.has(a)) && sottoRombo(a);
        const passo = (grande ? 17 : 12) * px;
        const dove = indietro ? { x: a.pos.x - Math.cos(a.dir) * passo, y: a.pos.y - Math.sin(a.dir) * passo } : grande ? (spostata.get(a) ?? a.pos) : a.pos;
        const r = (grande ? 6.5 : 2.6) * px;
        const g = s('g', {
          class: `foglio-apertura${a.usate >= a.capienza ? ' piena' : ''}${mio ? ' mia' : ''}${mio && luceAp ? ' accesa' : ''}${eCapo(a) ? ' capo' : ''}${qualcosa && !grande ? ' da-parte' : ''}`,
          'data-apertura': `${a.tratto?.percorso ?? ''}|${a.etichetta}|${a.numero}`,
        }, s('title', {}, `Apertura «${a.etichetta}» n. ${a.numero}${a.tratto ? ` di ${a.tratto.linea}` : ''}: ${a.usate >= a.capienza ? 'occupata' : 'libera'}`));
        if ((spostata.has(a) && grande) || indietro) g.append(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: dove.x, y2: -dove.y, class: 'foglio-apertura-filo', 'stroke-width': 0.7 * px }));
        g.append(s('circle', { cx: dove.x, cy: -dove.y, r: Math.max(r, grande ? r : 5 * px), class: 'foglio-apertura-presa' }));
        g.append(s('circle', { cx: dove.x, cy: -dove.y, r, 'stroke-width': 1.2 * px }));
        if (grande) g.append(s('text', { x: dove.x, y: -dove.y + 3.2 * px, 'font-size': 9 * px, 'text-anchor': 'middle' }, String(a.numero)));
        segni.push(g);
      }
      const luceGiunto = app.luce !== null && (app.luce.includes('giunto') || app.luce.includes('/come/'));
      for (const g of ris.giunti) {
        const r = 4.4 * px;
        let pos = g.pos;
        const t = ris.tratti.find((x) => x.percorso === g.percorso) ?? trattiDi(ris, g.percorso)[0];
        if (g.stacco && t && t.punti.length > 1) pos = t.punti[0];
        const miaRegola = sel?.tipo === 'regola' && g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome;
        const scelto = st.copia === g.percorso;
        segni.push(s('g', { class: `foglio-giunto${g.stacco ? ' stacco' : ''}${miaRegola ? ' mia' : ''}${scelto ? ' scelto' : ''}${miaRegola && luceGiunto ? ' accesa' : ''}${qualcosa && !miaRegola && !scelto ? ' da-parte' : ''}`, 'data-giunto': g.percorso },
          s('circle', { cx: pos.x, cy: -pos.y, r: 7 * px, class: 'foglio-giunto-presa' }),
          s('path', { d: `M${pos.x - r} ${-pos.y}L${pos.x} ${-pos.y - r}L${pos.x + r} ${-pos.y}L${pos.x} ${-pos.y + r}Z`, 'stroke-width': 1.2 * px }),
          s('title', {}, `Giunto: la regola «${g.regola}» di ${g.oggetto} attacca qui «${nomeCosa(lib, g.cosa)}» (apertura «${g.etichetta}» n. ${g.apertura})`)));
      }
      strati.push(s('g', { class: 'foglio-segni' }, ...segni));
    }

    // Maniglie, sopra a tutto.
    ultimeManiglie = calcolaManiglie();
    const mani: SVGElement[] = [];
    for (const m of ultimeManiglie) {
      const r = 8.5 * px;
      const accesa = app.luce !== null && (app.luce === m.indirizzo || (m.indirizzo === 'forma/punti' && app.luce.startsWith('forma'))) ? ' accesa' : '';
      const sopra = sopraManiglia === m.chiave ? ' sopra' : '';
      if (m.ancora) mani.push(s('line', { x1: m.ancora.x, y1: -m.ancora.y, x2: m.pos.x, y2: -m.pos.y, class: 'foglio-maniglia-filo', 'stroke-width': 1.2 * px }));
      const g = s('g', { class: `foglio-maniglia ${m.forma}${m.ferma ? ' ferma' : ''}${accesa}${sopra}`, 'data-maniglia': m.chiave, transform: `translate(${m.pos.x} ${-m.pos.y})` });
      if (m.forma === 'quadro') g.append(s('rect', { x: -r * 0.7, y: -r * 0.7, width: r * 1.4, height: r * 1.4, 'stroke-width': 1.5 * px }));
      else if (m.forma === 'rombo') g.append(s('path', { d: `M${-r} 0L0 ${-r}L${r} 0L0 ${r}Z`, 'stroke-width': 1.5 * px }));
      else g.append(s('circle', { r, 'stroke-width': 1.5 * px }));
      if (m.icona) g.append(s('text', { y: 4.2 * px, 'font-size': 12 * px, 'text-anchor': 'middle' }, m.icona));
      // Il cartellino: nome, valore, dove scrive. Si vede passando sopra o quando la riga è accesa.
      if (accesa || sopra) {
        const testo = `${m.nome}${m.valore ? ` · ${m.valore}` : ''}`;
        const sotto = m.ferma ?? `scrive in ${m.dove}`;
        const w = Math.max(testo.length, sotto.length) * 7.2 * px + 16 * px;
        g.append(
          s('g', { class: 'foglio-cartellino', transform: `translate(${12 * px} ${-44 * px})` },
            s('rect', { width: w, height: 38 * px, rx: 5 * px }),
            s('text', { x: 8 * px, y: 16 * px, 'font-size': 13 * px }, testo),
            s('text', { x: 8 * px, y: 31 * px, 'font-size': 12 * px, class: 'piccolo' }, sotto)),
        );
      }
      mani.push(g);
    }
    strati.push(s('g', { class: 'foglio-maniglie' }, ...mani));
    svg.replaceChildren(...strati);
  }

  // --- Puntatore -------------------------------------------------------------------
  const mondo = (ev: { clientX: number; clientY: number }): Punto => {
    const p = puntoIn(svg, ev);
    return { x: p.x, y: -p.y };
  };

  svg.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const t = ev.target as Element;
    const m = t.closest('[data-maniglia]');
    const nodo = t.closest('[data-nodo]');
    if (m) {
      const man = ultimeManiglie.find((x) => x.chiave === m.getAttribute('data-maniglia'));
      ev.preventDefault();
      if (!man) return;
      const ses = man.inizia();
      if (!ses) return;
      const p0 = mondo(ev);
      const a0 = man.ancora ?? man.pos;
      scarto = { x: a0.x - p0.x, y: a0.y - p0.y };
      sessione = ses;
      app.trascinando = true;
      svg.setPointerCapture(ev.pointerId);
      return;
    }
    if (nodo) {
      ev.preventDefault();
      const ses = sessioneBanda(Number(nodo.getAttribute('data-nodo')));
      scarto = { x: 0, y: 0 };
      if (ses) {
        sessione = ses;
        app.trascinando = true;
        svg.setPointerCapture(ev.pointerId);
      }
      return;
    }
    if (t.closest('[data-percorso],[data-giunto],[data-apertura],[data-banda]')) return;
    pan = { x: ev.clientX, y: ev.clientY, cx: app.vista.cx, cy: app.vista.cy, mosso: false };
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener('pointermove', (ev) => {
    if (sessione) {
      const q = mondo(ev);
      sessione.muovi({ x: q.x + scarto.x, y: q.y + scarto.y }, ev);
      return;
    }
    if (pan) {
      const dx = ev.clientX - pan.x;
      const dy = ev.clientY - pan.y;
      if (Math.hypot(dx, dy) > 3) pan.mosso = true;
      if (pan.mosso) {
        app.vistaAMano = true;
        app.vista.cx = pan.cx - dx / app.vista.scala;
        app.vista.cy = pan.cy + dy / app.vista.scala;
        app.ridisegna();
      }
      return;
    }
    const m = (ev.target as Element).closest('[data-maniglia]');
    const chiave = m?.getAttribute('data-maniglia') ?? null;
    if (chiave !== sopraManiglia) {
      sopraManiglia = chiave;
      const man = ultimeManiglie.find((x) => x.chiave === chiave);
      app.accendiRiga(man?.indirizzo ?? null);
      disegna();
    }
  });
  const fine = (ev: PointerEvent) => {
    if (sessione) {
      sessione.fine();
      sessione = null;
      app.trascinando = false;
      app.ridisegna();
    }
    if (pan) {
      const fermo = !pan.mosso;
      pan = null;
      if (fermo && ev.type === 'pointerup') quandoVuoto();
    }
  };
  svg.addEventListener('pointerup', fine);
  svg.addEventListener('pointercancel', fine);

  svg.addEventListener('click', (ev) => {
    const t = ev.target as Element;
    const st = app.store.get();
    const lib = st.libreria;
    const ris = app.ris();
    const g = t.closest('[data-giunto]');
    if (g) {
      const percorso = g.getAttribute('data-giunto') as string;
      const gi = ris.giunti.find((x) => x.percorso === percorso);
      const ogg = gi ? Object.keys(lib).find((k) => lib[k].tipo === 'oggetto' && lib[k].nome === gi.oggetto) : undefined;
      if (gi && ogg) scegli({ tipo: 'regola', id: ogg, nome: gi.regola }, percorso);
      return;
    }
    const a = t.closest('[data-apertura]');
    if (a) {
      const [percorso, etichetta] = (a.getAttribute('data-apertura') as string).split('|');
      const tr = ris.tratti.find((x) => x.percorso === percorso);
      const id = tr ? Object.keys(lib).find((k) => lib[k].tipo === 'linea' && lib[k].nome === tr.linea) : undefined;
      if (id) scegli({ tipo: 'gruppo', id, etichetta }, percorso);
      return;
    }
    const p = t.closest('[data-percorso]');
    // La banda dello spessore copre la linea in mano: un clic lì vale come un clic sulla linea.
    const suBanda = !p && t.closest('[data-banda]') ? st.copia : null;
    if (suBanda && !attesaBanda) {
      // Aspetta un attimo: se arriva il secondo clic è un doppio clic (un punto nuovo sulla banda), non un "sali".
      attesaBanda = window.setTimeout(() => {
        attesaBanda = 0;
        if (app.store.get().copia !== suBanda) return;
        const su = suBanda.slice(0, Math.max(0, suBanda.lastIndexOf('/')));
        const padre = app.ris().copie.find((c) => c.percorso === su);
        if (padre && app.store.get().selezione?.tipo === 'cosa') scegli({ tipo: 'cosa', id: padre.id }, padre.percorso);
      }, 280);
      return;
    }
    if (suBanda) return;
    if (p) {
      const percorso = p.getAttribute('data-percorso') as string;
      const copia = ris.copie.find((c) => c.percorso === percorso);
      if (!copia) return;
      // Di nuovo sulla stessa cosa: si sale a quella che la contiene.
      if (st.copia && st.selezione?.tipo === 'cosa' && (percorso === st.copia || percorso.startsWith(`${st.copia}/`))) {
        const su = st.copia.slice(0, Math.max(0, st.copia.lastIndexOf('/')));
        const padre = ris.copie.find((c) => c.percorso === su);
        if (padre) {
          scegli({ tipo: 'cosa', id: padre.id }, padre.percorso);
          return;
        }
      }
      scegli({ tipo: 'cosa', id: copia.id }, percorso);
    }
  });
  svg.addEventListener('dblclick', (ev) => {
    const t = ev.target as Element;
    if (t.closest('[data-banda]')) {
      window.clearTimeout(attesaBanda);
      attesaBanda = 0;
      bandaAggiungi(mondo(ev));
      return;
    }
    const nodo = t.closest('[data-nodo]');
    if (nodo) bandaContinuita(Number(nodo.getAttribute('data-nodo')), true);
  });
  svg.addEventListener('contextmenu', (ev) => {
    const t = ev.target as Element;
    const nodo = t.closest('[data-nodo]');
    if (nodo) {
      ev.preventDefault();
      bandaContinuita(Number(nodo.getAttribute('data-nodo')), false);
      return;
    }
    const m = t.closest('[data-maniglia]');
    const man = m ? ultimeManiglie.find((x) => x.chiave === m.getAttribute('data-maniglia')) : undefined;
    if (man?.altro) {
      ev.preventDefault();
      man.altro(ev);
    }
  });

  return {
    svg,
    disegna,
    maniglie: () => ultimeManiglie,
    riquadroTutto() {
      const r = riquadro(app.ris().tratti.filter((t) => !t.costruzione).flatMap((t) => t.punti));
      if (!r) return null;
      const v = app.vista;
      const b = svg.getBoundingClientRect();
      return new DOMRect(b.left + v.sx(r.x0), b.top + v.sy(r.y1), (r.x1 - r.x0) * v.scala, (r.y1 - r.y0) * v.scala);
    },
    riquadroScelto() {
      const st = app.store.get();
      const ris = app.ris();
      let punti: Punto[] = [];
      if (st.copia) punti = trattiDi(ris, st.copia).flatMap((t) => t.punti);
      if (punti.length === 0) {
        const sc = copieScelte(st.libreria, ris, st.selezione);
        punti = ris.tratti.filter((t) => dentro(t.percorso, sc)).flatMap((t) => t.punti);
      }
      const r = riquadro(punti);
      if (!r) return null;
      const v = app.vista;
      const b = svg.getBoundingClientRect();
      return new DOMRect(b.left + v.sx(r.x0), b.top + v.sy(r.y1), (r.x1 - r.x0) * v.scala, (r.y1 - r.y0) * v.scala);
    },
  };
}
