/**
 * Interfaccia di prova 2 · Blocchi.
 *
 * Ogni oggetto è un blocco che si legge come una frase, dall'alto in basso:
 * "Anemone parte da Puntino; a tutte le aperture corona attacca a caso
 * Viticcio, Viticcio con ricciolo o niente, con giunto liscio dopo uno stacco
 * di 2,5 mm". Le regole sono blocchi dentro il blocco. Tutto è visibile senza
 * cliccare il disegno.
 */

import type { ObjectLibrary } from '../core';
import {
  aggiungiRegola,
  attaccaASeStesso,
  cambiaBase,
  eliminaOggetto,
  nuovaLinea,
  nuovoComposto,
  ordineOggetti,
  togliRegola,
} from './azioni';
import {
  campiCorona,
  campiGiunto,
  campiLinea,
  campiRegolaDove,
  campoModoScelta,
  campoNome,
  etichetteCorona,
  opzioniEtichetta,
} from './campi';
import { bottone, controllo, h, marcaProv, Rinfresco } from './controlli';
import { formaLinea, graficoSpessore } from './grafici';
import type { Interfaccia } from './main';
import { chiaveStruttura, elencoCandidati, miniatura, tabellaVariazione } from './pezziUi';
import type { Stato } from './stato';

const t = (testo: string) => h('span', { class: 'parola' }, testo);

function rigaFrase(...figli: Array<Node | string>): HTMLElement {
  return h('div', { class: 'frase-riga' }, ...figli.map((f) => (typeof f === 'string' ? t(f) : f)));
}

