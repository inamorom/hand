/**
 * La mappa a nodi, come velo sopra il foglio (tasto N): le cose del disegno in
 * colonne, ognuna con la sua miniatura viva, e i fili delle regole. Clic su un
 * nodo o su un filo: diventa la cosa in mano, e il velo resta finché non lo chiudi.
 */

import { grammatica as G } from '../../core';
import { h, s } from '../../prove/kit';
import { coloreDi, mappa as leggiMappa } from '../../prove/modello';
import type { App } from './app';
import { segnoCosa } from './carta';
import { piatto } from './foglio';
import { riquadro } from './fonti';

const miniature = new WeakMap<G.Libreria, Map<string, string>>();
function miniatura(lib: G.Libreria, id: string): string {
  let m = miniature.get(lib);
  if (!m) miniature.set(lib, (m = new Map()));
  const gia = m.get(id);
  if (gia !== undefined) return gia;
  let d = '';
  try {
    const r = G.valuta(lib, id, { seme: 'a' });
    const tutti = r.tratti.filter((t) => !t.costruzione);
    const q = riquadro(tutti.flatMap((t) => t.punti));
    if (q) {
      const k = 46 / Math.max(1, q.x1 - q.x0, q.y1 - q.y0);
      const ox = (52 - (q.x1 - q.x0) * k) / 2;
      const oy = (52 - (q.y1 - q.y0) * k) / 2;
      d = tutti.map((t) => piatto(t.punti.map((p) => ({ x: ox + (p.x - q.x0) * k, y: -(52 - oy - (p.y - q.y0) * k) })))).join('');
    }
  } catch {
    d = '';
  }
  m.set(id, d);
  return d;
}

export interface Velo {
  el: HTMLElement;
  aperto(): boolean;
  apri(si: boolean): void;
  aggiorna(): void;
}

