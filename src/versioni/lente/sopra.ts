/**
 * Quello che la Lente disegna SOPRA il disegno, in pixel di schermo, secondo
 * quanto sei vicino:
 *  - Scena: il nome di ogni disegno, il suo ingombro e lo spazio tra i disegni (la regola della scena);
 *  - Fiore: la mappa a nodi disegnata sul fiore stesso (oggetti, regole come fili lungo i tratti,
 *    giunti, aperture);
 *  - Linea: lo spessore come fascia da tirare, la curvatura come pettine, i punti dei grafici con la
 *    loro continuità, le maniglie di lunghezza, di giro e del giunto.
 */

import { grammatica as G, type EnvelopeKnot } from '../../core';
import { mettiIn, nomeCosa, type Selezione } from '../../prove/modello';
import type { Camera } from './camera';
import { aU, cumul, curvature, liscia, uVicino, type P } from './geo';
import { COLORE, dPoli, dopo, GIUNTO, largTesto, NODO, PUNTO, s, siToccano, testo, titolo, TRATTO, type Pt, type Rett } from './kit';
import { conChiave, type Disposto } from './scena';
import { scriviNumero, scriviScelta, valoreSullaCopia } from './scrivi';
import type { StatoLente, StoreLente } from './stato';

export interface Livello {
  /** 0 Scena, 1 Fiore, 2 Linea, 3 Inchiostro. */
  n: 0 | 1 | 2 | 3;
  fFiore: number;
  fLinea: number;
  fInk: number;
  d: Disposto | null;
  /** La linea in mano (copia, nelle coordinate del disegno). */
  t: G.Tratto | null;
}

export interface Luce {
  /** Percorsi (con la chiave del disegno) delle copie da accendere. */
  copie?: Set<string>;
  /** L'indirizzo di una riga della scheda sotto il mouse. */
  indirizzo?: string;
}

export interface Gesto {
  muovi?: (px: number, py: number, dx: number, dy: number) => void;
  fine?: () => void;
  clic?: () => void;
  /** Secondo clic nello stesso punto, subito dopo il primo. */
  doppio?: () => void;
}

export interface Ctx {
  st: StatoLente;
  store: StoreLente;
  cam: Camera;
  disposti: Disposto[];
  liv: Livello;
  luce: Luce;
  /** La forma fantasma (anteprima di un'alternativa) da disegnare sopra. */
  fantasma: { d: Disposto; ris: G.Risultato } | null;
  seleziona(sel: Selezione | null, copia: string | null): void;
  accendi(l: Luce | null): void;
  trascina(ev: PointerEvent, g: Gesto): void;
  attacca(d: Disposto, a: G.AperturaPosata, px: number, py: number): void;
  avviso(t: string): void;
  tuffa(cosa: { d: Disposto; t?: G.Tratto }): void;
  spazio(dx: number): void;
  idDellaLinea(nome: string): string | undefined;
  pennaMm(): number;
}

const RAD = Math.PI / 180;

/** Punti del disegno → schermo. */
const aS = (ctx: Ctx, d: Disposto, p: P): Pt => ctx.cam.aSchermo(p.x + d.ox, p.y + d.oy);

function idOggetto(lib: G.Libreria, nome: string): string | undefined {
  return Object.keys(lib).find((k) => lib[k].tipo === 'oggetto' && lib[k].nome === nome);
}

/** Le copie accese e quelle della cosa scelta: un alone sotto le maniglie. */
function aloni(ctx: Ctx): SVGElement[] {
  const fuori: SVGElement[] = [];
  const { st } = ctx;
  const sel = st.selezione;
  const lib = st.libreria;
  const scelte = new Set<string>();
  for (const d of ctx.disposti) {
    if (sel?.tipo === 'cosa' || sel?.tipo === 'gruppo') for (const c of d.ris.copie) if (c.id === sel.id) scelte.add(conChiave(d.posto.chiave, c.percorso));
    if (sel?.tipo === 'regola') for (const g of d.ris.giunti) if (g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome) scelte.add(conChiave(d.posto.chiave, g.percorso));
  }
  const toccata = st.copia;
  const accese = ctx.luce.copie ?? new Set<string>();
  const dentro = (p: string, set: Set<string>) => {
    for (const c of set) if (p === c || p.startsWith(`${c}/`)) return true;
    return false;
  };
  const colore = sel ? (sel.tipo === 'cosa' ? (lib[sel.id]?.tipo === 'oggetto' ? COLORE.oggetto : '#5b6cff') : sel.tipo === 'gruppo' ? COLORE.gruppo : COLORE.regola) : '#888';
  for (const d of ctx.disposti) {
    for (const t of d.ris.tratti) {
      const p = conChiave(d.posto.chiave, t.percorso);
      const acc = dentro(p, accese);
      const tocc = toccata !== null && dentro(p, new Set([toccata])) && !(ctx.liv.fLinea > 0.5 && ctx.liv.t && p === conChiave(d.posto.chiave, ctx.liv.t.percorso));
      // Un gruppo di aperture è sulla sua linea: si accende solo quella, non ciò che vi è attaccato.
      const sc = (sel?.tipo === 'gruppo' ? scelte.has(p) : dentro(p, scelte)) && !(ctx.liv.fInk > 0.5);
      if (!acc && !tocc && !sc) continue;
      const pts = t.punti.map((q) => aS(ctx, d, q));
      const larg = Math.max(7, Math.min(16, ctx.cam.get().k * 0.9));
      fuori.push(s('path', { d: dPoli(pts), class: 'lente-alone', stroke: acc ? COLORE.luce : tocc ? '#ffd43b' : colore, 'stroke-width': acc ? larg + 4 : larg, opacity: acc ? 0.55 : tocc ? 0.35 : 0.2 }));
    }
  }
  return fuori;
}

// ---------------------------------------------------------------------------
// Scena
// ---------------------------------------------------------------------------

