/**
 * Interfaccia di prova 3 · Nodi.
 *
 * Ogni oggetto è una scatola; i fili dicono cosa si attacca a cosa. Un filo
 * verso "parte da" sceglie l'oggetto di partenza, un filo verso una regola
 * aggiunge una scelta, un filo verso "Foglio" decide cosa si vede. I parametri
 * stanno dentro le scatole.
 */

import { attachmentProblem, type ObjectLibrary } from '../core';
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
  aggiungiCandidato,
  campiCorona,
  campiGiunto,
  campiLinea,
  campiRegolaDove,
  campoModoScelta,
  campoNome,
  etichetteCorona,
  leggiScelta,
  opzioniEtichetta,
} from './campi';
import { bottone, controllo, h, marcaProv, Rinfresco, s } from './controlli';
import { formaLinea, graficoSpessore } from './grafici';
import type { Interfaccia } from './main';
import { chiaveStruttura, elencoCandidati, miniatura, tabellaVariazione } from './pezziUi';
import type { Stato } from './stato';

const FOGLIO = '__foglio__';
/** Le posizioni scelte da chi usa la pagina restano anche cambiando interfaccia. */
const posizioni = new Map<string, { x: number; y: number }>();

function profondita(lib: ObjectLibrary, id: string, visti = new Set<string>()): number {
  const def = lib[id];
  if (!def || def.kind === 'primitive' || visti.has(id)) return 0;
  visti.add(id);
  let max = 0;
  const figli = [
    ...def.nodes.map((n) => n.objectId),
    ...def.rules.flatMap((r) => [r.childObjectId, ...(r.choice?.candidates.map((c) => c.objectId) ?? [])]),
  ];
  for (const f of figli) if (f && f !== id) max = Math.max(max, profondita(lib, f, new Set(visti)) + 1);
  return Math.max(1, max);
}