export function creaVelo(app: App): Velo {
  const el = h('section', { class: 'foglio-velo', 'aria-label': 'La mappa a nodi' });
  el.hidden = true;
  const tela = h('div', { class: 'foglio-velo-tela' });
  const chiudi = h('button', { type: 'button', class: 'foglio-btn tondo', title: 'Chiudi la mappa (N o Esc)' }, '×');
  chiudi.addEventListener('click', () => {
    el.hidden = true;
    app.ridisegna();
  });
  const titolo = h('h2', {}, 'Mappa');
  el.append(h('div', { class: 'foglio-velo-testa' }, titolo, h('span', { class: 'spazio' }), chiudi), tela);

  function aggiorna(): void {
    if (el.hidden) return;
    const st = app.store.get();
    const lib = st.libreria;
    const m = leggiMappa(lib, st.radice);
    const W = 178;
    const H0 = 84;
    const PASSO_X = 300;
    const colonne = new Map<number, string[]>();
    for (const n of m.nodi) {
      if (!colonne.has(n.colonna)) colonne.set(n.colonna, []);
      colonne.get(n.colonna)?.push(n.id);
    }
    const pos = new Map<string, { x: number; y: number; h: number }>();
    let altezza = 0;
    for (const [c, ids] of colonne) {
      let y = 20;
      for (const id of ids) {
        const n = m.nodi.find((x) => x.id === id);
        const hh = H0 + (n?.porte.length ?? 0) * 18;
        pos.set(id, { x: 20 + c * PASSO_X, y, h: hh });
        y += hh + 22;
      }
      altezza = Math.max(altezza, y);
    }
    const larghezza = 40 + Math.max(...[...colonne.keys(), 0]) * PASSO_X + W;
    const svg = s('svg', { class: 'foglio-velo-svg', width: larghezza, height: altezza + 20, viewBox: `0 0 ${larghezza} ${altezza + 20}` });
    const sel = st.selezione;
    const portaY = (id: string, et: string): { x: number; y: number } | null => {
      const p = pos.get(id);
      const n = m.nodi.find((x) => x.id === id);
      if (!p || !n) return null;
      const i = Math.max(0, n.porte.findIndex((q) => q.etichetta === et));
      return { x: p.x + W, y: p.y + H0 - 6 + i * 18 };
    };
    // Fili delle parti: l'oggetto «contiene» le sue parti (tratteggio, colore oggetto).
    for (const n of m.nodi) {
      const pa = pos.get(n.id);
      if (!pa) continue;
      n.parti.forEach((parte, i) => {
        const pb = pos.get(parte.oggetto);
        if (!pb) return;
        const ax = pa.x + W;
        const ay = pa.y + 48 + i * 6;
        const bx = pb.x;
        const by = pb.y + 44;
        const testo = `${parte.id}${parte.ritocchi ? ` · ${parte.ritocchi} ritocchi` : ''}`;
        svg.append(
          s('path', { d: `M${ax} ${ay} C${ax + 60} ${ay}, ${bx - 60} ${by}, ${bx} ${by}`, class: 'foglio-filo parte', stroke: coloreDi('oggetto'), 'stroke-dasharray': '5 4' }),
          s('g', { class: 'foglio-filo-nome parte', transform: `translate(${bx - testo.length * 7 - 22} ${by + 18})` },
            s('rect', { x: -4, y: -13, width: testo.length * 7 + 12, height: 19, rx: 9 }),
            s('text', { x: 2, y: 1 }, testo)),
        );
      });
    }
    // Fili.
    for (const f of m.fili) {
      for (const da of f.da) {
        const a = portaY(da.nodo, da.porta);
        for (const b of f.a) {
          if (!a || !b.nodo) continue;
          const pb = pos.get(b.nodo);
          if (!pb) continue;
          const bx = pb.x;
          const by = pb.y + 24;
          const mio = sel?.tipo === 'regola' && sel.id === f.oggetto && sel.nome === f.regola;
          // Un filo che torna indietro (una cosa attaccata a se stessa, o a chi la contiene): fa un'ansa sotto.
          const indietro = bx < a.x;
          const d = indietro
            ? `M${a.x} ${a.y} C${a.x + 90} ${a.y + 70}, ${bx - 90} ${by + 110}, ${bx} ${by}`
            : `M${a.x} ${a.y} C${a.x + 60} ${a.y}, ${bx - 60} ${by}, ${bx} ${by}`;
          const filo = s('path', { d, class: `foglio-filo${mio ? ' mio' : ''}`, stroke: coloreDi('regola') });
          const testo = `${f.regola}${b.peso !== null ? ` ${Math.round(b.peso)}%` : ''}`;
          const lx = indietro ? a.x + 14 : bx - testo.length * 7 - 22;
          const ly = indietro ? a.y + 26 : by - 4;
          const etich = s('g', { class: 'foglio-filo-nome', transform: `translate(${lx} ${ly})` },
            s('rect', { x: -4, y: -13, width: testo.length * 7 + 12, height: 19, rx: 9 }),
            s('text', { x: 2, y: 1 }, testo));
          const apri = () => app.store.set({ selezione: { tipo: 'regola', id: f.oggetto, nome: f.regola }, copia: null });
          filo.addEventListener('click', apri);
          etich.addEventListener('click', apri);
          svg.append(filo, etich);
        }
      }
    }
    // Nodi.
    for (const n of m.nodi) {
      const p = pos.get(n.id);
      if (!p) continue;
      const scelto = sel?.tipo !== 'regola' && sel?.id === n.id;
      const g = s('g', { class: `foglio-nodo${scelto ? ' scelto' : ''}`, transform: `translate(${p.x} ${p.y})`, 'data-nodo-mappa': n.id });
      g.append(
        s('rect', { width: W, height: p.h, rx: 8, class: 'fondo' }),
        s('rect', { width: 5, height: p.h, rx: 2, fill: coloreDi(n.tipo === 'oggetto' ? 'oggetto' : 'linea') }),
        s('text', { x: 14, y: 22, class: 'nome' }, n.nome.length > 15 ? `${n.nome.slice(0, 14)}…` : n.nome),
        s('text', { x: 14, y: 40, class: 'tipo' }, n.tipo === 'oggetto' ? `oggetto${n.parti.length ? ` · ${n.parti.length} ${n.parti.length === 1 ? 'parte' : 'parti'}` : ''}` : 'linea'),
      );
      const mini = s('g', { transform: `translate(${W - 60} 6)` }, s('rect', { width: 52, height: 52, rx: 4, class: 'mini' }), s('path', { d: miniatura(lib, n.id), class: 'mini-segno' }));
      g.append(mini);
      n.porte.forEach((q, i) => {
        g.append(s('circle', { cx: W, cy: H0 - 6 + i * 18, r: 4.5, fill: coloreDi('gruppo') }), s('text', { x: W - 10, y: H0 - 2 + i * 18, class: 'porta', 'text-anchor': 'end' }, `${q.etichetta}${q.quante ? ` ×${q.quante}` : ''}`));
      });
      g.addEventListener('click', () => app.store.set({ selezione: { tipo: 'cosa', id: n.id }, copia: null }));
      svg.append(g);
    }
    titolo.textContent = `Mappa di «${lib[st.radice]?.nome ?? st.radice}»`;
    tela.replaceChildren(svg);
    void segnoCosa;
  }

  return {
    el,
    aperto: () => !el.hidden,
    apri(si) {
      el.hidden = !si;
      aggiorna();
    },
    aggiorna,
  };
}
