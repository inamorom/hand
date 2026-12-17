/**
 * Una riga di comando sul banco: il nome, il controllo di sempre (il Valore
 * di `src/prove/valoreUi.ts`, il grafico di `graficoUi.ts`) e un segnetto
 * muto con quattro stati: partenza · scritto qui · guidato (cambia da copia a
 * copia) · ritoccato da fuori. Clic destro sul segnetto: torna alla partenza.
 *
 * Se nel disegno quel valore è sovrascritto da un ritocco più in alto, la riga
 * lo dice ("nel disegno vale 25, lo decide …") e porta lì con un clic.
 *
 * Le righe vengono da `src/prove/modello.ts`: qui cambia solo dove stanno.
 */

import { grammatica as G } from '../../core';
import { bottone, h, num } from '../../prove/kit';
import { selezioneDa, type Riga, type Selezione } from '../../prove/modello';
import { controllo, type Editor } from '../../prove/valoreUi';
import { punta, type Bersaglio } from './comune';
import type { Stato, Store } from './stato';

/** Chi ha voluto questa variabile: si vede solo con «chi l'ha voluto» acceso (CLAUDE.md regola 4). */
function chiDi(r: Riga): HTMLElement | null {
  const chi = r.chi;
  if (!chi) return null;
  const sigla = chi.da === 'gio' ? `Gio ${chi.messaggi.map((n) => `#${n}`).join(' ')}` : chi.da === 'foto' ? 'dalle foto' : 'proposta dall\'agente';
  return h('div', { class: `banco-chi chi-${chi.da}`, title: G.chiInParole(chi) }, sigla, h('span', { class: 'banco-chi-frase' }, ` · ${G.chiInParole(chi)}`));
}

export interface RigaViva {
  el: HTMLElement;
  aggiorna(st: Stato): void;
}

function statoDi(r: Riga, v: unknown): { classe: string; titolo: string } {
  if (v === undefined) return { classe: 'partenza', titolo: 'Partenza: nessuno l\'ha scritto' };
  if (r.ritocco) return { classe: 'ereditato', titolo: 'Ritoccato da fuori, solo per questo uso. Clic destro: torna al valore di sotto' };
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if ('caso' in o || 'turno' in o || 'ordine' in o || 'passi' in o) return { classe: 'guidato', titolo: 'Cambia da una copia all\'altra. Clic destro: torna alla partenza' };
  }
  return { classe: 'scritto', titolo: 'Scritto qui. Clic destro: torna alla partenza' };
}

export interface OpzioniRiga {
  /** Che cosa si accende sul disegno passando sopra. */
  bersaglio?: Bersaglio | (() => Bersaglio | null);
  /** Nome mostrato al posto di quello del modello. */
  nome?: string;
  /** Icona davanti al nome. */
  icona?: string;
  /** Dove guardare se nel disegno questo valore è sovrascritto da un ritocco più in alto. */
  sulDisegno?: (st: Stato) => G.ValoreSpiegato | undefined;
  /** Dove portare la scelta quando si segue il "lo decide …". */
  apri?: (sel: Selezione) => void;
}

export function rigaUi(store: Store, riga: Riga, o: OpzioniRiga = {}): RigaViva {
  const r = riga;
  const scrivi = (v: unknown) => store.modifica((l) => r.scrivi(l, v), r.chiave);
  const editor: Editor<unknown> = controllo(r, scrivi, {
    pennaMm: () => store.get().penna.widthMm,
    curva: (punti) => {
      if (punti.length < 2) return punti;
      const nuda: G.Linea = { tipo: 'linea', nome: 'forma', forma: { punti }, inizio: false, fine: false };
      return G.valuta({ forma: nuda }, 'forma', 'forma').tratti[0]?.punti ?? punti;
    },
  });
  const torna = () => {
    if (!r.obbligata) store.modifica((l) => r.scrivi(l, undefined));
  };
  const segno = h('span', { class: 'banco-segno', role: 'button', tabindex: 0 });
  segno.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    torna();
  });
  segno.addEventListener('dblclick', torna);
  const sopra = h('div', { class: 'banco-sopra' });
  const nome = h('span', { class: 'banco-riga-nome', title: r.nota ?? '' }, o.icona ? h('span', { class: 'banco-icona' }, o.icona) : null, o.nome ?? r.nome,
    r.unita && r.unita.length <= 3 && r.controllo.t !== 'valore' && r.controllo.t !== 'grafico' ? h('span', { class: 'unita' }, ` ${r.unita}`) : null);
  const el = h('div', { class: `banco-riga${r.ferma ? ' ferma' : ''}${r.controllo.t === 'grafico' || r.controllo.t === 'punti' ? ' larga' : ''}`, 'data-indirizzo': r.indirizzo },
    segno, nome, h('div', { class: 'banco-riga-ctrl' }, editor.el), sopra, chiDi(r));
  if (r.ferma) el.title = r.ferma;
  if (o.bersaglio) {
    punta(el, o.bersaglio);
    if (typeof o.bersaglio === 'object' && o.bersaglio.t === 'maniglia') el.dataset.maniglia = o.bersaglio.chiave;
  }
  return {
    el,
    aggiorna(st) {
      const v = r.leggi(st.libreria);
      editor.aggiorna(v);
      const x = statoDi(r, v);
      segno.className = `banco-segno ${x.classe}`;
      segno.title = x.titolo;
      el.classList.toggle('scritta', v !== undefined);
      // Sovrascritto più in alto: il disegno non usa il valore di questa riga.
      const sp = o.sulDisegno?.(st);
      if (sp && sp.da.includes('→')) {
        const quanto = typeof sp.valore === 'number' ? `${num(sp.valore)}${r.unita && r.unita.length <= 3 ? ` ${r.unita}` : ''}` : String(sp.valore);
        const dove = selezioneDa(st.libreria, sp.da);
        sopra.replaceChildren(
          h('span', {}, `nel disegno vale ${quanto}: lo decide `),
          dove && o.apri ? bottone(sp.da.split(' → ')[0], () => o.apri?.(dove), 'link', 'Porta dove è scritto') : h('span', {}, sp.da.split(' → ')[0]),
        );
        sopra.hidden = false;
      } else sopra.hidden = true;
    },
  };
}

/** Un gruppo di righe con un titolo: la sezione di un banco. */
export function sezione(titolo: string, colore: string, ...figli: Array<Node | null | false | undefined>): HTMLElement {
  return h('section', { class: 'banco-sez', style: `--cosa:${colore}` }, h('h3', {}, titolo), ...figli.filter((x): x is Node => !!x));
}

/** Un interruttore con icona, acceso o spento. */
export function interruttore(testo: string, acceso: boolean, quando: () => void, titolo = ''): HTMLButtonElement {
  const b = bottone(testo, quando, `banco-tasto${acceso ? ' acceso' : ''}`, titolo);
  b.setAttribute('aria-pressed', String(acceso));
  return b;
}
