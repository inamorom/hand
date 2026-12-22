/** Le dita: sul disegno, sulla tela, sulla partitura. Ogni gesto scrive nel lavoro mentre si muove; dal premere al lasciare e' una decisione sola. */

import type { Grafico, Punto, Ritocchi } from '../core/grammatica';
import { casoDa } from './area';
import { arcoVerso, versoTra } from './arco';
import { AZIONI, chiCambia, fai, mettiSegno, scegli } from './azioni';
import { POSATE, type CopiaSulFoglio } from './foglio';
import { leggiGesto } from './mano';
import { aggiungi, conAttacco, conCaso, conForma, conGrafico, conGrandezza, conRami, curva, graficoDi, nomeDeiRami, numero, salto, type Corsia, type Mossa } from './modello';
import { banco, chiaveVista, chiedi, mano, mettiVista, palco, riprendi, vista, viste, zoom } from './pagina';
import { distanzaDallaLinea, maniglie, valoreA, type Maniglia } from './palco';
import { schedaDi } from './pannelli';
import { BRACCIO, PX_PER_GRADO, casellaIn, giuntoIn, maniglie as bracci, nodiDi, vDi, yDi, type Pentagramma } from './partitura';
import { eVuoto, type Lavoro } from './stato';
import { F, S, doc, eLinea, lib, mossa, segno, storia, ui } from './ui';
import { X, Y, inMm, vicino, type Vista } from './vista';

const RAD = Math.PI / 180;

interface Gesto {
  muovi(p: Punto, e: PointerEvent): void;
  su(mosso: boolean): void;
}
let gesto: (Gesto & { x: number; y: number; mosso: boolean; id: number }) | null = null;
const dita = new Map<number, Punto>();
let pizzico: { d: number; x: number; y: number } | null = null;
let ultimoTocco = { t: 0, x: 0, y: 0 };

