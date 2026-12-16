/**
 * I controlli della pagina. Il più importante è il VALORE: lo stesso piccolo
 * controllo ovunque ci sia un numero che può cambiare da una copia all'altra
 * (modo, numero, unità, "± a caso", tendenza), e il suo gemello per le scelte
 * (che cosa attaccare, che continuità, specchiato sì o no) coi pesi in
 * percentuale. Gli altri sono controlli semplici: un testo, un sì o no, uno
 * tra tanti.
 */

import { grammatica as G } from '../core';
import { bottone, h, leggiNumero, num } from './kit';
import { editorGrafico, editorPunti, type Editor } from './graficoUi';
import type { Controllo, Opzione, Riga } from './modello';

export type { Editor };

// ---------------------------------------------------------------------------
// Il Valore di un numero
// ---------------------------------------------------------------------------

type Modo = 'fisso' | 'turno' | 'ordine' | 'passi';
const MODI: Array<{ v: Modo; t: string; titolo: string }> = [
  { v: 'fisso', t: 'fisso', titolo: 'Lo stesso numero per ogni copia' },
  { v: 'turno', t: 'a turno', titolo: 'Un elenco di numeri che si ripete, una copia dopo l\'altra' },
  { v: 'ordine', t: 'per ordine', titolo: 'Un grafico dalla prima copia all\'ultima' },
  { v: 'passi', t: 'a passi', titolo: 'Parte da un numero e a ogni copia aggiunge un passo' },
];

export interface OpzioniValore {
  min: number;
  max: number;
  intero?: boolean;
  unita: string;
  partenza: number;
  scrivi: (v: G.Num | undefined) => void;
}

const modoDi = (v: G.Num | undefined): Modo =>
  v === undefined || typeof v === 'number' ? 'fisso' : v.fisso !== undefined ? 'fisso' : v.turno ? 'turno' : v.ordine ? 'ordine' : v.passi ? 'passi' : 'fisso';

/** Scrive il Valore nel modo più corto: un numero solo quando è fisso e senza caso. */
function stringi(v: G.ValoreNum, intero: boolean): G.Num {
  const o: G.ValoreNum = { ...v };
  if (!o.caso) {
    delete o.caso;
    delete o.tendenza;
  }
  if (!o.tendenza) delete o.tendenza;
  if (!o.anello) delete o.anello;
  if (o.fisso !== undefined && o.caso === undefined) return o.fisso;
  if (intero) o.intero = true;
  return o;
}

