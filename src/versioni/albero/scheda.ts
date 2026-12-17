/**
 * Albero · la colonna di destra: la scheda della cosa scelta, in sezioni fisse
 * (le stesse, nello stesso ordine, per ogni cosa dello stesso tipo: vengono da
 * `prove/modello.ts`). Accanto a ogni valore un segnetto muto con quattro stati:
 *   ○ partenza (nessuno l'ha scritto)   ● scritto qui (nome in grassetto; clic = torna alla partenza)
 *   ◐ arriva da fuori (barra blu, sotto: da dove; clic = vai lì)   ⚄ guidato (a caso, a turno, per ordine, a passi)
 * Tasto destro sul segnetto: torna alla partenza.
 */

import { grammatica as G, type PaperKind, type PaperSheetTone, type PenStrategyId } from '../../core';
import { PEN_PRESETS, PEN_STRATEGY_ORDER } from '../../pen';
import { h, num } from '../../prove/kit';
import { coloreDi, scheda as leggiScheda, valoreInParole, type Azione, type Riga, type Scheda, type Selezione } from '../../prove/modello';
import { controllo, type Editor } from '../../prove/valoreUi';
import type { Ctx } from './contesto';
import { daInParole, daQuestaCosa, eGuidato, rinominaCosa, selezioneDelDa, spiegato } from './motore';
import { campione } from './penne';

export interface Scena {
  disegni: Array<{ id: string; nome: string; gruppo: string }>;
  apri: (id: string) => void;
  esporta: (tipo: 'svg' | 'png') => void;
  salva: () => void;
}

interface RigaViva {
  riga: Riga;
  editor: Editor<unknown>;
  el: HTMLElement;
  segno: HTMLButtonElement;
  da: HTMLElement;
}

const SEGNI = { partenza: '○', cambiata: '●', ereditata: '◐', guidata: '⚄' } as const;
const TITOLI = {
  partenza: 'Valore di partenza: nessuno l\'ha scritto',
  cambiata: 'Scritto qui. Clic: torna alla partenza',
  ereditata: 'Arriva da fuori. Clic: vai dove è scritto',
  guidata: 'Cambia da una copia all\'altra (a caso, a turno, per ordine, a passi). Clic: torna alla partenza',
} as const;

const CARTE: Array<{ v: PaperKind; t: string }> = [
  { v: 'cold-press', t: 'a grana (cold-press)' },
  { v: 'laid', t: 'vergata' },
  { v: 'sketch', t: 'da schizzo' },
  { v: 'smooth', t: 'liscia' },
  { v: 'raw-rice', t: 'di riso' },
];
const TONI: Array<{ v: PaperSheetTone; t: string; c: string }> = [
  { v: 'white', t: 'bianca', c: '#ffffff' },
  { v: 'cotton', t: 'cotone', c: '#f6f1e6' },
  { v: 'bristol', t: 'bristol', c: '#fbfaf5' },
  { v: 'kraft', t: 'kraft', c: '#c9a878' },
  { v: 'slate', t: 'lavagna', c: '#1f242e' },
];

/** Quali sezioni sono aperte, per tipo di cosa: la stessa scelta vale per tutte le cose dello stesso tipo. */
const APERTE = new Map<string, Set<string>>();
/** Le sezioni aperte all'inizio: quelle dove si mettono le mani più spesso. Il nome sta già nel titolo. */
const DI_PARTENZA: Record<string, string[]> = {
  linea: ['Forma', 'Passaggi'],
  oggetto: ['Parti', 'Regole'],
  regola: ['Dove', 'Cosa', 'Come: il giunto, secondo gradino'],
  gruppo: ['Gruppo di aperture'],
};
const apertaDi = (cosa: string, sezione: string, _prima: boolean): boolean => {
  const s = APERTE.get(cosa);
  return s ? s.has(sezione) : (DI_PARTENZA[cosa] ?? []).includes(sezione);
};