const nelPalco = (e: PointerEvent | WheelEvent): Punto => {
  const r = palco.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

export function annullaGesto(): void {
  storia.lascia();
  mano.disegna = null;
  gesto = null;
  mano.ferma = false;
}

const niente = (): void => {};
/** Solo un tocco: se il dito si muove, si sposta la vista. */
const tocco = (p: Punto, fn: () => void): Gesto => ({ ...sposta(p), su: (mosso) => (mosso ? undefined : fn()) });
const sposta = (p0: Punto): Gesto => {
  const v = vista();
  return {
    muovi: (p) => {
      mettiVista({ ...v, ox: v.ox + p.x - p0.x, oy: v.oy + p.y - p0.y });
      chiedi('palco');
    },
    su: niente,
  };
};
const segui = (fn: (d: Lavoro) => Lavoro): void => storia.segue(fn);
/** Cambia l'oggetto aperto mentre il dito si muove. */
const seguiSegno = (fn: (o: Lavoro['oggetti'][string]) => Lavoro['oggetti'][string] | null): void => segui((d) => mettiSegno(d, fn(d.oggetti[d.aperto])));

/** Le linee sotto il dito, la piu' vicina per prima. */
function sottoIlDito<T extends { punti: Punto[] }>(lista: T[], p: Punto, v: Vista, entro: number): { t: T; u: number } | null {
  const qui = inMm(v, p.x, p.y);
  let meglio: { t: T; u: number } | null = null;
  let d = entro / v.k;
  for (const t of lista) {
    const e = vicino(t.punti, qui);
    if (e.d < d) {
      d = e.d;
      meglio = { t, u: e.u };
    }
  }
  return meglio;
}

// --- Sull'oggetto -------------------------------------------------------------------------

/** Tirare la forma: la linea insegue il dito. */
function tiraMossa(m: Mossa, u: number, p0: Punto): Gesto {
  const v = vista();
  const capi = S().capi.get(m.id);
  const da = capi?.inizio ?? { x: 0, y: 0, dir: 0 };
  const g0 = inMm(v, p0.x, p0.y);
  const d0 = Math.max(0.5, Math.hypot(g0.x - da.x, g0.y - da.y));
  const a0 = Math.atan2(g0.y - da.y, g0.x - da.x);
  const piegata = graficoDi(lib(), segno(), m, 'piega');
  const prima = S().mosse[S().mosse.findIndex((k) => k.id === m.id) - 1];
  const f = prima && S().capi.get(prima.id)?.fine;
  // Da dove si prende la linea a dove sta il dito c'e' un piccolo scarto: si tiene, cosi' la linea non salta.
  const scarto = m.tipo === 'curva' && u > 0.99 && capi ? { x: capi.fine.x - g0.x, y: capi.fine.y - g0.y } : { x: 0, y: 0 };
  return {
    muovi: (p) => {
      const z = inMm(v, p.x, p.y);
      seguiSegno((o) => {
        if (m.tipo === 'salto') return f ? conAttacco(o, m, Math.max(0.5, Math.hypot(z.x - f.x, z.y - f.y)), versoTra(Math.atan2(z.y - f.y, z.x - f.x) - f.dir) / RAD) : null;
        if (m.tipo === 'curva' && m.volte === 1 && !piegata) {
          const a = arcoVerso(da, { x: z.x + scarto.x, y: z.y + scarto.y }, m.g * u);
          return conForma(lib(), o, m, a.l / u, a.g / u);
        }
        const r = Math.hypot(z.x - da.x, z.y - da.y) / d0;
        if (eLinea(m)) return conForma(lib(), o, m, m.l * r, m.g + versoTra(Math.atan2(z.y - da.y, z.x - da.x) - a0) / RAD);
        return conGrandezza(o, m, m.grandezza * r);
      });
    },
    su: niente,
  };
}

/** Il braccio gira l'attacco; il pallino, tirato via, lo stacca. */
function tiraAttacco(m: Mossa, stacca: boolean, p0: Punto): Gesto {
  const v = vista();
  const da = S().capi.get(m.id)?.inizio ?? { x: 0, y: 0, dir: 0 };
  const vuoto = m.passaggio === 'stacco' ? m.distanza : 0;
  const dopo = m.passaggio === 'stacco' || m.passaggio === 'spigolo' ? da.dir - m.angolo * RAD : da.dir;
  const fine = { x: da.x - Math.cos(da.dir) * vuoto, y: da.y - Math.sin(da.dir) * vuoto };
  const scarto = stacca ? { x: X(v, da.x) - p0.x, y: Y(v, da.y) - p0.y } : { x: 0, y: 0 };
  return {
    muovi: (p) => {
      const z = inMm(v, p.x + scarto.x, p.y + scarto.y);
      const centro = stacca ? fine : da;
      const d = Math.hypot(z.x - centro.x, z.y - centro.y);
      const a = versoTra(Math.atan2(z.y - centro.y, z.x - centro.x) - dopo) / RAD;
      // Vicino a dove finisce la linea di prima, si riattacca da solo.
      const via = d * v.k > 13;
      seguiSegno((o) => (stacca ? conAttacco(o, m, via ? d : 0, via ? a : 0) : conAttacco(o, m, vuoto, a)));
    },
    su: niente,
  };
}

/** Un ramo tirato gira e cresce; quali altri lo seguono lo dicono i quattro disegnini. Uno solo, preso alla base, scorre lungo la linea. */
function tiraRamo(m: Mossa, k: number, p0: Punto): Gesto {
  const v = vista();
  const suoi = S().tratti.filter((t) => t.mossa === m.id && t.ramo && t.punto === k);
  const da = suoi[0]?.punti[0] ?? { x: 0, y: 0 };
  const z0 = inMm(v, p0.x, p0.y);
  const [d0, a0] = [Math.max(1, Math.hypot(z0.x - da.x, z0.y - da.y)), Math.atan2(z0.y - da.y, z0.x - da.x)];
  const nome = nomeDeiRami(m.id);
  const regola = segno().regole.find((r) => r.nome === nome);
  const quante = m.rami?.quante ?? 1;
  const segni = (i: number): number => (m.rami?.alterni && m.tipo !== 'corona' && (i - (k - 1)) % 2 !== 0 ? -1 : 1);
  const G = m.rami?.grandezza ?? 1;
  const su = (): void => {
    if (ui.mossa !== m.id) scegli(m.id, 'cresce');
    ui.ramo = quante > 1 ? k : null;
  };
  const stelo = S().tratti.find((t) => t.mossa === m.id && !t.ramo);
  if (quante === 1 && m.rami && stelo && d0 * v.k < 20)
    return {
      muovi: (p) => {
        const u = Math.round(vicino(stelo.punti, inMm(v, p.x, p.y)).u * 100);
        seguiSegno((o) => (m.rami ? conRami(o, m, { ...m.rami, da: u, a: u }) : null));
      },
      su,
    };
  return {
    muovi: (p) => {
      const z = inMm(v, p.x, p.y);
      const gira = versoTra(Math.atan2(z.y - da.y, z.x - da.x) - a0) / RAD;
      const cresce = Math.max(0.15, Math.hypot(z.x - da.x, z.y - da.y) / d0);
      const chi = chiCambia(k - 1, quante);
      seguiSegno((o) => ({
        ...o,
        regole: o.regole.map((r) => {
          if (r.nome !== nome) return r;
          const singoli: Record<number, Ritocchi> = { ...(regola?.singoli ?? {}) };
          for (const [i, w] of chi) {
            const era = regola?.singoli?.[i + 1] ?? {};
            singoli[i + 1] = { ...era, 'giunto/angolo': numero(era['giunto/angolo']) + gira * w * segni(i), 'oggetto/grandezza': numero(era['oggetto/grandezza'], G) * (1 + (cresce - 1) * w) };
          }
          return { ...r, singoli };
        }),
      }));
    },
    su,
  };
}

/** Un punto del grafico tirato sul disegno: quanto e' lontano dalla linea e' quanto vale. */
function tiraNodo(m: Mossa, c: Corsia, base: Grafico, i: number): Gesto {
  const v = vista();
  const t = S().tratti.find((x) => x.mossa === m.id && !x.ramo);
  ui.nodo = i;
  return {
    muovi: (p) => {
      if (!t) return;
      const capo = i === 0 || i === base.length - 1;
      const u = capo ? base[i].u : Math.max(base[i - 1].u + 0.01, Math.min(base[i + 1].u - 0.01, vicino(t.punti, inMm(v, p.x, p.y)).u));
      const n = { ...base[i], u, v: valoreA(c, distanzaDallaLinea(m, u, v, p)) };
      seguiSegno((o) => conGrafico(o, m, c, base.map((k, j) => (j === i ? n : k))));
    },
    su: niente,
  };
}

function disegnaAMano(p0: Punto): Gesto {
  mano.disegna = [p0];
  return {
    muovi: (_p, e) => {
      const tutti = e.getCoalescedEvents?.() ?? [];
      for (const x of tutti.length ? tutti : [e]) mano.disegna?.push(nelPalco(x));
      chiedi('palco');
    },
    su: (mosso) => {
      const punti = mano.disegna ?? [];
      mano.disegna = null;
      if (!mosso) return;
      const v = vista();
      const letto = leggiGesto(punti, v.k);
      if (!letto) return;
      const elenco = S().mosse;
      const ultima = elenco[elenco.length - 1];
      let s = segno();
      let primo: { continuita: 'liscio' | 'spigolo'; angolo: number } = { continuita: 'liscio', angolo: 0 };
      if (!ultima) {
        s = { ...s, parti: s.parti.map((q, i) => (i === 0 ? { ...q, angolo: letto.dir - 90 } : q)) };
        viste.set(chiaveVista(), { k: v.k, ox: punti[0].x, oy: punti[0].y });
      } else {
        const f = S().capi.get(ultima.id)?.fine ?? { x: 0, y: 0, dir: Math.PI / 2 };
        const da = inMm(v, punti[0].x, punti[0].y);
        const d = Math.hypot(da.x - f.x, da.y - f.y);
        let dir = f.dir;
        if (d * v.k > 24) {
          const verso = Math.atan2(da.y - f.y, da.x - f.x);
          s = aggiungi(s, null, salto(d, versoTra(verso - f.dir) / RAD)).segno;
          dir = verso;
        }
        const a = versoTra(letto.dir * RAD - dir) / RAD;
        if (Math.abs(a) > 24 || d * v.k > 24) primo = { continuita: 'spigolo', angolo: a };
      }
      letto.pezzi.forEach((q, i) => {
        const c = curva(q.l, q.g, q.a);
        s = aggiungi(s, null, i === 0 ? { ...c, come: primo } : c).segno;
      });
      storia.cambia((d) => mettiSegno(d, s));
      scegli(null);
    },
  };
}

function suManiglia(m: Mossa | undefined, h: Maniglia, p: Punto): Gesto {
  if (h.tipo === 'cresce') {
    if (h.dove === 'punta') return tocco(p, () => AZIONI.punta(''));
    // Il "+" si trascina lungo la linea, per dire dove cresce.
    const v = vista();
    const t = S().tratti.find((x) => x.mossa === m?.id && !x.ramo);
    return {
      muovi: (x) => {
        if (t) ui.u = Math.max(0.02, Math.min(0.98, vicino(t.punti, inMm(v, x.x, x.y)).u));
        chiedi('palco');
      },
      su: () => AZIONI.scheda('cresce'),
    };
  }
  if (!m) return sposta(p);
  if (h.tipo === 'varia') {
    const { leggi, cosa } = h.p;
    const scarto = { x: h.x - p.x, y: h.y - p.y };
    return { muovi: (x) => seguiSegno((o) => conCaso(lib(), o, m, casoDa(cosa, leggi({ x: x.x + scarto.x, y: x.y + scarto.y })))), su: niente };
  }
  if (h.tipo === 'nodo') {
    const c = ui.corsia as Corsia;
    return tiraNodo(m, c, nodiDi(c, graficoDi(lib(), segno(), m, c)), h.i);
  }
  return h.tipo === 'forma' ? tiraMossa(m, 1, p) : tiraAttacco(m, h.tipo === 'stacca', p);
}

function giuOggetto(p: Punto, due: boolean): Gesto {
  const v = vista();
  const m = mossa();
  const grafico = m && schedaDi(m) === 'grafico' ? ui.corsia : null;
  const h = maniglie(v, palco.clientWidth, palco.clientHeight)
    .map((x) => ({ x, d: Math.hypot(x.x - p.x, x.y - p.y) }))
    .filter(({ d }) => d < 24)
    .sort((a, b) => a.d - b.d)[0]?.x;
  if (h && !(ui.punta && h.tipo !== 'cresce')) return suManiglia(m, h, p);
  const t = sottoIlDito(S().tratti, p, v, 16);
  if (!t) {
    // In un grafico il vuoto non disegna: un dito che manca il punto non deve aggiungere una linea.
    const d = grafico || ui.punta ? sposta(p) : disegnaAMano(p);
    return {
      muovi: d.muovi,
      su: (mosso) => {
        d.su(mosso);
        if (!mosso) scegli(null);
      },
    };
  }
  const id = t.t.mossa;
  const lei = mossa(id);
  if (!lei) return sposta(p);
  // Dalla punta, se niente e' scelto, si continua a disegnare.
  const ultima = S().mosse[S().mosse.length - 1];
  const f = ultima && S().capi.get(ultima.id)?.fine;
  if (!m && f && eLinea(ultima) && Math.hypot(X(v, f.x) - p.x, Y(v, f.y) - p.y) < 14) return disegnaAMano(p);
  if (grafico && m && id === m.id && !t.t.ramo) {
    // Toccare la linea mette un punto li'.
    const ora = nodiDi(grafico, graficoDi(lib(), segno(), m, grafico));
    const u = Math.max(0.01, Math.min(0.99, t.u));
    const dopo = Math.max(1, ora.findIndex((k) => k.u > u));
    const [a, b] = [ora[dopo - 1], ora[dopo]];
    const base = [...ora.slice(0, dopo), { u, v: a.v + ((b.v - a.v) * (u - a.u)) / Math.max(1e-3, b.u - a.u), continuity: 'C1' as const, spanMode: 'auto' as const }, ...ora.slice(dopo)];
    seguiSegno((o) => conGrafico(o, m, grafico, base));
    return tiraNodo(m, grafico, base, dopo);
  }
  const era = ui.mossa === id;
  if (t.t.ramo) {
    const g = tiraRamo(lei, t.t.punto ?? 1, p);
    return {
      muovi: g.muovi,
      su: (mosso) => {
        const suo = lei.rami?.scelte.length === 1 ? lei.rami.scelte[0][0] : null;
        if (mosso) g.su(true);
        else if (due && suo && suo in doc().oggetti) AZIONI.entra(suo);
        // Il primo tocco prende tutto il giro, il secondo uno solo.
        else if (era && (lei.rami?.quante ?? 1) > 1) ui.ramo = ui.ramo === t.t.punto ? null : (t.t.punto ?? null);
        else scegli(id, 'cresce');
      },
    };
  }
  const tira = tiraMossa(lei, Math.max(0.15, t.u), p);
  return {
    muovi: (x, e) => {
      if (ui.mossa !== id) {
        scegli(id);
        chiedi('tutto');
      }
      tira.muovi(x, e);
    },
    su: (mosso) => {
      if (mosso) return;
      if (due && lei.cosa in doc().oggetti) return AZIONI.entra(lei.cosa);
      if (era && Math.abs(ui.u - t.u) < 0.08) scegli(null);
      else if (!era) scegli(id);
      ui.u = t.u;
    },
  };
}

// --- Sulla tela ----------------------------------------------------------------------------

function giuTela(p: Punto, due: boolean): Gesto {
  const v = vista();
  const f = doc().foglio;
  const z0 = inMm(v, p.x, p.y);
  const copie = F().copie;
  const vicinoA = (x: number, y: number, r = 22): boolean => Math.hypot(X(v, x) - p.x, Y(v, y) - p.y) < r;
  const foglio = (fn: (z: Punto) => Partial<typeof f>): Gesto => ({ muovi: (x) => segui((d) => ({ ...d, foglio: { ...d.foglio, ...fn(inMm(v, x.x, x.y)) } })), su: niente });
  if (ui.posa) {
    const nome = ui.posa;
    return tocco(p, () =>
      storia.cambia((d) => {
        const k = Math.max(POSATE - 1, ...Object.keys(d.foglio.copie).map(Number)) + 1;
        return { ...d, foglio: { ...d.foglio, copie: { ...d.foglio.copie, [k]: { posata: { oggetto: nome, x: z0.x, y: z0.y } } } } };
      }),
    );
  }
  if (ui.copia === null && f.quante > 0) {
    const T = f.terra;
    const terra = (fn: (z: Punto) => Partial<typeof T>): Gesto => foglio((z) => ({ terra: { ...T, ...fn(z) } }));
    if (T.alto > 0 && vicinoA((T.x0 + T.x1) / 2, T.y + T.alto)) return terra((z) => ({ alto: Math.max(4, z.y - T.y) }));
    if (vicinoA(T.x0, T.y)) return terra((z) => ({ x0: Math.min(T.x1 - 2, z.x), y: z.y }));
    if (vicinoA(T.x1, T.y)) return terra((z) => ({ x1: Math.max(T.x0 + 2, z.x), y: z.y }));
  }
  if (!f.senza) {
    // Il foglio si sposta dal nome e si allarga dall'angolo: quello che c'e' sulla tela resta dov'e'.
    const [x0, y0] = [f.x ?? 0, f.y ?? 0];
    const [px, py] = [X(v, x0), Y(v, y0 + f.altezza)];
    if (p.x > px - 6 && p.x < px + 114 && p.y > py - 34 && p.y < py + 4) return foglio((z) => ({ x: x0 + z.x - z0.x, y: y0 + z.y - z0.y }));
    if (vicinoA(x0 + f.larghezza, y0)) return foglio((z) => {
      const [l, a] = [Math.max(20, Math.min(3000, Math.round(z.x - x0))), Math.max(20, Math.min(3000, Math.round(y0 + f.altezza - z.y)))];
      return { larghezza: l, altezza: a, y: y0 + f.altezza - a };
    });
  }
  const scelta = copie.find((c) => c.k === ui.copia);
  const base = scelta && vicinoA(scelta.base.x, scelta.base.y) ? scelta : undefined;
  const linea = sottoIlDito(copie.flatMap((c) => c.tratti.map((t) => ({ c, punti: t.punti }))), p, v, 16);
  // Prima quella gia' in mano, poi la testa sotto il dito, poi la linea piu' vicina.
  const inTesta = (c: CopiaSulFoglio): boolean => c.piegabile && Math.hypot(c.testa.x - z0.x, c.testa.y - z0.y) < Math.max(c.testa.r, 12 / v.k);
  const c = base ?? (scelta && inTesta(scelta) ? scelta : undefined) ?? copie.filter(inTesta).sort((a, b) => a.testa.r - b.testa.r)[0] ?? linea?.t.c;
  if (!c) return tocco(p, () => (ui.copia = null));
  // La testa piega lo stelo, il piede sposta da dove nasce, la linea porta via tutto.
  const cosa = base ? 'piede' : inTesta(c) ? 'testa' : 'tutto';
  return {
    muovi: (x) => {
      if (ui.copia !== c.k) {
        ui.copia = c.k;
        chiedi('tutto');
      }
      const z = inMm(v, x.x, x.y);
      const [dx, dy] = [z.x - z0.x, z.y - z0.y];
      const nuove = { ...f.copie };
      for (const [i, w] of chiCambia(c.k, f.quante)) {
        const k = copie.find((q) => q.k === i);
        if (!k) continue;
        const era = f.copie[i] ?? {};
        const testa: [number, number] | undefined = !k.piegabile ? era.testa : cosa === 'piede' ? [k.testa.x, k.testa.y] : [k.testa.x + dx * w, k.testa.y + dy * w];
        // Quello che si mette a mano resta fermo: da qui in poi si scansano gli altri.
        nuove[i] = { ...era, base: k.base.x + (cosa === 'testa' ? 0 : dx * w), baseY: k.base.y + (cosa === 'testa' ? 0 : dy * w), ...(testa ? { testa } : {}) };
      }
      segui((d) => ({ ...d, foglio: { ...d.foglio, copie: nuove } }));
    },
    su: (mosso) => {
      if (mosso) return;
      if (due && c.segno in doc().oggetti) AZIONI.entra(c.segno);
      else ui.copia = ui.copia === c.k ? null : c.k;
    },
  };
}

// --- Il palco -------------------------------------------------------------------------------

palco.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('.sopra button')) return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  const p = nelPalco(e);
  dita.set(e.pointerId, p);
  try {
    palco.setPointerCapture(e.pointerId);
  } catch {
    // Un puntatore gia' andato via non si cattura.
  }
  if (dita.size === 2) {
    // Il secondo dito vuol dire zoom: quello che il primo aveva cominciato si lascia.
    annullaGesto();
    const [a, b] = [...dita.values()];
    pizzico = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return;
  }
  if (dita.size > 2) return;
  const due = e.timeStamp - ultimoTocco.t < 380 && Math.hypot(ultimoTocco.x - p.x, ultimoTocco.y - p.y) < 24;
  ultimoTocco = { t: e.timeStamp, x: p.x, y: p.y };
  const g = e.button === 1 || e.button === 2 || e.altKey ? sposta(p) : ui.fase === 'oggetto' ? giuOggetto(p, due) : ui.fase === 'tela' ? giuTela(p, due) : sposta(p);
  gesto = { ...g, x: p.x, y: p.y, mosso: false, id: e.pointerId };
});
palco.addEventListener('pointermove', (e) => {
  const p = nelPalco(e);
  if (dita.has(e.pointerId)) dita.set(e.pointerId, p);
  if (pizzico && dita.size === 2) {
    const [a, b] = [...dita.values()];
    const n = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    zoom(pizzico.x, pizzico.y, n.d / Math.max(1, pizzico.d), n.x - pizzico.x, n.y - pizzico.y);
    pizzico = n;
    return;
  }
  if (!gesto || gesto.id !== e.pointerId) return;
  if (!gesto.mosso && Math.hypot(p.x - gesto.x, p.y - gesto.y) < (e.pointerType === 'mouse' ? 3 : 6)) return;
  gesto.mosso = true;
  mano.ferma = true;
  gesto.muovi(p, e);
});
function su(e: PointerEvent, andato: boolean): void {
  dita.delete(e.pointerId);
  if (dita.size < 2) pizzico = null;
  if (!gesto || gesto.id !== e.pointerId) return;
  const g = gesto;
  gesto = null;
  mano.ferma = false;
  if (andato) annullaGesto();
  else {
    g.su(g.mosso);
    storia.fissa();
    if (g.mosso) riprendi();
  }
  chiedi('tutto');
}
palco.addEventListener('pointerup', (e) => su(e, false));
palco.addEventListener('pointercancel', (e) => su(e, true));
palco.addEventListener('contextmenu', (e) => e.preventDefault());
palco.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const p = nelPalco(e);
    if (e.ctrlKey || Math.abs(e.deltaX) < 1) zoom(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    else zoom(p.x, p.y, 1, -e.deltaX, -e.deltaY);
  },
  { passive: false },
);