function scena(ctx: Ctx, alfa: number): SVGElement[] {
  if (alfa < 0.02) return [];
  const g = s('g', { class: 'lente-scena', opacity: alfa.toFixed(2) });
  const ds = ctx.disposti;
  const k = ctx.cam.get().k;
  const nomiScena = { destra: [-Infinity, -Infinity, -Infinity] };
  // La linea di terra comune.
  if (ds.length > 0) {
    const a = ctx.cam.aSchermo(ds[0].boxFoglio.x0 - 10, 0);
    const b = ctx.cam.aSchermo(ds[ds.length - 1].boxFoglio.x1 + 10, 0);
    g.append(s('line', { x1: a.x, y1: a.y + 8, x2: b.x, y2: b.y + 8, class: 'lente-terra' }));
  }
  ds.forEach((d, i) => {
    const a = ctx.cam.aSchermo(d.boxFoglio.x0, d.boxFoglio.y1);
    const b = ctx.cam.aSchermo(d.boxFoglio.x1, d.boxFoglio.y0);
    const rett = s('rect', { x: a.x - 4, y: a.y - 4, width: b.x - a.x + 8, height: b.y - a.y + 8, class: `lente-ingombro${d.tocca ? ' tocca' : ''}`, rx: 3 });
    titolo(rett, d.tocca ? `«${d.posto.nome}» tocca un altro disegno` : d.posto.nome);
    g.append(rett);
    // Il nome, sotto: si trascina per spostare il disegno a mano.
    const nome = d.posto.nome;
    const w = largTesto(nome, 13);
    const cx = (a.x + b.x) / 2;
    // Se il nome non ci sta accanto a quello prima, scende di una riga.
    const giu = nomiScena.destra[0] > cx - w / 2 - 6 ? (nomiScena.destra[1] > cx - w / 2 - 6 ? 2 : 1) : 0;
    nomiScena.destra[giu] = cx + w / 2;
    const et = s('g', { class: 'lente-nome-disegno', transform: `translate(${cx.toFixed(1)} ${(b.y + 24 + giu * 26).toFixed(1)})`, 'data-chiave': d.posto.chiave });
    et.append(
      s('rect', { x: -w / 2, y: -13, width: w, height: 22, rx: 11 }),
      testo(0, 3, nome, 'lente-nome-testo', { 'text-anchor': 'middle' }),
    );
    if (d.ris.problemi.length > 0) et.append(titolo(s('circle', { cx: w / 2 + 6, cy: -2, r: 5, class: 'lente-problema-punto' }), d.ris.problemi.map((p) => p.testo).join('\n')));
    titolo(et, `${nome}: doppio clic per entrare, trascina per spostarlo`);
    et.addEventListener('pointerdown', (ev) => {
      const pe = ev as PointerEvent;
      pe.stopPropagation();
      const dx0 = d.posto.dx ?? 0;
      const dy0 = d.posto.dy ?? 0;
      let mosso = false;
      ctx.trascina(pe, {
        muovi: (_x, _y, dx, dy) => {
          mosso = true;
          ctx.store.scena(
            (sc) => ({ ...sc, disegni: sc.disegni.map((p) => (p.chiave === d.posto.chiave ? { ...p, dx: Math.round((dx0 + dx / k) * 10) / 10, dy: Math.round((dy0 - dy / k) * 10) / 10 } : p)) }),
            `sposta-${d.posto.chiave}`,
          );
        },
        clic: () => ctx.seleziona({ tipo: 'cosa', id: d.posto.radice }, null),
        doppio: () => ctx.tuffa({ d }),
        fine: () => void mosso,
      });
    });
    g.append(et);
    // Lo spazio fino al disegno dopo: una quota che si tira.
    const n = ds[i + 1];
    if (n) {
      const y = Math.max(a.y, ctx.cam.aSchermo(0, Math.min(d.boxFoglio.y1, n.boxFoglio.y1) * 0.5).y);
      const x1 = b.x + 4;
      const x2 = ctx.cam.aSchermo(n.boxFoglio.x0, 0).x - 4;
      if (x2 - x1 > 14) {
        const q = s('g', { class: 'lente-quota' });
        q.append(
          s('line', { x1, y1: y, x2, y2: y }),
          s('line', { x1, y1: y - 5, x2: x1, y2: y + 5 }),
          s('line', { x1: x2, y1: y - 5, x2, y2: y + 5 }),
        );
        if (x2 - x1 > 40) q.append(testo((x1 + x2) / 2, y - 6, `${Math.round(ctx.st.scena.spazio)} mm`, 'lente-quota-testo', { 'text-anchor': 'middle' }));
        const presa = s('rect', { x: (x1 + x2) / 2 - 6, y: y - 9, width: 12, height: 18, rx: 4, class: 'lente-quota-presa' });
        titolo(presa, 'spazio tra i disegni');
        presa.addEventListener('pointerdown', (ev) => {
          const pe = ev as PointerEvent;
          pe.stopPropagation();
          const da = ctx.st.scena.spazio;
          ctx.trascina(pe, { muovi: (_x, _y, dx) => ctx.spazio(Math.max(0, Math.round(da + dx / k))) });
        });
        q.append(presa);
        g.append(q);
      }
    }
  });
  return [g];
}

// ---------------------------------------------------------------------------
// Fiore: la mappa sul disegno
// ---------------------------------------------------------------------------