export function creaScheda(ctx: Ctx, scena: Scena, contesto: { pennaMm: () => number; curva: (p: G.PuntoForma[]) => G.Punto[] }): { el: HTMLElement; aggiorna: () => void } {
  const testa = h('div', { class: 'albero-scheda-testa' });
  const cerca = h('input', { type: 'search', placeholder: 'cerca un valore', 'aria-label': 'Cerca un valore' });
  const soloCambiati = h('button', { class: 'albero-bt', type: 'button', title: 'Mostra solo i valori scritti (non alla partenza)' }, '● solo scritti');
  const filtri = h('div', { class: 'albero-filtri' }, cerca, soloCambiati);
  const corpo = h('div', { class: 'albero-corpo-scheda' });
  const el = h('section', { class: 'albero-dx', 'aria-label': 'Scheda' }, testa, corpo);
  let firma = '';
  let vive = new Map<string, RigaViva>();

  cerca.addEventListener('input', () => ctx.cambiaVista({ cerca: cerca.value }));
  soloCambiati.addEventListener('click', () => ctx.cambiaVista({ soloCambiati: !ctx.vista.soloCambiati }));

  const esegui = (a: Azione, scelta?: string) => {
    const prima = ctx.store.get();
    const fatto = a.fai(prima.libreria, scelta);
    if (fatto.lib !== prima.libreria) ctx.store.modifica(() => fatto.lib);
    if (fatto.selezione) ctx.scegli(fatto.selezione);
    else if (prima.selezione && !fatto.lib[prima.selezione.id]) ctx.scegli({ tipo: 'cosa', id: prima.radice });
  };
  const tasto = (a: Azione): HTMLElement => {
    if (!a.opzioni) {
      const b = h('button', { class: 'albero-bt', type: 'button', title: a.titolo ?? '' }, a.nome);
      b.addEventListener('click', () => esegui(a));
      return b;
    }
    const sel = h('select', { class: 'campo-sel', 'aria-label': a.nome, title: a.titolo ?? '' }, h('option', { value: '' }, a.nome), ...a.opzioni.map((o) => h('option', { value: String(o.v) }, o.t)));
    sel.addEventListener('change', () => {
      if (sel.value) esegui(a, sel.value);
      sel.value = '';
    });
    return sel;
  };

  /** Il valore che vale sulla copia scelta, e dove è scritto. */
  const sullaCopia = (sel: Selezione, riga: Riga): G.ValoreSpiegato | undefined => {
    const ris = ctx.ris();
    const copia = ctx.copia();
    if (!copia) return undefined;
    if (sel.tipo === 'regola') {
      const m = /^regole\/[^/]+\/come\/(.+)$/.exec(riga.indirizzo);
      return m ? spiegato(ris, copia, `giunto/${m[1]}`) : undefined;
    }
    const sp = spiegato(ris, copia, riga.indirizzo);
    return sp && riga.indirizzo.endsWith('/spento') && typeof sp.valore === 'boolean' ? { ...sp, valore: !sp.valore } : sp;
  };

  function stato(sel: Selezione, riga: Riga): { p: keyof typeof SEGNI; sp?: G.ValoreSpiegato; fuori: boolean } {
    const lib = ctx.store.get().libreria;
    const v = riga.leggi(lib);
    const sp = sullaCopia(sel, riga);
    let fuori = false;
    if (sp) {
      if (sel.tipo === 'regola') {
        const def = lib[sel.id];
        fuori = sp.gradino === 'copia' || (sp.da !== 'partenza' && !sp.da.startsWith(`Oggetto «${def?.nome}», regola «${sel.nome}»`) && !sp.da.startsWith('Linea «'));
        if (sp.da.startsWith('Linea «') && v === undefined) fuori = true;
      } else fuori = !daQuestaCosa(lib, sel.id, sp.da);
    }
    if (v !== undefined && eGuidato(v)) return { p: 'guidata', sp, fuori };
    if (v !== undefined && riga.controllo.t !== 'nota') return { p: 'cambiata', sp, fuori };
    if (fuori) return { p: 'ereditata', sp, fuori };
    return { p: 'partenza', sp, fuori };
  }

  function costruisci(sel: Selezione, s: Scheda): void {
    vive = new Map();
    const lib = ctx.store.get().libreria;
    const ris = ctx.ris();
    const def = lib[sel.id];
    const quante = sel.tipo === 'regola' ? ris.giunti.filter((g) => g.regola === sel.nome && g.oggetto === def?.nome).length : ris.copie.filter((c) => c.id === sel.id).length;
    const nome = h('input', { value: sel.tipo === 'regola' ? sel.nome : sel.tipo === 'gruppo' ? sel.etichetta : def?.nome ?? '', 'aria-label': 'Nome' });
    nome.addEventListener('change', () => rinomina(sel, nome.value.trim()));
    nome.addEventListener('keydown', (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') nome.blur();
    });
    const dove = sel.tipo === 'cosa' ? '' : ` di ${def?.nome ?? sel.id}`;
    testa.replaceChildren(
      h('div', { class: 'albero-tipo', style: `--cosa:${coloreDi(s.cosa)}` }, s.tipo, h('span', { style: 'color:var(--grigio);font-weight:400' }, `${dove} · ${quante === 0 ? 'non è sul foglio' : quante === 1 ? '1 sul foglio' : `${quante} sul foglio`}`)),
      h('div', { class: 'albero-titolo' }, nome),
      h('div', { class: 'albero-frase' }, s.frase),
      s.azioni.length > 0 ? h('div', { class: 'albero-azioni' }, ...s.azioni.map(tasto)) : '',
      filtri,
    );
    soloCambiati.classList.toggle('acceso', ctx.vista.soloCambiati);
    if (document.activeElement !== cerca) cerca.value = ctx.vista.cerca;
    const parola = ctx.vista.cerca.trim().toLowerCase();
    const sezioni: HTMLElement[] = [];
    s.sezioni.forEach((z, iz) => {
      const conta = z.blocchi.reduce((n, b) => n + b.righe.filter((r) => r.controllo.t !== 'nota' && r.leggi(lib) !== undefined).length, 0);
      const filtrando = parola !== '' || ctx.vista.soloCambiati;
      const aperta = filtrando || apertaDi(s.cosa, z.nome, iz === 0 || (s.cosa === 'regola' && iz <= 1));
      const corpoSez = h('div', { class: 'albero-sez-corpo' });
      let visibili = 0;
      if (aperta) {
        for (const b of z.blocchi) {
          const righe: HTMLElement[] = [];
          for (const r of b.righe) {
            if (parola && !`${r.nome} ${r.indirizzo}`.toLowerCase().includes(parola)) continue;
            const st = stato(sel, r);
            if (ctx.vista.soloCambiati && st.p === 'partenza') continue;
            righe.push(rigaViva(sel, r));
            visibili++;
          }
          const titolo = b.titolo ? h('div', { class: 'albero-blocco-titolo' }) : null;
          if (titolo && b.titolo) {
            const t = h('span', { class: b.apri ? 'albero-apri' : '', title: b.apri ? 'Apri la sua scheda' : '' }, b.titolo);
            if (b.apri) t.addEventListener('click', () => ctx.scegli(b.apri as Selezione));
            titolo.append(t, ...b.azioni.map(tasto));
          }
          if (righe.length === 0 && (filtrando || !titolo)) continue;
          corpoSez.append(h('div', { class: 'albero-blocco', style: `--cosa:${b.cosa ? coloreDi(b.cosa) : 'transparent'}` }, titolo, ...righe));
        }
        if (!filtrando && z.azioni.length > 0) corpoSez.append(h('div', { class: 'albero-azioni' }, ...z.azioni.map(tasto)));
      }
      if (filtrando && visibili === 0) return;
      const testaSez = h('div', { class: 'albero-sez-testa', role: 'button', 'aria-expanded': aperta ? 'true' : 'false', 'data-sezione': z.nome },
        h('span', { class: 'albero-freccia' }, aperta ? '▾' : '▸'), z.nome, h('span', { class: 'albero-cambiati' }, conta > 0 ? `· ${conta} scritt${conta === 1 ? 'o' : 'i'}` : ''));
      testaSez.addEventListener('click', () => {
        const set = APERTE.get(s.cosa) ?? new Set(s.sezioni.filter((x, k) => apertaDi(s.cosa, x.nome, k === 0 || (s.cosa === 'regola' && k <= 1))).map((x) => x.nome));
        if (aperta) set.delete(z.nome);
        else set.add(z.nome);
        APERTE.set(s.cosa, set);
        firma = '';
        aggiorna();
      });
      sezioni.push(h('div', { class: 'albero-sez', style: `--cosa:${coloreDi(z.cosa)}` }, testaSez, aperta ? corpoSez : ''));
    });
    corpo.replaceChildren(...sezioni);
  }

  function rigaViva(sel: Selezione, r: Riga): HTMLElement {
    const editor = controllo(r, (v) => {
      ctx.store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, v), r.chiave);
      // Il nome di un gruppo di aperture cambia: la scheda segue il gruppo col suo nome nuovo.
      const sel = ctx.store.get().selezione;
      if (sel?.tipo === 'gruppo' && /^aperture\/[^/]+\/etichetta$/.test(r.indirizzo) && typeof v === 'string' && v.trim()) ctx.scegli({ ...sel, etichetta: v.trim() });
    }, contesto);
    const segno = h('button', { class: 'albero-segnetto', type: 'button' }) as HTMLButtonElement;
    const da = h('div', { class: 'albero-riga-da' });
    const chi = r.chi ? h('span', { class: 'albero-chi', style: `background:${r.chi.da === 'gio' ? 'var(--gio)' : r.chi.da === 'foto' ? 'var(--foto)' : 'var(--agente)'}`, title: G.chiInParole(r.chi) }, r.chi.da === 'gio' ? `Gio ${r.chi.messaggi.map((n) => `#${n}`).join(' ')}` : r.chi.da) : null;
    const el = h('div', { class: 'albero-riga', 'data-indirizzo': r.indirizzo, title: r.nota ?? '' },
      segno,
      h('div', { class: 'albero-riga-nome' }, r.nome, r.unita && r.unita.length <= 3 ? h('span', { style: 'font-weight:400' }, ` ${r.unita}`) : '', chi),
      h('div', { class: 'albero-riga-ctl' }, editor.el),
      da);
    const reset = () => {
      if (!r.obbligata) ctx.store.modifica((l) => (vive.get(r.chiave)?.riga ?? r).scrivi(l, undefined));
    };
    segno.addEventListener('click', () => {
      const st = stato(sel, r);
      if (st.p === 'ereditata' && st.sp) {
        const dove = selezioneDelDa(ctx.store.get().libreria, st.sp.da);
        if (dove) ctx.scegli(dove, ctx.copia());
      } else if (st.p === 'cambiata' || st.p === 'guidata') reset();
    });
    segno.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      reset();
    });
    da.addEventListener('click', () => {
      const st = stato(sel, r);
      const dove = st.sp ? selezioneDelDa(ctx.store.get().libreria, st.sp.da) : null;
      if (dove) ctx.scegli(dove, ctx.copia());
    });
    el.addEventListener('pointerenter', () => ctx.accendi({ cosa: sel.id, indirizzo: r.indirizzo, regola: sel.tipo === 'regola' ? { oggetto: sel.id, nome: sel.nome } : undefined }));
    el.addEventListener('pointerleave', () => ctx.accendi(null));
    vive.set(r.chiave, { riga: r, editor, el, segno, da });
    return el;
  }

  function rinfresca(sel: Selezione): void {
    const lib = ctx.store.get().libreria;
    for (const v of vive.values()) {
      const val = v.riga.leggi(lib);
      v.editor.aggiorna(val);
      const st = stato(sel, v.riga);
      v.segno.textContent = SEGNI[st.p];
      v.segno.className = `albero-segnetto ${st.p}`;
      v.segno.title = TITOLI[st.p];
      v.el.classList.toggle('cambiata', st.p === 'cambiata' || st.p === 'guidata');
      v.el.classList.toggle('ereditata', st.fuori);
      v.el.classList.toggle('ferma', !!v.riga.ferma);
      if (v.riga.ferma) v.el.title = v.riga.ferma;
      if (st.fuori && st.sp) {
        const valore = typeof st.sp.valore === 'number' ? num(st.sp.valore) : String(st.sp.valore);
        const scritto = st.p === 'cambiata' || st.p === 'guidata';
        v.da.hidden = false;
        v.da.textContent = `${scritto ? 'ma qui vale' : 'qui vale'} ${valore}${v.riga.unita && v.riga.unita.length <= 3 ? ` ${v.riga.unita}` : ''} · scritto in ${daInParole(st.sp.da)} ↗`;
        v.da.style.color = scritto ? 'var(--rosso)' : '';
      } else if (st.p === 'guidata' && st.sp) {
        v.da.hidden = false;
        v.da.style.color = 'var(--grigio)';
        v.da.textContent = `${valoreInParole(val, v.riga.unita)} · su questa copia ${typeof st.sp.valore === 'number' ? num(st.sp.valore) : String(st.sp.valore)}`;
      } else v.da.hidden = true;
    }
  }

  function rinomina(sel: Selezione, nuovo: string): void {
    if (!nuovo) return;
    ctx.store.modifica((l) => {
      const def = l[sel.id];
      if (!def) return l;
      if (sel.tipo === 'cosa') return l;
      if (sel.tipo === 'regola' && def.tipo === 'oggetto') {
        if (def.regole.some((r) => r.nome === nuovo)) return l;
        return {
          ...l,
          [sel.id]: {
            ...def,
            regole: def.regole.map((r) => ({ ...(r.nome === sel.nome ? { ...r, nome: nuovo } : r), dove: r.dove.parte === sel.nome ? { ...r.dove, parte: nuovo } : r.dove })),
          },
        };
      }
      if (sel.tipo === 'gruppo' && def.tipo === 'linea') {
        return { ...l, [sel.id]: { ...def, aperture: (def.aperture ?? []).map((g) => (g.etichetta === sel.etichetta ? { ...g, etichetta: nuovo } : g)) } };
      }
      return l;
    });
    if (sel.tipo === 'cosa') {
      const st = ctx.store.get();
      const fatto = rinominaCosa(st.libreria, sel.id, nuovo);
      ctx.store.modifica(() => fatto.lib);
      ctx.store.set({ radice: st.radice === sel.id ? fatto.id : st.radice, selezione: { tipo: 'cosa', id: fatto.id }, copia: null });
    }
    if (sel.tipo === 'regola') ctx.scegli({ ...sel, nome: nuovo });
    if (sel.tipo === 'gruppo') ctx.scegli({ ...sel, etichetta: nuovo });
  }

  // --- la scheda della scena ----------------------------------------------------
  function costruisciScena(): void {
    vive = new Map();
    const st = ctx.store.get();
    const lib = st.libreria;
    const v = ctx.vista;
    testa.replaceChildren(
      h('div', { class: 'albero-tipo', style: '--cosa:var(--scena)' }, 'Scena'),
      h('div', { class: 'albero-titolo' }, 'Foglio'),
      h('div', { class: 'albero-frase' }, 'Che cosa c\'è sul foglio, con che penna e su che carta, e come esce.'),
    );
    const rigaS = (nome: string, ctl: Node, p: keyof typeof SEGNI = 'partenza') =>
      h('div', { class: `albero-riga${p === 'cambiata' ? ' cambiata' : ''}` }, h('span', { class: `albero-segnetto ${p}` }, SEGNI[p]), h('div', { class: 'albero-riga-nome' }, nome), h('div', { class: 'albero-riga-ctl' }, ctl));
    const sez = (nome: string, ...righe: Node[]) => h('div', { class: 'albero-sez', style: '--cosa:var(--scena)' }, h('div', { class: 'albero-sez-testa' }, h('span', { class: 'albero-freccia' }, '▾'), nome), h('div', { class: 'albero-sez-corpo' }, ...righe));

    const selD = h('select', { class: 'campo-sel', 'aria-label': 'Disegno' });
    let gruppo = '';
    let og: HTMLOptGroupElement | null = null;
    for (const d of scena.disegni) {
      if (d.gruppo !== gruppo) {
        gruppo = d.gruppo;
        og = h('optgroup', { label: gruppo }) as HTMLOptGroupElement;
        selD.append(og);
      }
      og?.append(h('option', { value: d.id }, d.nome));
    }
    selD.value = st.esempio;
    selD.addEventListener('change', () => scena.apri(selD.value));
    const selR = h('select', { class: 'campo-sel', 'aria-label': 'Sul foglio' }, ...Object.keys(lib).map((k) => h('option', { value: k }, `${lib[k].nome}`)));
    selR.value = st.radice;
    selR.addEventListener('change', () => ctx.store.set({ radice: selR.value, selezione: { tipo: 'cosa', id: selR.value }, copia: null }, { storia: true }));
    const inSeme = h('input', { class: 'campo-testo', value: st.seme, 'aria-label': 'Seme', style: 'width:90px' });
    inSeme.addEventListener('change', () => ctx.store.set({ seme: inSeme.value.trim() || 'a' }, { storia: true }));
    inSeme.addEventListener('keydown', (ev) => ev.stopPropagation());
    const dado = h('button', { class: 'albero-bt', type: 'button', title: 'Un altro seme: le regole restano, il caso cambia' }, '⚄ altro');
    dado.addEventListener('click', () => ctx.store.set({ seme: Math.random().toString(36).slice(2, 7) }, { storia: true }));
    const salva = h('button', { class: 'albero-bt', type: 'button', title: 'Copia la libreria come dati (per salvarla nella cartella della versione)' }, '⧉ copia i dati');
    salva.addEventListener('click', () => scena.salva());

    // Penna e carta.
    const penne = h('div', { class: 'albero-penne' });
    const voce = (id: PenStrategyId | null) => {
      const b = h('button', { class: `albero-penna${v.penna === id ? ' scelta' : ''}`, type: 'button', title: id ? PEN_PRESETS[id].label : 'Ogni linea con la penna scritta nella sua scheda', 'data-penna': id ?? '' });
      const tela = h('canvas', { width: 150, height: 44 });
      b.append(tela, h('span', {}, id ? PEN_PRESETS[id].shortLabel ?? id : 'quella di ogni linea'));
      if (id) campione(tela, id, v.carta);
      b.addEventListener('click', () => ctx.cambiaVista({ penna: id, inchiostro: true }));
      return b;
    };
    penne.append(voce(null), ...PEN_STRATEGY_ORDER.map((p) => voce(p)));
    const ink = h('button', { class: `albero-bt${v.inchiostro ? ' acceso' : ''}`, type: 'button' }, v.inchiostro ? '● inchiostro vero' : '○ segno veloce');
    ink.addEventListener('click', () => ctx.cambiaVista({ inchiostro: !v.inchiostro }));
    const selCarta = h('select', { class: 'campo-sel', 'aria-label': 'Carta' }, ...CARTE.map((c) => h('option', { value: c.v }, c.t)));
    selCarta.value = v.carta.paper.kind ?? 'cold-press';
    selCarta.addEventListener('change', () => ctx.cambiaVista({ carta: { ...v.carta, paper: { ...v.carta.paper, kind: selCarta.value as PaperKind } }, inchiostro: true }));
    const toni = h('div', { class: 'albero-scelte-grafico' }, ...TONI.map((t) => {
      const b = h('button', { type: 'button', class: v.carta.sheetTone === t.v ? 'scelto' : '', title: t.t }, h('span', { style: `display:inline-block;width:10px;height:10px;border-radius:2px;border:1px solid #999;background:${t.c};margin-right:4px` }), t.t);
      // Su lavagna l'inchiostro nero non si vede: si passa ai colori degli strumenti (CLAUDE.md regola 2).
      b.addEventListener('click', () => ctx.cambiaVista({ carta: { ...v.carta, sheetTone: t.v, monocromo: t.v === 'slate' ? false : v.carta.monocromo }, inchiostro: true }));
      return b;
    }));
    const mono = h('button', { class: `albero-bt${v.carta.monocromo ? ' acceso' : ''}`, type: 'button', title: 'Inchiostro nero o i colori veri degli strumenti' }, v.carta.monocromo ? 'nero' : 'colori degli strumenti');
    mono.addEventListener('click', () => ctx.cambiaVista({ carta: { ...v.carta, monocromo: !v.carta.monocromo } }));

    const svg = h('button', { class: 'albero-bt', type: 'button' }, '↓ SVG (vettore)');
    svg.addEventListener('click', () => scena.esporta('svg'));
    const png = h('button', { class: 'albero-bt', type: 'button' }, '↓ PNG (inchiostro)');
    png.addEventListener('click', () => scena.esporta('png'));

    corpo.replaceChildren(
      sez('Disegno', rigaS('disegno', selD), rigaS('sul foglio', selR, 'cambiata'), rigaS('seme', h('div', { class: 'valore-riga' }, inSeme, dado), st.seme === 'a' ? 'partenza' : 'cambiata'), rigaS('dati', salva)),
      sez('Penna e carta', rigaS('come si vede', ink, v.inchiostro ? 'cambiata' : 'partenza'), rigaS('penna del foglio', penne, v.penna ? 'cambiata' : 'partenza'), rigaS('carta', selCarta), rigaS('tono', toni, v.carta.sheetTone === 'white' ? 'partenza' : 'cambiata'), rigaS('inchiostro', mono)),
      sez('Uscita', rigaS('vettore', svg), rigaS('immagine', png)),
    );
  }

  function aggiorna(): void {
    const st = ctx.store.get();
    const sel = st.selezione;
    document.querySelector('.albero')?.classList.toggle('mostra-chi', ctx.vista.mostraChi);
    if (sel === null) {
      const f = `scena|${st.esempio}|${st.radice}|${st.seme}|${JSON.stringify(ctx.vista.carta)}|${ctx.vista.penna}|${ctx.vista.inchiostro}|${Object.keys(st.libreria).join(',')}`;
      if (f !== firma) {
        firma = f;
        costruisciScena();
      }
      return;
    }
    const s = leggiScheda(st.libreria, sel);
    if (!s) {
      corpo.replaceChildren(h('div', { class: 'albero-scheda-vuota' }, 'Questa cosa non c\'è più.'));
      firma = '';
      return;
    }
    const chiavi = s.sezioni.map((z) => `${z.nome}:${z.blocchi.map((b) => `${b.titolo ?? ''}[${b.righe.map((r) => r.chiave).join(',')}]`).join(';')}`).join('|');
    const f = `${JSON.stringify(sel)}|${ctx.copia()}|${chiavi}|${s.titolo}|${ctx.vista.cerca}|${ctx.vista.soloCambiati}|${[...(APERTE.get(s.cosa) ?? [])].join(',')}`;
    if (f !== firma) {
      firma = f;
      costruisci(sel, s);
    } else {
      // Le righe sono le stesse: si aggiornano sul posto (chi sta trascinando un cursore non lo perde).
      const nuove = new Map(s.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)).map((r) => [r.chiave, r]));
      for (const [k, v] of vive) {
        const r = nuove.get(k);
        if (r) v.riga = r;
      }
    }
    rinfresca(sel);
  }

  return { el, aggiorna };
}