// --- La partitura ----------------------------------------------------------------------------

type Muovi = (dx: number, dy: number, x: number, y: number) => void;
let suPartitura: { id: number; x: number; y: number; mosso: boolean; muovi: Muovi; su: () => void } | null = null;

banco.addEventListener('pointerdown', (e) => {
  const svg = (e.target as Element).closest<SVGSVGElement>('.partitura');
  const P = mano.penta;
  if (!svg || !P) return;
  const r = svg.getBoundingClientRect();
  const [x, y] = [e.clientX - r.left, e.clientY - r.top];
  try {
    svg.setPointerCapture(e.pointerId);
  } catch {
    // Come sopra.
  }
  const inizia = (muovi: Muovi, fine: () => void): void => {
    suPartitura = { id: e.pointerId, x, y, mosso: false, muovi, su: fine };
  };
  const cas = casellaIn(P, x);
  if (!cas) return;
  const m = cas.m;
  const c = ui.mossa && ui.scheda === 'grafico' ? ui.corsia : null;
  if (c) {
    if (!eLinea(m)) return;
    if (m.id !== ui.mossa) return inizia(niente, () => scegli(m.id));
    return grafico(c, cas, x, y, P, inizia);
  }
  const giunto = giuntoIn(P, x, y);
  if (giunto) return inizia(niente, () => scegli(giunto, 'attacco'));
  let asse = '';
  inizia(
    (dx, dy) => {
      if (ui.mossa !== m.id) scegli(m.id);
      asse ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (eLinea(m)) seguiSegno((o) => conForma(lib(), o, m, asse === 'x' ? Math.max(2, m.l + dx * 0.4) : m.l, asse === 'y' ? m.g - dy / PX_PER_GRADO(P.altezza) : m.g));
      else if (m.tipo !== 'salto') seguiSegno((o) => conGrandezza(o, m, m.grandezza * Math.exp(-dy * 0.012)));
    },
    () => {
      if (!suPartitura?.mosso) scegli(ui.mossa === m.id ? null : m.id);
    },
  );
});