function fiore(ctx: Ctx, d: Disposto, alfa: number): SVGElement[] {
  if (alfa < 0.02) return [];
  const { st } = ctx;
  const lib = st.libreria;
  const ris = d.ris;
  const g = s('g', { class: 'lente-fiore', opacity: alfa.toFixed(2) });
  const fili = s('g', {});
  const nodi = s('g', {});
  const etichette = s('g', {});
  const occupati: Rett[] = [];
  const ch = (p: string) => conChiave(d.posto.chiave, p);
  const vicinoA = (r: Rett) => occupati.some((o) => siToccano(o, r));
  const sottoFiore = (p: string) => ris.tratti.filter((t) => t.percorso === p || t.percorso.startsWith(`${p}/`));
  const sel = st.selezione;
  const visti = new Set<string>();

  // Un'etichetta con nome, se c'è posto.
  const etichetta = (x: number, y: number, t: string, colore: string, scelta: boolean, su: () => void, accendi: Set<string>): boolean => {
    const w = largTesto(t);
    const r: Rett = { x0: x - 2, y0: y - 11, x1: x + w, y1: y + 10 };
    if (vicinoA(r)) return false;
    occupati.push(r);
    const e = s('g', { class: `lente-etichetta${scelta ? ' scelta' : ''}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, style: `--c:${colore}` });
    e.append(s('rect', { x: 0, y: -10, width: w, height: 20, rx: 4 }), s('rect', { x: 0, y: -10, width: 4, height: 20, class: 'segno' }), testo(8, 4, t, 'lente-etichetta-testo'));
    e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    e.addEventListener('click', (ev) => {
      ev.stopPropagation();
      su();
    });
    e.addEventListener('pointerenter', () => ctx.accendi({ copie: accendi }));
    e.addEventListener('pointerleave', () => ctx.accendi(null));
    etichette.append(e);
    return true;
  };

  // Gli oggetti: un nodo blu dove comincia ogni copia; il nome alla prima copia di ogni cosa.
    for (const c of ris.copie) {
    if (c.tipo !== 'oggetto') continue;
    const t = sottoFiore(c.percorso).find((x) => !x.costruzione) ?? sottoFiore(c.percorso)[0];
    if (!t) continue;
    const q = aS(ctx, d, t.punti[0]);
    const scelto = sel?.tipo === 'cosa' && sel.id === c.id;
    const tutte = new Set(ris.copie.filter((x) => x.id === c.id).map((x) => ch(x.percorso)));
    const apri = () => ctx.seleziona({ tipo: 'cosa', id: c.id }, ch(c.percorso));
    const nodo = s('rect', { x: q.x - 5, y: q.y + 6, width: 10, height: 10, rx: 2, class: `lente-oggetto${scelto ? ' scelto' : ''}` });
    titolo(nodo, `oggetto «${nomeCosa(lib, c.id)}»`);
    nodo.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    nodo.addEventListener('click', (ev) => {
      ev.stopPropagation();
      apri();
    });
    nodo.addEventListener('pointerenter', () => ctx.accendi({ copie: tutte }));
    nodo.addEventListener('pointerleave', () => ctx.accendi(null));
    nodi.append(nodo);
    if (!visti.has(c.id)) {
      if (etichetta(q.x + 8, q.y + 22, nomeCosa(lib, c.id), COLORE.oggetto, scelto, apri, tutte)) visti.add(c.id);
    }
  }

  // Le regole: un filo arancio lungo l'inizio di ciò che hanno attaccato, dal punto dove l'hanno attaccato.
  const regoleNominate = new Set<string>();
  for (const gi of ris.giunti) {
    const t = sottoFiore(gi.percorso).sort((a, b) => Math.hypot(a.punti[0].x - gi.pos.x, a.punti[0].y - gi.pos.y) - Math.hypot(b.punti[0].x - gi.pos.x, b.punti[0].y - gi.pos.y))[0];
    if (!t || t.punti.length < 2) continue;
    const s0 = cumul(t.punti);
    const L = s0[s0.length - 1];
    const quanto = Math.min(L * 0.45, 40 / ctx.cam.get().k + L * 0.15);
    const pts: Pt[] = [aS(ctx, d, gi.pos)];
    for (let i = 0; i < t.punti.length && s0[i] <= quanto; i += 2) {
      const a = aS(ctx, d, t.punti[i]);
      const b = aS(ctx, d, t.punti[Math.min(t.punti.length - 1, i + 1)]);
      const dir = Math.atan2(b.y - a.y, b.x - a.x);
      pts.push({ x: a.x - Math.sin(dir) * 7, y: a.y + Math.cos(dir) * 7 });
    }
    if (pts.length < 2) continue;
    const oId = idOggetto(lib, gi.oggetto);
    const scelta = sel?.tipo === 'regola' && sel.nome === gi.regola && sel.id === oId;
    const luce = ctx.luce.indirizzo?.startsWith(`regole/${gi.regola}/`) && sel?.id === oId;
    const filo = s('path', { d: dPoli(pts), class: `lente-filo${scelta ? ' scelto' : ''}${luce ? ' luce' : ''}` });
    const ultimo = pts[pts.length - 1];
    const pen = pts[pts.length - 2];
    const ang = Math.atan2(ultimo.y - pen.y, ultimo.x - pen.x);
    const punta = s('path', {
      d: `M${ultimo.x + Math.cos(ang) * 5} ${ultimo.y + Math.sin(ang) * 5}L${ultimo.x + Math.cos(ang + 2.5) * 6} ${ultimo.y + Math.sin(ang + 2.5) * 6}L${ultimo.x + Math.cos(ang - 2.5) * 6} ${ultimo.y + Math.sin(ang - 2.5) * 6}Z`,
      class: 'lente-filo-punta',
    });
    const copie = new Set(ris.giunti.filter((x) => x.regola === gi.regola && x.oggetto === gi.oggetto).map((x) => ch(x.percorso)));
    const presa = s('path', { d: dPoli(pts), class: 'lente-filo-presa' });
    titolo(presa, `regola «${gi.regola}» di «${gi.oggetto}»: attacca «${nomeCosa(lib, gi.cosa || null)}»`);
    const apri = () => oId && ctx.seleziona({ tipo: 'regola', id: oId, nome: gi.regola }, ch(gi.percorso));
    presa.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    presa.addEventListener('click', (ev) => {
      ev.stopPropagation();
      apri();
    });
    presa.addEventListener('pointerenter', () => ctx.accendi({ copie }));
    presa.addEventListener('pointerleave', () => ctx.accendi(null));
    fili.append(filo, punta, presa);
    const chiave = `${gi.oggetto}|${gi.regola}`;
    if (!regoleNominate.has(chiave)) {
      const m = pts[Math.floor(pts.length / 2)];
      if (etichetta(m.x + 8, m.y + 12, gi.regola, COLORE.regola, scelta, apri, copie)) regoleNominate.add(chiave);
    }
  }

  // I giunti: un rombo dove comincia ciò che si attacca, col simbolo della sua continuità.
  for (const gi of ris.giunti) {
    const t = sottoFiore(gi.percorso)[0];
    let pos = gi.pos;
    if (gi.stacco && t && t.punti.length > 1) {
      const a = t.punti[0];
      const b = t.punti[t.punti.length - 1];
      pos = Math.hypot(a.x - gi.pos.x, a.y - gi.pos.y) <= Math.hypot(b.x - gi.pos.x, b.y - gi.pos.y) ? a : b;
    }
    const q = aS(ctx, d, pos);
    const oId = idOggetto(lib, gi.oggetto);
    const scelto = st.copia === ch(gi.percorso);
    const luce = ctx.luce.indirizzo?.includes('/come/') && sel?.tipo === 'regola' && sel.nome === gi.regola;
    const r = 7;
    const rombo = s('g', { class: `lente-giunto${gi.stacco ? ' stacco' : ''}${scelto ? ' scelto' : ''}${luce ? ' luce' : ''}`, transform: `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})` });
    rombo.append(s('path', { d: `M${-r} 0L0 ${-r}L${r} 0L0 ${r}Z` }));
    titolo(rombo, `giunto: ${GIUNTO.find((x) => x.v === gi.continuita)?.nome ?? gi.continuita}${gi.stacco ? ', con stacco di penna' : ''} (regola «${gi.regola}», apertura ${gi.apertura})`);
    rombo.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    rombo.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (oId) ctx.seleziona({ tipo: 'regola', id: oId, nome: gi.regola }, ch(gi.percorso));
    });
    nodi.append(rombo);
  }

  // Le aperture: pallini col numero. Quelle all'inizio e alla fine già usate stanno sotto il rombo del giunto.
  const etSel = sel?.tipo === 'gruppo' ? sel.etichetta : sel?.tipo === 'regola' ? (lib[sel.id] as G.Oggetto | undefined)?.regole?.find((r) => r.nome === sel.nome)?.dove.etichetta : undefined;
  const luceGruppo = /^aperture\/([^/]+)/.exec(ctx.luce.indirizzo ?? '')?.[1];
  const eCapo = (a: G.AperturaPosata) => a.etichetta === 'inizio' || a.etichetta === 'fine';
  const visibili = ris.aperture.filter((a) => !(eCapo(a) && a.usate > 0));
  const mucchi: Array<{ x: number; y: number; chi: G.AperturaPosata[] }> = [];
  const pos = new Map<G.AperturaPosata, Pt>();
  for (const a of visibili) {
    const q = aS(ctx, d, a.pos);
    pos.set(a, q);
    const m = mucchi.find((x) => Math.hypot(x.x - q.x, x.y - q.y) < 13);
    if (m) m.chi.push(a);
    else mucchi.push({ x: q.x, y: q.y, chi: [a] });
  }
  const spostata = new Map<G.AperturaPosata, Pt>();
  for (const m of mucchi) {
    if (m.chi.length < 2) continue;
    const raggio = Math.max(16, (m.chi.length * 13) / (2 * Math.PI));
    m.chi.forEach((a, i) => {
      const dir = Number.isFinite(a.dir) && m.chi.some((b) => b !== a && Math.abs(b.dir - a.dir) > 0.2) ? a.dir : (i / m.chi.length) * Math.PI * 2;
      spostata.set(a, { x: m.x + Math.cos(dir) * raggio, y: m.y - Math.sin(dir) * raggio });
    });
  }
  for (const a of visibili) {
    const vera = pos.get(a) as Pt;
    const q = spostata.get(a) ?? vera;
    const linea = a.tratto ? ctx.idDellaLinea(a.tratto.linea) : undefined;
    const scelta = a.etichetta === etSel || a.etichetta === luceGruppo;
    const libera = a.usate < a.capienza;
    const capo = eCapo(a);
    const r = capo ? 5.5 : 7.5;
    const el = s('g', { class: `lente-apertura${libera ? ' libera' : ''}${scelta ? ' scelta' : ''}`, transform: `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})` });
    if (spostata.has(a)) fili.append(s('line', { x1: vera.x, y1: vera.y, x2: q.x, y2: q.y, class: 'lente-apertura-filo' }));
    el.append(s('circle', { r }));
    if (!capo) el.append(testo(0, 4, String(a.numero), 'lente-apertura-n', { 'text-anchor': 'middle' }));
    titolo(el, `apertura «${a.etichetta}» ${a.numero}${libera ? ': libera, + per attaccare qualcosa' : ': occupata'}`);
    el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (linea) ctx.seleziona({ tipo: 'gruppo', id: linea, etichetta: a.etichetta }, null);
    });
    nodi.append(el);
    // Il "+" per attaccare qualcosa a un'apertura libera.
    if (libera) {
      const dir = a.dir;
      const px = q.x + Math.cos(dir) * (r + 11);
      const py = q.y - Math.sin(dir) * (r + 11);
      const piu = s('g', { class: 'lente-piu', transform: `translate(${px.toFixed(1)} ${py.toFixed(1)})` });
      piu.append(s('circle', { r: 8 }), testo(0, 4.5, '+', 'lente-piu-testo', { 'text-anchor': 'middle' }));
      titolo(piu, `attacca qualcosa all'apertura «${a.etichetta}» ${a.numero}`);
      piu.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      piu.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ctx.attacca(d, a, px, py);
      });
      nodi.append(piu);
    }
  }

  // Le linee: il nome alla prima copia di ogni linea, a metà del tratto.
  for (const t of ris.tratti) {
    if (t.costruzione || t.punti.length < 2) continue;
    const c = ris.copie.find((x) => x.percorso === t.percorso);
    if (!c || visti.has(c.id)) continue;
    const s0 = cumul(t.punti);
    const m = aU(t.punti, s0, 0.5);
    const q = aS(ctx, d, m.pos);
    const nx = -Math.sin(m.dir);
    const ny = -Math.cos(m.dir);
    const scelto = sel?.tipo === 'cosa' && sel.id === c.id;
    const tutte = new Set(ris.copie.filter((x) => x.id === c.id).map((x) => ch(x.percorso)));
    if (etichetta(q.x + nx * 16, q.y + ny * 16, nomeCosa(lib, c.id), COLORE.linea, scelto, () => ctx.seleziona({ tipo: 'cosa', id: c.id }, ch(t.percorso)), tutte)) visti.add(c.id);
  }

  g.append(fili, nodi, etichette);
  return [g];
}

