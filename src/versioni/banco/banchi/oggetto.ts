/**
 * Banco OGGETTO: un oggetto della libreria, grande, con le sue aperture
 * (pallini numerati) e i suoi giunti (rombi). Si tocca sul disegno: una
 * linea, un pallino, un rombo. Gli attrezzi: le parti, le regole come frasi
 * (aperture → giunto → che cosa), la regola aperta, il gruppo di aperture
 * toccato, e "attacca a se stesso" in 1:1.
 */

import { grammatica as G } from '../../../core';
import { bottone, h, num } from '../../../prove/kit';
import { coloreDi, etichetteDellaLibreria, nomeCosa, qualiInParole, scheda, type Riga, type Selezione } from '../../../prove/modello';
import { attaccaASeStesso, etichetteDi, nomeLibero } from '../azioni';
import { accendi, aloni, bersaglio, fantasmaDi, fantasmaSu, idLinea, idOggetto, inchiostro, inquadroDi, miniatura, pallini, prese, punta, rombi, suBersaglio, suFantasma, trattiDi, valuta, type Bersaglio } from '../comune';
import { rigaUi, sezione, type RigaViva } from '../controlli';
import { candidatiDi, type Stato } from '../stato';
import { creaVista } from '../vista';
import type { Banco, Contesto } from './tipi';

type Libreria = G.Libreria;

const oggettoDi = (lib: Libreria, id: string): G.Oggetto | null => (lib[id]?.tipo === 'oggetto' ? (lib[id] as G.Oggetto) : null);

const CONTINUITA: Array<{ v: G.Continuita; segno: string; t: string }> = [
  { v: 'spigolo', segno: '◆', t: 'spigolo' },
  { v: 'liscio', segno: '●', t: 'liscio' },
  { v: 'liscio-pari-velocita', segno: '●●', t: 'pari velocità' },
  { v: 'liscio-in-curvatura', segno: '◎', t: 'in curvatura' },
];
const QUALI: Array<{ v: G.Quali; t: string }> = [
  { v: 'tutte', t: 'tutte' },
  { v: 'pari', t: 'pari' },
  { v: 'dispari', t: 'dispari' },
  { v: 'prima', t: 'la prima' },
  { v: 'ultima', t: 'l\'ultima' },
  { v: 'interne', t: 'in mezzo' },
];

function numeriDi(q: G.Quali | undefined, n: number): number[] {
  const tutti = Array.from({ length: n }, (_, i) => i + 1);
  if (q === undefined || q === 'tutte') return tutti;
  if (q === 'pari') return tutti.filter((k) => k % 2 === 0);
  if (q === 'dispari') return tutti.filter((k) => k % 2 === 1);
  if (q === 'prima') return [1];
  if (q === 'ultima') return [n];
  if (q === 'interne') return tutti.slice(1, -1);
  if (Array.isArray(q)) return q;
  return tutti.filter((k) => k >= q.da && (k - q.da) % q.ogni === 0);
}

