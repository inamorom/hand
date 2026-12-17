/**
 * La striscia dei cinque banchi, in alto: ognuno è una miniatura viva del suo
 * risultato, così la fila stessa mostra il passaggio dal percorso vettoriale
 * al raster finale (Gio #44). È navigazione, non una procedura: si salta da
 * un banco all'altro quando si vuole (anche coi tasti 1–5), e la cosa in mano
 * resta la stessa.
 */

import { h, num, s } from '../../prove/kit';
import { coloreDi } from '../../prove/modello';
import { inquadroDi, miniatura, valuta } from './comune';
import { disegnaInchiostro, nomePenna } from './penne';
import { grammatica as G } from '../../core';
import type { Banco, Stato } from './stato';

const NOMI: Record<Banco, { nome: string; segno: string }> = {
  linea: { nome: 'Linea', segno: '1' },
  oggetto: { nome: 'Oggetto', segno: '2' },
  scena: { nome: 'Scena', segno: '3' },
  tratto: { nome: 'Tratto', segno: '4' },
  uscita: { nome: 'Uscita', segno: '5' },
};

export interface Striscia {
  el: HTMLElement;
  aggiorna(st: Stato, lento: boolean): void;
}

export function creaStriscia(vai: (b: Banco) => void): Striscia {
  const W = 196;
  const H = 62;
  const carte = new Map<Banco, { el: HTMLButtonElement; quadro: HTMLElement; sotto: HTMLElement }>();
  const el = h('nav', { class: 'banco-striscia', 'aria-label': 'I cinque banchi' });
  const ordine: Banco[] = ['linea', 'oggetto', 'scena', 'tratto', 'uscita'];
  ordine.forEach((b, i) => {
    const quadro = h('div', { class: 'banco-striscia-quadro' });
    const sotto = h('span', { class: 'banco-striscia-cosa' });
    const carta = h('button', { type: 'button', class: `banco-striscia-carta banco-${b}`, 'data-banco': b, title: `${NOMI[b].nome} (tasto ${NOMI[b].segno})` },
      quadro, h('span', { class: 'banco-striscia-nome' }, h('kbd', {}, NOMI[b].segno), NOMI[b].nome), sotto);
    carta.addEventListener('click', () => vai(b));
    carte.set(b, { el: carta, quadro, sotto });
    el.append(carta);
    if (i < ordine.length - 1) el.append(h('span', { class: `banco-freccia${i === 2 ? ' raster' : ''}`, 'aria-hidden': 'true' }, i === 2 ? '⟶ inchiostro' : '⟶'));
  });

  let tela: HTMLCanvasElement | null = null;
  let ultimoTratto = '';
  let attesa = 0;

  return {
    el,
    aggiorna(st, lento) {
      for (const [b, c] of carte) c.el.classList.toggle('davanti', b === st.banco);
      const lib = st.libreria;
      // Linea: la spina nuda, con l'inizio.
      const l = carte.get('linea') as { quadro: HTMLElement; sotto: HTMLElement };
      if (st.linea && lib[st.linea]) {
        const ris = valuta(lib, st.linea, st.seme);
        const m = miniatura(ris, W, H, { spina: true, margine: 2, spessore: 1.4 });
        const p = ris.tratti[0]?.punti[0];
        if (p) m.append(s('circle', { cx: p.x, cy: -p.y, r: 0.04 * Math.max(10, inquadroDi(ris).width), fill: '#2f9e44' }));
        l.quadro.replaceChildren(m);
        l.sotto.replaceChildren(h('i', { style: `--cosa:${coloreDi('linea')}` }), lib[st.linea].nome);
      }
      const o = carte.get('oggetto') as { quadro: HTMLElement; sotto: HTMLElement };
      if (lib[st.oggetto]) {
        o.quadro.replaceChildren(miniatura(valuta(lib, st.oggetto, st.seme), W, H, { aperture: true, margine: 2 }));
        o.sotto.replaceChildren(h('i', { style: `--cosa:${coloreDi('oggetto')}` }), lib[st.oggetto].nome);
      }
      const sc = carte.get('scena') as { quadro: HTMLElement; sotto: HTMLElement };
      if (lib[st.radice]) {
        const ris = valuta(lib, st.radice, st.seme);
        sc.quadro.replaceChildren(miniatura(ris, W, H, { margine: 2, spessore: 0.9 }));
        const b = inquadroDi(ris, false, 0);
        sc.sotto.replaceChildren(h('i', { style: `--cosa:${coloreDi('oggetto')}` }), `${lib[st.radice].nome} · ${num(b.width, 0)}×${num(b.height, 0)} mm`);
      }
      // Tratto: la penna vera, rifatta solo quando le mani sono ferme.
      const t = carte.get('tratto') as { quadro: HTMLElement; sotto: HTMLElement };
      t.sotto.textContent = `${nomePenna(st.tratto.penna)}${st.tratto.rompi ? ' ⚡' : ''}`;
      const chiave = JSON.stringify([st.tratto, st.radice, st.seme]);
      const cambiato = chiave !== ultimoTratto || (t.quadro as unknown as { lib?: unknown }).lib !== lib;
      if (cambiato && lento) {
        ultimoTratto = chiave;
        (t.quadro as unknown as { lib?: unknown }).lib = lib;
        window.clearTimeout(attesa);
        attesa = window.setTimeout(() => {
          const ris = G.valuta(lib, st.radice, { seme: st.seme, penna: st.tratto.penna });
          if (!tela) tela = h('canvas', {});
          try {
            disegnaInchiostro(tela, ris.strokes, inquadroDi(ris, false, 2), st.tratto, W, H);
          } catch {
            /* la miniatura resta quella di prima */
          }
          t.quadro.replaceChildren(tela);
          // L'uscita: lo stesso foglio, come file.
          const u = carte.get('uscita') as { quadro: HTMLElement; sotto: HTMLElement };
          const img = h('img', { src: tela.toDataURL('image/png'), width: H * 1.1, height: H * 0.85, alt: '' });
          u.quadro.replaceChildren(h('div', { class: 'banco-file' }, h('span', {}, 'SVG'), h('div', { class: 'banco-file-foglio' }, img), h('span', {}, 'PNG')));
          const b = inquadroDi(ris, false, 6);
          u.sotto.textContent = `${num(b.width, 0)} × ${num(b.height, 0)} mm`;
        }, 350);
      }
    },
  };
}
