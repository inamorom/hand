/**
 * I pannelli che si aprono sopra il foglio: la penna e la carta (Tratto),
 * le forme di una linea, che cosa attaccare a un'apertura, la scheda della scena.
 * Tutti fatti di miniature vive: si sceglie guardando.
 */

import type { PaperKind, PaperSheetTone, PenStrategyId } from '../../core';
import { grammatica as G } from '../../core';
import { PEN_PRESETS, PEN_STRATEGY_ORDER } from '../../pen';
import { nomeCosa, nomeLibero } from '../../prove/modello';
import { provino, type Carta } from './inchiostro';
import { bottone, h } from './kit';
import { elencoFamiglie, lineeDi, svgDi } from './miniature';

export const CARTE: Array<{ v: PaperKind; t: string }> = [
  { v: 'smooth', t: 'liscia' },
  { v: 'cold-press', t: 'grana fine' },
  { v: 'laid', t: 'vergata' },
  { v: 'sketch', t: 'da schizzi' },
  { v: 'raw-rice', t: 'di riso' },
];
export const TONI: Array<{ v: PaperSheetTone; t: string; c: string }> = [
  { v: 'white', t: 'bianco', c: '#ffffff' },
  { v: 'cotton', t: 'cotone', c: '#f6f1e6' },
  { v: 'bristol', t: 'bristol', c: '#fbfaf6' },
  { v: 'kraft', t: 'kraft', c: '#c9a878' },
  { v: 'slate', t: 'lavagna', c: '#1f242e' },
];

export const nomePenna = (p: PenStrategyId): string => PEN_PRESETS[p]?.shortLabel ?? PEN_PRESETS[p]?.label ?? p;

/** Il pannello della penna e della carta. */
export function pannelloTratto(o: {
  penna: PenStrategyId;
  carta: Carta;
  ovunque: boolean;
  scegliPenna: (p: PenStrategyId) => void;
  scegliCarta: (c: Partial<Carta>) => void;
  ovunqueCambia: (v: boolean) => void;
}): HTMLElement {
  const griglia = h('div', { class: 'lente-penne' });
  const coda: Array<() => void> = [];
  for (const p of PEN_STRATEGY_ORDER) {
    const tela = h('canvas', { class: 'lente-provino', width: 92, height: 40 });
    const b = h('button', { type: 'button', class: `lente-penna${p === o.penna ? ' scelta' : ''}`, title: PEN_PRESETS[p]?.label ?? p, 'data-penna': p }, tela, h('span', {}, nomePenna(p)));
    b.addEventListener('click', () => o.scegliPenna(p));
    griglia.append(b);
    coda.push(() => {
      try {
        provino(tela, p, o.carta);
      } catch {
        /* una penna che non disegna resta vuota */
      }
    });
  }
  // I provini si disegnano uno per volta, per non fermare la pagina.
  const giro = () => {
    const f = coda.shift();
    if (!f) return;
    f();
    requestAnimationFrame(giro);
  };
  requestAnimationFrame(giro);
  const carte = h('div', { class: 'lente-carte' }, ...CARTE.map((c) => {
    const b = bottone(c.t, () => o.scegliCarta({ kind: c.v }), `lente-chip${c.v === o.carta.kind ? ' scelta' : ''}`, `carta: ${c.t}`);
    b.dataset.carta = c.v;
    return b;
  }));
  const toni = h('div', { class: 'lente-carte' }, ...TONI.map((t) => {
    const b = h('button', { type: 'button', class: `lente-tono${t.v === o.carta.tono ? ' scelta' : ''}`, title: t.t, style: `--t:${t.c}`, 'data-tono': t.v });
    b.addEventListener('click', () => o.scegliCarta({ tono: t.v }));
    return b;
  }));
  const ovunque = h('input', { type: 'checkbox' });
  ovunque.checked = o.ovunque;
  ovunque.addEventListener('change', () => o.ovunqueCambia(ovunque.checked));
  return h('div', { class: 'lente-pannello lente-pannello-tratto' },
    h('div', { class: 'lente-pannello-titolo' }, 'Penna'),
    griglia,
    h('div', { class: 'lente-pannello-titolo' }, 'Carta'),
    carte,
    toni,
    h('label', { class: 'lente-spunta', title: 'Di solito l\'inchiostro vero compare solo da vicino' }, ovunque, ' inchiostro vero anche da lontano'));
}

