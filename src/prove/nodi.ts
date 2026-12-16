/**
 * La mappa a nodi (l'interfaccia principale, INTENTO #65): una scatola per
 * ogni linea e ogni oggetto, una porta per ogni gruppo di aperture, un filo per
 * ogni regola (dalla porta alla cosa che attacca), il giunto sul filo.
 * Se la regola sceglie tra più cose il filo si apre a ventaglio, con le
 * percentuali. Un clic apre la scheda di quello che si è toccato.
 */

import { grammatica as G } from '../core';
import { bottone, h, num, s } from './kit';
import { COSE, coloreDi, mappa, nomeCosa, nuovaLinea, nuovoOggetto, type Filo, type Nodo } from './modello';
import type { Stato, Store } from './stato';

const LARGO = 226;
const COLONNA = 388;
const TESTA = 30;
const RIGA = 21;
const MARGINE = 22;

interface Posto {
  nodo: Nodo;
  x: number;
  y: number;
  alto: number;
}

export function creaMappa(store: Store): { el: HTMLElement; aggiorna: (stato: Stato, ris: G.Risultato) => void } {
  const svg = s('svg', { class: 'mappa-svg', role: 'img', 'aria-label': 'Mappa del disegno: scatole, porte e fili' });
  const fuori = h('div', { class: 'mappa-fuori' });
  const tela = h('div', { class: 'mappa-tela' }, svg);
  // Quanto è grande la mappa. Da sola resta leggibile (se è larga si scorre); "tutta" la rimpicciolisce finché entra.
  let zoom: number | null = null;
  let misura = { larghezza: 0, altezza: 0 };
  const entra = () => (tela.clientWidth - 4) / Math.max(1, misura.larghezza);
  const zoomDaSola = () => Math.max(0.8, Math.min(1, entra()));
  const dimensiona = () => {
    const z = zoom ?? zoomDaSola();
    svg.setAttribute('width', String(Math.round(misura.larghezza * z)));
    svg.setAttribute('height', String(Math.round(misura.altezza * z)));
  };
  const cambiaZoom = (per: number | 'tutta') => {
    zoom = per === 'tutta' ? Math.max(0.3, Math.min(1, entra())) : Math.max(0.3, Math.min(1.6, (zoom ?? zoomDaSola()) * per));
    dimensiona();
  };
  new ResizeObserver(() => dimensiona()).observe(tela);
  const el = h('section', { class: 'mappa', 'aria-label': 'Mappa a nodi' },
    h('div', { class: 'pannello-testa' },
      h('h2', {}, 'Mappa'),
      h('span', { class: 'nota' }, 'Scatola = linea o oggetto · porta = gruppo di aperture · filo = regola · rombo = giunto'),
      h('span', { class: 'spazio' }),
      bottone('−', () => cambiaZoom(1 / 1.2), 'piccolo', 'Mappa più piccola'),
      bottone('+', () => cambiaZoom(1.2), 'piccolo', 'Mappa più grande'),
      bottone('tutta', () => cambiaZoom('tutta'), 'piccolo', 'Tutta la mappa nel riquadro, anche se diventa piccola'),
      bottone('+ linea', () => {
        const f = nuovaLinea(store.get().libreria);
        store.modifica(() => f.lib);
        store.set({ selezione: f.selezione, copia: null });
      }, 'piccolo', 'Aggiunge una linea nuova alla libreria'),
      bottone('+ oggetto', () => {
        const st = store.get();
        const parte = st.selezione?.tipo === 'cosa' ? st.selezione.id : Object.keys(st.libreria)[0];
        const f = nuovoOggetto(st.libreria, parte);
        store.modifica(() => f.lib);
        store.set({ selezione: f.selezione, copia: null });
      }, 'piccolo', 'Aggiunge un oggetto nuovo che ha come parte la cosa scelta')),
    tela,
    fuori);

  function disegna(stato: Stato, ris: G.Risultato): void {
    const lib = stato.libreria;
    const m = mappa(lib, stato.radice);
    const sel = stato.selezione;

    // Dove sta ogni scatola: una colonna per ogni passo dalla radice.
    const posti = new Map<string, Posto>();
    const fondo = new Map<number, number>();
    for (const n of m.nodi) {
      const alto = TESTA + (n.parti.length + n.porte.length) * RIGA + 8;
      const y = fondo.get(n.colonna) ?? MARGINE + 14;
      posti.set(n.id, { nodo: n, x: MARGINE + n.colonna * COLONNA, y, alto });
      fondo.set(n.colonna, y + alto + 34);
    }
    const larghezza = MARGINE * 2 + (Math.max(0, ...m.nodi.map((n) => n.colonna)) + 1) * COLONNA;
    const altezza = Math.max(160, ...[...fondo.values()].map((y) => y + 10));
    svg.setAttribute('viewBox', `0 0 ${larghezza} ${altezza}`);
    misura = { larghezza, altezza };
    dimensiona();

    const yParte = (p: Posto, i: number) => p.y + TESTA + i * RIGA + RIGA / 2;
    const yPorta = (p: Posto, etichetta: string) => {
      const i = Math.max(0, p.nodo.porte.findIndex((x) => x.etichetta === etichetta));
      return p.y + TESTA + (p.nodo.parti.length + i) * RIGA + RIGA / 2;
    };
    const curva = (x0: number, y0: number, x1: number, y1: number, sopra: number): string => {
      if (x1 > x0 + 24) {
        const dx = Math.max(40, (x1 - x0) / 2);
        return `M${x0} ${y0}C${x0 + dx} ${y0} ${x1 - dx} ${y1} ${x1} ${y1}`;
      }
      // All'indietro o su se stessa: gira sopra le scatole.
      const yy = sopra - 20;
      return `M${x0} ${y0}C${x0 + 60} ${y0} ${x0 + 60} ${yy} ${(x0 + x1) / 2} ${yy}S${x1 - 60} ${y1} ${x1} ${y1}`;
    };

    const sotto: SVGElement[] = [];
    const sopraTutto: SVGElement[] = [];

    // Le parti di un oggetto: una linea sottile dalla riga della parte alla sua scatola.
    for (const p of posti.values()) {
      p.nodo.parti.forEach((parte, i) => {
        const a = posti.get(parte.oggetto);
        if (!a) return;
        sotto.push(s('path', { d: curva(p.x + LARGO, yParte(p, i), a.x, a.y + TESTA / 2, Math.min(p.y, a.y)), class: 'filo-parte' }));
      });
    }

    // Le regole: dalla porta, col giunto, alle cose che attacca.
    const giuntiPerRegola = (f: Filo) => ris.giunti.filter((g) => g.regola === f.regola && g.oggetto === lib[f.oggetto]?.nome).length;
    for (const f of m.fili) {
      const scelta = sel?.tipo === 'regola' && sel.id === f.oggetto && sel.nome === f.regola;
      const apri = () => store.set({ selezione: { tipo: 'regola', id: f.oggetto, nome: f.regola }, copia: null });
      f.da.forEach((da, quale) => {
        const p = posti.get(da.nodo);
        if (!p) return;
        const x0 = p.x + LARGO;
        const y0 = yPorta(p, da.porta);
        const gx = x0 + 70;
        const gruppo = s('g', { class: `filo${scelta ? ' scelto' : ''}`, tabindex: 0, role: 'button', 'aria-label': `Regola ${f.regola}: ${f.parole}` });
        gruppo.append(s('title', {}, `Regola «${f.regola}» di ${nomeCosa(lib, f.oggetto)}. ${f.parole} Nel disegno: ${giuntiPerRegola(f)} volte.`));
        gruppo.append(s('path', { d: `M${x0} ${y0}L${gx} ${y0}`, class: 'filo-linea' }));
        let niente = 0;
        for (const a of f.a) {
          const t = a.nodo === null ? null : posti.get(a.nodo);
          const peso = a.peso === null ? '' : `${num(a.peso, 0)}%`;
          if (!t) {
            // "Niente": l'apertura resta vuota.
            const yy = y0 + 24 + niente * 16;
            niente++;
            gruppo.append(s('path', { d: `M${gx} ${y0}L${gx} ${yy - 8}`, class: 'filo-linea niente' }));
            gruppo.append(s('text', { x: gx, y: yy + 4, class: 'filo-peso', 'text-anchor': 'middle' }, `∅ niente ${peso}`));
            continue;
          }
          const x1 = t.x;
          const y1 = t.y + TESTA / 2;
          gruppo.append(s('path', { d: curva(gx, y0, x1, y1, Math.min(p.y, t.y)), class: 'filo-linea' }));
          gruppo.append(s('path', { d: `M${x1 - 7} ${y1 - 4}L${x1} ${y1}L${x1 - 7} ${y1 + 4}`, class: 'filo-punta' }));
          if (peso) gruppo.append(s('text', { x: x1 - 10, y: y1 - 6, class: 'filo-peso', 'text-anchor': 'end' }, peso));
        }
        // Una presa larga e invisibile sopra ogni filo: un filo sottile si tocca male.
        for (const linea of [...gruppo.querySelectorAll('.filo-linea')]) gruppo.append(s('path', { d: linea.getAttribute('d') ?? '', class: 'filo-presa' }));
        // Il giunto sta sul filo.
        gruppo.append(s('path', { d: `M${gx - 7} ${y0}L${gx} ${y0 - 7}L${gx + 7} ${y0}L${gx} ${y0 + 7}Z`, class: 'filo-giunto' }));
        if (quale === 0) {
          const modo = f.modo === 'fisso' ? '' : ` · ${f.modo}`;
          gruppo.append(s('text', { x: gx, y: y0 - 12, class: 'filo-nome', 'text-anchor': 'middle' }, `${f.regola}${modo}`));
        }
        gruppo.addEventListener('click', apri);
        gruppo.addEventListener('keydown', (ev) => {
          if ((ev as KeyboardEvent).key === 'Enter') apri();
        });
        sopraTutto.push(gruppo);
      });
    }

    // Le scatole.
    const scatole: SVGElement[] = [];
    for (const p of posti.values()) {
      const n = p.nodo;
      const scelta = sel?.tipo === 'cosa' && sel.id === n.id;
      const copie = ris.copie.filter((c) => c.id === n.id).length;
      const g = s('g', { class: `scatola ${n.tipo}${scelta ? ' scelta' : ''}${n.id === stato.radice ? ' radice' : ''}`, transform: `translate(${p.x} ${p.y})` });
      const testa = s('g', { class: 'scatola-testa', tabindex: 0, role: 'button', 'aria-label': `${n.tipo === 'linea' ? 'Linea' : 'Oggetto'} ${n.nome}` },
        s('title', {}, `${n.tipo === 'linea' ? 'Linea' : 'Oggetto'} «${n.nome}»: ${copie} ${copie === 1 ? 'copia' : 'copie'} nel disegno. Clic per aprire la scheda.`),
        s('rect', { x: 0, y: 0, width: LARGO, height: p.alto, rx: 7, class: 'scatola-fondo' }),
        s('rect', { x: 0, y: 0, width: 6, height: p.alto, rx: 3, class: 'scatola-banda', fill: coloreDi(n.tipo) }),
        s('text', { x: 14, y: 19, class: 'scatola-nome' }, n.nome.length > 23 ? `${n.nome.slice(0, 22)}…` : n.nome),
        s('text', { x: LARGO - 8, y: 19, class: 'scatola-tipo', 'text-anchor': 'end' }, `${n.tipo === 'linea' ? 'linea' : 'oggetto'} ×${copie}`));
      const apri = () => store.set({ selezione: { tipo: 'cosa', id: n.id }, copia: null });
      testa.addEventListener('click', apri);
      testa.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Enter') apri();
      });
      g.append(testa);
      n.parti.forEach((parte, i) => {
        const y = TESTA + i * RIGA;
        g.append(s('text', { x: 14, y: y + 14, class: 'scatola-riga' }, `parte «${parte.id}»${parte.ritocchi > 0 ? ` · ${parte.ritocchi} ${parte.ritocchi === 1 ? 'ritocco' : 'ritocchi'}` : ''}`), s('circle', { cx: LARGO, cy: y + RIGA / 2, r: 3, class: 'presa-parte' }));
      });
      // Quante aperture ha davvero ogni gruppo in questo disegno: un ritocco può averne cambiato il numero.
      const percorsi = new Set(ris.copie.filter((c) => c.id === n.id).map((c) => c.percorso));
      const quanteQui = (etichetta: string): string => {
        if (n.tipo !== 'linea') return '';
        const v = [...new Set((ris.valori ?? []).filter((x) => x.indirizzo === `aperture/${etichetta}/quante` && percorsi.has(x.percorso)).map((x) => Number(x.valore)))].sort((a, b) => a - b);
        if (v.length === 0) return '';
        return v.length === 1 ? String(v[0]) : `${v[0]}–${v[v.length - 1]}`;
      };
      n.porte.forEach((porta, i) => {
        const y = TESTA + (n.parti.length + i) * RIGA;
        const qui = quanteQui(porta.etichetta);
        const diverso = qui !== '' && qui !== porta.quante;
        const sceltaPorta = sel?.tipo === 'gruppo' && sel.id === n.id && sel.etichetta === porta.etichetta;
        const cliccabile = n.tipo === 'linea' && (porta.quante !== '' || porta.etichetta === 'inizio' || porta.etichetta === 'fine');
        const gp = s('g', { class: `porta${sceltaPorta ? ' scelta' : ''}${cliccabile ? '' : ' ferma'}`, tabindex: cliccabile ? 0 : undefined, role: cliccabile ? 'button' : undefined },
          s('title', {}, cliccabile ? `Gruppo di aperture «${porta.etichetta}» di ${n.nome}: ${porta.quante}${diverso ? ` scritte nella linea, ${qui} in questo disegno per un ritocco` : ''}. Clic per aprire la scheda.` : `Aperture «${porta.etichetta}» viste da fuori di ${n.nome}`),
          s('rect', { x: 8, y: y + 1, width: LARGO - 8, height: RIGA - 2, rx: 4, class: 'porta-fondo' }),
          s('text', { x: LARGO - 12, y: y + 14, class: 'porta-nome', 'text-anchor': 'end' }, `${porta.etichetta}${diverso ? ` · ${qui} qui` : porta.quante ? ` · ${porta.quante}` : ''}`),
          s('circle', { cx: LARGO, cy: y + RIGA / 2, r: 5, class: 'porta-punto' }));
        if (cliccabile) {
          const apriPorta = () => store.set({ selezione: { tipo: 'gruppo', id: n.id, etichetta: porta.etichetta }, copia: null });
          gp.addEventListener('click', apriPorta);
          gp.addEventListener('keydown', (ev) => {
            if ((ev as KeyboardEvent).key === 'Enter') apriPorta();
          });
        }
        g.append(gp);
      });
      scatole.push(g);
    }
    svg.replaceChildren(...sotto, ...scatole, ...sopraTutto);

    // Le cose della libreria che questo disegno non usa.
    const usate = new Set(m.nodi.map((n) => n.id));
    const altre = Object.keys(lib).filter((id) => !usate.has(id));
    fuori.replaceChildren(
      h('span', { class: 'nota' }, altre.length > 0 ? 'In libreria, non usate da questo disegno: ' : ''),
      ...altre.map((id) => {
        const b = bottone(nomeCosa(lib, id), () => store.set({ selezione: { tipo: 'cosa', id }, copia: null }),
          `gettone${sel?.tipo === 'cosa' && sel.id === id ? ' scelto' : ''}`, `${lib[id].tipo === 'linea' ? 'Linea' : 'Oggetto'}: apre la scheda`);
        b.setAttribute('style', `--cosa:${coloreDi(lib[id].tipo)}`);
        return b;
      }),
    );
  }

  return { el, aggiorna: disegna };
}

/** La legenda delle cinque cose, coi loro colori: sempre in pagina. */
export function legenda(): HTMLElement {
  return h('div', { class: 'legenda', 'aria-label': 'Le cinque cose della grammatica' },
    ...COSE.map((c) => h('span', { class: 'legenda-voce', title: c.frase }, h('span', { class: 'legenda-colore', style: `background:${c.colore}` }), h('strong', {}, c.nome), h('span', { class: 'legenda-frase' }, ` ${c.frase}`))));
}