export const interfacciaBlocchi: Interfaccia = (palco, store, disegno) => {
  const rin = new Rinfresco();
  const colonna = h('div', { class: 'colonna blocchi' });
  palco.append(colonna, disegno.el);
  let chiave = '';
  let idsPrima = new Set<string>();
  const aperti = new Map<string, boolean>();
  disegno.suColpo((c) => {
    if (c.tipo !== 'tratto') {
      store.set({ selezione: null });
      return;
    }
    store.set({ selezione: { tipo: 'oggetto', objectId: c.objectId } });
    const blocco = colonna.querySelector(`[data-blocco="${CSS.escape(c.objectId)}"]`);
    blocco?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  const piega = (id: string, titolo: string, corpo: HTMLElement, aperto = false): HTMLElement => {
    const d = h('details', { class: 'piega' }, h('summary', {}, titolo), corpo);
    d.open = aperti.get(id) ?? aperto;
    d.addEventListener('toggle', () => aperti.set(id, d.open));
    return d;
  };

  const ricostruisci = () => {
    chiave = '';
    aggiorna(store.get());
  };

  const bloccoRegola = (objectId: string, ruleId: string, etichetta: string): HTMLElement => {
    const [aperture, quali, verso] = campiRegolaDove(objectId, ruleId).map((c, i) =>
      controllo(c, store, { senzaEtichetta: true, ...(i === 0 ? { opzioni: (lib: ObjectLibrary) => opzioniEtichetta(lib, objectId, ruleId) } : {}) }),
    );
    const [giunto, stacco, distanza, angolo] = campiGiunto(objectId, ruleId).map((c, i) =>
      controllo(c, store, { senzaEtichetta: i !== 1, compatto: true }),
    );
    const modo = controllo(campoModoScelta(objectId, ruleId), store, { senzaEtichetta: true });
    [aperture, quali, verso, giunto, stacco, distanza, angolo, modo].forEach((c) => rin.aggiungi(c));
    const corpo = h('div', { class: 'blocco-corpo' },
      rigaFrase('tra le aperture', aperture.el, 'prende', quali.el),
      rigaFrase('attacca', modo.el, ':'),
      elencoCandidati(store, objectId, ruleId, rin, { dopo: ricostruisci }),
      rigaFrase('per', verso.el, ', con giunto', giunto.el),
      rigaFrase(stacco.el, 'spazio vuoto', distanza.el, 'angolo', angolo.el),
      piega(`${objectId}/${ruleId}/var`, 'e ogni copia attaccata cambia…',
        tabellaVariazione(store, { tipo: 'regola', objectId, ruleId }, rin, true)),
      rigaFrase(bottone('Togli la regola', () => {
        togliRegola(store, objectId, ruleId);
        ricostruisci();
      }, 'btn-mini')),
    );
    const el = h('div', { class: 'blocco blocco-regola' },
      h('div', { class: 'blocco-testa' }, h('span', { class: 'blocco-tipo' }, 'Regola'), h('span', { class: 'blocco-nome' }, etichetta)),
      corpo);
    el.addEventListener('focusin', () => store.set({ selezione: { tipo: 'regola', objectId, ruleId } }));
    return el;
  };

  const bloccoOggetto = (lib: ObjectLibrary, id: string): HTMLElement => {
    const def = lib[id];
    const nome = controllo(campoNome(id), store, { senzaEtichetta: true });
    rin.aggiungi(nome);
    const errore = h('div', { class: 'errore' });
    const mostra = bottone('Sul foglio', () => store.set({ radice: id }), 'btn-mini', 'Mostra questo oggetto sul foglio');
    rin.aggiungi(() => mostra.classList.toggle('acceso', store.get().radice === id));
    const mini = h('span', { class: 'blocco-mini' });
    rin.aggiungi((l) => mini.replaceChildren(miniatura(l, id, 30)));
    const attacca = bottone('⧉ Attacca a se stesso', () => {
      attaccaASeStesso(store, id);
      ricostruisci();
    }, 'btn-mini', 'Crea un oggetto nuovo: questo oggetto con altre copie di sé attaccate alle sue aperture, in scala 1:1');
    marcaProv(attacca, 'user-explicit', '#50: "an instance of A can be connected to another A and they can be called B".');
    const testa = h('div', { class: 'blocco-testa' },
      mini,
      h('span', { class: 'blocco-tipo' }, def.kind === 'primitive' ? 'Linea' : 'Oggetto'),
      nome.el,
      mostra,
      attacca,
      bottone('Elimina', () => {
        const motivo = eliminaOggetto(store, id);
        if (motivo) errore.textContent = motivo;
        else ricostruisci();
      }, 'btn-mini'));
    const corpo = h('div', { class: 'blocco-corpo' }, errore);

    if (def.kind === 'primitive') {
      const corone = etichetteCorona(lib, id);
      const forma = formaLinea(store, id, 120);
      rin.aggiungi(forma);
      if (corone.length > 0) {
        for (const tag of corone) {
          const [quante, ventaglio, inizio, raggio] = campiCorona(id, tag).map((c) =>
            controllo(c, store, { senzaEtichetta: true, compatto: true }),
          );
          [quante, ventaglio, inizio, raggio].forEach((c) => rin.aggiungi(c));
          corpo.append(
            rigaFrase('ha', quante.el, `aperture «${tag}» attorno, su un ventaglio di`, ventaglio.el),
            rigaFrase('la prima guarda a', inizio.el, ', a', raggio.el, 'dal centro'),
          );
        }
        corpo.append(piega(`${id}/forma`, 'guarda le aperture numerate', forma.el, true));
      } else {
        const [punti] = campiLinea(id).map((c) => controllo(c, store, { senzaEtichetta: true, compatto: true }));
        const spessore = graficoSpessore(store, id);
        rin.aggiungi(punti);
        rin.aggiungi(spessore);
        corpo.append(
          rigaFrase('ha', punti.el, 'punti lungo la linea'),
          piega(`${id}/forma`, 'la sua forma', forma.el, true),
          piega(`${id}/spessore`, 'il suo spessore lungo la linea', spessore.el, false),
        );
      }
      corpo.append(piega(`${id}/var`, 'e ogni copia cambia…', tabellaVariazione(store, { tipo: 'oggetto', objectId: id }, rin, true), false));
    } else {
      const base = h('select', { class: 'campo-sel', 'aria-label': 'Oggetto di partenza' },
        ...ordineOggetti(lib).filter((x) => x !== id).map((x) => h('option', { value: x }, lib[x].name)));
      base.value = def.nodes[0]?.objectId ?? '';
      base.addEventListener('change', () => {
        cambiaBase(store, id, base.value);
        ricostruisci();
      });
      const parte = h('label', { class: 'campo', title: 'L’oggetto da cui si comincia: le regole attaccano altro alle sue aperture.' }, base);
      marcaProv(parte, 'user-explicit', '#50: gli oggetti si costruiscono con altri oggetti, annidati quanto si vuole.');
      corpo.append(rigaFrase('parte da', parte));
      for (const regola of def.rules) corpo.append(bloccoRegola(id, regola.id, regola.label ?? regola.id));
      corpo.append(rigaFrase(bottone('＋ Regola', () => {
        const figlio = ordineOggetti(lib).find((x) => lib[x].kind === 'primitive' && x !== def.nodes[0]?.objectId)
          ?? ordineOggetti(lib).find((x) => lib[x].kind === 'primitive');
        if (figlio) aggiungiRegola(store, id, figlio);
        ricostruisci();
      }, 'btn-mini', 'Aggiunge una regola: a quali aperture attaccare e cosa')));
    }

    const el = h('section', { class: `blocco blocco-${def.kind === 'primitive' ? 'linea' : 'oggetto'}`, 'data-blocco': id }, testa, corpo);
    el.addEventListener('focusin', (ev) => {
      if ((ev.target as Element).closest('.blocco-regola')) return;
      const s0 = store.get().selezione;
      if (s0?.tipo === 'oggetto' && s0.objectId === id) return;
      store.set({ selezione: { tipo: 'oggetto', objectId: id } });
    });
    rin.aggiungi(() => {
      const s0 = store.get().selezione;
      el.classList.toggle('scelto', !!s0 && s0.objectId === id);
    });
    return el;
  };

  const costruisci = (stato: Stato) => {
    rin.svuota();
    const lib = stato.libreria;
    const nuova = bottone('＋ Linea', () => {
      nuovaLinea(store);
      ricostruisci();
    }, 'btn-forte', 'Una linea nuova, da modellare trascinando i suoi punti');
    marcaProv(nuova, 'user-explicit', '#1, #2: un disegno è fatto di linee e giunti; si parte da una linea.');
    const nuovoOgg = bottone('＋ Oggetto', () => {
      nuovoComposto(store, store.get().radice);
      ricostruisci();
    }, '', 'Un oggetto nuovo che parte da quello sul foglio; poi gli aggiungi le regole');
    marcaProv(nuovoOgg, 'user-explicit', '#50: oggetti con un nome, fatti di altri oggetti.');
    colonna.replaceChildren(
      h('div', { class: 'tavolozza' }, nuova, nuovoOgg,
        h('span', { class: 'nota' }, 'I blocchi si leggono dall’alto: prima gli oggetti, poi le linee di cui sono fatti.')),
      ...ordineOggetti(lib).map((id) => bloccoOggetto(lib, id)),
    );
    rin.esegui(lib);
  };

  function aggiorna(stato: Stato): void {
    const k = chiaveStruttura(stato.libreria);
    if (k !== chiave) {
      chiave = k;
      const y = colonna.scrollTop;
      costruisci(stato);
      colonna.scrollTop = y;
      // Un oggetto appena creato deve comparire in vista, non in fondo alla colonna.
      const nati = Object.keys(stato.libreria).filter((id) => !idsPrima.has(id));
      if (idsPrima.size > 0 && nati.length > 0) {
        const el = colonna.querySelector<HTMLElement>(`[data-blocco="${CSS.escape(nati[nati.length - 1])}"]`);
        el?.scrollIntoView({ block: 'nearest' });
        el?.classList.add('appena-nato');
        el?.querySelector<HTMLInputElement>('.campo-testo')?.focus({ preventScroll: true });
      }
      idsPrima = new Set(Object.keys(stato.libreria));
    } else {
      rin.esegui(stato.libreria);
    }
  }

  return {
    aggiorna,
    smonta() {
      store.set({ selezione: null });
    },
  };
};
