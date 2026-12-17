/**
 * Banco LINEA: la forma di una linea, nuda, grande in mezzo.
 *
 * - Forma: a punti (maniglie sul segno, continuità per punto) oppure da una
 *   regola dal punto di partenza: le 8 spine pure come 8 piccole curve da
 *   scegliere (passando sopra si vede il fantasma), più le altre 8 famiglie.
 * - Come gira: "quanto gira" e il grafico "dove gira" (la curvatura lungo la
 *   linea), coi nodi anche SULLA linea, trascinabili lì.
 * - Spessore lungo la linea: il grafico, coi nodi sulla linea dall'altra parte.
 * - Aperture della linea: i gruppi, coi pallini numerati.
 */

import { grammatica as G, getCurveGenerator, listCurveGenerators } from '../../../core';
import { bottone, h, num, s } from '../../../prove/kit';
import { coloreDi, puntiDellaForma, scheda, type Riga } from '../../../prove/modello';
import { accendi, aloni, bersaglio, dPolilinea, fantasmaDi, fantasmaSu, inchiostro, inquadroDi, miniatura, pallini, punta, suBersaglio, suFantasma, valuta } from '../comune';
import { rigaUi, sezione, type RigaViva } from '../controlli';
import type { Stato } from '../stato';
import { creaVista } from '../vista';
import type { Banco, Contesto } from './tipi';

type Libreria = G.Libreria;

/** Le 8 spine pure di PR 8: una regola dal punto di partenza. */
export const SPINE_PURE: Array<{ id: string; nome: string }> = [
  { id: 'start-jet', nome: 'getto' },
  { id: 'aesthetic-law', nome: 'legge estetica' },
  { id: 'heavy-elastica', nome: 'stelo che pesa' },
  { id: 'homing-steering', nome: 'verso un punto' },
  { id: 'two-end-bridge', nome: 'ponte' },
  { id: 'shape-traits', nome: 'per tratti' },
  { id: 'corridor-glide', nome: 'corridoio' },
  { id: 'derivative-graph-chain', nome: 'catena di grafici' },
];
const ALTRE: Record<string, string> = {
  'bezier-control': 'Bézier',
  'hobby-spline': 'Hobby',
  'catmull-rom': 'Catmull-Rom',
  'bspline-nurbs': 'B-spline',
  'cesaro-curvature': 'curvatura per formula',
  'parametric-equation': 'equazione',
  'vector-field-streamline': 'campo di vento',
  'pythagorean-hodograph': 'odografo',
};

const lineaDi = (lib: Libreria, id: string | null): G.Linea | null => (id && lib[id]?.tipo === 'linea' ? (lib[id] as G.Linea) : null);

/** La stessa linea con un'altra forma (per il fantasma e per il clic). */
export function conForma(lib: Libreria, id: string, forma: 'punti' | string): Libreria {
  const d = lineaDi(lib, id);
  if (!d) return lib;
  if (forma === 'punti') return 'punti' in d.forma ? lib : { ...lib, [id]: { ...d, forma: { punti: puntiDellaForma(lib, id) } } };
  if ('famiglia' in d.forma && d.forma.famiglia === forma) return lib;
  return { ...lib, [id]: { ...d, forma: { famiglia: forma, parametri: {} } } };
}

const miniCache = new Map<string, SVGSVGElement>();
function miniFamiglia(id: string): SVGSVGElement {
  const fatta = miniCache.get(id);
  if (fatta) return fatta.cloneNode(true) as SVGSVGElement;
  const lib: Libreria = id === 'punti'
    ? { x: { tipo: 'linea', nome: 'x', forma: { punti: [{ x: 0, y: 0 }, { x: 8, y: 6 }, { x: 16, y: -2 }, { x: 26, y: 4 }] }, inizio: false, fine: false } }
    : { x: { tipo: 'linea', nome: 'x', forma: { famiglia: id, parametri: {} }, inizio: false, fine: false } };
  const m = miniatura(G.valuta(lib, 'x', 'a'), 64, 40, { spessore: 1.6 });
  if (id === 'punti') {
    for (const p of [{ x: 0, y: 0 }, { x: 8, y: 6 }, { x: 16, y: -2 }, { x: 26, y: 4 }]) m.append(s('circle', { cx: p.x, cy: -p.y, r: 1.2, fill: '#fff', stroke: '#111214', 'stroke-width': 0.5 }));
  }
  miniCache.set(id, m);
  return m.cloneNode(true) as SVGSVGElement;
}