function grafico(c: Corsia, cas: Pentagramma['caselle'][number], x: number, y: number, P: Pentagramma, inizia: (m: Muovi, su: () => void) => void): void {
  const m = cas.m;
  const w = cas.x1 - cas.x0;
  const ora = nodiDi(c, graficoDi(lib(), segno(), m, c));
  const scrivi = (g: Grafico): void => seguiSegno((o) => conGrafico(o, m, c, g));
  const h = bracci(c, ora, ui.nodo, cas, P.altezza).find((k) => Math.hypot(k.x - x, k.y - y) < 13);
  if (h)
    return inizia((_dx, _dy, xx, yy) => {
      const n = ora[h.nodo];
      const du = Math.max(0.02, Math.abs((xx - cas.x0) / w - n.u)) * (h.dopo ? 1 : -1);
      const pend = (vDi(c, yy, P.altezza) - n.v) / (Math.abs(du) < BRACCIO / 3 ? (h.dopo ? BRACCIO : -BRACCIO) : du);
      const spigolo = n.continuity === 'C0';
      scrivi(ora.map((k, i) => (i !== h.nodo ? k : { ...k, handleMode: 'manual' as const, ...(spigolo ? (h.dopo ? { slope: k.slope ?? pend, outSlope: pend } : { slope: pend, outSlope: k.outSlope ?? pend }) : { slope: pend, outSlope: undefined }) })));
    }, niente);
  let i = ora.findIndex((n) => Math.hypot(cas.x0 + n.u * w - x, yDi(c, n.v, P.altezza) - y) < 16);
  let base = ora;
  if (i < 0) {
    const n = { u: Math.max(0.01, Math.min(0.99, (x - cas.x0) / w)), v: vDi(c, y, P.altezza), continuity: 'C1' as const, spanMode: 'auto' as const };
    base = [...ora, n].sort((a, b) => a.u - b.u);
    i = base.indexOf(n);
    scrivi(base);
  }
  ui.nodo = i;
  inizia((_dx, _dy, xx, yy) => {
    const u = i === 0 ? 0 : i === base.length - 1 ? 1 : Math.max(base[i - 1].u + 0.01, Math.min(base[i + 1].u - 0.01, (xx - cas.x0) / w));
    scrivi(base.map((k, j) => (j === i ? { ...k, u, v: vDi(c, yy, P.altezza) } : k)));
  }, niente);
}

