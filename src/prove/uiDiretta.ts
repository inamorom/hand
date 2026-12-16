/**
 * Interfaccia di prova 1 · Clic sul disegno.
 *
 * Tutto parte dal foglio: clicchi una linea o il puntino e una scheda con i
 * suoi controlli compare lì accanto. L'anello vuoto e i punti di una linea si
 * trascinano direttamente sul disegno. Una linea nuova si disegna cliccando.
 */

import {
  lineHasEditablePoints,
  linePoints,
  lineThroughPoints,
  withLinePoints,
  updateLine,
  type ObjectLibrary,
  type Vec2,
} from '../core';
import {
  aggiungiRegola,
  attaccaASeStesso,
  cambiaBase,
  eliminaOggetto,
  nuovaLinea,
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
  leggiRegola,
  opzioniEtichetta,
} from './campi';
import { bottone, controllo, h, marcaProv, Rinfresco, s } from './controlli';
import type { Colpo } from './disegno';
import { formaLinea, graficoSpessore, trascinaSu } from './grafici';
import type { Interfaccia } from './main';
import { chiaveStruttura, elencoCandidati, miniatura, tabellaVariazione } from './pezziUi';
import type { Stato, Store } from './stato';

interface Fuoco {
  objectId: string;
  regola?: { objectId: string; ruleId: string };
}

/** Le sezioni di una regola: a quali aperture, come è fatto il giunto, cosa si attacca. */
export function sezioniRegola(
  store: Store,
  objectId: string,
  ruleId: string,
  rin: Rinfresco,
  dopo: () => void,
): Array<{ titolo: string; corpo: HTMLElement }> {
  const dove = campiRegolaDove(objectId, ruleId).map((c, i) =>
    controllo(c, store, i === 0 ? { opzioni: (lib) => opzioniEtichetta(lib, objectId, ruleId) } : {}),
  );
  const giunto = campiGiunto(objectId, ruleId).map((c) => controllo(c, store));
  const modo = controllo(campoModoScelta(objectId, ruleId), store);
  [...dove, ...giunto, modo].forEach((c) => rin.aggiungi(c));
  return [
    { titolo: 'A quali aperture', corpo: h('div', { class: 'gruppo' }, ...dove.map((c) => c.el)) },
    { titolo: 'Com’è il giunto', corpo: h('div', { class: 'gruppo' }, ...giunto.map((c) => c.el)) },
    {
      titolo: 'Cosa si attacca',
      corpo: h('div', { class: 'gruppo' }, modo.el, elencoCandidati(store, objectId, ruleId, rin, { dopo })),
    },
    {
      titolo: 'Ogni copia attaccata cambia',
      corpo: h('div', { class: 'gruppo' },
        h('div', { class: 'nota' }, 'Vale per ciò che questa regola attacca, e vince sulla variazione scritta nella linea.'),
        tabellaVariazione(store, { tipo: 'regola', objectId, ruleId }, rin, true)),
    },
  ];
}