export const interfacciaNodi: Interfaccia = (palco, store, disegno) => {
  const rin = new Rinfresco();
  const fili = s('svg', { class: 'fili' });
  const tela = h('div', { class: 'tela' });
  tela.append(fili);
  const barra = h('div', { class: 'tavolozza nodi-barra' });
  const colonna = h('div', { class: 'colonna nodi' }, barra, tela);
  palco.append(colonna, disegno.el);
  let chiave = '';
  let osserva: ResizeObserver | null = null;
  let filoInCorso: { da: string; x: number; y: number } | null = null;
  const aperti = new Map<string, boolean>();
  const avviso = h('div', { class: 'errore nodi-avviso' });
  let idsPrima = new Set<string>();

  disegno.suColpo((c) => {
    if (c.tipo !== 'tratto') {
      store.set({ selezione: null });
      return;
    }
    store.set({ selezione: { tipo: 'oggetto', objectId: c.objectId } });
    tela.querySelector(`[data-nodo="${CSS.escape(c.objectId)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  });

  const ricostruisci = () => {
    chiave = '';
    aggiorna(store.get());
  };
  const piega = (id: string, titolo: string, corpo: HTMLElement, aperto = false): HTMLElement => {
    const d = h('details', { class: 'piega' }, h('summary', {}, titolo), corpo);
    d.open = aperti.get(id) ?? aperto;
    d.addEventListener('toggle', () => {
      aperti.set(id, d.open);
      disegnaFili();
    });
    return d;
  };
  const porta = (tipo: 'uscita' | 'entrata', dati: Record<string, string>, titolo: string): HTMLElement => {
    const el = h('span', { class: `porta porta-${tipo}`, title: titolo, ...Object.fromEntries(Object.entries(dati).map(([k, v]) => [`data-${k}`, v])) });
    return el;
  };

  // ---- Fili -----------------------------------------------------------------------
  const centro = (el: Element) => {
    const r = el.getBoundingClientRect();
    const t0 = tela.getBoundingClientRect();
    return { x: r.left + r.width / 2 - t0.left, y: r.top + r.height / 2 - t0.top };
  };
  const curva = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5);
    return `M${a.x} ${a.y}C${a.x + dx} ${a.y} ${b.x - dx} ${b.y} ${b.x} ${b.y}`;
  };
  function disegnaFili(): void {
    const stato = store.get();
    const lib = stato.libreria;
    const out: SVGElement[] = [];
    const uscita = (id: string) => tela.querySelector(`.porta-uscita[data-da="${CSS.escape(id)}"]`);
    const filo = (da: string | null | undefined, a: Element | null, classe = '') => {
      if (!da || !a) return;
      const u = uscita(da);
      if (!u) return;
      out.push(s('path', { d: curva(centro(u), centro(a)), class: `filo ${classe}`.trim() }));
    };
    for (const def of Object.values(lib)) {
      if (def.kind !== 'composite') continue;
      filo(def.nodes[0]?.objectId, tela.querySelector(`.porta-entrata[data-base="${CSS.escape(def.id)}"]`), 'filo-base');
      for (const r of def.rules) {
        leggiScelta(lib, def.id, r.id).candidates.forEach((c, i) => {
          const a = tela.querySelector(`.porta-entrata[data-cand="${CSS.escape(`${def.id}/${r.id}/${i}`)}"]`)
            ?? tela.querySelector(`.porta-entrata[data-regola="${CSS.escape(`${def.id}/${r.id}`)}"]`);
          filo(c.objectId, a, attachmentProblem(lib, def.id, c.objectId) ? 'filo-rosso' : '');
        });
      }
    }
    filo(stato.radice, tela.querySelector(`.porta-entrata[data-foglio]`), 'filo-foglio');
    if (filoInCorso) {
      const u = uscita(filoInCorso.da);
      if (u) out.push(s('path', { d: curva(centro(u), filoInCorso), class: 'filo filo-in-corso' }));
    }
    fili.replaceChildren(...out);
    const w = Math.max(tela.scrollWidth, tela.clientWidth);
    const hh = Math.max(tela.scrollHeight, tela.clientHeight);
    fili.setAttribute('width', String(w));
    fili.setAttribute('height', String(hh));
  }

  // Tirare un filo: da un'uscita a un'entrata.
  tela.addEventListener('pointerdown', (ev) => {
    const u = (ev.target as Element).closest?.('.porta-uscita');
    if (!u) return;
    ev.preventDefault();
    const da = u.getAttribute('data-da') ?? '';
    const t0 = () => tela.getBoundingClientRect();
    filoInCorso = { da, x: ev.clientX - t0().left, y: ev.clientY - t0().top };
    tela.classList.add('tira-filo');
    const muovi = (e: PointerEvent) => {
      if (!filoInCorso) return;
      filoInCorso = { da, x: e.clientX - t0().left, y: e.clientY - t0().top };
      disegnaFili();
    };
    const su = (e: PointerEvent) => {
      document.removeEventListener('pointermove', muovi);
      document.removeEventListener('pointerup', su);
      tela.classList.remove('tira-filo');
      filoInCorso = null;
      const sotto = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-accetta]');
      avviso.textContent = '';
      if (sotto) {
        const tipo = sotto.getAttribute('data-accetta');
        const lib = store.get().libreria;
        if (tipo === 'foglio') {
          store.set({ radice: da });
        } else if (tipo === 'base') {
          const comp = sotto.getAttribute('data-oggetto') ?? '';
          const problema = da === comp ? `"${lib[da]?.name}" non può partire da se stesso.` : attachmentProblem(lib, comp, da);
          if (problema) avviso.textContent = problema;
          else cambiaBase(store, comp, da);
        } else if (tipo === 'regola') {
          const comp = sotto.getAttribute('data-oggetto') ?? '';
          const ruleId = sotto.getAttribute('data-regola-id') ?? '';
          store.modifica((l) => aggiungiCandidato(l, comp, ruleId, { objectId: da, weight: 1 }));
        }
      }
      ricostruisci();
    };
    document.addEventListener('pointermove', muovi);
    document.addEventListener('pointerup', su);
  });

  // ---- Scatole ------------------------------------------------------------------------
  const rendiSpostabile = (nodo: HTMLElement, testa: HTMLElement, id: string) => {
    testa.addEventListener('pointerdown', (ev) => {
      if ((ev.target as Element).closest('input, select, button, .porta')) return;
      const x0 = ev.clientX - nodo.offsetLeft;
      const y0 = ev.clientY - nodo.offsetTop;
      testa.setPointerCapture(ev.pointerId);
      const muovi = (e: PointerEvent) => {
        const p = { x: Math.max(0, e.clientX - x0), y: Math.max(0, e.clientY - y0) };
        posizioni.set(id, p);
        nodo.style.left = `${p.x}px`;
        nodo.style.top = `${p.y}px`;
        disegnaFili();
      };
      const su = () => {
        testa.removeEventListener('pointermove', muovi);
        testa.removeEventListener('pointerup', su);
      };
      testa.addEventListener('pointermove', muovi);
      testa.addEventListener('pointerup', su);
    });
  };

  const scatolaOggetto = (lib: ObjectLibrary, id: string): HTMLElement => {
    const def = lib[id];
    const nome = controllo(campoNome(id), store, { senzaEtichetta: true });
    rin.aggiungi(nome);
    const mini = h('span', { class: 'blocco-mini' });
    rin.aggiungi((l) => mini.replaceChildren(miniatura(l, id, 28)));
    const errore = h('div', { class: 'errore' });
    const testa = h('div', { class: 'nodo-testa' },
      mini,
      h('span', { class: 'blocco-tipo' }, def.kind === 'primitive' ? 'Linea' : 'Oggetto'),
      nome.el,
      porta('uscita', { da: id }, 'Trascina da qui un filo verso un’entrata: "parte da", una regola, oppure il Foglio'));
    const corpo = h('div', { class: 'nodo-corpo' }, errore);

    if (def.kind === 'primitive') {
      const corone = etichetteCorona(lib, id);
      const forma = formaLinea(store, id, 96);
      rin.aggiungi(forma);
      if (corone.length > 0) {
        for (const tag of corone) {
          const campi = campiCorona(id, tag).map((c) => controllo(c, store, { compatto: true }));
          campi.forEach((c) => rin.aggiungi(c));
          corpo.append(h('div', { class: 'gruppo' }, ...campi.map((c) => c.el)));
        }
        corpo.append(piega(`${id}/forma`, 'aperture numerate', forma.el, false));
      } else {
        const punti = campiLinea(id).map((c) => controllo(c, store, { compatto: true }));
        const spessore = graficoSpessore(store, id);
        punti.forEach((c) => rin.aggiungi(c));
        rin.aggiungi(spessore);
        corpo.append(
          h('div', { class: 'gruppo' }, ...punti.map((c) => c.el)),
          piega(`${id}/forma`, 'forma e comportamenti', forma.el, false),
          piega(`${id}/spessore`, 'spessore lungo la linea', spessore.el, false),
        );
      }
      corpo.append(piega(`${id}/var`, 'ogni copia cambia', tabellaVariazione(store, { tipo: 'oggetto', objectId: id }, rin, true), false));
    } else {
      const rigaBase = h('div', { class: 'nodo-porta-riga', 'data-accetta': 'base', 'data-oggetto': id },
        porta('entrata', { base: id }, 'Porta qui il filo dell’oggetto di partenza'),
        h('span', { class: 'parola' }, 'parte da'),
        h('b', {}, lib[def.nodes[0]?.objectId ?? '']?.name ?? '—'));
      marcaProv(rigaBase, 'user-explicit', '#50: gli oggetti si costruiscono con altri oggetti, annidati quanto si vuole.');
      corpo.append(rigaBase);
      for (const regola of def.rules) {
        const dove = campiRegolaDove(id, regola.id).map((c, i) =>
          controllo(c, store, { compatto: true, ...(i === 0 ? { opzioni: (l: ObjectLibrary) => opzioniEtichetta(l, id, regola.id) } : {}) }),
        );
        const giunto = campiGiunto(id, regola.id).map((c) => controllo(c, store, { compatto: true }));
        const modo = controllo(campoModoScelta(id, regola.id), store, { compatto: true });
        [...dove, ...giunto, modo].forEach((c) => rin.aggiungi(c));
        const candidati = elencoCandidati(store, id, regola.id, rin, { dopo: ricostruisci });
        // Ogni voce dell'elenco ha la sua porta d'entrata, così il filo arriva alla riga giusta.
        candidati.querySelectorAll('.candidato').forEach((riga, i) => {
          riga.prepend(porta('entrata', { cand: `${id}/${regola.id}/${i}` }, 'Filo di questa scelta'));
        });
        const el = h('div', { class: 'nodo-regola', 'data-accetta': 'regola', 'data-oggetto': id, 'data-regola-id': regola.id },
          h('div', { class: 'nodo-porta-riga' },
            porta('entrata', { regola: `${id}/${regola.id}` }, 'Porta qui il filo di un oggetto per aggiungerlo alle scelte di questa regola'),
            h('span', { class: 'blocco-tipo' }, 'Regola'),
            h('b', {}, regola.label ?? regola.id),
            bottone('✕', () => {
              togliRegola(store, id, regola.id);
              ricostruisci();
            }, 'btn-mini', 'Togli la regola')),
          h('div', { class: 'gruppo' }, modo.el),
          candidati,
          piega(`${id}/${regola.id}/dove`, 'a quali aperture', h('div', { class: 'gruppo' }, ...dove.map((c) => c.el)), true),
          piega(`${id}/${regola.id}/giunto`, 'giunto', h('div', { class: 'gruppo' }, ...giunto.map((c) => c.el)), true),
          piega(`${id}/${regola.id}/var`, 'ogni copia attaccata cambia', tabellaVariazione(store, { tipo: 'regola', objectId: id, ruleId: regola.id }, rin, true), false),
        );
        el.addEventListener('focusin', () => store.set({ selezione: { tipo: 'regola', objectId: id, ruleId: regola.id } }));
        corpo.append(el);
      }
      corpo.append(bottone('＋ Regola', () => {
        const figlio = ordineOggetti(lib).find((x) => lib[x].kind === 'primitive' && x !== def.nodes[0]?.objectId)
          ?? ordineOggetti(lib).find((x) => lib[x].kind === 'primitive');
        if (figlio) aggiungiRegola(store, id, figlio);
        ricostruisci();
      }, 'btn-mini', 'Aggiunge una regola vuota: poi porta un filo sulla sua entrata'));
    }
    const attacca = bottone('⧉ Attacca a se stesso', () => {
      attaccaASeStesso(store, id);
      ricostruisci();
    }, 'btn-mini', 'Crea una scatola nuova: questo oggetto con altre copie di sé attaccate alle sue aperture, in scala 1:1');
    marcaProv(attacca, 'user-explicit', '#50: "an instance of A can be connected to another A and they can be called B".');
    corpo.append(h('div', { class: 'nodo-piede' },
      attacca,
      bottone('Elimina', () => {
        const motivo = eliminaOggetto(store, id);
        if (motivo) errore.textContent = motivo;
        else ricostruisci();
      }, 'btn-mini')));

    const nodo = h('section', { class: `nodo nodo-${def.kind === 'primitive' ? 'linea' : 'oggetto'}`, 'data-nodo': id }, testa, corpo);
    nodo.addEventListener('focusin', (ev) => {
      if ((ev.target as Element).closest('.nodo-regola')) return;
      const s0 = store.get().selezione;
      if (s0?.tipo === 'oggetto' && s0.objectId === id) return;
      store.set({ selezione: { tipo: 'oggetto', objectId: id } });
    });
    rin.aggiungi(() => {
      const s0 = store.get().selezione;
      nodo.classList.toggle('scelto', !!s0 && s0.objectId === id);
    });
    rendiSpostabile(nodo, testa, id);
    return nodo;
  };

  const costruisci = (stato: Stato) => {
    rin.svuota();
    const lib = stato.libreria;
    const nuova = bottone('＋ Linea', () => {
      nuovaLinea(store);
      ricostruisci();
    }, 'btn-forte', 'Una scatola "linea" nuova');
    marcaProv(nuova, 'user-explicit', '#1, #2: un disegno è fatto di linee e giunti; si parte da una linea.');
    const nuovoOgg = bottone('＋ Oggetto', () => {
      nuovoComposto(store, store.get().radice);
      ricostruisci();
    }, '', 'Una scatola "oggetto" nuova che parte da quello sul foglio');
    marcaProv(nuovoOgg, 'user-explicit', '#50: oggetti con un nome, fatti di altri oggetti.');
    const ordina = bottone('Riordina le scatole', () => {
      posizioni.clear();
      ricostruisci();
    }, '', 'Rimette le scatole in colonna: linee a sinistra, oggetti al centro, foglio a destra');
    barra.replaceChildren(nuova, nuovoOgg, ordina,
      h('span', { class: 'nota' }, 'Trascina un filo dal pallino a destra di una scatola fino a un’entrata.'), avviso);

    const foglio = h('section', { class: 'nodo nodo-foglio', 'data-nodo': FOGLIO, 'data-accetta': 'foglio' },
      h('div', { class: 'nodo-testa' }, porta('entrata', { foglio: '1' }, 'Porta qui il filo dell’oggetto da vedere'), h('b', {}, 'Foglio')),
      h('div', { class: 'nodo-corpo nota' }, 'Quello che arriva qui si vede nel disegno a destra.'));
    rendiSpostabile(foglio, foglio.firstElementChild as HTMLElement, FOGLIO);
    marcaProv(foglio, 'agent-experimental', 'Proposta dell’agente: nei programmi a nodi l’uscita è una scatola come le altre.');

    const ids = ordineOggetti(lib);
    const nodi = new Map<string, HTMLElement>(ids.map((id) => [id, scatolaOggetto(lib, id)]));
    nodi.set(FOGLIO, foglio);
    tela.replaceChildren(fili, ...nodi.values());
    rin.esegui(lib);

    // Disposizione automatica per chi non ha ancora una posizione: colonne per profondità.
    const colonne = new Map<number, string[]>();
    let maxProf = 0;
    for (const id of ids) {
      const p = profondita(lib, id);
      maxProf = Math.max(maxProf, p);
      colonne.set(p, [...(colonne.get(p) ?? []), id]);
    }
    colonne.set(maxProf + 1, [FOGLIO]);
    const LARG = 304;
    for (const [col, lista] of colonne) {
      let y = 12;
      for (const id of lista) {
        const el = nodi.get(id)!;
        if (!posizioni.has(id)) posizioni.set(id, { x: 12 + col * (LARG + 36), y });
        y = Math.max(y, posizioni.get(id)!.y) + el.offsetHeight + 16;
      }
    }
    let maxX = 0;
    let maxY = 0;
    for (const [id, el] of nodi) {
      const p = posizioni.get(id)!;
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      maxX = Math.max(maxX, p.x + el.offsetWidth);
      maxY = Math.max(maxY, p.y + el.offsetHeight);
    }
    tela.style.minWidth = `${maxX + 40}px`;
    tela.style.minHeight = `${maxY + 40}px`;
    for (const id of [...posizioni.keys()]) if (!nodi.has(id)) posizioni.delete(id);

    // Una scatola che cresce (una sezione aperta, un comportamento in più) fa posto: quelle sotto scendono.
    osserva?.disconnect();
    osserva = new ResizeObserver(() => {
      faPosto(nodi);
      disegnaFili();
    });
    for (const el of nodi.values()) osserva.observe(el);
  };

  /** Nella stessa colonna nessuna scatola resta sotto un'altra: quelle coperte scendono quanto basta. */
  function faPosto(nodi: Map<string, HTMLElement>): void {
    const perColonna = new Map<number, string[]>();
    for (const id of nodi.keys()) {
      const p = posizioni.get(id);
      if (!p) continue;
      const col = Math.round(p.x / 40);
      perColonna.set(col, [...(perColonna.get(col) ?? []), id]);
    }
    let maxY = 0;
    for (const lista of perColonna.values()) {
      lista.sort((a, b) => posizioni.get(a)!.y - posizioni.get(b)!.y);
      let sotto = 0;
      for (const id of lista) {
        const el = nodi.get(id)!;
        const p = posizioni.get(id)!;
        if (p.y < sotto) {
          p.y = sotto;
          el.style.top = `${p.y}px`;
        }
        sotto = p.y + el.offsetHeight + 16;
        maxY = Math.max(maxY, p.y + el.offsetHeight);
      }
    }
    tela.style.minHeight = `${maxY + 40}px`;
  }

  function aggiorna(stato: Stato): void {
    const k = chiaveStruttura(stato.libreria);
    if (k !== chiave) {
      chiave = k;
      const sx = colonna.scrollLeft;
      const sy = colonna.scrollTop;
      costruisci(stato);
      colonna.scrollLeft = sx;
      colonna.scrollTop = sy;
      // Una scatola appena creata deve comparire in vista.
      const nati = Object.keys(stato.libreria).filter((id) => !idsPrima.has(id));
      if (idsPrima.size > 0 && nati.length > 0) {
        const el = tela.querySelector<HTMLElement>(`[data-nodo="${CSS.escape(nati[nati.length - 1])}"]`);
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        el?.classList.add('appena-nato');
        el?.querySelector<HTMLInputElement>('.campo-testo')?.focus({ preventScroll: true });
      }
      idsPrima = new Set(Object.keys(stato.libreria));
    } else {
      rin.esegui(stato.libreria);
    }
    disegnaFili();
  }

  return {
    aggiorna,
    smonta() {
      osserva?.disconnect();
      store.set({ selezione: null });
    },
  };
};