export function controlloValore(o: OpzioniValore): Editor<G.Num> {
  let v: G.Num | undefined;
  const oggetto = (): G.ValoreNum => (v === undefined ? { fisso: o.partenza } : typeof v === 'number' ? { fisso: v } : v);
  const primo = (): number => {
    const x = oggetto();
    return x.fisso ?? x.turno?.[0] ?? (x.ordine ? G.leggiGrafico(x.ordine, 0, o.partenza) : undefined) ?? x.passi?.da ?? o.partenza;
  };
  const scrivi = (nuovo: G.ValoreNum) => {
    v = stringi(nuovo, !!o.intero);
    o.scrivi(v);
    mostra();
  };

  const selModo = h('select', { class: 'campo-sel modo', 'aria-label': 'Come cambia da una copia all\'altra', title: 'Come cambia da una copia all\'altra' },
    ...MODI.map((m) => h('option', { value: m.v, title: m.titolo }, m.t)));
  const passo = o.intero ? 1 : (o.max - o.min) / 200;
  const cursore = h('input', { class: 'cursore', type: 'range', min: o.min, max: o.max, step: passo, 'aria-label': 'Valore' });
  const inNum = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': 'Valore' });
  const inCaso = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': 'Più o meno a caso', title: 'Più o meno a caso: ogni copia si scosta al più di questo numero' });
  const inTendenza = h('input', { class: 'cursore corto', type: 'range', min: -1, max: 1, step: 0.1, 'aria-label': 'Tendenza' });
  const etTendenza = h('label', { class: 'mini tendenza', title: 'Tendenza del caso: a sinistra più valori bassi, a destra più valori alti. Conta solo se c\'è "± a caso".' }, 'tendenza ', inTendenza);
  const inTurno = h('input', { class: 'campo-testo', type: 'text', 'aria-label': 'Elenco dei numeri a turno', placeholder: '3; 5; 8' });
  const inDa = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal' });
  const inPasso = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal' });
  const inMin = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', placeholder: '—' });
  const inMax = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', placeholder: '—' });
  const anello = h('input', { type: 'checkbox' });
  const grafico = editorGrafico({
    asseX: ['prima copia', 'ultima'],
    asseY: 'Il valore dalla prima copia all\'ultima',
    min: o.min,
    max: o.max,
    unita: o.unita,
    piatto: o.partenza,
    scrivi: (g) => scrivi({ ...oggetto(), fisso: undefined, turno: undefined, passi: undefined, ordine: g ?? [] }),
  });
  const unita = () => h('span', { class: 'unita' }, o.unita);

  const pFisso = h('span', { class: 'valore-fisso' }, cursore, inNum, unita());
  const pTurno = h('span', { class: 'valore-turno' }, inTurno, unita());
  const pPassi = h('span', { class: 'valore-passi' },
    h('label', { class: 'mini' }, 'da ', inDa), h('label', { class: 'mini' }, 'ogni copia + ', inPasso),
    h('label', { class: 'mini' }, 'minimo ', inMin), h('label', { class: 'mini' }, 'massimo ', inMax), unita());
  const pOrdine = h('div', { class: 'valore-ordine' }, grafico.el,
    h('label', { class: 'mini', title: 'Ad anello l\'ultima copia non ripete la prima: serve alle corone (da 0 a 360 gradi)' }, anello, ' ad anello'));
  const riga = h('div', { class: 'valore-riga' }, selModo, pFisso, pTurno, pPassi,
    h('label', { class: 'mini caso' }, '± ', inCaso, h('span', { class: 'unita' }, o.unita)), etTendenza);
  const el = h('div', { class: 'valore' }, riga, pOrdine);

  function mostra(): void {
    const x = oggetto();
    const modo = modoDi(v);
    const attivo = document.activeElement;
    if (attivo !== selModo) selModo.value = modo;
    pFisso.hidden = modo !== 'fisso';
    pTurno.hidden = modo !== 'turno';
    pPassi.hidden = modo !== 'passi';
    pOrdine.hidden = modo !== 'ordine';
    el.classList.toggle('alla-partenza', v === undefined);
    if (modo === 'fisso') {
      const n = x.fisso ?? o.partenza;
      if (n < Number(cursore.min)) cursore.min = String(n);
      if (n > Number(cursore.max)) cursore.max = String(n);
      if (attivo !== cursore) cursore.value = String(n);
      if (attivo !== inNum) inNum.value = num(n);
    }
    if (modo === 'turno' && attivo !== inTurno) inTurno.value = (x.turno ?? []).map((n) => num(n)).join('; ');
    if (modo === 'passi' && x.passi) {
      if (attivo !== inDa) inDa.value = num(x.passi.da);
      if (attivo !== inPasso) inPasso.value = num(x.passi.passo);
      if (attivo !== inMin) inMin.value = x.passi.min === undefined ? '' : num(x.passi.min);
      if (attivo !== inMax) inMax.value = x.passi.max === undefined ? '' : num(x.passi.max);
    }
    if (modo === 'ordine') {
      grafico.aggiorna(x.ordine);
      anello.checked = !!x.anello;
    }
    if (attivo !== inCaso) inCaso.value = num(x.caso ?? 0);
    if (attivo !== inTendenza) inTendenza.value = String(x.tendenza ?? 0);
    inTendenza.disabled = !x.caso;
    etTendenza.classList.toggle('spento', !x.caso);
  }

  selModo.addEventListener('change', () => {
    const n = primo();
    const x = oggetto();
    const resto = { caso: x.caso, tendenza: x.tendenza };
    const modo = selModo.value as Modo;
    if (modo === 'fisso') scrivi({ ...resto, fisso: n });
    else if (modo === 'turno') scrivi({ ...resto, turno: [n, n] });
    else if (modo === 'ordine') scrivi({ ...resto, ordine: G.grafico([[0, n], [1, n]]) });
    else scrivi({ ...resto, passi: { da: n, passo: 0 } });
  });
  const fisso = (n: number) => scrivi({ ...oggetto(), turno: undefined, ordine: undefined, passi: undefined, fisso: o.intero ? Math.round(n) : n });
  cursore.addEventListener('input', () => fisso(Math.round(Number(cursore.value) * 1000) / 1000));
  inNum.addEventListener('change', () => {
    const n = leggiNumero(inNum.value);
    if (n !== null) fisso(n);
    else mostra();
  });
  inCaso.addEventListener('change', () => scrivi({ ...oggetto(), caso: Math.abs(leggiNumero(inCaso.value) ?? 0) }));
  inTendenza.addEventListener('input', () => scrivi({ ...oggetto(), tendenza: Number(inTendenza.value) }));
  inTurno.addEventListener('change', () => {
    const lista = inTurno.value.split(/[;\s]+/).map(leggiNumero).filter((n): n is number => n !== null);
    if (lista.length > 0) scrivi({ ...oggetto(), fisso: undefined, turno: lista });
    else mostra();
  });
  const passi = () => {
    const da = leggiNumero(inDa.value) ?? 0;
    const p = leggiNumero(inPasso.value) ?? 0;
    const min = leggiNumero(inMin.value);
    const max = leggiNumero(inMax.value);
    scrivi({ ...oggetto(), fisso: undefined, passi: { da, passo: p, ...(min !== null ? { min } : {}), ...(max !== null ? { max } : {}) } });
  };
  for (const i of [inDa, inPasso, inMin, inMax]) i.addEventListener('change', passi);
  anello.addEventListener('change', () => scrivi({ ...oggetto(), anello: anello.checked }));

  return {
    el,
    aggiorna(nuovo) {
      v = nuovo;
      mostra();
    },
  };
}