/** Curvatura (1/mm) lungo una polilinea, con la normale a sinistra. */
function curvature(p: G.Punto[]): Array<{ p: G.Punto; n: G.Punto; k: number }> {
  const fuori: Array<{ p: G.Punto; n: G.Punto; k: number }> = [];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const t1 = Math.atan2(b.y - a.y, b.x - a.x);
    const t2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = t2 - t1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const ds = (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - b.x, c.y - b.y)) / 2;
    const t = (t1 + t2) / 2;
    fuori.push({ p: b, n: { x: -Math.sin(t), y: Math.cos(t) }, k: ds > 1e-6 ? d / ds : 0 });
  }
  return fuori;
}

/** Il punto della linea a `u` (0…1 della lunghezza), con la normale a sinistra. */
function lungoLaLinea(p: G.Punto[], u: number): { p: G.Punto; n: G.Punto } {
  if (p.length < 2) return { p: p[0] ?? { x: 0, y: 0 }, n: { x: 0, y: 1 } };
  const s0 = [0];
  for (let i = 1; i < p.length; i++) s0.push(s0[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y));
  const L = s0[s0.length - 1];
  const t = Math.max(0, Math.min(1, u)) * L;
  let i = 1;
  while (i < p.length - 1 && s0[i] < t) i++;
  const a = p[i - 1], b = p[i];
  const f = (t - s0[i - 1]) / Math.max(1e-9, s0[i] - s0[i - 1]);
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  return { p: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, n: { x: -Math.sin(ang), y: Math.cos(ang) } };
}

/** u (0…1) del punto della linea più vicino a q. */
function uVicino(p: G.Punto[], q: G.Punto): number {
  let meglio = Infinity;
  let sMeglio = 0;
  let sTot = 0;
  let sAcc = 0;
  for (let i = 1; i < p.length; i++) sTot += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const t = l > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / (l * l))) : 0;
    const d = Math.hypot(a.x + (b.x - a.x) * t - q.x, a.y + (b.y - a.y) * t - q.y);
    if (d < meglio) {
      meglio = d;
      sMeglio = sAcc + t * l;
    }
    sAcc += l;
  }
  return sTot > 0 ? sMeglio / sTot : 0;
}

const CHIAVI_LUNGHEZZA = ['lengthMm', 'maxLengthMm', 'spanMm'];