// ---------------------------------------------------------------------------
// Linea: fascia dello spessore, pettine della curvatura, maniglie
// ---------------------------------------------------------------------------

interface Campione {
  p: Pt;
  n: Pt;
  u: number;
  k: number;
}

function campioni(ctx: Ctx, d: Disposto, t: G.Tratto): Campione[] {
  const s0 = cumul(t.punti);
  const kap = curvature(t.punti, s0, 0.6);
  const L = s0[s0.length - 1] || 1;
  const k = ctx.cam.get().k;
  const passo = Math.max(1, Math.round(3 / Math.max(0.01, (L / t.punti.length) * k)));
  const out: Campione[] = [];
  for (let i = 0; i < t.punti.length; i += passo) {
    const a = t.punti[Math.max(0, i - 1)];
    const b = t.punti[Math.min(t.punti.length - 1, i + 1)];
    const dir = Math.atan2(b.y - a.y, b.x - a.x);
    // Normale a sinistra della direzione, in coordinate di schermo (y in giù).
    out.push({ p: aS(ctx, d, t.punti[i]), n: { x: -Math.sin(dir), y: -Math.cos(dir) }, u: s0[i] / L, k: kap[i] });
  }
  return out;
}

function lineaDi(lib: G.Libreria, t: G.Tratto, ctx: Ctx): { id: string; def: G.Linea } | null {
  const id = ctx.idDellaLinea(t.linea);
  const def = id ? lib[id] : undefined;
  return id && def?.tipo === 'linea' ? { id, def } : null;
}