/** La fila delle forme di una linea: a punti o da una regola dal punto di partenza. */
export function filaForme(o: { ora: string; prova: (id: string | null) => void; scegli: (id: string) => void }): HTMLElement {
  const fila = h('div', { class: 'lente-forme', role: 'toolbar', 'aria-label': 'Forma della linea' });
  let gruppo = '';
  for (const f of elencoFamiglie()) {
    if (f.gruppo !== gruppo) {
      gruppo = f.gruppo;
      fila.append(h('span', { class: 'lente-forme-gruppo' }, gruppo));
    }
    const b = h('button', { type: 'button', class: `lente-forma${f.id === o.ora ? ' scelta' : ''}`, title: f.nome, 'data-famiglia': f.id }, svgDi(f.linee, 40, 24), h('span', {}, f.nome));
    b.addEventListener('pointerenter', () => o.prova(f.id));
    b.addEventListener('pointerleave', () => o.prova(null));
    b.addEventListener('click', () => o.scegli(f.id));
    fila.append(b);
  }
  return fila;
}

/** Che cosa attaccare a un'apertura: le cose della libreria, viste. */
export function pannelloAttacca(o: {
  lib: G.Libreria;
  radiceDelDisegno: string;
  prova: (id: string | null) => void;
  scegli: (id: string) => void;
  nuovaLinea: () => void;
  stessa: () => void;
  chiudi: () => void;
}): HTMLElement {
  const lista = h('div', { class: 'lente-cose' });
  const ids = Object.keys(o.lib).sort((a, b) => (o.lib[a].tipo === o.lib[b].tipo ? nomeCosa(o.lib, a).localeCompare(nomeCosa(o.lib, b)) : o.lib[a].tipo === 'linea' ? -1 : 1));
  for (const id of ids) {
    const def = o.lib[id];
    if (def.tipo === 'linea' && def.penna?.penna === 'nessuna') continue;
    const b = h('button', { type: 'button', class: `lente-cosa ${def.tipo}`, title: nomeCosa(o.lib, id), 'data-cosa': id }, svgDi(lineeDi(o.lib, id), 64, 44), h('span', {}, nomeCosa(o.lib, id)));
    b.addEventListener('pointerenter', () => o.prova(id));
    b.addEventListener('pointerleave', () => o.prova(null));
    b.addEventListener('click', () => o.scegli(id));
    lista.append(b);
  }
  const nome = nomeCosa(o.lib, o.radiceDelDisegno);
  return h('div', { class: 'lente-pannello lente-pannello-attacca' },
    h('div', { class: 'lente-pannello-titolo' }, 'Attacca qui', h('span', { class: 'spazio' }), bottone('×', o.chiudi, 'lente-x', 'chiudi')),
    h('div', { class: 'lente-attacca-azioni' },
      bottone('+ linea nuova', o.nuovaLinea, 'lente-chip', 'Una linea dritta nuova, da piegare'),
      bottone(`«${nome}» attaccato a se stesso, 1:1`, o.stessa, 'lente-chip', `Una cosa nuova: «${nome}» con un altro «${nome}» alle aperture di questo tipo, grande uguale`)),
    lista);
}

/** Un oggetto nuovo che è A con A attaccato alle sue aperture di un'etichetta (#50: A + A = B). */
export function stessaCosa(lib: G.Libreria, a: string, etichetta: string): { lib: G.Libreria; id: string } {
  const id = nomeLibero(lib, `${lib[a]?.nome ?? a} su ${lib[a]?.nome ?? a}`);
  const b: G.Oggetto = {
    tipo: 'oggetto',
    nome: id,
    parti: [{ id: 'primo', oggetto: a }],
    regole: [{ nome: 'secondo', dove: { parte: 'primo', etichetta }, cosa: a }],
  };
  return { lib: { ...lib, [id]: b }, id };
}