export function bancoOggetto(ctx: Contesto): Banco {
  const { store } = ctx;
  const vista = creaVista('banco-vista-oggetto');
  const attrezzi = h('div', { class: 'banco-attrezzi' });
  let firma = '';
  let vive: RigaViva[] = [];
  let fant: Libreria | null = null;
  let fantRadice: string | null = null;
  let ultimo: string | null = null;
  let composer = false;

  const selezionata = (st: Stato): Bersaglio | null => {
    const sel = st.selezione;
    if (!sel) return null;
    if (sel.tipo === 'regola') return { t: 'regola', oggetto: sel.id, nome: sel.nome };
    if (sel.tipo === 'gruppo') return { t: 'gruppo', id: sel.id, etichetta: sel.etichetta };
    if (sel.id === st.oggetto) return null;
    return st.libreria[sel.id]?.tipo === 'linea' ? { t: 'linea', id: sel.id } : { t: 'oggetto', id: sel.id };
  };

  // ------------------------------------------------------------------ disegno
  function disegna(st: Stato): void {
    const lib = st.libreria;
    const id = st.oggetto;
    for (const g of Object.values(vista.strato)) g.replaceChildren();
    if (!lib[id]) return;
    const ris = valuta(lib, id, st.seme);
    vista.inquadra(inquadroDi(ris, st.mostraCostruzione, 6), ultimo !== id);
    ultimo = id;
    const px = vista.px();
    const sel = selezionata(st);
    vista.strato.sotto.append(...aloni(lib, ris, sel, px, true), ...aloni(lib, ris, bersaglio(), px));
    const scelti = sel ? new Set(trattiDi(lib, ris, sel).map((t) => t.percorso)) : null;
    vista.strato.inchiostro.append(...inchiostro(st, ris, px, scelti && scelti.size > 0 ? (t) => !scelti.has(t.percorso) : undefined));
    vista.strato.inchiostro.append(...prese(ris, px, (t, ev) => {
      const lid = idLinea(lib, t.linea);
      if (!lid) return;
      store.set({ selezione: { tipo: 'cosa', id: lid }, linea: lid, copia: t.percorso });
      if (ev.detail >= 2) ctx.vai('linea');
    }, (t) => `Linea «${t.linea}»: clic per sceglierla, doppio clic per portarla sul banco Linea`));
    if (fant) vista.strato.fantasma.append(...fantasmaDi(valuta(fant, fantRadice ?? id, st.seme), px));
    const etichettaAccesa = sel?.t === 'gruppo' ? sel.etichetta : sel?.t === 'regola' ? oggettoDi(lib, sel.oggetto)?.regole.find((r) => r.nome === sel.nome)?.dove.etichetta : undefined;
    const b = bersaglio();
    vista.strato.segni.append(...pallini(ris, px, (a) => a.etichetta === etichettaAccesa || (b?.t === 'gruppo' && b.etichetta === a.etichetta && (!b.numeri || b.numeri.includes(a.numero))), (a) => {
      const lid = a.tratto ? idLinea(lib, a.tratto.linea) : undefined;
      if (lid) store.set({ selezione: { tipo: 'gruppo', id: lid, etichetta: a.etichetta }, linea: lid, copia: null });
    }, st.mostraAperture));
    // I rombi sopra i pallini: un giunto si tocca sempre.
    if (st.mostraAperture) {
      vista.strato.maniglie.append(...rombi(ris, px, (g) => sel?.t === 'regola' && g.regola === sel.nome, (g) => {
        const oid = idOggetto(lib, g.oggetto);
        if (oid) store.set({ selezione: { tipo: 'regola', id: oid, nome: g.regola }, copia: g.percorso });
      }));
    }
  }

  // ------------------------------------------------------------------ attrezzi
  function costruisci(st: Stato): void {
    const lib = st.libreria;
    const id = st.oggetto;
    const def = oggettoDi(lib, id);
    vive = [];
    const viva = (r: Riga | undefined, o: Parameters<typeof rigaUi>[2] = {}): HTMLElement | null => {
      if (!r) return null;
      const v = rigaUi(store, r, { apri: ctx.apri, ...o });
      vive.push(v);
      return v.el;
    };
    const fatto: HTMLElement[] = [];
    const oggetti = Object.keys(lib).filter((k) => lib[k].tipo === 'oggetto');
    fatto.push(h('div', { class: 'banco-scelte' }, ...oggetti.map((k) => {
      const b = h('button', { type: 'button', class: `banco-carta${k === id ? ' scelta' : ''}`, title: lib[k].nome },
        miniatura(valuta(lib, k, st.seme), 54, 36, { aperture: true }), h('span', {}, lib[k].nome));
      b.addEventListener('click', () => store.set({ oggetto: k, selezione: { tipo: 'cosa', id: k }, copia: null }));
      return b;
    }), bottone('+ oggetto', () => {
      const nome = nomeLibero(lib, 'Oggetto nuovo');
      const parte = st.linea ?? Object.keys(lib)[0];
      store.modifica((l) => ({ ...l, [nome]: { tipo: 'oggetto', nome, parti: [{ id: 'base', oggetto: parte }], regole: [] } }));
      store.set({ oggetto: nome, selezione: { tipo: 'cosa', id: nome } });
    }, 'banco-carta nuova', 'Un oggetto nuovo fatto della linea che hai in mano')));
    if (!def) {
      attrezzi.replaceChildren(...fatto);
      return;
    }
    const sc = scheda(lib, { tipo: 'cosa', id });
    const righe = sc ? sc.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)) : [];
    const r = (ind: string) => righe.find((x) => x.indirizzo === ind);

    // --- Nome e misura
    fatto.push(h('div', { class: 'banco-nome-cosa', style: `--cosa:${coloreDi('oggetto')}` }, h('span', { class: 'banco-tipo' }, 'Oggetto'), viva(r('oggetto/nome'), { nome: 'nome' }),
      h('span', { class: 'banco-unoauno', title: 'Grande com\'è: niente rimpicciolisce da solo' }, def.grandezza === undefined || def.grandezza === 1 ? '1:1' : 'scala')));
    fatto.push(h('details', { class: 'banco-piu' }, h('summary', {}, 'grandezza, specchio, seme dell\'oggetto'),
      viva(r('oggetto/grandezza')), viva(r('oggetto/specchiato')), viva(r('oggetto/seme')), viva(r('oggetto/etichette')), viva(r('oggetto/ingombro'))));

    // --- Parti
    fatto.push(sezione('Parti', coloreDi('oggetto'),
      h('div', { class: 'banco-scelte' }, ...def.parti.map((p) => {
        const b = h('button', { type: 'button', class: 'banco-carta', title: `parte «${p.id}»: ${nomeCosa(lib, p.oggetto)}` },
          miniatura(valuta(lib, p.oggetto, st.seme), 46, 30), h('span', {}, `${p.id}`));
        b.addEventListener('click', () => ctx.apri({ tipo: 'cosa', id: p.oggetto }));
        punta(b, { t: 'parte', oggetto: id, parte: p.id });
        return b;
      }), (() => {
        const sel = h('select', { class: 'campo-sel azione', 'aria-label': 'Aggiungi una parte' }, h('option', { value: '' }, '+ parte'), ...Object.keys(lib).filter((k) => k !== id).map((k) => h('option', { value: k }, lib[k].nome)));
        sel.addEventListener('change', () => {
          const c = sel.value;
          if (!c) return;
          store.modifica((l) => {
            const d = l[id] as G.Oggetto;
            const pid = nomeLibero(Object.fromEntries(d.parti.map((p) => [p.id, 1])) as unknown as Libreria, c.toLowerCase());
            return { ...l, [id]: { ...d, parti: [...d.parti, { id: pid, oggetto: c, x: 20 * d.parti.length, y: 0 }] } };
          });
        });
        return sel;
      })())));

    // --- Regole come frasi
    const selRegola = st.selezione?.tipo === 'regola' && st.selezione.id === id && def.regole.some((x) => x.nome === (st.selezione as { nome: string }).nome) ? st.selezione.nome : null;
    const frasi = def.regole.map((rg) => {
      const cand = candidatiDi(rg.cosa);
      const pesi = G.pesiInPercento(rg.cosa as G.Scelta<string | null>);
      const come = rg.come ?? {};
      const cont = typeof come.continuita === 'string' ? CONTINUITA.find((c) => c.v === come.continuita)?.segno ?? '◆' : '◆';
      const stacco = come.stacco === true;
      const el = h('button', { type: 'button', class: `banco-frase${rg.nome === selRegola ? ' scelta' : ''}`, 'data-regola': rg.nome },
        h('span', { class: 'banco-frase-nome' }, rg.nome),
        h('span', { class: 'banco-frase-dove', title: 'Dove: aperture' }, `● ${rg.dove.etichetta ?? 'qualsiasi'}`, h('small', {}, ` ${qualiInParole(rg.dove.quali)}`)),
        h('span', { class: 'banco-frase-come', title: 'Come: il giunto' }, stacco ? `${cont}┆` : cont),
        h('span', { class: 'banco-frase-cosa', title: 'Che cosa attacca' }, ...cand.slice(0, 4).map((c, i) => h('span', { class: 'banco-frase-cand' },
          c ? miniatura(valuta(lib, c, st.seme), 30, 22) : h('span', { class: 'banco-niente' }, '∅'),
          pesi ? h('small', {}, `${Math.round(pesi[i][1])}%`) : null)), cand.length > 4 ? h('small', {}, `+${cand.length - 4}`) : null),
        rg.volte && rg.volte !== 1 ? h('span', { class: 'banco-frase-volte' }, `×${typeof rg.volte === 'number' ? rg.volte : '…'}`) : null);
      el.addEventListener('click', () => store.set({ selezione: rg.nome === selRegola ? { tipo: 'cosa', id } : { tipo: 'regola', id, nome: rg.nome }, copia: null }));
      punta(el, { t: 'regola', oggetto: id, nome: rg.nome });
      return el;
    });
    fatto.push(sezione('Regole', coloreDi('regola'),
      ...frasi,
      def.regole.length === 0 ? h('p', { class: 'banco-muto' }, '—') : null,
      selRegola ? regolaAperta(st, id, selRegola, viva) : null,
      h('div', { class: 'banco-chips' },
        (() => {
          const sel = h('select', { class: 'campo-sel azione', 'aria-label': 'Aggiungi una regola' }, h('option', { value: '' }, '+ regola: attacca…'), ...Object.keys(lib).map((k) => h('option', { value: k }, lib[k].nome)));
          sel.addEventListener('change', () => {
            const c = sel.value;
            if (!c) return;
            const nome = nomeLibero(Object.fromEntries(def.regole.map((x) => [x.nome, 1])) as unknown as Libreria, 'regola');
            const etichetta = etichetteDi(lib, id).find((e) => e !== 'inizio') ?? 'fine';
            store.modifica((l) => ({ ...l, [id]: { ...(l[id] as G.Oggetto), regole: [...(l[id] as G.Oggetto).regole, { nome, dove: { etichetta }, cosa: c, come: { angolo: 35 } }] } }));
            store.set({ selezione: { tipo: 'regola', id, nome } });
          });
          return sel;
        })(),
        bottone('⟲ attacca a se stesso', () => {
          composer = !composer;
          firma = '';
          ctx.ridisegnaAttrezzi();
        }, `banco-tasto${composer ? ' acceso' : ''}`, 'Un oggetto nuovo: questo, con se stesso attaccato alle sue aperture, 1:1')),
      composer ? suSeStesso(st, id) : null));

    // --- Gruppo di aperture toccato sul disegno
    if (st.selezione?.tipo === 'gruppo') {
      const sel = st.selezione;
      const scG = scheda(lib, sel);
      const righeG = scG ? scG.sezioni[0].blocchi.flatMap((b) => b.righe) : [];
      const ris = valuta(lib, id, st.seme);
      const copia = ris.copie.find((c) => c.id === sel.id)?.percorso;
      fatto.push(sezione(`Aperture «${sel.etichetta}» di ${nomeCosa(lib, sel.id)}`, coloreDi('gruppo'),
        ...righeG.map((rr) => viva(rr, {
          bersaglio: { t: 'gruppo', id: sel.id, etichetta: sel.etichetta },
          sulDisegno: (s2) => (copia ? valuta(s2.libreria, s2.oggetto, s2.seme).valori.find((v) => v.percorso === copia && v.indirizzo === rr.indirizzo) : undefined),
        })),
        h('div', { class: 'banco-chips' }, bottone('forma di questa linea ↗', () => ctx.apri({ tipo: 'cosa', id: sel.id }), 'banco-link'), bottone('giunto e aperture singole ↗', () => ctx.scheda(sel), 'banco-link'))));
    }
    // --- Una linea toccata sul disegno
    if (st.selezione?.tipo === 'cosa' && st.selezione.id !== id && lib[st.selezione.id]) {
      const sel = st.selezione;
      fatto.push(sezione(`${lib[sel.id].tipo === 'linea' ? 'Linea' : 'Oggetto'} «${nomeCosa(lib, sel.id)}»`, coloreDi(lib[sel.id].tipo === 'linea' ? 'linea' : 'oggetto'),
        h('div', { class: 'banco-chips' },
          lib[sel.id].tipo === 'linea' ? bottone('↗ sul banco Linea', () => ctx.apri(sel), 'banco-tasto') : bottone('↗ mettilo sul banco', () => store.set({ oggetto: sel.id }), 'banco-tasto'),
          bottone('tutte le variabili ↗', () => ctx.scheda(sel), 'banco-link'))));
    }
    fatto.push(bottone(`tutte le variabili di «${def.nome}» ↗`, () => ctx.scheda(st.selezione && st.selezione.id === id ? st.selezione : { tipo: 'cosa', id }), 'banco-tutto'));
    attrezzi.replaceChildren(...fatto);
  }

  // ------------------------------------------------------------------ la regola aperta
  function regolaAperta(st: Stato, id: string, nome: string, viva: (r: Riga | undefined, o?: Parameters<typeof rigaUi>[2]) => HTMLElement | null): HTMLElement {
    const lib = st.libreria;
    const def = oggettoDi(lib, id) as G.Oggetto;
    const i = def.regole.findIndex((x) => x.nome === nome);
    const rg = def.regole[i];
    const sc = scheda(lib, { tipo: 'regola', id, nome });
    const tutte = sc ? sc.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)) : [];
    const r = (ind: string) => tutte.find((x) => x.indirizzo === ind);
    const base = `regole/${nome}`;
    const conRegola = (f: (x: G.Regola) => G.Regola) => (l: Libreria): Libreria => {
      const d = l[id] as G.Oggetto;
      return { ...l, [id]: { ...d, regole: d.regole.map((x) => (x.nome === nome ? f(x) : x)) } };
    };
    const ris = valuta(lib, id, st.seme);
    const n = Math.max(0, ...ris.aperture.filter((a) => a.etichetta === rg.dove.etichetta).map((a) => a.n));
    const lineaDelGruppo = ris.aperture.find((a) => a.etichetta === rg.dove.etichetta)?.tratto?.linea;
    const lid = lineaDelGruppo ? idLinea(lib, lineaDelGruppo) : undefined;

    // Dove
    const etichette = etichetteDellaLibreria(lib);
    // Su quale parte: le parti dell'oggetto e ciò che attaccano le altre regole (così si fa una catena: stelo → occhiello → giro).
    const suQuale: Array<{ v: string | undefined; t: string }> = [
      { v: undefined, t: 'su tutte le parti' },
      ...def.parti.map((p) => ({ v: p.id, t: `su «${p.id}»` })),
      ...def.regole.map((x) => ({ v: x.nome, t: x.nome === nome ? '⟲ su ciò che attacca lei stessa' : `→ su ciò che attacca «${x.nome}»` })),
    ];
    const parteOra = typeof rg.dove.parte === 'string' ? rg.dove.parte : undefined;
    const dove = h('div', { class: 'banco-blocco' }, h('h4', {}, '● dove'),
      h('div', { class: 'banco-chips parte' }, ...suQuale.map((q) => {
        const scrivi = conRegola((x) => ({ ...x, dove: { ...x.dove, parte: q.v } }));
        const b = bottone(q.t, () => store.modifica(scrivi), `banco-chip${parteOra === q.v ? ' scelta' : ''}`);
        fantasmaSu(b, () => (parteOra === q.v ? null : scrivi(store.get().libreria)));
        return b;
      })),
      h('div', { class: 'banco-chips' }, ...etichette.map((e) => {
        const b = bottone(e, () => store.modifica(conRegola((x) => ({ ...x, dove: { ...x.dove, etichetta: e } }))), `banco-chip gruppo${rg.dove.etichetta === e ? ' scelta' : ''}`);
        fantasmaSu(b, () => (rg.dove.etichetta === e ? null : conRegola((x) => ({ ...x, dove: { ...x.dove, etichetta: e } }))(store.get().libreria)));
        return b;
      })),
      h('div', { class: 'banco-chips quali' }, ...QUALI.map((q) => {
        const ora = rg.dove.quali ?? 'tutte';
        const b = bottone(q.t, () => store.modifica(conRegola((x) => ({ ...x, dove: { ...x.dove, quali: q.v === 'tutte' ? undefined : q.v } }))), `banco-chip${JSON.stringify(ora) === JSON.stringify(q.v) ? ' scelta' : ''}`);
        if (lid && rg.dove.etichetta) punta(b, { t: 'gruppo', id: lid, etichetta: rg.dove.etichetta, numeri: numeriDi(q.v, n) });
        fantasmaSu(b, () => conRegola((x) => ({ ...x, dove: { ...x.dove, quali: q.v === 'tutte' ? undefined : q.v } }))(store.get().libreria));
        return b;
      })),
      h('details', { class: 'banco-piu' }, h('summary', {}, 'tranne, lato, solo libere, numeri'),
        viva(r(`${base}/dove/quali`)), viva(r(`${base}/dove/tranne`)), viva(r(`${base}/dove/lato`)), viva(r(`${base}/dove/soloLibere`))));

    // Come: il giunto
    const come = rg.come ?? {};
    const contOra = typeof come.continuita === 'string' ? come.continuita : undefined;
    const giunto = h('div', { class: 'banco-blocco giunto' }, h('h4', {}, '◆ come: il giunto'),
      h('div', { class: 'banco-chips' }, ...CONTINUITA.map((c) => {
        const b = bottone(`${c.segno} ${c.t}`, () => store.modifica(conRegola((x) => ({ ...x, come: { ...(x.come ?? {}), continuita: c.v } }))), `banco-chip giunto${contOra === c.v ? ' scelta' : ''}`);
        fantasmaSu(b, () => conRegola((x) => ({ ...x, come: { ...(x.come ?? {}), continuita: c.v } }))(store.get().libreria));
        return b;
      }), (() => {
        const st2 = come.stacco === true;
        const b = bottone(st2 ? '┆ stacca la penna' : '│ senza staccare', () => store.modifica(conRegola((x) => ({ ...x, come: { ...(x.come ?? {}), stacco: !st2 } }))), `banco-chip giunto${st2 ? ' scelta' : ''}`);
        fantasmaSu(b, () => conRegola((x) => ({ ...x, come: { ...(x.come ?? {}), stacco: !st2 } }))(store.get().libreria));
        return b;
      })()),
      viva(r(`${base}/come/distanza`), { bersaglio: { t: 'regola', oggetto: id, nome } }),
      viva(r(`${base}/come/angolo`), { bersaglio: { t: 'regola', oggetto: id, nome } }),
      h('details', { class: 'banco-piu' }, h('summary', {}, 'angolo rispetto a, capo, morbidezza, valori al giunto'),
        ...tutte.filter((x) => x.indirizzo.startsWith(`${base}/come/`) && !['continuita', 'stacco', 'distanza', 'angolo'].some((k) => x.indirizzo === `${base}/come/${k}`) && !x.indirizzo.includes('/passaggi/')).map((x) => viva(x))));

    // Che cosa
    const cand = candidatiDi(rg.cosa);
    const pesi = G.pesiInPercento(rg.cosa as G.Scelta<string | null>);
    const cosa = h('div', { class: 'banco-blocco' }, h('h4', {}, '→ che cosa'),
      h('div', { class: 'banco-scelte' }, ...cand.map((c, k) => {
        const b = h('button', { type: 'button', class: 'banco-carta', title: c ? `${nomeCosa(lib, c)}: apri` : 'niente: l\'apertura resta vuota' },
          c ? miniatura(valuta(lib, c, st.seme), 46, 30) : h('span', { class: 'banco-niente grande' }, '∅'),
          h('span', {}, c ? nomeCosa(lib, c) : 'niente'), pesi ? h('b', { class: 'banco-peso' }, `${Math.round(pesi[k][1])}%`) : null);
        if (c) b.addEventListener('click', () => ctx.apri({ tipo: 'cosa', id: c }));
        return b;
      })),
      viva(r(`${base}/scelta`), { nome: 'scelta' }),
      viva(r(`${base}/volte`), { nome: 'quante volte, in catena' }));

    // Variazione tra le copie: i ritocchi a ciò che attacca (con ± a caso)
    const ritocchi = tutte.filter((x) => x.ritocco && x.indirizzo.startsWith(`${base}/cosa/`));
    const sezRit = sc?.sezioni.find((z) => z.nome.startsWith('Ritocchi'));
    const azRit = sezRit?.blocchi[0]?.azioni[0];
    const variazione = h('div', { class: 'banco-blocco' }, h('h4', {}, '± variazione tra le copie'),
      ...ritocchi.map((x) => viva(x, { bersaglio: { t: 'regola', oggetto: id, nome } })),
      azRit?.opzioni ? (() => {
        const sel = h('select', { class: 'campo-sel azione' }, h('option', { value: '' }, '+ ritocca una variabile di ciò che attacca'), ...azRit.opzioni.map((o) => h('option', { value: String(o.v) }, o.t)));
        sel.addEventListener('change', () => {
          const v = sel.value;
          if (v) store.modifica((l) => azRit.fai(l, v).lib);
        });
        return sel;
      })() : null);

    return h('div', { class: 'banco-regola-aperta', style: `--cosa:${coloreDi('regola')}` },
      h('div', { class: 'banco-chips' }, h('strong', {}, 'regola'), (() => {
        // Il nome della regola: cambiarlo aggiorna anche le regole che partono da ciò che lei attacca.
        const inp = h('input', { type: 'text', class: 'campo-testo banco-nome-regola', value: nome, 'aria-label': 'Nome della regola' });
        inp.addEventListener('change', () => {
          const nuovo = inp.value.trim();
          if (!nuovo || nuovo === nome || def.regole.some((x) => x.nome === nuovo)) {
            inp.value = nome;
            return;
          }
          store.modifica((l) => {
            const d = l[id] as G.Oggetto;
            return { ...l, [id]: { ...d, regole: d.regole.map((x) => ({ ...x, nome: x.nome === nome ? nuovo : x.nome, dove: x.dove.parte === nome ? { ...x.dove, parte: nuovo } : x.dove })) } };
          });
          store.set({ selezione: { tipo: 'regola', id, nome: nuovo } });
        });
        return inp;
      })(), h('span', { class: 'spazio' }),
        bottone('una sola apertura ↗', () => ctx.scheda({ tipo: 'regola', id, nome }), 'banco-link', 'Ritocchi per numero, passaggi sul giunto: la scheda completa'),
        bottone('togli', () => store.modifica((l) => ({ ...l, [id]: { ...(l[id] as G.Oggetto), regole: (l[id] as G.Oggetto).regole.filter((x) => x.nome !== nome) } })), 'banco-link rosso')),
      dove, giunto, cosa, variazione);
  }

  // ------------------------------------------------------------------ attacca a se stesso
  const sss = { etichetta: '', quali: 'pari' as G.Quali, pesoSe: 2, pesoNiente: 1, altro: '' as string, pesoAltro: 0, volte: 2, nome: '' };
  function suSeStesso(st: Stato, id: string): HTMLElement {
    const lib = st.libreria;
    const etichette = etichetteDi(lib, id).filter((e) => e !== 'inizio');
    if (!sss.etichetta || !etichette.includes(sss.etichetta)) sss.etichetta = etichette.find((e) => e !== 'fine') ?? etichette[0] ?? 'fine';
    const opzioni = () => ({
      cosa: id,
      etichetta: sss.etichetta,
      quali: sss.quali,
      scelta: [[id, sss.pesoSe], ...(sss.altro ? [[sss.altro, sss.pesoAltro] as [string, number]] : []), [null, sss.pesoNiente]] as Array<[string | null, number]>,
      volte: sss.volte,
      nome: sss.nome || `${lib[id]?.nome} su se stesso`,
    });
    const rifai = () => {
      firma = '';
      ctx.ridisegnaAttrezzi();
    };
    const numero = (valore: number, min: number, max: number, quando: (n: number) => void, titolo: string) => {
      const i = h('input', { type: 'number', class: 'campo-n', min, max, step: 1, value: valore, 'aria-label': titolo, title: titolo });
      i.addEventListener('change', () => {
        quando(Math.max(min, Math.min(max, Math.round(Number(i.value) || 0))));
        rifai();
      });
      return i;
    };
    const nomeIn = h('input', { type: 'text', class: 'campo-testo', value: sss.nome || `${lib[id]?.nome} su se stesso`, 'aria-label': 'Nome del nuovo oggetto' });
    nomeIn.addEventListener('change', () => (sss.nome = nomeIn.value));
    const crea = bottone('crea', () => {
      const fatto = attaccaASeStesso(store.get().libreria, opzioni());
      store.modifica(() => fatto.lib);
      const st2 = store.get();
      store.set({ oggetto: fatto.id, radice: st2.radice === id ? fatto.id : st2.radice, selezione: { tipo: 'regola', id: fatto.id, nome: 'su se stesso' } });
      composer = false;
      firma = '';
    }, 'banco-tasto acceso grande');
    // Fantasma: si vede il nuovo oggetto al posto di questo, prima del clic.
    crea.addEventListener('pointerenter', () => {
      const fatto = attaccaASeStesso(store.get().libreria, opzioni());
      fant = fatto.lib;
      fantRadice = fatto.id;
      disegna(store.get());
    });
    crea.addEventListener('pointerleave', () => {
      fant = null;
      fantRadice = null;
      disegna(store.get());
    });
    const altroSel = h('select', { class: 'campo-sel', 'aria-label': 'Un\'altra cosa che può capitare' }, h('option', { value: '' }, 'nient\'altro'), ...Object.keys(lib).filter((k) => k !== id).map((k) => h('option', { value: k }, lib[k].nome)));
    altroSel.value = sss.altro;
    altroSel.addEventListener('change', () => {
      sss.altro = altroSel.value;
      if (sss.altro && sss.pesoAltro === 0) sss.pesoAltro = 1;
      rifai();
    });
    const tot = sss.pesoSe + sss.pesoNiente + (sss.altro ? sss.pesoAltro : 0) || 1;
    const pc = (p: number) => `${Math.round((100 * p) / tot)}%`;
    return h('div', { class: 'banco-composer' },
      h('div', { class: 'banco-composer-riga' }, h('span', { class: 'banco-composer-n' }, '● alle aperture'),
        ...etichette.map((e) => bottone(e, () => { sss.etichetta = e; rifai(); }, `banco-chip gruppo${sss.etichetta === e ? ' scelta' : ''}`))),
      h('div', { class: 'banco-composer-riga' }, h('span', { class: 'banco-composer-n' }, 'quali'),
        ...QUALI.slice(0, 3).map((q) => bottone(q.t, () => { sss.quali = q.v; rifai(); }, `banco-chip${sss.quali === q.v ? ' scelta' : ''}`))),
      h('div', { class: 'banco-composer-riga' }, h('span', { class: 'banco-composer-n' }, '→ a caso'),
        h('span', { class: 'banco-carta piccola' }, miniatura(valuta(lib, id, st.seme), 34, 24), h('span', {}, 'se stesso'), numero(sss.pesoSe, 0, 20, (n) => (sss.pesoSe = n), 'Peso di se stesso'), h('b', { class: 'banco-peso' }, pc(sss.pesoSe))),
        h('span', { class: 'banco-carta piccola' }, h('span', { class: 'banco-niente' }, '∅'), h('span', {}, 'niente'), numero(sss.pesoNiente, 0, 20, (n) => (sss.pesoNiente = n), 'Peso di niente'), h('b', { class: 'banco-peso' }, pc(sss.pesoNiente))),
        h('span', { class: 'banco-carta piccola' }, altroSel, sss.altro ? numero(sss.pesoAltro, 0, 20, (n) => (sss.pesoAltro = n), 'Peso dell\'altra cosa') : null, sss.altro ? h('b', { class: 'banco-peso' }, pc(sss.pesoAltro)) : null)),
      h('div', { class: 'banco-composer-riga' }, h('span', { class: 'banco-composer-n' }, 'volte, una dentro l\'altra'), numero(sss.volte, 1, 6, (n) => (sss.volte = n), 'Quante volte'),
        h('span', { class: 'banco-unoauno' }, '1:1')),
      h('div', { class: 'banco-composer-riga' }, h('span', { class: 'banco-composer-n' }, 'nome'), nomeIn, crea));
  }

  suFantasma((l) => {
    if (vista.el.offsetParent === null) return;
    fant = l;
    fantRadice = null;
    disegna(store.get());
  });
  suBersaglio(() => {
    if (vista.el.offsetParent !== null) disegna(store.get());
  });

  return {
    id: 'oggetto',
    vista,
    centro: vista.el,
    attrezzi,
    aggiorna(st) {
      const def = oggettoDi(st.libreria, st.oggetto);
      const sc = def ? scheda(st.libreria, st.selezione?.id === st.oggetto ? st.selezione : { tipo: 'cosa', id: st.oggetto }) : null;
      const f = JSON.stringify([st.oggetto, st.selezione, composer, sss, Object.keys(st.libreria).map((k) => st.libreria[k].nome), def?.parti, def?.regole.map((r) => [r.nome, r.dove, r.cosa, r.come?.continuita, r.come?.stacco, r.volte]),
        sc?.sezioni.map((z) => z.blocchi.map((b) => b.righe.map((r) => r.chiave)))]);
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

export type { Selezione };
void num;