// ---------------------------------------------------------------------------
// Il Valore di una scelta
// ---------------------------------------------------------------------------

type ModoScelta = 'fisso' | 'turno' | 'ordine' | 'caso';
const MODI_SCELTA: Array<{ v: ModoScelta; t: string }> = [
  { v: 'fisso', t: 'fisso' },
  { v: 'turno', t: 'a turno' },
  { v: 'ordine', t: 'per ordine' },
  { v: 'caso', t: 'a caso' },
];

type Semplice = string | boolean | null;
type SceltaS = G.Scelta<Semplice>;

const modoScelta = (v: SceltaS | undefined): ModoScelta =>
  v !== null && typeof v === 'object' ? ('turno' in v ? 'turno' : 'caso' in v ? 'caso' : 'ordine') : 'fisso';

/** Un `<select>` su opzioni che possono essere testo, sì/no o "niente". */
function tendina(opzioni: Opzione[], valore: Semplice | undefined, quando: (v: Semplice) => void, etichetta: string): HTMLSelectElement {
  const lista = opzioni.some((x) => x.v === valore) || valore === undefined ? opzioni : [...opzioni, { v: valore, t: `${String(valore)} (non c'è più)` }];
  const sel = h('select', { class: 'campo-sel', 'aria-label': etichetta }, ...lista.map((x, i) => h('option', { value: i }, x.t)));
  sel.value = String(Math.max(0, lista.findIndex((x) => x.v === valore)));
  sel.addEventListener('change', () => quando(lista[Number(sel.value)].v));
  return sel;
}