export function bancoLinea(ctx: Contesto): Banco {
  const { store } = ctx;
  const vista = creaVista('banco-vista-linea');
  const attrezzi = h('div', { class: 'banco-attrezzi' });
  let firma = '';
  let vive: RigaViva[] = [];
  let gruppoScelto: string | null = null;
  let puntoScelto = -1;
  let fant: Libreria | null = null;
  let trascinando = false;
  let ultimaLinea: string | null = null;

  const rigaDi = (righe: Riga[], indirizzo: string) => righe.find((r) => r.indirizzo === indirizzo);

  // ------------------------------------------------------------------ disegno
  function disegna(st: Stato): void {
    const lib = st.libreria;
    const id = st.linea;
    const def = lineaDi(lib, id);
    for (const g of Object.values(vista.strato)) g.replaceChildren();
    if (!id || !def) return;
    const ris = valuta(lib, id, st.seme);
    if (!trascinando && (ultimaLinea !== id)) {
      vista.inquadra(inquadroDi(ris, true, 8), true);
      ultimaLinea = id;
    } else if (!trascinando) vista.inquadra(inquadroDi(ris, true, 8));
    const px = vista.px();
    const tratto = ris.tratti[0];
    const b = bersaglio();
    // Sotto: alone della parte accesa (gruppo, linea).
    vista.strato.sotto.append(...aloni(lib, ris, b, px, true));
    // L'inchiostro di prova e la spina nuda sopra, sottile.
    vista.strato.inchiostro.append(...inchiostro({ ...st, mostraCostruzione: true }, ris, px));
    for (const t of ris.tratti) vista.strato.inchiostro.append(s('path', { d: dPolilinea(t.punti), class: 'banco-spina', 'stroke-width': 1 * px }));
    if (fant) vista.strato.fantasma.append(...fantasmaDi(valuta(fant, id, st.seme), px));
    if (!tratto) return;
    const p = tratto.punti;
    // Pettine di curvatura: peli lunghi dove la linea gira stretta.
    if (st.pettine) {
      const k = curvature(p);
      const max = Math.max(1e-6, ...k.map((x) => Math.abs(x.k)));
      const lun = 40 * px;
      let d = '';
      let bordo = '';
      k.forEach((x, i) => {
        if (i % 2) return;
        const q = { x: x.p.x - x.n.x * (x.k / max) * lun, y: x.p.y - x.n.y * (x.k / max) * lun };
        d += `M${x.p.x} ${-x.p.y}L${q.x} ${-q.y}`;
        bordo += `${bordo ? 'L' : 'M'}${q.x} ${-q.y}`;
      });
      vista.strato.sotto.append(s('path', { d, class: 'banco-pettine', 'stroke-width': 0.8 * px }), s('path', { d: bordo, class: 'banco-pettine-bordo', 'stroke-width': 1 * px }));
    }
    // Inizio: un pallino verde pieno; il verso della linea.
    vista.strato.segni.append(s('circle', { cx: p[0].x, cy: -p[0].y, r: 4 * px, class: 'banco-inizio' }, s('title', {}, 'Inizio della linea: da qui parte la regola')));
    // Aperture della linea.
    vista.strato.segni.append(...pallini(ris, px, (a) => a.etichetta === gruppoScelto, (a) => sceltaGruppo(a.etichetta), true));
    maniglie(st, def, id, p, px);
    if (b?.t === 'maniglia') {
      const sel = b.chiave === 'nodo-gira' ? '.nodo.gira' : b.chiave === 'nodo-spessore' ? '.nodo.spessore' : `[data-maniglia="${b.chiave}"]`;
      vista.strato.maniglie.querySelectorAll(sel).forEach((e) => e.classList.add('accesa'));
    }
  }

  // ------------------------------------------------------------------ maniglie sul segno
  function maniglia(classe: string, x: number, y: number, r: number, titolo: string, chiave: string): SVGElement {
    const m = s('g', { class: `banco-maniglia ${classe}`, 'data-maniglia': chiave }, s('circle', { cx: x, cy: -y, r }), s('title', {}, titolo));
    punta(m, { t: 'maniglia', chiave });
    return m;
  }

  /** Trascinamento: `muovi` riceve il punto in mm e se c'è Maiusc (movimento fine). */
  function trascinabile(el: Element, muovi: (q: G.Punto, fine: boolean, ev: PointerEvent) => void, gruppo: string): void {
    el.addEventListener('pointerdown', (e) => {
      const ev = e as PointerEvent;
      if (ev.button !== 0) return;
      ev.stopPropagation();
      ev.preventDefault();
      trascinando = true;
      (el as Element & { setPointerCapture(id: number): void }).setPointerCapture(ev.pointerId);
      const su = (x: Event) => {
        const pe = x as PointerEvent;
        muovi(vista.mm(pe), pe.shiftKey, pe);
      };
      const giu = () => {
        el.removeEventListener('pointermove', su);
        el.removeEventListener('pointerup', giu);
        el.removeEventListener('pointercancel', giu);
        trascinando = false;
        ctx.rilasciato();
        disegna(store.get());
      };
      el.addEventListener('pointermove', su);
      el.addEventListener('pointerup', giu);
      el.addEventListener('pointercancel', giu);
      void gruppo;
    });
  }

  function maniglie(st: Stato, def: G.Linea, id: string, p: G.Punto[], px: number): void {
    const lib = st.libreria;
    const sc = scheda(lib, { tipo: 'cosa', id });
    const righe = sc ? sc.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)) : [];
    const M = vista.strato.maniglie;
    const fine = p[p.length - 1];

    // 1 · Punti di forma (prima dei passaggi): tratteggio grigio con le maniglie.
    if ('punti' in def.forma) {
      const nuda: G.Linea = { tipo: 'linea', nome: def.nome, forma: def.forma, inizio: false, fine: false };
      const base = G.valuta({ n: nuda }, 'n', 'a').tratti[0]?.punti ?? [];
      const coincide = base.length > 1 && Math.hypot(base[base.length - 1].x - fine.x, base[base.length - 1].y - fine.y) < 0.05;
      if (!coincide && base.length > 1) M.append(s('path', { d: dPolilinea(base), class: 'banco-forma-base', 'stroke-width': 1 * px, 'stroke-dasharray': `${3 * px} ${3 * px}` }, s('title', {}, 'La forma a punti, prima di «allunga» e «piega»')));
      const pts = def.forma.punti;
      const segni: Record<string, string> = { spigolo: '◆', liscio: '●', 'liscio-in-curvatura': '◎' };
      pts.forEach((q, i) => {
        const m = s('g', { class: `banco-maniglia punto${i === puntoScelto ? ' scelta' : ''}`, 'data-punto': i },
          s('rect', { x: q.x - 4.5 * px, y: -q.y - 4.5 * px, width: 9 * px, height: 9 * px, rx: 2 * px }),
          s('text', { x: q.x, y: -q.y + 3 * px, 'font-size': 8 * px, 'text-anchor': 'middle' }, segni[q.continuita ?? 'liscio-in-curvatura']),
          s('title', {}, `Punto ${i + 1}: trascina. Clic: sceglilo e cambia la continuità. Doppio clic: toglilo.`));
        trascinabile(m, (mm) => {
          puntoScelto = i;
          const nuovi = pts.map((x, j) => (j === i ? { ...x, x: Math.round(mm.x * 10) / 10, y: Math.round(mm.y * 10) / 10 } : x));
          store.modifica((l) => ({ ...l, [id]: { ...(l[id] as G.Linea), forma: { punti: nuovi } } }), `punti:${id}`);
        }, 'punti');
        m.addEventListener('click', (ev) => {
          ev.stopPropagation();
          puntoScelto = i;
          disegna(store.get());
          ctx.ridisegnaAttrezzi();
        });
        m.addEventListener('dblclick', (ev) => {
          ev.stopPropagation();
          if (pts.length <= 2) return;
          puntoScelto = -1;
          store.modifica((l) => ({ ...l, [id]: { ...(l[id] as G.Linea), forma: { punti: pts.filter((_, j) => j !== i) } } }));
        });
        M.append(m);
      });
      // Doppio clic sulla forma: un punto in più dove hai cliccato.
      vista.svg.ondblclick = (ev) => {
        if ((ev.target as Element).closest('.banco-maniglia')) return;
        const q = vista.mm(ev);
        let dove = pts.length;
        let meglio = Infinity;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b2 = pts[i + 1];
          const t = Math.max(0, Math.min(1, ((q.x - a.x) * (b2.x - a.x) + (q.y - a.y) * (b2.y - a.y)) / ((b2.x - a.x) ** 2 + (b2.y - a.y) ** 2 || 1)));
          const d = Math.hypot(a.x + t * (b2.x - a.x) - q.x, a.y + t * (b2.y - a.y) - q.y);
          if (d < meglio) {
            meglio = d;
            dove = i + 1;
          }
        }
        const nuovi = [...pts];
        nuovi.splice(dove, 0, { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 });
        puntoScelto = dove;
        store.modifica((l) => ({ ...l, [id]: { ...(l[id] as G.Linea), forma: { punti: nuovi } } }));
      };
    } else vista.svg.ondblclick = null;

    // 2 · Lunghezza: la maniglia in punta. Una famiglia con lunghezza la cambia; altrimenti "allunga".
    const famiglia = 'famiglia' in def.forma ? def.forma.famiglia : null;
    const desc = famiglia ? getCurveGenerator(famiglia) : undefined;
    const chiaveL = desc?.paramSchema.find((c) => CHIAVI_LUNGHEZZA.includes(c.key))?.key;
    const rigaL = chiaveL ? rigaDi(righe, `forma/${chiaveL}`) : rigaDi(righe, 'passaggi/allunga/di');
    if (rigaL && p.length > 1) {
      const m = maniglia('lunghezza', fine.x, fine.y, 5.5 * px, 'Lunghezza: trascina la punta (Maiusc: piano)', 'lunghezza');
      const partenza = Math.hypot(fine.x - p[0].x, fine.y - p[0].y);
      let all: { v0: number; d0: number } | null = null;
      m.addEventListener('pointerdown', () => {
        const v = rigaL.leggi(store.get().libreria);
        const v0 = typeof v === 'number' ? v : typeof v === 'object' && v && 'fisso' in v ? Number((v as G.ValoreNum).fisso) : Number(rigaL.partenza ?? (chiaveL ? desc?.paramSchema.find((c) => c.key === chiaveL)?.default : 1));
        all = { v0, d0: partenza };
      });
      trascinabile(m, (q, piano) => {
        if (!all) return;
        const d = Math.hypot(q.x - p[0].x, q.y - p[0].y);
        let r = d / Math.max(0.01, all.d0);
        if (piano) r = 1 + (r - 1) * 0.2;
        const nuovo = Math.max(0.05, Math.round(all.v0 * r * 100) / 100);
        store.modifica((l) => rigaL.scrivi(l, nuovo), `lunghezza:${id}`);
      }, 'lunghezza');
      M.append(m);
    }

    // 3 · Quanto gira: una leva di lato, a tre quarti della linea.
    const rigaG = rigaDi(righe, 'passaggi/piega/gradi');
    if (rigaG && p.length > 2) {
      const at = lungoLaLinea(p, 0.72);
      const off = 26 * px;
      const pos = { x: at.p.x + at.n.x * off, y: at.p.y + at.n.y * off };
      M.append(s('line', { x1: at.p.x, y1: -at.p.y, x2: pos.x, y2: -pos.y, class: 'banco-leva-filo', 'stroke-width': 1 * px }));
      const m = s('g', { class: 'banco-maniglia gira', 'data-maniglia': 'gira' },
        s('circle', { cx: pos.x, cy: -pos.y, r: 7 * px }),
        s('text', { x: pos.x, y: -pos.y + 3.5 * px, 'font-size': 10 * px, 'text-anchor': 'middle' }, '↻'),
        s('title', {}, 'Quanto gira: trascina di lato (Maiusc: piano)'));
      punta(m, { t: 'maniglia', chiave: 'gira' });
      let presa: { g0: number; q0: G.Punto } | null = null;
      m.addEventListener('pointerdown', (ev) => {
        const v = rigaG.leggi(store.get().libreria);
        presa = { g0: typeof v === 'number' ? v : 0, q0: vista.mm(ev as PointerEvent) };
      });
      trascinabile(m, (q, piano) => {
        if (!presa) return;
        const d = (q.x - presa.q0.x) * at.n.x + (q.y - presa.q0.y) * at.n.y;
        const g = Math.round(presa.g0 + (d / px) * (piano ? 0.3 : 1.5));
        store.modifica((l) => rigaG.scrivi(l, g), `gira:${id}`);
      }, 'gira');
      M.append(m);
    }

    // 4 · Grafici lungo la linea, sulla linea: "dove gira" a destra (rombi), "spessore" a sinistra (cerchi).
    const grafici: Array<{ riga: Riga | undefined; lato: number; classe: string; piatto: number; titolo: string }> = [
      { riga: rigaDi(righe, 'passaggi/piega/lungo'), lato: -1, classe: 'gira', piatto: 1, titolo: 'dove gira' },
      { riga: rigaDi(righe, 'lungo/width/grafico'), lato: 1, classe: 'spessore', piatto: 1, titolo: 'spessore' },
    ];
    for (const gr of grafici) {
      const r = gr.riga;
      if (!r) continue;
      const nodi = (r.leggi(lib) as G.Grafico | undefined) ?? [];
      if (nodi.length === 0) continue;
      const scalaV = 22 * px;
      // La curva del grafico, appoggiata alla linea.
      let d = '';
      for (let i = 0; i <= 80; i++) {
        const u = i / 80;
        const v = G.leggiGrafico(nodi, u, gr.piatto);
        const a = lungoLaLinea(p, u);
        const q = { x: a.p.x + a.n.x * v * scalaV * gr.lato, y: a.p.y + a.n.y * v * scalaV * gr.lato };
        d += `${i ? 'L' : 'M'}${q.x.toFixed(2)} ${(-q.y).toFixed(2)}`;
      }
      M.append(s('path', { d, class: `banco-grafico-sul-segno ${gr.classe}`, 'stroke-width': 1.2 * px }));
      {
        // Il nome del grafico, piccolo, dove la curva finisce.
        const vF = G.leggiGrafico(nodi, 1, gr.piatto);
        const aF = lungoLaLinea(p, 1);
        const aP = lungoLaLinea(p, 0.97);
        const tl = Math.hypot(aF.p.x - aP.p.x, aF.p.y - aP.p.y) || 1;
        const t = { x: (aF.p.x - aP.p.x) / tl, y: (aF.p.y - aP.p.y) / tl };
        // Oltre la punta, lungo la linea, e un po' dal suo lato: non sopra l'ultimo nodo.
        const qF = { x: aF.p.x + aF.n.x * (vF * scalaV + 10 * px) * gr.lato + t.x * 14 * px, y: aF.p.y + aF.n.y * (vF * scalaV + 10 * px) * gr.lato + t.y * 14 * px };
        M.append(s('text', { x: qF.x, y: -qF.y + 4 * px, 'font-size': 12 * px, class: `banco-grafico-nome ${gr.classe}`, 'text-anchor': t.x < -0.3 ? 'end' : 'start' }, gr.titolo));
      }
      const segniNodo: Record<string, string> = { step: '■', C0: '◆', C1: '●', C2: '◎' };
      nodi.forEach((k, i) => {
        const a = lungoLaLinea(p, k.u);
        const q = { x: a.p.x + a.n.x * k.v * scalaV * gr.lato, y: a.p.y + a.n.y * k.v * scalaV * gr.lato };
        M.append(s('line', { x1: a.p.x, y1: -a.p.y, x2: q.x, y2: -q.y, class: `banco-nodo-filo ${gr.classe}`, 'stroke-width': 0.7 * px }));
        const m = s('g', { class: `banco-maniglia nodo ${gr.classe}`, 'data-nodo': `${gr.classe}:${i}` },
          s('circle', { cx: q.x, cy: -q.y, r: 5.5 * px }),
          s('text', { x: q.x, y: -q.y + 3 * px, 'font-size': 7.5 * px, 'text-anchor': 'middle' }, segniNodo[k.continuity ?? 'C1']),
          s('title', {}, `${gr.titolo}: nodo ${i + 1} al ${num(k.u * 100, 0)}%, vale ${num(k.v)}. Trascina lungo la linea e di lato.`));
        trascinabile(m, (mm, piano) => {
          const ora = (r.leggi(store.get().libreria) as G.Grafico | undefined) ?? [];
          const u0 = Math.max((ora[i - 1]?.u ?? -0.01) + 0.01, Math.min((ora[i + 1]?.u ?? 1.01) - 0.01, uVicino(p, mm)));
          const at = lungoLaLinea(p, u0);
          let v = ((mm.x - at.p.x) * at.n.x + (mm.y - at.p.y) * at.n.y) / scalaV / gr.lato;
          if (piano) v = k.v + (v - k.v) * 0.2;
          const nuovi = ora.map((x, j) => (j === i ? { ...x, u: Math.round(u0 * 1000) / 1000, v: Math.round(v * 100) / 100 } : x));
          store.modifica((l) => r.scrivi(l, nuovi), `nodo:${gr.classe}:${id}`);
        }, gr.classe);
        M.append(m);
      });
    }
  }

  function sceltaGruppo(e: string | null): void {
    gruppoScelto = e;
    const st = store.get();
    if (e && st.linea) store.set({ selezione: { tipo: 'gruppo', id: st.linea, etichetta: e } });
    else ctx.ridisegnaAttrezzi();
  }

  // ------------------------------------------------------------------ attrezzi
  function costruisci(st: Stato): void {
    const lib = st.libreria;
    const id = st.linea;
    const def = lineaDi(lib, id);
    vive = [];
    const fatto: HTMLElement[] = [];

    // Quale linea è sul banco: tutte le linee della libreria, con la loro miniatura.
    const linee = Object.keys(lib).filter((k) => lib[k].tipo === 'linea');
    fatto.push(h('div', { class: 'banco-scelte linee' }, ...linee.map((k) => {
      const b = h('button', { type: 'button', class: `banco-carta${k === id ? ' scelta' : ''}`, title: lib[k].nome },
        miniatura(valuta(lib, k, st.seme), 54, 32, { spessore: 1.4 }), h('span', {}, lib[k].nome));
      b.addEventListener('click', () => {
        gruppoScelto = null;
        puntoScelto = -1;
        store.set({ linea: k, selezione: { tipo: 'cosa', id: k } });
      });
      return b;
    }), (() => {
      const b = bottone('+ linea', () => {
        let nome = 'Linea nuova';
        for (let n = 2; lib[nome]; n++) nome = `Linea nuova ${n}`;
        // Non dritta: una linea che si vede già girare (le copie dritte si sovrappongono senza farsi vedere).
        const nuova: G.Linea = { tipo: 'linea', nome, forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, passaggi: [{ tipo: 'allunga', valori: { di: 2.5 } }, { tipo: 'piega', valori: { gradi: 90 } }] };
        store.modifica((l) => ({ ...l, [nome]: nuova }));
        store.set({ linea: nome, selezione: { tipo: 'cosa', id: nome } });
      }, 'banco-carta nuova', 'Una linea nuova, lunga 25 mm, che gira di 90°');
      return b;
    })()));
    if (!id || !def) {
      attrezzi.replaceChildren(...fatto);
      return;
    }
    const sc = scheda(lib, { tipo: 'cosa', id });
    const righe = sc ? sc.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)) : [];
    const viva = (r: Riga | undefined, o: Parameters<typeof rigaUi>[2] = {}): HTMLElement | null => {
      if (!r) return null;
      const v = rigaUi(store, r, { apri: ctx.apri, ...o });
      vive.push(v);
      return v.el;
    };

    // --- Nome
    const nome = righe.find((r) => r.indirizzo === 'oggetto/nome');
    fatto.push(h('div', { class: 'banco-nome-cosa', style: `--cosa:${coloreDi('linea')}` }, h('span', { class: 'banco-tipo' }, 'Linea'), viva(nome, { nome: 'nome' })));

    // --- Forma
    const famiglia = 'famiglia' in def.forma ? def.forma.famiglia : 'punti';
    const tessera = (fid: string, testo: string) => {
      const b = h('button', { type: 'button', class: `banco-tessera${fid === famiglia ? ' scelta' : ''}`, title: fid === 'punti' ? 'Punti messi a mano' : getCurveGenerator(fid)?.name ?? fid, 'data-famiglia': fid },
        miniFamiglia(fid), h('span', {}, testo));
      b.addEventListener('click', () => {
        fantasma(null);
        store.modifica((l) => conForma(l, id, fid));
      });
      fantasmaSu(b, () => (fid === famiglia ? null : conForma(store.get().libreria, id, fid)));
      return b;
    };
    const registrate = new Set(listCurveGenerators().map((d) => d.id));
    const altre = Object.keys(ALTRE).filter((k) => registrate.has(k));
    const altreAperte = altre.includes(famiglia);
    const formaRighe = righe.filter((r) => r.indirizzo.startsWith('forma/') && r.indirizzo !== 'forma/famiglia' && r.indirizzo !== 'forma/punti');
    const puntiSel = 'punti' in def.forma && puntoScelto >= 0 && puntoScelto < def.forma.punti.length ? def.forma.punti[puntoScelto] : null;
    fatto.push(sezione('Forma', coloreDi('linea'),
      h('div', { class: 'banco-tessere' }, tessera('punti', 'a punti'), ...SPINE_PURE.filter((x) => registrate.has(x.id)).map((x) => tessera(x.id, x.nome))),
      h('details', { class: 'banco-piu', open: altreAperte }, h('summary', {}, 'altre famiglie del registro'), h('div', { class: 'banco-tessere' }, ...altre.map((k) => tessera(k, ALTRE[k])))),
      puntiSel && 'punti' in def.forma
        ? h('div', { class: 'banco-punto-scelto' }, h('span', {}, `punto ${puntoScelto + 1}`),
            ...(['spigolo', 'liscio', 'liscio-in-curvatura'] as G.ContinuitaPunto[]).map((c) => {
              const segno = { spigolo: '◆ spigolo', liscio: '● liscio', 'liscio-in-curvatura': '◎ in curvatura' }[c];
              const cambia = (l: Libreria): Libreria => {
                const d = l[id] as G.Linea;
                if (!('punti' in d.forma)) return l;
                return { ...l, [id]: { ...d, forma: { punti: d.forma.punti.map((q, j) => (j === puntoScelto ? { ...q, continuita: c } : q)) } } };
              };
              const b = bottone(segno, () => store.modifica(cambia), `banco-tasto${(puntiSel.continuita ?? 'liscio-in-curvatura') === c ? ' acceso' : ''}`);
              fantasmaSu(b, () => cambia(store.get().libreria));
              return b;
            }))
        : 'punti' in def.forma ? h('p', { class: 'banco-muto' }, '▭ trascina · clic: continuità · doppio clic: + / − punto') : null,
      ...formaRighe.map((r) => viva(r, { bersaglio: CHIAVI_LUNGHEZZA.some((k) => r.indirizzo === `forma/${k}`) ? { t: 'maniglia', chiave: 'lunghezza' } : undefined })),
      famiglia === 'derivative-graph-chain' ? h('p', { class: 'banco-avviso' }, 'I grafici della catena non passano ancora dalla grammatica: qui si sceglie il preset. La curvatura lungo la linea si disegna in «Come gira».') : null,
    ));

    // --- Come gira (curvatura lungo la linea) e lunghezza
    const passaggiRighe = (tipo: string) => righe.filter((r) => r.indirizzo.startsWith(`passaggi/${tipo}/`) && !r.indirizzo.endsWith('/spento'));
    fatto.push(sezione('Lunghezza e come gira', coloreDi('linea'),
      ...passaggiRighe('allunga').map((r) => viva(r, { nome: 'lunghezza ×', icona: '↔', bersaglio: { t: 'maniglia', chiave: 'lunghezza' } })),
      ...passaggiRighe('piega').filter((r) => !r.indirizzo.endsWith('/spigoli')).map((r) =>
        viva(r, r.indirizzo.endsWith('/gradi') ? { nome: 'quanto gira', icona: '↻', bersaglio: { t: 'maniglia', chiave: 'gira' } } : { nome: 'dove gira, lungo la linea', bersaglio: { t: 'maniglia', chiave: 'nodo-gira' } })),
      h('label', { class: 'banco-spunta' }, (() => {
        const c = h('input', { type: 'checkbox' });
        c.checked = st.pettine;
        c.addEventListener('change', () => store.set({ pettine: c.checked }));
        return c;
      })(), ' pettine di curvatura'),
      h('details', { class: 'banco-piu' }, h('summary', {}, 'spigoli, di lato, tremolio'),
        ...passaggiRighe('piega').filter((r) => r.indirizzo.endsWith('/spigoli')).map((r) => viva(r)),
        ...passaggiRighe('di-lato').map((r) => viva(r, { nome: `di lato: ${r.nome}` })),
        ...passaggiRighe('tremolio').map((r) => viva(r, { nome: `tremolio: ${r.nome}` }))),
    ));

    // --- Spessore lungo la linea
    const lungo = righe.filter((r) => r.indirizzo.startsWith('lungo/'));
    fatto.push(sezione('Spessore lungo la linea', coloreDi('linea'),
      ...lungo.map((r) => viva(r, r.indirizzo === 'lungo/width/grafico' ? { nome: 'spessore', bersaglio: { t: 'maniglia', chiave: 'nodo-spessore' } } : {})),
      (() => {
        const sez = sc?.sezioni.find((z) => z.nome === 'Lungo la linea');
        const az = sez?.azioni[0];
        if (!az?.opzioni) return null;
        const sel = h('select', { class: 'campo-sel azione' }, h('option', { value: '' }, '+ altro valore lungo la linea'), ...az.opzioni.map((o) => h('option', { value: String(o.v) }, o.t)));
        sel.addEventListener('change', () => {
          const v = sel.value;
          if (v) store.modifica((l) => az.fai(l, v).lib);
        });
        return sel;
      })(),
    ));

    // --- Aperture della linea
    const gruppi = ['inizio', 'fine', ...(def.aperture ?? []).map((g) => g.etichetta)];
    const scG = gruppoScelto ? scheda(lib, { tipo: 'gruppo', id, etichetta: gruppoScelto }) : null;
    const righeG = scG ? scG.sezioni[0].blocchi.flatMap((b) => b.righe) : [];
    fatto.push(sezione('Aperture', coloreDi('gruppo'),
      h('div', { class: 'banco-chips' }, ...gruppi.map((e) => {
        const b = bottone(e, () => sceltaGruppo(gruppoScelto === e ? null : e), `banco-chip gruppo${e === gruppoScelto ? ' scelta' : ''}`);
        punta(b, { t: 'gruppo', id, etichetta: e });
        return b;
      }), bottone('+ gruppo', () => {
        let e = 'aperture';
        for (let k = 2; gruppi.includes(e); k++) e = `aperture ${k}`;
        store.modifica((l) => ({ ...l, [id]: { ...(l[id] as G.Linea), aperture: [...((l[id] as G.Linea).aperture ?? []), { etichetta: e, quante: 3, direzione: 60 }] } }));
        sceltaGruppo(e);
      }, 'banco-chip nuovo')),
      ...righeG.map((r) => viva(r, { bersaglio: { t: 'gruppo', id, etichetta: gruppoScelto as string } })),
      gruppoScelto ? bottone('giunto, passaggi e aperture singole ↗', () => ctx.scheda({ tipo: 'gruppo', id, etichetta: gruppoScelto as string }), 'banco-link') : null,
    ));

    fatto.push(bottone(`tutte le variabili di «${def.nome}» ↗`, () => ctx.scheda({ tipo: 'cosa', id }), 'banco-tutto', 'Passaggi, penna della linea, ritocchi: la scheda completa'));
    attrezzi.replaceChildren(...fatto);
  }

  const fantasma = (l: Libreria | null) => {
    fant = l;
    disegna(store.get());
  };

  suFantasma((l) => {
    if (!vista.el.isConnected || vista.el.offsetParent === null) return;
    fant = l;
    disegna(store.get());
  });
  suBersaglio(() => {
    if (vista.el.offsetParent !== null) disegna(store.get());
  });

  return {
    id: 'linea',
    vista,
    centro: vista.el,
    attrezzi,
    aggiorna(st) {
      const id = st.linea;
      // La selezione di un gruppo di questa linea arriva anche da fuori (clic su un pallino nel banco Oggetto).
      if (st.selezione?.tipo === 'gruppo' && st.selezione.id === id) gruppoScelto = st.selezione.etichetta;
      const def = lineaDi(st.libreria, id);
      if (def && 'punti' in def.forma && puntoScelto >= def.forma.punti.length) puntoScelto = -1;
      const sc = id && def ? scheda(st.libreria, { tipo: 'cosa', id }) : null;
      const f = JSON.stringify([id, gruppoScelto, puntoScelto, st.pettine, Object.keys(st.libreria).filter((k) => st.libreria[k].tipo === 'linea').map((k) => st.libreria[k].nome),
        def ? ('famiglia' in def.forma ? def.forma.famiglia : 'punti') : '',
        def && 'punti' in def.forma && puntoScelto >= 0 ? def.forma.punti[puntoScelto]?.continuita : '',
        def?.aperture?.map((g) => g.etichetta),
        sc?.sezioni.map((z) => z.blocchi.map((b) => b.righe.map((r) => `${r.chiave}|${r.controllo.t}|${r.ferma ?? ''}`)))]);
      if (f !== firma) {
        firma = f;
        costruisci(st);
      }
      vive.forEach((v) => v.aggiorna(st));
      disegna(st);
    },
    ridisegna: () => {
      firma = '';
    },
    accendi: () => accendi(null),
  };
}