banco.addEventListener('pointermove', (e) => {
  const s = suPartitura;
  const svg = banco.querySelector('.partitura');
  if (!s || s.id !== e.pointerId || !svg) return;
  const r = svg.getBoundingClientRect();
  const [x, y] = [e.clientX - r.left, e.clientY - r.top];
  if (!s.mosso && Math.hypot(x - s.x, y - s.y) < 4) return;
  s.mosso = true;
  mano.ferma = true;
  s.muovi(x - s.x, y - s.y, x, y);
});
const finePartitura = (e: PointerEvent): void => {
  if (!suPartitura || suPartitura.id !== e.pointerId) return;
  suPartitura.su();
  suPartitura = null;
  mano.ferma = false;
  if (e.type === 'pointercancel') storia.lascia();
  else storia.fissa();
  riprendi();
  chiedi('tutto');
};
banco.addEventListener('pointerup', finePartitura);
banco.addEventListener('pointercancel', finePartitura);

// --- La tastiera --------------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  const scrive = (e.target instanceof HTMLInputElement && e.target.type !== 'range') || e.target instanceof HTMLSelectElement;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {
    e.preventDefault();
    if (scrive) (e.target as HTMLElement).blur();
    return fai(k === 'y' || e.shiftKey ? 'ripeti' : 'annulla');
  }
  if (e.key === 'Enter' && scrive) return (e.target as HTMLElement).blur();
  if (scrive) return;
  if (e.key === 'Escape') {
    if (mano.ferma) annullaGesto();
    else if (ui.cassetto) ui.cassetto = null;
    else if (ui.mossa || ui.punta) scegli(null);
    else if (ui.copia !== null || ui.posa) ui.copia = ui.posa = null;
    else if (ui.strada.length) AZIONI.esci('');
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (ui.fase === 'tela') AZIONI['copia-via']('');
    else if (ui.fase === 'oggetto' && !eVuoto(segno())) AZIONI[ui.nodo !== null && ui.corsia ? 'nodo-togli' : ui.ramo !== null ? 'ramo-via' : 'togli']('');
  } else return;
  chiedi('tutto');
});