export interface OpzioniScelta {
  opzioni: Opzione[];
  partenza: Semplice | undefined;
  scrivi: (v: SceltaS | undefined) => void;
}

export function controlloScelta(o: OpzioniScelta): Editor<SceltaS> {
  const el = h('div', { class: 'valore scelta' });
  let v: SceltaS | undefined;
  const primaOpzione = (): Semplice => o.partenza ?? o.opzioni[0]?.v ?? null;
  const scrivi = (nuovo: SceltaS) => {
    v = nuovo;
    o.scrivi(nuovo);
    costruisci();
  };

  function costruisci(): void {
    // Chi sta scrivendo resta dov'era dopo che la lista è stata rifatta.
    const fuoco = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const dentro = el.contains(document.activeElement);
    const modo = modoScelta(v);
    const selModo = h('select', { class: 'campo-sel modo', 'aria-label': 'Come cambia da una copia all\'altra', title: 'Come cambia da una copia all\'altra', 'data-k': 'modo' },
      ...MODI_SCELTA.map((m) => h('option', { value: m.v }, m.t)));
    selModo.value = modo;
    selModo.addEventListener('change', () => {
      const lista = modo === 'fisso' ? [(v as Semplice | undefined) ?? primaOpzione()] : modo === 'turno' ? (v as { turno: Semplice[] }).turno : modo === 'caso' ? (v as { caso: Array<[Semplice, number]> }).caso.map(([t]) => t) : (v as { ordine: Array<[number, Semplice]> }).ordine.map(([, t]) => t);
      const nuovo = selModo.value as ModoScelta;
      const due = lista.length >= 2 ? lista : [lista[0] ?? primaOpzione(), lista[0] ?? primaOpzione()];
      if (nuovo === 'fisso') scrivi(lista[0] ?? primaOpzione());
      else if (nuovo === 'turno') scrivi({ turno: due });
      else if (nuovo === 'caso') scrivi({ caso: due.map((t) => [t, 1]) });
      else scrivi({ ordine: due.map((t, i) => [Math.round(((i + 1) / due.length) * 100) / 100, t]) });
    });
    const figli: Node[] = [];
    if (modo === 'fisso') {
      const sel = tendina(o.opzioni, v === undefined ? o.partenza : (v as Semplice), (x) => scrivi(x), 'Scelta');
      sel.dataset.k = 'fisso';
      figli.push(h('div', { class: 'valore-riga' }, selModo, sel));
    } else {
      figli.push(h('div', { class: 'valore-riga' }, selModo));
      const righe = h('div', { class: 'scelta-lista' });
      if (modo === 'turno') {
        const lista = (v as { turno: Semplice[] }).turno;
        lista.forEach((t, i) => {
          const sel = tendina(o.opzioni, t, (x) => scrivi({ turno: lista.map((y, j) => (j === i ? x : y)) }), `Scelta numero ${i + 1}`);
          sel.dataset.k = `t${i}`;
          righe.append(h('div', { class: 'scelta-voce' }, h('span', { class: 'scelta-n' }, `${i + 1}.`), sel,
            lista.length > 1 ? bottone('×', () => scrivi({ turno: lista.filter((_, j) => j !== i) }), 'piccolo', 'Toglie questa voce') : null));
        });
        righe.append(bottone('+ voce', () => scrivi({ turno: [...lista, lista[lista.length - 1] ?? primaOpzione()] }), 'piccolo'));
      } else if (modo === 'caso') {
        const lista = (v as { caso: Array<[Semplice, number]> }).caso;
        const pesi = G.pesiInPercento(v as SceltaS) ?? [];
        lista.forEach(([t, peso], i) => {
          const sel = tendina(o.opzioni, t, (x) => scrivi({ caso: lista.map((y, j) => (j === i ? [x, y[1]] : y)) }), `Scelta numero ${i + 1}`);
          sel.dataset.k = `c${i}`;
          const inPeso = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', value: num(peso), 'aria-label': 'Peso', title: 'Peso: conta rispetto agli altri', 'data-k': `p${i}` });
          inPeso.addEventListener('change', () => scrivi({ caso: lista.map((y, j) => (j === i ? [y[0], Math.max(0, leggiNumero(inPeso.value) ?? 0)] : y)) }));
          righe.append(h('div', { class: 'scelta-voce' }, sel, h('label', { class: 'mini' }, 'peso ', inPeso),
            h('span', { class: 'percento', title: 'Quante copie su cento, in media' }, `${num(pesi[i]?.[1] ?? 0, 0)}%`),
            lista.length > 1 ? bottone('×', () => scrivi({ caso: lista.filter((_, j) => j !== i) }), 'piccolo', 'Toglie questa voce') : null));
        });
        righe.append(bottone('+ voce', () => scrivi({ caso: [...lista, [lista[lista.length - 1]?.[0] ?? primaOpzione(), 1]] }), 'piccolo'));
      } else {
        const lista = (v as { ordine: Array<[number, Semplice]> }).ordine;
        lista.forEach(([fino, t], i) => {
          const sel = tendina(o.opzioni, t, (x) => scrivi({ ordine: lista.map((y, j) => (j === i ? [y[0], x] : y)) }), `Scelta numero ${i + 1}`);
          sel.dataset.k = `o${i}`;
          const inFino = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', value: num(fino * 100, 0), 'aria-label': 'Fino a che punto della fila, in percentuale', 'data-k': `f${i}` });
          inFino.addEventListener('change', () => scrivi({ ordine: lista.map((y, j) => (j === i ? [Math.max(0, Math.min(1, (leggiNumero(inFino.value) ?? 0) / 100)), y[1]] : y)) }));
          righe.append(h('div', { class: 'scelta-voce' }, h('label', { class: 'mini', title: 'Dalla prima copia (0%) all\'ultima (100%)' }, 'fino al ', inFino, ' %'), sel,
            lista.length > 1 ? bottone('×', () => scrivi({ ordine: lista.filter((_, j) => j !== i) }), 'piccolo', 'Toglie questa voce') : null));
        });
        righe.append(bottone('+ voce', () => scrivi({ ordine: [...lista, [1, lista[lista.length - 1]?.[1] ?? primaOpzione()]] }), 'piccolo'));
      }
      figli.push(righe);
    }
    el.replaceChildren(...figli);
    el.classList.toggle('alla-partenza', v === undefined);
    if (dentro && fuoco) (el.querySelector(`[data-k="${fuoco}"]`) as HTMLElement | null)?.focus();
  }

  return {
    el,
    aggiorna(nuovo) {
      const prima = JSON.stringify(v);
      v = nuovo;
      if (el.childElementCount === 0 || JSON.stringify(nuovo) !== prima) costruisci();
    },
  };
}