export const interfacciaDiretta: Interfaccia = (palco, store, disegno) => {
  const rin = new Rinfresco();
  let fuoco: Fuoco | null = null;
  let chiaveScheda = '';
  let inDisegno: Vec2[] | null = null;
  let ultimoTrascinamento = 0;
  const aperte = new Map<string, boolean>();
  let ultimaLibStriscia: ObjectLibrary | null = null;
  let ultimaRadiceStriscia = '';

  const scheda = h('aside', { class: 'scheda', hidden: true });
  let postoScelto: { x: number; y: number } | null = null;
  const strumenti = h('div', { class: 'strumenti' });
  const suggerimento = h('div', { class: 'suggerimento' });
  const striscia = h('div', { class: 'striscia' });
  const area = h('div', { class: 'diretta-area' }, disegno.el, strumenti, suggerimento, scheda);
  palco.append(area, striscia);

  // ---- Azioni ----------------------------------------------------------------
  const metti = (f: Fuoco | null, dove?: { x: number; y: number }) => {
    fuoco = f;
    void dove; // la scheda ora sta a lato del foglio: il punto cliccato non serve più
    chiaveScheda = '';
    store.set({
      selezione: f
        ? f.regola && f.objectId !== f.regola.objectId && store.get().libreria[f.objectId]?.kind === 'primitive'
          ? { tipo: 'oggetto', objectId: f.objectId }
          : f.regola
            ? { tipo: 'regola', ...f.regola }
            : { tipo: 'oggetto', objectId: f.objectId }
        : null,
    });
  };

  const finisciDisegno = (conferma: boolean) => {
    const punti = inDisegno;
    inDisegno = null;
    area.classList.remove('in-disegno');
    disegno.bloccaVista(false);
    if (conferma && punti && punti.length >= 2) {
      const o = punti[0];
      const id = nuovaLinea(store, punti.map((p) => ({ x: +(p.x - o.x).toFixed(2), y: +(p.y - o.y).toFixed(2) })));
      metti({ objectId: id });
      requestAnimationFrame(() => {
        const nome = scheda.querySelector<HTMLInputElement>('.campo-testo');
        nome?.focus();
        nome?.select();
      });
    } else {
      aggiorna(store.get());
    }
  };

  const comincia = () => {
    inDisegno = [];
    fuoco = null;
    area.classList.add('in-disegno');
    disegno.bloccaVista(true);
    store.set({ selezione: null });
  };

  disegno.suColpo((c: Colpo, ev) => {
    if (inDisegno) {
      const ultimo = inDisegno[inDisegno.length - 1];
      if (!ultimo || Math.hypot(ultimo.x - c.puntoMm.x, ultimo.y - c.puntoMm.y) > 0.8) {
        inDisegno.push(c.puntoMm);
      }
      aggiorna(store.get());
      return;
    }
    if (Date.now() - ultimoTrascinamento < 250) return;
    const r = area.getBoundingClientRect();
    const px = { x: ev.clientX - r.left, y: ev.clientY - r.top };
    if (c.tipo === 'tratto') metti({ objectId: c.objectId, regola: c.regola }, px);
    else metti(null);
  });
  const suDoppio = () => {
    if (inDisegno && inDisegno.length >= 2) finisciDisegno(true);
  };
  disegno.svg.addEventListener('dblclick', suDoppio);
  const suTasto = (ev: KeyboardEvent) => {
    if (!inDisegno) return;
    if (ev.key === 'Enter') finisciDisegno(true);
    if (ev.key === 'Escape') finisciDisegno(false);
  };
  document.addEventListener('keydown', suTasto);

  // ---- Maniglie sul foglio -----------------------------------------------------
  const smettiTrascina = trascinaSu(
    disegno.svg,
    (i, ev, presa) => {
      const tipo = presa.getAttribute('data-tipo');
      const p = disegno.aMm(ev);
      if (tipo === 'anello' && fuoco?.regola) {
        const cx = Number(presa.getAttribute('data-cx'));
        const cy = Number(presa.getAttribute('data-cy'));
        const d = Math.round(Math.hypot(p.x - cx, p.y - cy) * 10) / 10;
        const campo = campiGiunto(fuoco.regola.objectId, fuoco.regola.ruleId)[2];
        store.modifica((lib) => campo.scrivi(lib, Math.min(15, d)), campo.id);
      } else if (tipo === 'punto') {
        const id = store.get().radice;
        store.modifica((lib) =>
          updateLine(lib, id, (l) => {
            const pts = linePoints(l);
            if (!pts[i]) return l;
            pts[i] = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
            return withLinePoints(l, pts);
          }), `${id}/forma`);
      }
    },
    () => {
      ultimoTrascinamento = Date.now();
      disegno.bloccaVista(false);
      aggiorna(store.get());
    },
    () => disegno.bloccaVista(true),
  );

  const disegnaManiglie = (stato: Stato) => {
    const figli: SVGElement[] = [];
    const res = disegno.risultato();
    const u = disegno.mmPerPixel();
    if (inDisegno) {
      if (inDisegno.length >= 2) {
        const spina = lineThroughPoints(inDisegno);
        let d = '';
        spina.forEach((c, i) => {
          if (i === 0) d += `M${c.p0.x} ${-c.p0.y}`;
          d += `C${c.p1.x} ${-c.p1.y} ${c.p2.x} ${-c.p2.y} ${c.p3.x} ${-c.p3.y}`;
        });
        figli.push(s('path', { d, class: 'anteprima' }));
      }
      inDisegno.forEach((p) => figli.push(s('circle', { cx: p.x, cy: -p.y, r: 4 * u, class: 'anteprima-punto' })));
    } else if (res) {
      if (fuoco?.regola) {
        const regola = leggiRegola(stato.libreria, fuoco.regola.objectId, fuoco.regola.ruleId);
        const visti = new Set<string>();
        let n = 0;
        for (const conn of res.connections) {
          if (conn.viaRuleId !== fuoco.regola.ruleId) continue;
          const chiave = `${conn.pos.x.toFixed(2)},${conn.pos.y.toFixed(2)}`;
          if (visti.has(chiave) || n > 12) continue;
          visti.add(chiave);
          n++;
          const raggio = Math.max(regola?.gapMm ?? 0, 5 * u);
          figli.push(
            s('circle', {
              cx: conn.pos.x, cy: -conn.pos.y, r: raggio, class: 'maniglia-anello',
              'data-i': n, 'data-tipo': 'anello', 'data-cx': conn.pos.x, 'data-cy': conn.pos.y,
            }, s('title', {}, 'Trascina per cambiare lo spazio vuoto')),
          );
        }
      }
      const radice = stato.libreria[stato.radice];
      if (radice?.kind === 'primitive' && fuoco?.objectId === radice.id && lineHasEditablePoints(radice)) {
        linePoints(radice).forEach((p, i) =>
          figli.push(
            s('circle', { cx: p.x, cy: -p.y, r: 6 * u, class: 'maniglia-punto', 'data-i': i, 'data-tipo': 'punto' },
              s('title', {}, `Punto ${i + 1}: trascina`)),
          ));
      }
    }
    disegno.sopra.replaceChildren(...figli);
  };

  // ---- Scheda --------------------------------------------------------------------
  const sezione = (titolo: string, corpo: HTMLElement, apertaDiBase = true): HTMLElement => {
    const d = h('details', { class: 'sezione' }, h('summary', {}, titolo), corpo);
    d.open = aperte.get(titolo) ?? apertaDiBase;
    d.addEventListener('toggle', () => aperte.set(titolo, d.open));
    return d;
  };

  const costruisciScheda = (stato: Stato) => {
    rin.svuota();
    if (!fuoco || !stato.libreria[fuoco.objectId]) {
      scheda.hidden = true;
      scheda.replaceChildren();
      return;
    }
    const lib = stato.libreria;
    const def = lib[fuoco.objectId];
    const f = fuoco;
    const ricostruisci = () => {
      chiaveScheda = '';
      aggiorna(store.get());
    };
    const titolo = h('span', { class: 'scheda-titolo' });
    const riaggancia = bottone('⇥', () => {
      postoScelto = null;
      ricostruisci();
    }, 'btn-mini', 'Rimetti la scheda a lato del foglio');
    rin.aggiungi((l) => {
      const r = f.regola ? leggiRegola(l, f.regola.objectId, f.regola.ruleId) : null;
      const contenitore = f.regola && f.regola.objectId !== f.objectId ? `${l[f.regola.objectId]?.name ?? ''} › ` : '';
      titolo.textContent = `${contenitore}${l[f.objectId]?.name ?? ''}${r && f.regola?.objectId === f.objectId ? ` › ${r.label ?? r.id}` : ''}`;
    });
    const testa = h('div', { class: 'scheda-testa' },
      h('span', { class: 'scheda-tipo' }, def.kind === 'primitive' ? 'Linea' : 'Oggetto'),
      titolo,
      riaggancia,
      bottone('✕', () => metti(null), 'btn-mini', 'Chiudi'));
    const corpo = h('div', { class: 'scheda-corpo' });

    const nome = controllo(campoNome(def.id), store);
    rin.aggiungi(nome);
    corpo.append(h('div', { class: 'gruppo' }, nome.el));

    if (def.kind === 'primitive') {
      const corone = etichetteCorona(lib, def.id);
      if (corone.length > 0) {
        for (const tag of corone) {
          const campi = campiCorona(def.id, tag).map((c) => controllo(c, store));
          campi.forEach((c) => rin.aggiungi(c));
          const forma = formaLinea(store, def.id, 110);
          rin.aggiungi(forma);
          corpo.append(sezione(`Aperture attorno al punto (${tag})`, h('div', { class: 'gruppo' }, ...campi.map((c) => c.el), forma.el)));
        }
      } else {
        const forma = formaLinea(store, def.id);
        const spessore = graficoSpessore(store, def.id);
        const punti = campiLinea(def.id).map((c) => controllo(c, store));
        [forma, spessore, ...punti].forEach((c) => rin.aggiungi(c));
        corpo.append(
          sezione('Forma e punti lungo la linea', h('div', { class: 'gruppo' }, forma.el, ...punti.map((c) => c.el))),
          sezione('Spessore lungo la linea', h('div', { class: 'gruppo' }, spessore.el)),
        );
      }
      if (f.regola && f.regola.objectId !== def.id) {
        const r = f.regola;
        const nomeRegola = leggiRegola(lib, r.objectId, r.ruleId)?.label ?? r.ruleId;
        corpo.append(h('div', { class: 'scheda-divisore' }, `Regola che l’ha attaccata: ${nomeRegola}`));
        for (const sz of sezioniRegola(store, r.objectId, r.ruleId, rin, ricostruisci)) {
          corpo.append(sezione(sz.titolo, sz.corpo, sz.titolo !== 'Ogni copia attaccata cambia'));
        }
      }
      corpo.append(sezione('Ogni copia cambia', tabellaVariazione(store, { tipo: 'oggetto', objectId: def.id }, rin, true), !f.regola));
    } else {
      const base = h('select', { class: 'campo-sel', 'aria-label': 'Oggetto di partenza' },
        ...ordineOggetti(lib).filter((id) => id !== def.id).map((id) => h('option', { value: id }, lib[id].name)));
      base.value = def.nodes[0]?.objectId ?? '';
      base.addEventListener('change', () => cambiaBase(store, def.id, base.value));
      const parte = h('label', { class: 'campo', title: 'L’oggetto da cui si comincia: le regole attaccano altro alle sue aperture.' },
        h('span', { class: 'campo-nome' }, 'Parte da'), base);
      marcaProv(parte, 'user-explicit', '#50: gli oggetti si costruiscono con altri oggetti, annidati quanto si vuole.');
      corpo.append(h('div', { class: 'gruppo' }, parte));
      for (const regola of def.rules) {
        const gruppo = h('div', { class: 'gruppo' });
        for (const sz of sezioniRegola(store, def.id, regola.id, rin, ricostruisci)) {
          gruppo.append(h('div', { class: 'sotto-titolo' }, sz.titolo), sz.corpo);
        }
        gruppo.append(bottone('Togli questa regola', () => togliRegola(store, def.id, regola.id), 'btn-mini'));
        corpo.append(sezione(`Regola: ${regola.label ?? regola.id}`, gruppo, def.rules.length === 1 || f.regola?.ruleId === regola.id));
      }
      corpo.append(
        bottone('＋ Aggiungi una regola', () => {
          const figlio = ordineOggetti(lib).find((id) => lib[id].kind === 'primitive' && id !== def.nodes[0]?.objectId)
            ?? ordineOggetti(lib).find((id) => lib[id].kind === 'primitive');
          if (figlio) aggiungiRegola(store, def.id, figlio);
          ricostruisci();
        }, 'btn-mini'),
      );
    }

    const errore = h('div', { class: 'errore' });
    corpo.append(
      h('div', { class: 'scheda-piede' },
        bottone('Mostra da solo', () => store.set({ radice: def.id }), 'btn-mini', 'Mette questo oggetto da solo sul foglio'),
        bottone('⧉ Attacca a se stesso', () => {
          const id = attaccaASeStesso(store, def.id);
          metti({ objectId: id, regola: { objectId: id, ruleId: 'attacco' } });
        }, 'btn-mini', 'Crea un oggetto nuovo fatto di questo oggetto attaccato a se stesso, in scala 1:1'),
        bottone('Elimina', () => {
          const motivo = eliminaOggetto(store, def.id);
          if (motivo) errore.textContent = motivo;
          else metti(null);
        }, 'btn-mini'),
      ),
      errore,
    );

    scheda.replaceChildren(testa, corpo);
    scheda.hidden = false;
    rin.esegui(lib);

    // Posizione: la scheda sta a lato del foglio e gli lascia tutto il suo spazio,
    // così non copre mai il disegno. Se Gio la trascina si stacca e resta dove la mette.
    const r = area.getBoundingClientRect();
    if (postoScelto) {
      scheda.classList.add('staccata');
      const x = Math.min(Math.max(8, postoScelto.x), Math.max(8, r.width - 60));
      const y = Math.min(Math.max(0, postoScelto.y), Math.max(0, r.height - 60));
      scheda.style.left = `${x}px`;
      scheda.style.top = `${y}px`;
      scheda.style.maxHeight = `calc(100% - ${y + 8}px)`;
    } else {
      scheda.classList.remove('staccata');
      scheda.style.left = '';
      scheda.style.top = '';
      scheda.style.maxHeight = '';
    }
    riaggancia.hidden = !postoScelto;

    // La scheda si sposta trascinando la testa.
    testa.addEventListener('pointerdown', (ev) => {
      if ((ev.target as Element).closest('button')) return;
      const x0 = ev.clientX - scheda.offsetLeft;
      const y0 = ev.clientY - scheda.offsetTop;
      testa.setPointerCapture(ev.pointerId);
      const muovi = (e: PointerEvent) => {
        postoScelto = { x: e.clientX - x0, y: Math.max(0, e.clientY - y0) };
        scheda.classList.add('staccata');
        riaggancia.hidden = false;
        scheda.style.left = `${postoScelto.x}px`;
        scheda.style.top = `${postoScelto.y}px`;
        scheda.style.maxHeight = `calc(100% - ${postoScelto.y + 8}px)`;
      };
      const su = () => {
        testa.removeEventListener('pointermove', muovi);
        testa.removeEventListener('pointerup', su);
      };
      testa.addEventListener('pointermove', muovi);
      testa.addEventListener('pointerup', su);
    });
  };

  // ---- Strumenti e striscia ---------------------------------------------------------
  const disegnaStrumenti = (stato: Stato) => {
    if (inDisegno) {
      strumenti.replaceChildren(
        h('span', { class: 'strumenti-testo' }, inDisegno.length < 2 ? 'Clicca sul foglio i punti per cui passa la linea.' : `${inDisegno.length} punti. Continua, oppure:`),
        bottone('Fatto', () => finisciDisegno(true), 'btn-forte'),
        bottone('Lascia perdere', () => finisciDisegno(false)),
      );
      (strumenti.children[1] as HTMLButtonElement).disabled = inDisegno.length < 2;
      return;
    }
    const nomeRadice = stato.libreria[stato.radice]?.name ?? '';
    const nuova = bottone('✎ Disegna una linea nuova', comincia, '', 'Clicchi i punti sul foglio e la linea diventa un oggetto con un nome');
    marcaProv(nuova, 'user-explicit', '#1, #2, #4: costruire i propri oggetti partendo da linee, direttamente sul foglio.');
    const attacca = bottone(`⧉ Attacca «${nomeRadice}» a se stesso`, () => {
      const id = attaccaASeStesso(store, stato.radice);
      metti({ objectId: id, regola: { objectId: id, ruleId: 'attacco' } });
    }, '', 'Crea un oggetto nuovo: questo oggetto con altre copie di sé attaccate alle sue aperture, in scala 1:1');
    marcaProv(attacca, 'user-explicit', '#50: "an instance of A can be connected to another A and they can be called B".');
    strumenti.replaceChildren(nuova, attacca);
  };

  const disegnaStriscia = (stato: Stato) => {
    if (ultimaLibStriscia === stato.libreria && ultimaRadiceStriscia === stato.radice) return;
    ultimaLibStriscia = stato.libreria;
    ultimaRadiceStriscia = stato.radice;
    striscia.replaceChildren(
      h('span', { class: 'striscia-titolo' }, 'I tuoi oggetti'),
      ...ordineOggetti(stato.libreria).map((id) => {
        const b = h('button', { type: 'button', class: `chip${id === stato.radice ? ' attivo' : ''}`, title: 'Mostra sul foglio' },
          miniatura(stato.libreria, id), h('span', {}, stato.libreria[id].name));
        b.addEventListener('click', () => {
          store.set({ radice: id });
          metti({ objectId: id });
        });
        return b;
      }),
    );
  };

  function aggiorna(stato: Stato): void {
    disegnaStrumenti(stato);
    disegnaStriscia(stato);
    const chiave = `${fuoco?.objectId ?? ''}|${fuoco?.regola?.objectId ?? ''}|${fuoco?.regola?.ruleId ?? ''}|${chiaveStruttura(stato.libreria)}`;
    if (chiave !== chiaveScheda) {
      chiaveScheda = chiave;
      costruisciScheda(stato);
    } else {
      rin.esegui(stato.libreria);
    }
    disegnaManiglie(stato);
    suggerimento.textContent = inDisegno
      ? ''
      : fuoco
        ? ''
        : 'Clicca una linea o il puntino al centro per modificarli.';
  }

  return {
    aggiorna,
    smonta() {
      smettiTrascina();
      disegno.svg.removeEventListener('dblclick', suDoppio);
      document.removeEventListener('keydown', suTasto);
      disegno.bloccaVista(false);
      store.set({ selezione: null });
    },
  };
};