function presaNodo(x: number, y: number, segno: string, classe: string, nome: string): SVGGElement {
  const g = s('g', { class: `lente-presa ${classe}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` });
  g.append(s('circle', { r: 8.5 }), testo(0, 4.2, segno, 'lente-presa-segno', { 'text-anchor': 'middle' }));
  titolo(g, nome);
  return g;
}

/** Un grafico lungo la linea disegnato SULLA linea: punti trascinabili, continuità a ogni punto e tra i punti. */
function graficoSullaLinea(
  ctx: Ctx,
  cs: Campione[],
  opz: {
    knots: EnvelopeKnot[] | undefined;
    /** Offset in px di un valore (con segno: positivo verso la normale sinistra). */
    off: (v: number) => number;
    vDa: (offPx: number) => number;
    scrivi: (k: EnvelopeKnot[] | undefined) => void;
    classe: string;
    nome: string;
    piatto: number;
  },
): SVGElement[] {
  const out: SVGElement[] = [];
  const reali = opz.knots && opz.knots.length > 0;
  const knots: EnvelopeKnot[] = reali ? (opz.knots as EnvelopeKnot[]) : [{ u: 0, v: opz.piatto, continuity: 'C1' }, { u: 1, v: opz.piatto, continuity: 'C1' }];
  const aUc = (u: number) => {
    let best = cs[0];
    for (const c of cs) if (Math.abs(c.u - u) < Math.abs(best.u - u)) best = c;
    return best;
  };
  knots.forEach((kn, i) => {
    const c = aUc(kn.u);
    const o = opz.off(kn.v);
    const x = c.p.x + c.n.x * o;
    const y = c.p.y + c.n.y * o;
    const nodo = NODO.find((z) => z.v === (kn.continuity ?? 'C1')) ?? NODO[2];
    const g = presaNodo(x, y, nodo.segno, `${opz.classe}${reali ? '' : ' fantasma'}`, `${opz.nome}: punto ${i + 1} (${nodo.nome}). Clic: cambia continuità. Trascina: sposta. Tasto destro: togli.`);
    out.push(s('line', { x1: c.p.x, y1: c.p.y, x2: x, y2: y, class: `lente-asta ${opz.classe}` }));
    g.addEventListener('pointerdown', (ev) => {
      const pe = ev as PointerEvent;
      pe.stopPropagation();
      if (pe.button !== 0) return;
      const base = knots.map((z) => ({ ...z }));
      const c0 = c;
      const o0 = o;
      ctx.trascina(pe, {
        muovi: (px, py) => {
          // Di lato cambia il valore; lungo la linea cambia dove sta.
          const rel = { x: px - c0.p.x, y: py - c0.p.y };
          const lato = rel.x * c0.n.x + rel.y * c0.n.y;
          let u = kn.u;
          if (i > 0 && i < base.length - 1) {
            let best = cs[0];
            let bd = Infinity;
            for (const z of cs) {
              const dd = Math.hypot(z.p.x + z.n.x * o0 - px, z.p.y + z.n.y * o0 - py);
              if (dd < bd) {
                bd = dd;
                best = z;
              }
            }
            u = Math.max((base[i - 1]?.u ?? 0) + 0.01, Math.min((base[i + 1]?.u ?? 1) - 0.01, best.u));
          }
          const v = Math.round(opz.vDa(lato) * 100) / 100;
          opz.scrivi(base.map((z, j) => (j === i ? { ...z, u: Math.round(u * 1000) / 1000, v } : z)));
        },
        clic: () => {
          const prossimo = dopo(NODO, kn.continuity ?? 'C1').v;
          opz.scrivi(base.map((z, j) => (j === i ? { ...z, continuity: prossimo, handleMode: 'auto' as const } : z)));
        },
      });
    });
    g.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (!reali) return;
      const resto = knots.filter((_, j) => j !== i);
      opz.scrivi(resto.length < 2 ? undefined : resto);
    });
    out.push(g);
    // Il tratto fino al punto dopo: il suo andamento.
    const nx = knots[i + 1];
    if (nx && reali) {
      const cm = aUc((kn.u + nx.u) / 2);
      const om = opz.off((kn.v + nx.v) / 2) + 16 * Math.sign(opz.off(1) || 1);
      const tr = TRATTO.find((z) => z.v === (kn.spanMode ?? 'auto')) ?? TRATTO[0];
      const sp = s('g', { class: `lente-campata ${opz.classe}`, transform: `translate(${(cm.p.x + cm.n.x * om).toFixed(1)} ${(cm.p.y + cm.n.y * om).toFixed(1)})` });
      sp.append(s('rect', { x: -9, y: -9, width: 18, height: 18, rx: 4 }), testo(0, 4.5, tr.segno, 'lente-campata-segno', { 'text-anchor': 'middle' }));
      titolo(sp, `${opz.nome}, da un punto al successivo: ${tr.nome}. Clic per cambiare.`);
      sp.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      sp.addEventListener('click', (ev) => {
        ev.stopPropagation();
        opz.scrivi(knots.map((z, j) => (j === i ? { ...z, spanMode: dopo(TRATTO, z.spanMode ?? 'auto').v } : z)));
      });
      out.push(sp);
    }
  });
  return out;
}

