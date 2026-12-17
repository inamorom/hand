/**
 * Banco SCENA: il disegno intero (la radice), con le cose messe sul foglio.
 * Le parti si spostano e si girano sul foglio con le maniglie; la scena
 * cresce con le regole della grammatica (in fila su una linea di terra, o da
 * un punto in tutte le direzioni) e "non si toccano" tiene lontane le teste.
 */

import { grammatica as G } from '../../../core';
import { bottone, h, s } from '../../../prove/kit';
import { coloreDi, nomeCosa, scheda, type Riga } from '../../../prove/modello';
import { crescitaDaUnPunto, crescitaInFila, nonSiToccano, scenaNuova } from '../azioni';
import { accendi, aloni, bersaglio, fantasmaDi, fantasmaSu, idLinea, inchiostro, inquadroDi, miniatura, prese, punta, suBersaglio, suFantasma, valuta } from '../comune';
import { rigaUi, sezione, type RigaViva } from '../controlli';
import type { Stato } from '../stato';
import { creaVista } from '../vista';
import type { Banco, Contesto } from './tipi';

type Libreria = G.Libreria;

export function bancoScena(ctx: Contesto): Banco {
  const { store } = ctx;
  const vista = creaVista('banco-vista-scena');
  const attrezzi = h('div', { class: 'banco-attrezzi' });
  let firma = '';
  let vive: RigaViva[] = [];
  let fant: Libreria | null = null;
  let ultimo: string | null = null;
  let trascinando = false;
  const cresci = { quante: 5, lunghezza: 160, raggi: 8 };

  function disegna(st: Stato): void {
    const lib = st.libreria;
    const id = st.radice;
    for (const g of Object.values(vista.strato)) g.replaceChildren();
    const def = lib[id];
    if (!def) return;
    const ris = valuta(lib, id, st.seme);
    if (!trascinando) vista.inquadra(inquadroDi(ris, false, 8), ultimo !== id);
    ultimo = id;
    const px = vista.px();
    vista.strato.sotto.append(...aloni(lib, ris, bersaglio(), px, true));
    // Gli ingombri di "non si toccano": cerchi sottili.
    if (def.tipo === 'oggetto' && (def.passaggi ?? []).some((p) => p.tipo === 'non-si-toccano' && !p.spento)) {
      for (const i of ris.ingombri) vista.strato.sotto.append(s('circle', { cx: i.centro.x, cy: -i.centro.y, r: i.raggio, class: 'banco-ingombro', 'stroke-width': 0.8 * px }));
    }
    vista.strato.inchiostro.append(...inchiostro(st, ris, px));
    vista.strato.inchiostro.append(...prese(ris, px, (t) => {
      const lid = idLinea(lib, t.linea);
      if (lid) store.set({ selezione: { tipo: 'cosa', id: lid }, linea: lid, copia: t.percorso });
    }, (t) => `Linea «${t.linea}»`));
    if (fant) vista.strato.fantasma.append(...fantasmaDi(valuta(fant, id, st.seme), px));
    // Maniglie delle parti: un quadrato per spostarle, un cerchio per girarle.
    if (def.tipo !== 'oggetto') return;
    def.parti.forEach((p, i) => {
      const x = p.x ?? 0;
      const y = p.y ?? 0;
      const a = ((p.angolo ?? 0) * Math.PI) / 180;
      const lato = 7 * px;
      const sposta = s('g', { class: 'banco-maniglia parte', 'data-parte': p.id },
        s('rect', { x: x - lato, y: -y - lato, width: 2 * lato, height: 2 * lato, rx: 1.5 * px }),
        s('text', { x, y: -y + 3.4 * px, 'font-size': 9 * px, 'text-anchor': 'middle' }, '✥'),
        s('title', {}, `Parte «${p.id}» (${nomeCosa(lib, p.oggetto)}): trascina per spostarla`));
      const r = 30 * px;
      const gx = x + Math.cos(a) * r;
      const gy = y + Math.sin(a) * r;
      vista.strato.maniglie.append(s('line', { x1: x, y1: -y, x2: gx, y2: -gy, class: 'banco-leva-filo', 'stroke-width': 1 * px }));
      const gira = s('g', { class: 'banco-maniglia gira', 'data-parte-gira': p.id }, s('circle', { cx: gx, cy: -gy, r: 5.5 * px }), s('title', {}, `Gira la parte «${p.id}» (Maiusc: a scatti di 15°)`));
      punta(sposta, { t: 'parte', oggetto: id, parte: p.id });
      punta(gira, { t: 'parte', oggetto: id, parte: p.id });
      const cambia = (f: (q: G.Parte) => G.Parte) => (l: Libreria): Libreria => {
        const d = l[id] as G.Oggetto;
        return { ...l, [id]: { ...d, parti: d.parti.map((q, j) => (j === i ? f(q) : q)) } };
      };
      trascina(sposta, (q, ev, inizio) => {
        const dx = q.x - inizio.x;
        const dy = q.y - inizio.y;
        store.modifica(cambia((pp) => ({ ...pp, x: Math.round((x + dx) * 10) / 10, y: Math.round((y + dy) * 10) / 10 })), `parte:${p.id}`);
        void ev;
      });
      trascina(gira, (q, ev) => {
        let g = (Math.atan2(q.y - y, q.x - x) * 180) / Math.PI;
        if (ev.shiftKey) g = Math.round(g / 15) * 15;
        store.modifica(cambia((pp) => ({ ...pp, angolo: Math.round(g) })), `gira:${p.id}`);
      });
      vista.strato.maniglie.append(sposta, gira);
    });
  }

  function trascina(el: Element, muovi: (q: G.Punto, ev: PointerEvent, inizio: G.Punto) => void): void {
    el.addEventListener('pointerdown', (e) => {
      const ev = e as PointerEvent;
      if (ev.button !== 0) return;
      ev.stopPropagation();
      trascinando = true;
      const inizio = vista.mm(ev);
      (el as Element & { setPointerCapture(id: number): void }).setPointerCapture(ev.pointerId);
      const su = (x: Event) => muovi(vista.mm(x as PointerEvent), x as PointerEvent, inizio);
      const giu = () => {
        el.removeEventListener('pointermove', su);
        el.removeEventListener('pointerup', giu);
        trascinando = false;
        ctx.rilasciato();
        disegna(store.get());
      };
      el.addEventListener('pointermove', su);
      el.addEventListener('pointerup', giu);
    });
  }

  function costruisci(st: Stato): void {
    const lib = st.libreria;
    const id = st.radice;
    const def = lib[id];
    vive = [];
    const viva = (r: Riga | undefined, o: Parameters<typeof rigaUi>[2] = {}): HTMLElement | null => {
      if (!r) return null;
      const v = rigaUi(store, r, { apri: ctx.apri, ...o });
      vive.push(v);
      return v.el;
    };
    const fatto: HTMLElement[] = [];
    // Quale cosa è la scena.
    const oggetti = Object.keys(lib).filter((k) => lib[k].tipo === 'oggetto');
    const selScena = h('select', { class: 'campo-sel', 'aria-label': 'Quale oggetto è la scena' }, ...oggetti.map((k) => h('option', { value: k }, lib[k].nome)));
    selScena.value = id;
    selScena.addEventListener('change', () => store.set({ radice: selScena.value }, { storia: true }));
    fatto.push(h('div', { class: 'banco-nome-cosa', style: `--cosa:${coloreDi('oggetto')}` }, h('span', { class: 'banco-tipo' }, 'Scena'), selScena,
      bottone(`+ scena nuova con «${nomeCosa(lib, st.oggetto)}»`, () => {
        const n = scenaNuova(store.get().libreria, store.get().oggetto);
        store.modifica(() => n.lib);
        store.set({ radice: n.id });
      }, 'banco-link')));
    if (!def || def.tipo !== 'oggetto') {
      fatto.push(h('p', { class: 'banco-muto' }, 'La scena è una linea sola.'));
      attrezzi.replaceChildren(...fatto);
      return;
    }
    const sc = scheda(lib, { tipo: 'cosa', id });
    const righe = sc ? sc.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)) : [];

    // Cose sul foglio
    fatto.push(sezione('Sul foglio', coloreDi('oggetto'),
      ...def.parti.map((p) => {
        const riga = h('div', { class: 'banco-parte' },
          h('button', { type: 'button', class: 'banco-carta piccola', title: `Apri «${nomeCosa(lib, p.oggetto)}»` }, miniatura(valuta(lib, p.oggetto, st.seme), 40, 28), h('span', {}, p.id)),
          ...['x', 'y', 'angolo'].map((k) => viva(righe.find((r) => r.indirizzo === `parte/${p.id}/${k}`), { bersaglio: { t: 'parte', oggetto: id, parte: p.id } })),
          def.parti.length > 1 ? (() => {
            // Toglie la cosa dal foglio, con le regole che partivano da lei (la cosa resta nella libreria).
            const togli = (l: Libreria): Libreria => {
              const d = l[id] as G.Oggetto;
              return { ...l, [id]: { ...d, parti: d.parti.filter((x) => x.id !== p.id), regole: d.regole.filter((r) => r.dove.parte !== p.id) } };
            };
            const b = bottone('× togli dal foglio', () => store.modifica(togli), 'banco-link rosso', 'La cosa resta nella libreria: si può rimettere');
            fantasmaSu(b, () => togli(store.get().libreria));
            return b;
          })() : null);
        riga.querySelector('button')?.addEventListener('click', () => ctx.apri({ tipo: 'cosa', id: p.oggetto }));
        punta(riga, { t: 'parte', oggetto: id, parte: p.id });
        return riga;
      }),
      (() => {
        const sel = h('select', { class: 'campo-sel azione' }, h('option', { value: '' }, '+ metti sul foglio…'), ...Object.keys(lib).filter((k) => k !== id).map((k) => h('option', { value: k }, lib[k].nome)));
        sel.addEventListener('change', () => {
          const c = sel.value;
          if (!c) return;
          store.modifica((l) => {
            const d = l[id] as G.Oggetto;
            let pid = c.toLowerCase();
            for (let k = 2; d.parti.some((p) => p.id === pid); k++) pid = `${c.toLowerCase()} ${k}`;
            const b = inquadroDi(valuta(l, id, store.get().seme));
            return { ...l, [id]: { ...d, parti: [...d.parti, { id: pid, oggetto: c, x: Math.round(b.x + b.width + 20), y: 0 }] } };
          });
        });
        return sel;
      })()));

    // Crescita: regole che mettono tante cose
    const cosa = st.oggetto !== id ? st.oggetto : (st.linea ?? st.oggetto);
    const num = (chiave: 'quante' | 'lunghezza' | 'raggi', min: number, max: number) => {
      const i = h('input', { type: 'number', class: 'campo-n', min, max, value: cresci[chiave], 'aria-label': chiave });
      i.addEventListener('change', () => (cresci[chiave] = Math.max(min, Math.min(max, Number(i.value) || min))));
      return i;
    };
    const fila = bottone('⋯ in fila', () => store.modifica((l) => crescitaInFila(l, cosa, id, cresci.quante, cresci.lunghezza)), 'banco-tasto');
    fantasmaSu(fila, () => crescitaInFila(store.get().libreria, cosa, id, cresci.quante, cresci.lunghezza));
    const punto = bottone('✳ da un punto', () => store.modifica((l) => crescitaDaUnPunto(l, cosa, id, cresci.raggi)), 'banco-tasto');
    fantasmaSu(punto, () => crescitaDaUnPunto(store.get().libreria, cosa, id, cresci.raggi));
    fatto.push(sezione(`Crescita di «${nomeCosa(lib, cosa)}»`, coloreDi('regola'),
      h('div', { class: 'banco-chips' }, fila, h('label', { class: 'mini' }, 'quante ', num('quante', 1, 60)), h('label', { class: 'mini' }, 'lunga ', num('lunghezza', 10, 600), ' mm')),
      h('div', { class: 'banco-chips' }, punto, h('label', { class: 'mini' }, 'raggi ', num('raggi', 1, 60))),
      ...def.regole.map((r) => {
        const b = bottone(`regola «${r.nome}» ↗`, () => {
          store.set({ oggetto: id, selezione: { tipo: 'regola', id, nome: r.nome } });
          ctx.vai('oggetto');
        }, 'banco-frase-corta');
        punta(b, { t: 'regola', oggetto: id, nome: r.nome });
        return b;
      })));

    // Non si toccano
    const passo = (def.passaggi ?? []).find((p) => p.tipo === 'non-si-toccano');
    const acceso = !!passo && !passo.spento;
    const tasto = bottone(acceso ? '◯◯ non si toccano: sì' : '◯◯ non si toccano: no', () => store.modifica((l) => nonSiToccano(l, id, !acceso)), `banco-tasto${acceso ? ' acceso' : ''}`);
    fantasmaSu(tasto, () => nonSiToccano(store.get().libreria, id, !acceso));
    fatto.push(sezione('Spazio tra le cose', coloreDi('oggetto'), tasto,
      ...(acceso ? righe.filter((r) => r.indirizzo.startsWith('passaggi/non-si-toccano/') && !r.indirizzo.endsWith('/spento')).map((r) => viva(r)) : []),
      h('p', { class: 'banco-muto' }, 'Il prato di src/composition (risolutore a parte) non è collegato: qui c\'è «non si toccano» della grammatica.')));

    fatto.push(bottone(`tutte le variabili di «${def.nome}» ↗`, () => ctx.scheda({ tipo: 'cosa', id }), 'banco-tutto'));
    attrezzi.replaceChildren(...fatto);
  }

  suFantasma((l) => {
    if (vista.el.offsetParent === null) return;
    fant = l;
    disegna(store.get());
  });
  suBersaglio(() => {
    if (vista.el.offsetParent !== null) disegna(store.get());
  });

  return {
    id: 'scena',
    vista,
    centro: vista.el,
    attrezzi,
    aggiorna(st) {
      const def = st.libreria[st.radice];
      const f = JSON.stringify([st.radice, st.oggetto, st.linea, Object.keys(st.libreria), def?.tipo === 'oggetto' ? [def.parti.map((p) => [p.id, p.oggetto]), def.regole.map((r) => r.nome), def.passaggi] : null]);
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
