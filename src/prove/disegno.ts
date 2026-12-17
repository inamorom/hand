/**
 * Il disegno, con il clic diretto (INTENTO #65: "anche il click sul disegno
 * non mi dispiace"): un clic su una linea sceglie quella copia, un clic su un
 * pallino numerato apre il suo gruppo di aperture, un clic su un rombo apre la
 * regola che ha attaccato lì qualcosa.
 *
 * La penna è un contorno semplice: il tratto vero lo fa il Tratto.
 */

import { grammatica as G } from '../core';
import { bottone, h, num, s } from './kit';
import { coloreDi } from './modello';
import { simplePenPathD } from './penna';
import type { Stato, Store } from './stato';

export function creaDisegno(store: Store): { el: HTMLElement; aggiorna: (stato: Stato, ris: G.Risultato) => void } {
  const svg = s('svg', { class: 'disegno-svg', role: 'img', 'aria-label': 'Il disegno' });
  const problemi = h('div', { class: 'problemi', role: 'status' });
  const misura = h('span', { class: 'nota' });
  let zoom = 1;
  let ultimo: { stato: Stato; ris: G.Risultato } | null = null;
  const ridisegna = () => {
    if (ultimo) disegna(ultimo.stato, ultimo.ris);
  };
  const tela = h('div', { class: 'disegno-tela' }, svg);
  const el = h('section', { class: 'disegno', 'aria-label': 'Disegno' },
    h('div', { class: 'pannello-testa' },
      h('h2', {}, 'Disegno'),
      h('span', { class: 'nota' }, 'Clic su una linea, su un pallino numerato o su un rombo.'),
      h('span', { class: 'spazio' }),
      misura,
      bottone('−', () => { zoom = Math.max(0.5, zoom / 1.3); ridisegna(); }, 'piccolo', 'Più piccolo'),
      bottone('+', () => { zoom = Math.min(6, zoom * 1.3); ridisegna(); }, 'piccolo', 'Più grande'),
      bottone('tutto', () => { zoom = 1; ridisegna(); }, 'piccolo', 'Tutto il disegno nella finestra')),
    tela,
    problemi);

  function disegna(stato: Stato, ris: G.Risultato): void {
    ultimo = { stato, ris };
    const lib = stato.libreria;
    const sel = stato.selezione;
    const idDellaLinea = (nome: string): string | undefined => Object.keys(lib).find((k) => lib[k].tipo === 'linea' && lib[k].nome === nome);

    // Inquadratura: tutto il disegno più un margine, in millimetri (y in su).
    const tutti = ris.tratti.flatMap((t) => t.punti);
    const xs = tutti.length > 0 ? tutti.map((p) => p.x) : [0, 10];
    const ys = tutti.length > 0 ? tutti.map((p) => p.y) : [0, 10];
    const M = 8;
    const x0 = Math.min(...xs) - M;
    const x1 = Math.max(...xs) + M;
    const y0 = Math.min(...ys) - M;
    const y1 = Math.max(...ys) + M;
    const w = x1 - x0;
    const hh = y1 - y0;
    svg.setAttribute('viewBox', `${x0} ${-y1} ${w} ${hh}`);
    const spazio = tela.getBoundingClientRect();
    const scala = Math.min((spazio.width - 16 || 600) / w, (spazio.height - 16 || 500) / hh) * zoom;
    svg.setAttribute('width', String(Math.max(50, w * scala)));
    svg.setAttribute('height', String(Math.max(50, hh * scala)));
    misura.textContent = `${num(w - 2 * M, 0)} × ${num(hh - 2 * M, 0)} mm`;
    const px = 1 / Math.max(0.5, scala);

    // Che cosa è scelto: le copie della cosa, o quello che la regola ha attaccato.
    const copieScelte = new Set<string>();
    if (sel?.tipo === 'cosa' || sel?.tipo === 'gruppo') for (const c of ris.copie) if (c.id === sel.id) copieScelte.add(c.percorso);
    if (sel?.tipo === 'regola') for (const g of ris.giunti) if (g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome) copieScelte.add(g.percorso);
    const dentro = (percorso: string, insieme: Set<string>): boolean => {
      for (const c of insieme) if (percorso === c || percorso.startsWith(`${c}/`)) return true;
      return false;
    };
    const coloreScelta = sel ? coloreDi(sel.tipo === 'cosa' ? (lib[sel.id]?.tipo ?? 'linea') : sel.tipo) : '#888';

    const figli: SVGElement[] = [s('rect', { x: x0, y: -y1, width: w, height: hh, class: 'foglio' })];
    const aloni: SVGElement[] = [];
    const inchiostro: SVGElement[] = [];
    const prese: SVGElement[] = [];
    for (const t of ris.tratti) {
      const d = t.punti.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('');
      const toccata = stato.copia !== null && dentro(t.percorso, new Set([stato.copia]));
      if (toccata) aloni.push(s('path', { d, class: 'alone toccata', 'stroke-width': 9 * px }));
      else if (dentro(t.percorso, copieScelte)) aloni.push(s('path', { d, class: 'alone', stroke: coloreScelta, 'stroke-width': 7 * px }));
      if (t.costruzione) {
        if (stato.mostraCostruzione) inchiostro.push(s('path', { d, class: 'costruzione', 'stroke-width': 1.2 * px, 'stroke-dasharray': `${5 * px} ${4 * px}` }));
      } else if (t.stroke) {
        inchiostro.push(s('path', { d: simplePenPathD(t.stroke, stato.penna), fill: t.stroke.inkColor || '#111214' }));
      }
      if (t.costruzione && !stato.mostraCostruzione) continue;
      const copia = ris.copie.find((c) => c.percorso === t.percorso);
      if (!copia) continue;
      const presa = s('path', { d, class: 'presa', 'stroke-width': Math.max(2.5, 12 * px), tabindex: 0, role: 'button', 'aria-label': `Copia di ${lib[copia.id]?.nome ?? copia.id}` },
        s('title', {}, `Copia di «${lib[copia.id]?.nome ?? copia.id}». Clic per sceglierla.`));
      const scegli = () => store.set({ selezione: { tipo: 'cosa', id: copia.id }, copia: t.percorso });
      presa.addEventListener('click', scegli);
      presa.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Enter') scegli();
      });
      prese.push(presa);
    }
    figli.push(...aloni, ...inchiostro, ...prese);

    if (stato.mostraAperture) {
      // I giunti: un rombo dove comincia la cosa attaccata (con lo stacco, un po' più in là dell'apertura).
      for (const g of ris.giunti) {
        const r = 3.6 * px;
        const scelto = stato.copia === g.percorso;
        const oggetto = Object.keys(lib).find((k) => lib[k].tipo === 'oggetto' && lib[k].nome === g.oggetto);
        let pos = g.pos;
        const t = ris.tratti.find((x) => x.percorso === g.percorso);
        if (g.stacco && t && t.punti.length > 1) {
          const a = t.punti[0];
          const b = t.punti[t.punti.length - 1];
          pos = Math.hypot(a.x - g.pos.x, a.y - g.pos.y) <= Math.hypot(b.x - g.pos.x, b.y - g.pos.y) ? a : b;
        }
        const rombo = s('path', {
          d: `M${pos.x - r} ${-pos.y}L${pos.x} ${-pos.y - r}L${pos.x + r} ${-pos.y}L${pos.x} ${-pos.y + r}Z`,
          class: `giunto${g.stacco ? ' stacco' : ''}${scelto ? ' scelto' : ''}`,
          'stroke-width': 1.1 * px,
          tabindex: 0,
          role: 'button',
          'aria-label': `Giunto della regola ${g.regola}, apertura ${g.apertura}`,
        }, s('title', {}, `Giunto: la regola «${g.regola}» di ${g.oggetto} ha attaccato qui «${lib[g.cosa]?.nome ?? g.cosa}», all'apertura «${g.etichetta}» numero ${g.apertura}. ${g.stacco ? 'Con stacco di penna' : 'Senza staccare la penna'}, ${g.continuita}.`));
        if (oggetto) {
          const apri = () => store.set({ selezione: { tipo: 'regola', id: oggetto, nome: g.regola }, copia: g.percorso });
          rombo.addEventListener('click', apri);
          rombo.addEventListener('keydown', (ev) => {
            if ((ev as KeyboardEvent).key === 'Enter') apri();
          });
        }
        figli.push(rombo);
      }
      // Le aperture: un pallino col suo numero dentro l'etichetta.
      const etichettaScelta = sel?.tipo === 'gruppo' ? sel.etichetta : sel?.tipo === 'regola' ? (lib[sel.id]?.tipo === 'oggetto' ? (lib[sel.id] as G.Oggetto).regole.find((r) => r.nome === sel.nome)?.dove.etichetta : undefined) : undefined;
      const inVista = (a: G.AperturaPosata) => a.etichetta === etichettaScelta;
      const eCapo = (a: G.AperturaPosata) => a.etichetta === 'inizio' || a.etichetta === 'fine';
      const visibili = ris.aperture.filter((a) => !(eCapo(a) && !inVista(a) && a.usate > 0));
      // Quando tante aperture stanno nello stesso punto (una corona su un puntino) i pallini
      // si allargano ad anello, ognuno dalla parte dove guarda, con un filo fino al punto vero.
      const mucchi: Array<{ x: number; y: number; chi: G.AperturaPosata[] }> = [];
      for (const a of visibili) {
        if (eCapo(a) && !inVista(a)) continue;
        const m = mucchi.find((q) => Math.hypot(q.x - a.pos.x, q.y - a.pos.y) < 12 * px);
        if (m) m.chi.push(a);
        else mucchi.push({ x: a.pos.x, y: a.pos.y, chi: [a] });
      }
      const spostata = new Map<G.AperturaPosata, { x: number; y: number }>();
      for (const m of mucchi) {
        if (m.chi.length < 2) continue;
        const raggio = Math.max(14, (m.chi.length * 12.5) / (2 * Math.PI)) * px;
        for (const a of m.chi) spostata.set(a, { x: m.x + Math.cos(a.dir) * raggio, y: m.y + Math.sin(a.dir) * raggio });
      }
      for (const a of visibili) {
        const capo = eCapo(a);
        const vista = inVista(a);
        const linea = a.tratto ? idDellaLinea(a.tratto.linea) : undefined;
        const piccolo = capo && !vista;
        const dove = spostata.get(a) ?? a.pos;
        const r = (piccolo ? 3 : spostata.has(a) ? 5.6 : 6.5) * px;
        const g = s('g', { class: `apertura${a.usate >= a.capienza ? ' piena' : ''}${vista ? ' scelta' : ''}${capo ? ' capo' : ''}`, tabindex: linea ? 0 : undefined, role: linea ? 'button' : undefined },
          s('title', {}, `Apertura «${a.etichetta}» numero ${a.numero}${a.tratto ? ` di ${a.tratto.linea}` : ''}: ${a.usate >= a.capienza ? 'occupata' : 'libera'}. Clic per aprire il gruppo.`));
        if (spostata.has(a)) g.append(s('line', { x1: a.pos.x, y1: -a.pos.y, x2: dove.x, y2: -dove.y, class: 'apertura-filo', 'stroke-width': 0.7 * px }));
        g.append(s('circle', { cx: dove.x, cy: -dove.y, r, 'stroke-width': 1.1 * px }));
        if (!piccolo) g.append(s('text', { x: dove.x, y: -dove.y + 2.9 * px, 'font-size': (spostata.has(a) ? 7.6 : 8.5) * px, 'text-anchor': 'middle' }, String(a.numero)));
        if (linea) {
          const apri = () => store.set({ selezione: { tipo: 'gruppo', id: linea, etichetta: a.etichetta }, copia: null });
          g.addEventListener('click', apri);
          g.addEventListener('keydown', (ev) => {
            if ((ev as KeyboardEvent).key === 'Enter') apri();
          });
        }
        figli.push(g);
      }
    }
    svg.replaceChildren(...figli);

    problemi.replaceChildren(
      ...(ris.problemi.length === 0
        ? []
        : [h('strong', {}, ris.problemi.length === 1 ? 'Una cosa non si è potuta fare come scritto:' : `${ris.problemi.length} cose non si sono potute fare come scritto:`),
           h('ul', {}, ...ris.problemi.slice(0, 8).map((p) => h('li', {}, h('span', { class: 'problema-dove' }, p.dove), ` ${p.testo}`)))]),
    );
  }

  return { el, aggiorna: disegna };
}