// ---------------------------------------------------------------------------
// Controlli semplici
// ---------------------------------------------------------------------------

function controlloQuali(scrivi: (v: G.Quali | undefined) => void): Editor<G.Quali> {
  const sel = h('select', { class: 'campo-sel', 'aria-label': 'Quali aperture' },
    ...[['tutte', 'tutte'], ['prima', 'la prima'], ['ultima', "l'ultima"], ['interne', 'quelle in mezzo'], ['pari', 'le pari'], ['dispari', 'le dispari'], ['ogni', 'una ogni N'], ['elenco', 'questi numeri']].map(([v, t]) => h('option', { value: v }, t)));
  const inOgni = h('input', { class: 'campo-n', type: 'text', inputmode: 'numeric', 'aria-label': 'Una ogni quante' });
  const inDa = h('input', { class: 'campo-n', type: 'text', inputmode: 'numeric', 'aria-label': 'A partire dalla numero' });
  const inElenco = h('input', { class: 'campo-testo', type: 'text', placeholder: '1; 3; 4', 'aria-label': 'Numeri delle aperture' });
  const pOgni = h('span', {}, h('label', { class: 'mini' }, 'una ogni ', inOgni), h('label', { class: 'mini' }, ' dalla numero ', inDa));
  const pElenco = h('span', {}, inElenco);
  const el = h('div', { class: 'valore-riga' }, sel, pOgni, pElenco);
  const intero = (i: HTMLInputElement, partenza: number) => Math.max(1, Math.round(leggiNumero(i.value) ?? partenza));
  const manda = () => {
    if (sel.value === 'ogni') scrivi({ ogni: intero(inOgni, 2), da: intero(inDa, 1) });
    else if (sel.value === 'elenco') scrivi(inElenco.value.split(/[;,\s]+/).map(leggiNumero).filter((n): n is number => n !== null).map((n) => Math.round(n)));
    else scrivi(sel.value as G.Quali);
  };
  for (const c of [sel, inOgni, inDa, inElenco]) c.addEventListener('change', manda);
  return {
    el,
    aggiorna(v) {
      const modo = v === undefined ? 'tutte' : typeof v === 'string' ? v : Array.isArray(v) ? 'elenco' : 'ogni';
      const attivo = document.activeElement;
      if (attivo !== sel) sel.value = modo;
      pOgni.hidden = modo !== 'ogni';
      pElenco.hidden = modo !== 'elenco';
      if (v !== undefined && typeof v === 'object' && !Array.isArray(v)) {
        if (attivo !== inOgni) inOgni.value = String(v.ogni);
        if (attivo !== inDa) inDa.value = String(v.da);
      } else if (modo === 'ogni') {
        inOgni.value = '2';
        inDa.value = '1';
      }
      if (Array.isArray(v) && attivo !== inElenco) inElenco.value = v.join('; ');
    },
  };
}