function linea(ctx: Ctx, d: Disposto, t: G.Tratto, alfa: number): SVGElement[] {
  if (alfa < 0.02 || t.punti.length < 2) return [];
  const { st, store } = ctx;
  const lib = st.libreria;
  const ld = lineaDi(lib, t, ctx);
  if (!ld) return [];
  const g = s('g', { class: 'lente-linea', opacity: alfa.toFixed(2) });
  const cs = campioni(ctx, d, t);
  const k = ctx.cam.get().k;
  const luce = ctx.luce.indirizzo ?? '';
  const percorso = t.percorso;

  // --- Pettine della curvatura (fuori dalla curva) e il grafico "dove gira" della piega.
  const maxK = Math.max(1e-6, ...cs.map((c) => Math.abs(c.k)));
  const C = Math.min(70 / maxK, 9 * k * 6);
  const pettine = s('g', { class: `lente-pettine${luce.includes('piega') ? ' luce' : ''}` });
  let busta = '';
  cs.forEach((c, i) => {
    const o = -c.k * C;
    const x = c.p.x + c.n.x * o;
    const y = c.p.y + c.n.y * o;
    if (i % 2 === 0) pettine.append(s('line', { x1: c.p.x, y1: c.p.y, x2: x, y2: y }));
    busta += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  pettine.append(s('path', { d: busta, class: 'busta' }));
  g.append(pettine);

  const passi = ld.def.passaggi ?? [];
  const iPiega = passi.findIndex((p) => (p.nome ?? p.tipo) === 'piega');
  const gradi = Number(valoreSullaCopia(d.ris, percorso, 'passaggi/piega/gradi') ?? 0);
  if (iPiega >= 0 && gradi !== 0) {
    const lungo = passi[iPiega].grafici?.lungo;
    const knots = lungo && lungo.length > 0 ? lungo : undefined;
    // Quanto curva la copia per ogni unità del grafico: si misura sulla copia stessa (vale anche specchiata).
    const kn = knots ?? [{ u: 0, v: 1 }, { u: 1, v: 1 }];
    let num = 0;
    let den = 0;
    for (const z of kn) {
      const c = cs.reduce((a, b) => (Math.abs(b.u - z.u) < Math.abs(a.u - z.u) ? b : a), cs[0]);
      num += c.k * z.v;
      den += z.v * z.v;
    }
    const f = den > 0 && Math.abs(num) > 1e-9 ? num / den : 1 / (cs.length || 1);
    g.append(
      ...graficoSullaLinea(ctx, cs, {
        knots,
        off: (v) => -f * v * C,
        vDa: (o) => -o / (f * C),
        scrivi: (nuovi) => store.modifica((l) => ({ ...l, [ld.id]: mettiIn(l[ld.id], ['passaggi', iPiega, 'grafici', 'lungo'], nuovi) }), `piega-${ld.id}`),
        classe: 'piega',
        nome: 'dove gira',
        piatto: 1,
      }),
    );
  }

  // --- Fascia dello spessore: il grafico "spessore lungo la linea" disegnato attorno alla linea.
  const wG = ld.def.lungo?.width?.grafico;
  const B = Math.max(9, ctx.pennaMm() * k * 0.5);
  const leggi = (u: number) => G.leggiGrafico(wG && wG.length > 0 ? wG : undefined, u, 1);
  const sx: Pt[] = [];
  const dx: Pt[] = [];
  for (const c of cs) {
    const w = leggi(c.u) * B;
    sx.push({ x: c.p.x + c.n.x * w, y: c.p.y + c.n.y * w });
    dx.push({ x: c.p.x - c.n.x * w, y: c.p.y - c.n.y * w });
  }
  g.append(s('path', { d: dPoli([...sx, ...dx.reverse()], true), class: `lente-fascia${luce.includes('lungo/width') ? ' luce' : ''}` }));
  g.append(
    ...graficoSullaLinea(ctx, cs, {
      knots: wG,
      off: (v) => v * B,
      vDa: (o) => Math.max(0, o / B),
      scrivi: (nuovi) => store.modifica((l) => ({ ...l, [ld.id]: mettiIn(l[ld.id], ['lungo', 'width', 'grafico'], nuovi) }), `spessore-${ld.id}`),
      classe: 'spessore',
      nome: 'spessore',
      piatto: 1,
    }),
  );

  // --- Maniglie alla fine: lunghezza (lungo la direzione) e quanto gira (attorno).
  const n = t.punti.length;
  const fineP = aS(ctx, d, t.punti[n - 1]);
  const prima = aS(ctx, d, t.punti[Math.max(0, n - 4)]);
  const dirF = Math.atan2(fineP.y - prima.y, fineP.x - prima.x);
  const s0 = cumul(t.punti);
  const Lmm = s0[s0.length - 1];
  const allunga = valoreSullaCopia(d.ris, percorso, 'passaggi/allunga/di');
  if (typeof allunga === 'number' && allunga !== 0) {
    const x = fineP.x + Math.cos(dirF) * 26;
    const y = fineP.y + Math.sin(dirF) * 26;
    const m = presaNodo(x, y, '⟷', `lunghezza${luce.includes('allunga') ? ' luce' : ''}`, `lunghezza: ${Math.round(Lmm * 10) / 10} mm (allunga ${allunga}). Trascina lungo la linea.`);
    m.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((dirF * 180) / Math.PI).toFixed(1)})`);
    m.addEventListener('pointerdown', (ev) => {
      const pe = ev as PointerEvent;
      pe.stopPropagation();
      const base = st.libreria;
      ctx.trascina(pe, {
        muovi: (px, py) => {
          const lungo = (px - fineP.x) * Math.cos(dirF) + (py - fineP.y) * Math.sin(dirF) - 26;
          const nuovo = Math.max(0.05, (allunga * (Lmm + lungo / k)) / Lmm);
          const w = scriviNumero(base, d.ris, percorso, 'passaggi/allunga/di', Math.round(nuovo * 100) / 100);
          if (w) {
            store.modifica(() => w.lib, `allunga-${percorso}`);
            ctx.avviso(`lunghezza → ${w.dove}`);
          }
        },
      });
    });
    g.append(s('line', { x1: fineP.x, y1: fineP.y, x2: x, y2: y, class: 'lente-asta lunghezza' }), m);
  }
  if (iPiega >= 0 || typeof valoreSullaCopia(d.ris, percorso, 'passaggi/piega/gradi') === 'number') {
    const ang = dirF - Math.PI / 2;
    const x = fineP.x + Math.cos(ang) * 30;
    const y = fineP.y + Math.sin(ang) * 30;
    const m = presaNodo(x, y, '↻', `giro${luce.includes('piega/gradi') ? ' luce' : ''}`, `quanto gira in tutto: ${Math.round(gradi)}°. Trascina attorno alla fine.`);
    m.addEventListener('pointerdown', (ev) => {
      const pe = ev as PointerEvent;
      pe.stopPropagation();
      const base = st.libreria;
      const centro = aS(ctx, d, t.punti[0]);
      const a0 = Math.atan2(y - centro.y, x - centro.x);
      let acc = 0;
      let ultimo = a0;
      ctx.trascina(pe, {
        muovi: (px, py) => {
          const a = Math.atan2(py - centro.y, px - centro.x);
          let dd = a - ultimo;
          while (dd > Math.PI) dd -= 2 * Math.PI;
          while (dd < -Math.PI) dd += 2 * Math.PI;
          acc += dd;
          ultimo = a;
          // Sullo schermo y è in giù: girare in senso orario è girare a destra.
          const w = scriviNumero(base, d.ris, percorso, 'passaggi/piega/gradi', Math.round(gradi - (acc * 180) / Math.PI));
          if (w) {
            store.modifica(() => w.lib, `piega-gradi-${percorso}`);
            ctx.avviso(`quanto gira → ${w.dove}`);
          }
        },
      });
    });
    g.append(m);
  }

  // --- Il giunto all'inizio: rombo con la continuità (clic la cambia) e una leva per l'angolo.
  const gi = d.ris.giunti.find((x) => x.percorso === percorso || percorso.startsWith(`${x.percorso}/`));
  if (gi && Math.hypot(t.punti[0].x - gi.pos.x, t.punti[0].y - gi.pos.y) < Math.max(0.5, gi.distanza + 0.5)) {
    const q = aS(ctx, d, t.punti[0]);
    const dir0 = Math.atan2(aS(ctx, d, t.punti[Math.min(n - 1, 3)]).y - q.y, aS(ctx, d, t.punti[Math.min(n - 1, 3)]).x - q.x);
    const cont = GIUNTO.find((z) => z.v === gi.continuita) ?? GIUNTO[1];
    const angolo = Number(valoreSullaCopia(d.ris, gi.percorso, 'giunto/angolo') ?? 0);
    const lx = q.x - Math.cos(dir0) * 44;
    const ly = q.y - Math.sin(dir0) * 44;
    g.append(s('line', { x1: q.x, y1: q.y, x2: lx, y2: ly, class: 'lente-asta giunto' }));
    const leva = presaNodo(lx, ly, '∠', `giunto-leva${luce.includes('angolo') ? ' luce' : ''}`, `angolo del giunto: ${Math.round(angolo)}°. Trascina attorno.`);
    leva.addEventListener('pointerdown', (ev) => {
      const pe = ev as PointerEvent;
      pe.stopPropagation();
      const base = st.libreria;
      const a0 = Math.atan2(ly - q.y, lx - q.x);
      ctx.trascina(pe, {
        muovi: (px, py) => {
          let dd = Math.atan2(py - q.y, px - q.x) - a0;
          while (dd > Math.PI) dd -= 2 * Math.PI;
          while (dd < -Math.PI) dd += 2 * Math.PI;
          const w = scriviNumero(base, d.ris, gi.percorso, 'giunto/angolo', Math.round(angolo - (dd * 180) / Math.PI));
          if (w) {
            store.modifica(() => w.lib, `angolo-${gi.percorso}`);
            ctx.avviso(`angolo del giunto → ${w.dove}`);
          }
        },
      });
    });
    const rombo = s('g', { class: `lente-giunto grande${luce.includes('continuita') ? ' luce' : ''}`, transform: `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})` });
    rombo.append(s('path', { d: 'M-11 0L0 -11L11 0L0 11Z' }), testo(0, 4.3, cont.segno, 'lente-giunto-segno', { 'text-anchor': 'middle' }));
    titolo(rombo, `giunto: ${cont.nome}. Clic per cambiare.`);
    rombo.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    rombo.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const w = scriviScelta(st.libreria, d.ris, gi.percorso, 'giunto/continuita', dopo(GIUNTO, gi.continuita).v);
      if (w) {
        store.modifica(() => w.lib);
        ctx.avviso(`continuità del giunto → ${w.dove}`);
      }
    });
    g.append(leva, rombo);
  }

  // --- Punti di forma, quando la copia è la forma spostata, girata o ingrandita (senza pieghe).
  if ('punti' in ld.def.forma) g.append(...puntiDiForma(ctx, d, t, ld.id, ld.def));
  return [g];
}

/** La trasformazione simile che porta la forma nuda sulla copia, se c'è. */
function adattamento(nuda: P[], copia: P[]): ((p: P) => P) | null {
  if (nuda.length < 2 || copia.length < 2) return null;
  const a0 = nuda[0];
  const a1 = nuda[nuda.length - 1];
  const b0 = copia[0];
  const b1 = copia[copia.length - 1];
  const la = Math.hypot(a1.x - a0.x, a1.y - a0.y);
  const lb = Math.hypot(b1.x - b0.x, b1.y - b0.y);
  if (la < 1e-6 || lb < 1e-6) return null;
  const sc = lb / la;
  const ruota = Math.atan2(b1.y - b0.y, b1.x - b0.x) - Math.atan2(a1.y - a0.y, a1.x - a0.x);
  const fa = (spec: number) => (p: P): P => {
    // Specchio rispetto all'asse inizio-fine della forma nuda.
    const ax = Math.atan2(a1.y - a0.y, a1.x - a0.x);
    let x = p.x - a0.x;
    let y = p.y - a0.y;
    if (spec < 0) {
      const c = Math.cos(-ax);
      const sn = Math.sin(-ax);
      const xr = x * c - y * sn;
      const yr = -(x * sn + y * c);
      x = xr * Math.cos(ax) - yr * Math.sin(ax);
      y = xr * Math.sin(ax) + yr * Math.cos(ax);
    }
    const c = Math.cos(ruota);
    const sn = Math.sin(ruota);
    return { x: b0.x + (x * c - y * sn) * sc, y: b0.y + (x * sn + y * c) * sc };
  };
  const s0 = cumul(copia);
  const sn = cumul(nuda);
  let migliore: ((p: P) => P) | null = null;
  let errMin = Infinity;
  for (const spec of [1, -1]) {
    const f = fa(spec);
    let err = 0;
    for (const u of [0.2, 0.4, 0.6, 0.8]) {
      const q = f(aU(nuda, sn, u).pos);
      const r = aU(copia, s0, u).pos;
      err = Math.max(err, Math.hypot(q.x - r.x, q.y - r.y));
    }
    if (err < errMin) {
      errMin = err;
      migliore = f;
    }
  }
  return errMin < Math.max(0.3, lb * 0.02) ? migliore : null;
}

function puntiDiForma(ctx: Ctx, d: Disposto, t: G.Tratto, id: string, def: G.Linea): SVGElement[] {
  if (!('punti' in def.forma)) return [];
  const punti = def.forma.punti;
  const nuda = G.valuta({ f: { tipo: 'linea', nome: 'f', forma: def.forma, inizio: false, fine: false } }, 'f', 'f').tratti[0]?.punti ?? [];
  const f = adattamento(nuda, t.punti);
  if (!f) return [];
  // L'inversa, per trascinare: si ricava da due punti.
  const out: SVGElement[] = [];
  const luce = (ctx.luce.indirizzo ?? '').startsWith('forma');
  const scr = punti.map((p) => aS(ctx, d, f(p)));
  out.push(s('path', { d: dPoli(scr), class: 'lente-poligono' }));
  punti.forEach((p, i) => {
    const q = scr[i];
    const cont = PUNTO.find((z) => z.v === (p.continuita ?? 'liscio-in-curvatura')) ?? PUNTO[2];
    const m = s('g', { class: `lente-presa forma${luce ? ' luce' : ''}`, transform: `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})` });
    m.append(s('rect', { x: -8, y: -8, width: 16, height: 16, rx: 3 }), testo(0, 4.2, cont.segno, 'lente-presa-segno', { 'text-anchor': 'middle' }));
    titolo(m, `punto di forma ${i + 1} (${cont.nome}). Clic: continuità. Trascina: sposta. Tasto destro: togli.`);
    m.addEventListener('pointerdown', (ev) => {
      const pe = ev as PointerEvent;
      pe.stopPropagation();
      if (pe.button !== 0) return;
      // Inversa locale: differenze di schermo → differenze nella forma, con la stessa similitudine.
      const o = f({ x: 0, y: 0 });
      const ex = f({ x: 1, y: 0 });
      const ey = f({ x: 0, y: 1 });
      const a = { x: ex.x - o.x, y: ex.y - o.y };
      const b = { x: ey.x - o.x, y: ey.y - o.y };
      const det = a.x * b.y - a.y * b.x;
      const k = ctx.cam.get().k;
      ctx.trascina(pe, {
        muovi: (_px, _py, dx, dy) => {
          const wx = dx / k;
          const wy = -dy / k;
          const lx = (wx * b.y - wy * b.x) / det;
          const ly = (a.x * wy - a.y * wx) / det;
          const nuovi = punti.map((z, j) => (j === i ? { ...z, x: Math.round((p.x + lx) * 100) / 100, y: Math.round((p.y + ly) * 100) / 100 } : z));
          ctx.store.modifica((l) => ({ ...l, [id]: mettiIn(l[id], ['forma', 'punti'], nuovi) }), `forma-${id}-${i}`);
        },
        clic: () => {
          const prossimo = dopo(PUNTO, p.continuita ?? 'liscio-in-curvatura').v;
          ctx.store.modifica((l) => ({ ...l, [id]: mettiIn(l[id], ['forma', 'punti', i, 'continuita'], prossimo) }));
        },
      });
    });
    m.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (punti.length <= 2) return;
      ctx.store.modifica((l) => ({ ...l, [id]: mettiIn(l[id], ['forma', 'punti'], punti.filter((_, j) => j !== i)) }));
    });
    out.push(m);
  });
  return out;
}

/** Aggiunge un punto di forma dove si fa doppio clic sulla linea (se la forma è a punti e si può seguire). */
export function aggiungiPuntoForma(ctx: Ctx, d: Disposto, t: G.Tratto, px: number, py: number): boolean {
  const ld = lineaDi(ctx.st.libreria, t, ctx);
  if (!ld || !('punti' in ld.def.forma)) return false;
  const punti = ld.def.forma.punti;
  const nuda = G.valuta({ f: { tipo: 'linea', nome: 'f', forma: ld.def.forma, inizio: false, fine: false } }, 'f', 'f').tratti[0]?.punti ?? [];
  const f = adattamento(nuda, t.punti);
  if (!f) return false;
  const q = ctx.cam.aFoglio(px, py);
  const local = { x: q.x - d.ox, y: q.y - d.oy };
  const u = uVicino(t.punti, cumul(t.punti), local);
  // Dove cade tra i punti di forma: si confronta con la u di ciascun punto mappato.
  const s0 = cumul(t.punti);
  const uPunti = punti.map((p) => uVicino(t.punti, s0, f(p)));
  let i = uPunti.findIndex((x) => x > u);
  if (i <= 0) i = punti.length - 1;
  const o = f({ x: 0, y: 0 });
  const ex = f({ x: 1, y: 0 });
  const ey = f({ x: 0, y: 1 });
  const a = { x: ex.x - o.x, y: ex.y - o.y };
  const b = { x: ey.x - o.x, y: ey.y - o.y };
  const det = a.x * b.y - a.y * b.x;
  const wx = local.x - o.x;
  const wy = local.y - o.y;
  const nuovo = { x: Math.round(((wx * b.y - wy * b.x) / det) * 100) / 100, y: Math.round(((a.x * wy - a.y * wx) / det) * 100) / 100 };
  const nuovi = [...punti.slice(0, i), nuovo, ...punti.slice(i)];
  ctx.store.modifica((l) => ({ ...l, [ld.id]: mettiIn(l[ld.id], ['forma', 'punti'], nuovi) }));
  return true;
}

/** Il fantasma di un'alternativa (passo sopra una forma, prima di sceglierla). */
function fantasma(ctx: Ctx): SVGElement[] {
  const f = ctx.fantasma;
  if (!f) return [];
  return f.ris.tratti.filter((t) => !t.costruzione).map((t) => s('path', { d: dPoli(t.punti.map((q) => aS(ctx, f.d, q))), class: 'lente-fantasma' }));
}

/** Gli aloni da soli: si ridisegnano al passaggio del mouse senza toccare le maniglie. */
export function disegnaAloni(ctx: Ctx): SVGElement[] {
  return aloni(ctx);
}

export function disegnaSopra(ctx: Ctx): SVGElement[] {
  const { liv } = ctx;
  const out: SVGElement[] = [];
  out.push(...scena(ctx, 1 - liv.fFiore));
  if (liv.d) out.push(...fiore(ctx, liv.d, liv.fFiore * (1 - 0.75 * liv.fLinea)));
  if (liv.d && liv.t) out.push(...linea(ctx, liv.d, liv.t, liv.fLinea * (1 - 0.8 * liv.fInk)));
  out.push(...fantasma(ctx));
  return out;
}

export { liscia, RAD };