export interface Contesto {
  /** Spessore della penna di prova, in mm: l'asse dello spessore è in millimetri. */
  pennaMm: () => number;
  /** La linea che passa per dei punti di forma. */
  curva: (punti: G.PuntoForma[]) => G.Punto[];
}

/** Il controllo di una riga della scheda. */
export function controllo(riga: Riga, scrivi: (v: unknown) => void, ctx: Contesto): Editor<unknown> {
  const c: Controllo = riga.controllo;
  switch (c.t) {
    case 'valore':
      return controlloValore({
        min: c.min,
        max: c.max,
        intero: c.intero,
        unita: riga.unita,
        partenza: typeof riga.partenza === 'number' ? riga.partenza : 0,
        scrivi,
      }) as Editor<unknown>;
    case 'scelta':
      return controlloScelta({ opzioni: c.opzioni, partenza: riga.partenza as Semplice | undefined, scrivi }) as Editor<unknown>;
    case 'grafico':
      return editorGrafico({
        asseX: c.asseX,
        asseY: c.asseY,
        min: c.min,
        max: c.max,
        per: c.per === -1 ? ctx.pennaMm : undefined,
        unita: riga.unita,
        piatto: c.per === -1 ? 1 : 0,
        scrivi,
      }) as Editor<unknown>;
    case 'punti':
      return editorPunti({ curva: ctx.curva, scrivi }) as Editor<unknown>;
    case 'quali':
      return controlloQuali(scrivi) as Editor<unknown>;
    case 'uno-tra': {
      const el = h('div', { class: 'valore-riga' });
      return {
        el,
        aggiorna(v) {
          if (el.contains(document.activeElement)) return;
          const ora = (v === undefined ? riga.partenza : v) as Semplice | undefined;
          el.replaceChildren(tendina(c.opzioni, ora, (x) => scrivi(x === null ? undefined : x), riga.nome));
          el.classList.toggle('alla-partenza', v === undefined);
        },
      };
    }
    case 'piu-tra': {
      const el = h('div', { class: 'valore-riga piu-tra' });
      return {
        el,
        aggiorna(v) {
          const lista = (v as Semplice[] | undefined) ?? [];
          el.replaceChildren(
            ...c.opzioni.map((x) => {
              const box = h('input', { type: 'checkbox' });
              box.checked = lista.includes(x.v);
              box.addEventListener('change', () => {
                const nuova = c.opzioni.map((y) => y.v).filter((y) => (y === x.v ? box.checked : lista.includes(y)));
                scrivi(nuova.length === 0 ? undefined : nuova);
              });
              return h('label', { class: 'mini' }, box, ` ${x.t}`);
            }),
            ...(lista.length === 0 ? [h('span', { class: 'nota' }, `(${c.vuoto})`)] : []),
          );
        },
      };
    }
    case 'si-no': {
      const box = h('input', { type: 'checkbox', 'aria-label': riga.nome });
      const testo = h('span', {});
      box.addEventListener('change', () => scrivi(box.checked));
      const el = h('label', { class: 'valore-riga si-no' }, box, testo);
      return {
        el,
        aggiorna(v) {
          const ora = v === undefined ? riga.partenza === true : v === true;
          box.checked = ora;
          testo.textContent = ora ? ' sì' : ' no';
          el.classList.toggle('alla-partenza', v === undefined);
        },
      };
    }
    case 'numero': {
      const input = h('input', { class: 'campo-n', type: 'text', inputmode: 'decimal', 'aria-label': riga.nome, placeholder: c.vuoto ?? (typeof riga.partenza === 'number' ? num(riga.partenza) : '') });
      input.addEventListener('change', () => {
        let n = leggiNumero(input.value);
        if (n === null) return scrivi(undefined);
        if (c.intero) n = Math.round(n);
        if (c.min !== undefined) n = Math.max(c.min, n);
        if (c.max !== undefined) n = Math.min(c.max, n);
        scrivi(n);
      });
      const el = h('div', { class: 'valore-riga' }, input, h('span', { class: 'unita' }, riga.unita));
      return {
        el,
        aggiorna(v) {
          if (document.activeElement !== input) input.value = typeof v === 'number' ? num(v) : '';
          el.classList.toggle('alla-partenza', v === undefined);
        },
      };
    }
    case 'testo':
    case 'elenco': {
      const input = h('input', { class: 'campo-testo', type: 'text', 'aria-label': riga.nome, placeholder: c.vuoto ?? '' });
      input.addEventListener('change', () => {
        const t = input.value.trim();
        if (c.t === 'elenco') {
          const lista = t.split(/[;,]+/).map((x) => x.trim()).filter(Boolean);
          scrivi(lista.length === 0 ? undefined : lista);
        } else scrivi(t === '' ? undefined : t);
      });
      const el = h('div', { class: 'valore-riga' }, input);
      return {
        el,
        aggiorna(v) {
          if (document.activeElement !== input) input.value = Array.isArray(v) ? v.join('; ') : typeof v === 'string' ? v : v === undefined ? '' : String(v);
          el.classList.toggle('alla-partenza', v === undefined);
        },
      };
    }
    case 'colore': {
      const input = h('input', { type: 'color', 'aria-label': riga.nome });
      input.addEventListener('input', () => scrivi(input.value));
      const el = h('div', { class: 'valore-riga' }, input);
      return {
        el,
        aggiorna(v) {
          if (document.activeElement !== input) input.value = typeof v === 'string' ? v : String(riga.partenza ?? '#111214');
          el.classList.toggle('alla-partenza', v === undefined);
        },
      };
    }
    default: {
      const el = h('div', { class: 'valore-riga nota' });
      return {
        el,
        aggiorna(v) {
          el.textContent = v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        },
      };
    }
  }
}
