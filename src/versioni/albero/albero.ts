/**
 * Albero · la colonna di sinistra: le cose con un nome, una dentro l'altra.
 *
 *   Foglio (la scena)
 *     Cascata                         ← l'oggetto sul foglio
 *       Base                          ← una parte
 *         ◦ «attacco» 3               ← un gruppo di aperture: ci si lascia cadere una cosa
 *       ↳ attacca [a turno ▾] alle [tutte ▾] «attacco» di base     ← una regola
 *           Fiore a occhielli …       ← ciò che attacca, a sua volta aperto
 *
 * Ogni ramo ha la sua miniatura viva, quante copie fa sul foglio, si rinomina
 * con un doppio clic, si duplica, e si trascina su un gruppo di aperture per
 * fare una regola nuova. Con Maiuscole si scelgono più cose e se ne fa un oggetto.
 */

import { grammatica as G } from '../../core';
import { h, s } from '../../prove/kit';
import { candidati, coloreDi, nomeLibero, qualiInParole, sceltaInParole, usataDa, type Selezione } from '../../prove/modello';
import { stessaSelezione, type Ctx } from './contesto';
import { apriMenu, type VoceMenu } from './menu';
import { miniatura, rinominaCosa } from './motore';

type Libreria = G.Libreria;

interface Ramo {
  chiave: string;
  tipo: 'scena' | 'linea' | 'oggetto' | 'gruppo' | 'regola';
  id: string;
  /** L'oggetto che contiene questo ramo (per le regole nuove) e la parola che lo nomina lì (id della parte o nome della regola). */
  padre?: string;
  token?: string;
  etichetta?: string;
  regola?: string;
  /** Il peso, se la regola sceglie a caso. */
  peso?: string;
  ciclo?: boolean;
  figli: Ramo[];
  profondita: number;
}

const QUALI: Array<{ v: G.Quali; t: string }> = [
  { v: 'tutte', t: 'tutte' },
  { v: 'pari', t: 'le pari' },
  { v: 'dispari', t: 'le dispari' },
  { v: 'prima', t: 'la prima' },
  { v: 'ultima', t: "l'ultima" },
  { v: 'interne', t: 'quelle in mezzo' },
];

/** Una cosa ne contiene un'altra (come parte o come cosa attaccata), a qualunque profondità? */
export function contiene(lib: Libreria, dentro: string, cerca: string, visti = new Set<string>()): boolean {
  if (dentro === cerca) return true;
  if (visti.has(dentro)) return false;
  visti.add(dentro);
  const def = lib[dentro];
  if (!def || def.tipo !== 'oggetto') return false;
  for (const p of def.parti) if (contiene(lib, p.oggetto, cerca, visti)) return true;
  for (const r of def.regole) for (const c of candidati(r.cosa)) if (c !== null && contiene(lib, c, cerca, visti)) return true;
  return false;
}

export const minuscolo = (t: string): string => t.toLowerCase().replace(/\s+/g, '-');

/**
 * Attacca `cosa` al gruppo di aperture `etichetta` della linea che sta, dentro
 * l'oggetto `padre`, al posto `token`. Se `cosa` contiene già `padre` (attaccare
 * un oggetto a se stesso), la regola nasce in un oggetto nuovo che lo tiene
 * come parte e la ripete in catena, sempre 1:1 (B = A + A + A, mai A dentro A).
 */
export function creaRegola(lib: Libreria, radice: string, cosa: string, padre: string | undefined, token: string | undefined, etichetta: string, linea?: string): { lib: Libreria; radice: string; selezione: Selezione } {
  const ciclo = padre === undefined || contiene(lib, cosa, padre);
  if (!ciclo && padre && lib[padre]?.tipo === 'oggetto') {
    const def = lib[padre] as G.Oggetto;
    const base = minuscolo(lib[cosa]?.nome ?? cosa);
    let nome = base;
    for (let k = 2; def.regole.some((r) => r.nome === nome) || def.parti.some((p) => p.id === nome); k++) nome = `${base}-${k}`;
    const regola: G.Regola = { nome, dove: { ...(token ? { parte: token } : {}), etichetta }, cosa };
    return { lib: { ...lib, [padre]: { ...def, regole: [...def.regole, regola] } }, radice, selezione: { tipo: 'regola', id: padre, nome } };
  }
  // A se stesso: un oggetto nuovo con la cosa come parte e una regola che la ripete su di sé.
  const base = padre ?? linea ?? cosa;
  const nomeNuovo = nomeLibero(lib, `${lib[base]?.nome ?? base} su se stesso`);
  const idParte = minuscolo(lib[base]?.nome ?? base).slice(0, 18) || 'base';
  // Un po' di angolo al giunto: le copie 1:1 non si nascondono una sull'altra lungo la stessa direzione.
  const regola: G.Regola = { nome: 'di nuovo', dove: { parte: idParte, etichetta }, cosa, volte: 2, come: { continuita: 'spigolo', angolo: 35 } };
  const nuovo: G.Oggetto = { tipo: 'oggetto', nome: nomeNuovo, parti: [{ id: idParte, oggetto: base }], regole: [regola] };
  return { lib: { ...lib, [nomeNuovo]: nuovo }, radice: radice === base ? nomeNuovo : radice, selezione: { tipo: 'regola', id: nomeNuovo, nome: 'di nuovo' } };
}

/** Una regola di un oggetto cambiata con `f`. */
export function cambiaRegola(lib: Libreria, idOgg: string, nome: string, f: (r: G.Regola) => G.Regola): Libreria {
  const def = lib[idOgg];
  if (!def || def.tipo !== 'oggetto') return lib;
  return { ...lib, [idOgg]: { ...def, regole: def.regole.map((x) => (x.nome === nome ? f(x) : x)) } };
}

export function iconaDi(lib: Libreria, id: string, classe = 'albero-icona'): SVGSVGElement {
  const sv = s('svg', { class: classe, viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  sv.append(s('path', { d: miniatura(lib, id), 'stroke-width': 1.3 }));
  return sv;
}

/** Le voci del menu "che cosa attacca" di una regola, con l'anteprima fantasma. */
export function vociCosa(ctx: Ctx, idOgg: string, regola: G.Regola): Array<VoceMenu | string> {
  const lib = ctx.store.get().libreria;
  const anteprima = (f: (r: G.Regola) => G.Regola) => () => ctx.mostraFantasma(cambiaRegola(ctx.store.get().libreria, idOgg, regola.nome, f));
  const applica = (f: (r: G.Regola) => G.Regola) => () => {
    ctx.mostraFantasma(null);
    ctx.store.modifica((l) => cambiaRegola(l, idOgg, regola.nome, f));
  };
  const ora = candidati(regola.cosa);
  const nome = (x: string | null) => (x === null ? 'niente' : lib[x]?.nome ?? x);
  const cose = Object.keys(lib);
  const voci: Array<VoceMenu | string> = ['una cosa sola'];
  for (const c of cose) {
    const f = (r: G.Regola): G.Regola => ({ ...r, cosa: c });
    voci.push({ testo: lib[c].nome, icona: iconaDi(lib, c), scelta: regola.cosa === c, sopra: anteprima(f), fai: applica(f) });
  }
  voci.push({ testo: 'niente (apertura vuota)', sopra: anteprima((r) => ({ ...r, cosa: null })), fai: applica((r) => ({ ...r, cosa: null })) });
  voci.push(`a caso fra ${ora.map(nome).join(', ')} e…`);
  for (const c of [...cose, null]) {
    if (ora.includes(c)) continue;
    const f = (r: G.Regola): G.Regola => ({ ...r, cosa: { caso: [...ora.map((x) => [x, 1] as [string | null, number]), [c, 1]] } });
    voci.push({ testo: `+ ${nome(c)}`, icona: c ? iconaDi(lib, c) : undefined, sopra: anteprima(f), fai: applica(f) });
  }
  voci.push(`a turno: ${ora.map(nome).join(', ')}, poi…`);
  for (const c of cose) {
    const f = (r: G.Regola): G.Regola => ({ ...r, cosa: { turno: [...ora, c] } });
    voci.push({ testo: `+ ${lib[c].nome}`, icona: iconaDi(lib, c), sopra: anteprima(f), fai: applica(f) });
  }
  return voci;
}

export function creaAlbero(ctx: Ctx): { el: HTMLElement; aggiorna: () => void; rivela: (sel: Selezione | null) => void } {
  const rami = h('div', { class: 'albero-rami', role: 'tree', 'aria-label': 'Le cose del disegno' });
  const bOggetto = h('button', { class: 'albero-bt', type: 'button', title: 'Un oggetto nuovo con le cose scelte (Maiuscole + clic) come parti' }, '⊕ oggetto');
  const bLinea = h('button', { class: 'albero-bt', type: 'button', title: 'Una linea nuova' }, '+ linea');
  const piede = h('div', { class: 'albero-piede' }, bLinea, bOggetto);
  const el = h('section', { class: 'albero-sx', 'aria-label': 'Albero' },
    h('div', { class: 'albero-testa' }, h('span', {}, 'le cose, una dentro l\'altra')),
    rami,
    piede);

  const aperti = new Map<string, boolean>();
  let trascinando = false;
  let rinomina: string | null = null;

  bLinea.addEventListener('click', () => {
    const lib = ctx.store.get().libreria;
    const nome = nomeLibero(lib, 'Linea');
    // Appena piegata, così due copie una dopo l'altra non si nascondono una sull'altra.
    const linea: G.Linea = { tipo: 'linea', nome, forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, passaggi: [{ tipo: 'allunga', valori: { di: 2 } }, { tipo: 'piega', valori: { gradi: 60 } }] };
    ctx.store.modifica((l) => ({ ...l, [nome]: linea }));
    rinomina = `id:${nome}`;
    ctx.scegli({ tipo: 'cosa', id: nome });
  });
  bOggetto.addEventListener('click', () => {
    const st = ctx.store.get();
    const lib = st.libreria;
    const scelte = ctx.multi.size > 0 ? [...ctx.multi] : st.selezione?.tipo === 'cosa' ? [st.selezione.id] : [st.radice];
    const nome = nomeLibero(lib, 'Oggetto');
    const presi = new Set<string>();
    const parti: G.Parte[] = scelte.filter((c) => lib[c]).map((c, i) => {
      const b = minuscolo(lib[c].nome).slice(0, 18) || 'parte';
      let id = b;
      for (let k = 2; presi.has(id); k++) id = `${b}-${k}`;
      presi.add(id);
      return { id, oggetto: c, ...(i > 0 ? { x: i * 25 } : {}) };
    });
    const ogg: G.Oggetto = { tipo: 'oggetto', nome, parti, regole: [] };
    ctx.multi.clear();
    ctx.store.modifica((l) => ({ ...l, [nome]: ogg }));
    ctx.store.set({ radice: nome, selezione: { tipo: 'cosa', id: nome }, copia: null });
    rinomina = `id:${nome}`;
    ctx.aggiornaTutto();
  });

  /** Rinomina (anche la chiave nella libreria, con tutti i riferimenti) e tiene la scelta sulla cosa. */
  function rinominaEScegli(id: string, nome: string): void {
    const st = ctx.store.get();
    const fatto = rinominaCosa(st.libreria, id, nome);
    ctx.store.modifica(() => fatto.lib);
    const sel = st.selezione;
    const nuova = sel && sel.id === id ? { ...sel, id: fatto.id } : sel;
    ctx.store.set({ radice: st.radice === id ? fatto.id : st.radice, selezione: nuova, copia: null });
  }

  // --- costruzione dei rami --------------------------------------------------
  function costruisci(lib: Libreria, id: string, chiave: string, profondita: number, antenati: Set<string>, padre?: string, token?: string): Ramo {
    const def = lib[id];
    const ramo: Ramo = { chiave, tipo: def?.tipo ?? 'linea', id, padre, token, figli: [], profondita };
    if (!def) return ramo;
    if (antenati.has(id)) return { ...ramo, ciclo: true };
    const sotto = new Set(antenati).add(id);
    if (def.tipo === 'linea') {
      const gruppi: string[] = [];
      if (def.inizio !== false) gruppi.push('inizio');
      for (const g of def.aperture ?? []) gruppi.push(g.etichetta);
      if (def.fine !== false) gruppi.push('fine');
      ramo.figli = gruppi.map((e) => ({ chiave: `${chiave}/g:${e}`, tipo: 'gruppo', id, etichetta: e, padre, token, figli: [], profondita: profondita + 1 }));
    } else {
      for (const p of def.parti) ramo.figli.push(costruisci(lib, p.oggetto, `${chiave}/p:${p.id}`, profondita + 1, sotto, id, p.id));
      for (const r of def.regole) {
        const pesi = G.pesiInPercento(r.cosa);
        const cand = candidati(r.cosa);
        const vistiQui = new Set<string>();
        const figli: Ramo[] = [];
        cand.forEach((c, k) => {
          if (c === null || vistiQui.has(c)) return;
          vistiQui.add(c);
          const f = costruisci(lib, c, `${chiave}/r:${r.nome}/${c}`, profondita + 2, sotto, id, r.nome);
          if (pesi) f.peso = `${Math.round(pesi[k][1])}%`;
          figli.push(f);
        });
        ramo.figli.push({ chiave: `${chiave}/r:${r.nome}`, tipo: 'regola', id, regola: r.nome, figli, profondita: profondita + 1 });
      }
    }
    return ramo;
  }

  // --- un ramo ---------------------------------------------------------------
  function riga(r: Ramo, lib: Libreria, ris: G.Risultato, sel: Selezione | null): HTMLElement {
    const def = lib[r.id];
    // Mentre si trascina una cosa, tutte le linee mostrano i loro gruppi di aperture: sono i posti dove lasciarla.
    const aperto = (trascinando && r.tipo === 'linea') || (aperti.get(r.chiave) ?? (r.tipo === 'regola' ? r.profondita < 6 : r.tipo !== 'linea' && r.profondita < 4));
    const haFigli = r.figli.length > 0;
    const freccia = h('span', { class: 'albero-freccia' }, haFigli ? (aperto ? '▾' : '▸') : '');
    freccia.addEventListener('click', (ev) => {
      ev.stopPropagation();
      aperti.set(r.chiave, !aperto);
      aggiorna();
    });
    let selQui: Selezione | null = null;
    let cosaColore = 'var(--scena)';
    const corpo: Node[] = [];
    const azioni = h('span', { class: 'albero-azioni-ramo' });
    if (r.tipo === 'scena') {
      corpo.push(h('span', { class: 'albero-segno' }, '▭'), h('span', { class: 'albero-nome' }, 'Foglio ', h('span', { class: 'albero-piccolo' }, '· seme, penna, carta, uscita')));
    } else if (r.tipo === 'gruppo') {
      selQui = { tipo: 'gruppo', id: r.id, etichetta: r.etichetta ?? '' };
      cosaColore = coloreDi('gruppo');
      const n = ris.aperture.filter((a) => a.etichetta === r.etichetta && a.tratto && def && a.tratto.linea === def.nome);
      const libere = n.filter((a) => a.usate < a.capienza).length;
      corpo.push(
        h('span', { class: 'albero-segno', style: 'color:var(--gruppo)' }, '◦'),
        h('span', { class: 'albero-nome', title: 'Trascina qui una cosa per attaccarla a queste aperture' }, `aperture «${r.etichetta}»`),
        h('span', { class: 'albero-quante', title: 'Aperture libere / tutte, sul foglio' }, n.length > 0 ? `${libere}/${n.length} libere` : ''),
      );
    } else if (r.tipo === 'regola') {
      const ogg = def as G.Oggetto;
      const regola = ogg.regole.find((x) => x.nome === r.regola);
      selQui = { tipo: 'regola', id: r.id, nome: r.regola ?? '' };
      cosaColore = coloreDi('regola');
      const copie = ris.giunti.filter((g) => g.regola === r.regola && g.oggetto === ogg.nome).length;
      corpo.push(h('span', { class: 'albero-segno', style: 'color:var(--regola)' }, '↳'));
      corpo.push(regola ? frase(r.id, regola) : h('span', { class: 'albero-nome' }, r.regola ?? ''));
      corpo.push(h('span', { class: 'albero-quante', title: 'Quante cose attacca sul foglio (i rombi rosa dei giunti)' }, h('span', { style: 'color:var(--giunto)' }, '◆'), `${copie}`));
      const togli = h('button', { class: 'albero-mini-bt', type: 'button', title: 'Togli questa regola' }, '✕');
      togli.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ctx.store.modifica((l) => ({ ...l, [r.id]: { ...(l[r.id] as G.Oggetto), regole: (l[r.id] as G.Oggetto).regole.filter((x) => x.nome !== r.regola) } }));
        ctx.scegli({ tipo: 'cosa', id: r.id });
      });
      azioni.append(togli);
    } else {
      selQui = { tipo: 'cosa', id: r.id };
      cosaColore = coloreDi(def?.tipo === 'oggetto' ? 'oggetto' : 'linea');
      const copie = ris.copie.filter((c) => c.id === r.id).length;
      const nome = h('span', { class: 'albero-nome', title: 'Doppio clic: cambia il nome' });
      if (rinomina === r.chiave || rinomina === `id:${r.id}`) {
        rinomina = r.chiave;
        const inp = h('input', { class: 'albero-input-nome', value: def?.nome ?? r.id, 'aria-label': 'Nome' });
        let chiuso = false;
        const fatto = () => {
          if (chiuso) return;
          chiuso = true;
          const v = inp.value.trim();
          rinomina = null;
          if (v && def && v !== def.nome) rinominaEScegli(r.id, v);
          else aggiorna();
        };
        inp.addEventListener('keydown', (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') fatto();
          if (ev.key === 'Escape') {
            chiuso = true;
            rinomina = null;
            aggiorna();
          }
        });
        inp.addEventListener('blur', fatto);
        inp.addEventListener('click', (ev) => ev.stopPropagation());
        nome.append(inp);
        setTimeout(() => {
          inp.focus();
          inp.select();
        }, 0);
      } else {
        nome.append(def?.nome ?? r.id);
        const parte = r.padre && lib[r.padre]?.tipo === 'oggetto' && (lib[r.padre] as G.Oggetto).parti.some((p) => p.id === r.token);
        if (parte && minuscolo(def?.nome ?? '') !== r.token) nome.append(h('span', { class: 'albero-piccolo' }, ` · parte ${r.token}`));
        if (r.peso) nome.append(h('span', { class: 'albero-piccolo' }, ` · ${r.peso}`));
        if (r.ciclo) nome.append(h('span', { class: 'albero-piccolo', title: 'Attacca se stesso: il ramo continua più su' }, ' ↻'));
      }
      nome.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        rinomina = r.chiave;
        aggiorna();
      });
      corpo.push(def ? iconaDi(lib, r.id) : h('span', { class: 'albero-segno' }, '?'), nome, h('span', { class: 'albero-quante', title: 'Copie sul foglio' }, copie > 0 ? `×${copie}` : ''));
      const dup = h('button', { class: 'albero-mini-bt', type: 'button', title: 'Duplica: una cosa nuova uguale, da cambiare senza toccare questa' }, '⧉');
      dup.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const l = ctx.store.get().libreria;
        const nuovo = nomeLibero(l, `${l[r.id].nome} 2`);
        ctx.store.modifica((x) => ({ ...x, [nuovo]: { ...x[r.id], nome: nuovo } }));
        rinomina = `id:${nuovo}`;
        ctx.scegli({ tipo: 'cosa', id: nuovo });
      });
      const solo = h('button', { class: 'albero-mini-bt', type: 'button', title: 'Metti solo questa sul foglio' }, '⌂');
      solo.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ctx.store.set({ radice: r.id, selezione: { tipo: 'cosa', id: r.id }, copia: null }, { storia: true });
      });
      azioni.append(dup, solo);
      if (r.chiave.startsWith('lib/') && usataDa(lib, r.id).length === 0) {
        const via = h('button', { class: 'albero-mini-bt', type: 'button', title: 'Elimina dalla libreria' }, '✕');
        via.addEventListener('click', (ev) => {
          ev.stopPropagation();
          ctx.store.modifica((l) => {
            const { [r.id]: _x, ...resto } = l;
            return resto;
          });
        });
        azioni.append(via);
      }
    }
    const scelto = r.tipo === 'scena' ? sel === null : stessaSelezione(sel, selQui);
    const el = h('div', {
      class: `albero-ramo ${r.tipo}${scelto ? ' scelto' : ''}${ctx.multi.has(r.id) && (r.tipo === 'linea' || r.tipo === 'oggetto') ? ' multi' : ''}`,
      style: `padding-left:${4 + r.profondita * 13}px;--cosa:${cosaColore}`,
      role: 'treeitem',
      'aria-selected': scelto ? 'true' : 'false',
      'data-chiave': r.chiave,
      'data-tipo': r.tipo,
      'data-id': r.id,
      'data-etichetta': r.etichetta,
      'data-regola': r.regola,
    }, freccia, ...corpo, azioni);
    el.addEventListener('click', (ev) => {
      if ((ev.shiftKey || ev.metaKey || ev.ctrlKey) && (r.tipo === 'linea' || r.tipo === 'oggetto')) {
        if (ctx.multi.has(r.id)) ctx.multi.delete(r.id);
        else ctx.multi.add(r.id);
        aggiorna();
        return;
      }
      if (ctx.multi.size > 0) ctx.multi.clear();
      ctx.scegli(selQui);
    });
    el.addEventListener('pointerenter', () => {
      if (trascinando) return;
      if (r.tipo === 'linea' || r.tipo === 'oggetto') ctx.accendi({ cosa: r.id });
      else if (r.tipo === 'regola') ctx.accendi({ regola: { oggetto: r.id, nome: r.regola ?? '' } });
      else if (r.tipo === 'gruppo') ctx.accendi({ cosa: r.id, indirizzo: `aperture/${r.etichetta}` });
    });
    el.addEventListener('pointerleave', () => {
      if (!trascinando) ctx.accendi(null);
    });
    if (r.tipo === 'linea' || r.tipo === 'oggetto') attivaTrascina(el, r.id);
    const box = h('div', { role: 'group' }, el);
    if (aperto) for (const f of r.figli) box.append(riga(f, lib, ris, sel));
    return box;
  }

  /** La regola in una frase, con le parole che si cambiano con un clic (e si provano passandoci sopra). */
  function frase(idOgg: string, regola: G.Regola): HTMLElement {
    const lib = ctx.store.get().libreria;
    const gettone = (testo: string, classe: string, titolo: string, voci: () => Array<VoceMenu | string>) => {
      const g = h('span', { class: `albero-gettone ${classe}`, title: titolo, role: 'button', tabindex: 0 }, testo);
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        apriMenu(g, voci(), () => ctx.mostraFantasma(null));
      });
      return g;
    };
    const anteprima = (f: (r: G.Regola) => G.Regola) => () => ctx.mostraFantasma(cambiaRegola(ctx.store.get().libreria, idOgg, regola.nome, f));
    const applica = (f: (r: G.Regola) => G.Regola) => () => {
      ctx.mostraFantasma(null);
      ctx.store.modifica((l) => cambiaRegola(l, idOgg, regola.nome, f));
    };
    const fisso = regola.cosa === null || typeof regola.cosa !== 'object';
    const modo = fisso ? (regola.cosa === null ? 'niente' : '⇄') : 'turno' in (regola.cosa as object) ? 'a turno ⇄' : 'caso' in (regola.cosa as object) ? 'a caso ⇄' : 'per ordine ⇄';
    const gCosa = gettone(modo, 'cosa', `Che cosa attacca: ${sceltaInParole(regola.cosa, (c) => (c === null ? 'niente' : lib[c]?.nome ?? c))}. Clic: un'altra cosa, a turno o a caso fra più cose`, () => vociCosa(ctx, idOgg, regola));
    const gQuali = gettone(`${regola.dove.tranne ? 'tutte tranne ' : ''}${qualiInParole(regola.dove.quali)}`, '', 'Quali aperture (passa sopra per vedere)', () =>
      QUALI.map((q) => {
        const f = (r: G.Regola): G.Regola => ({ ...r, dove: { ...r.dove, quali: q.v === 'tutte' ? undefined : q.v } });
        return { testo: q.t, scelta: (regola.dove.quali ?? 'tutte') === q.v, sopra: anteprima(f), fai: applica(f) };
      }));
    const etichette = new Set<string>(['inizio', 'fine']);
    for (const d of Object.values(lib)) if (d.tipo === 'linea') for (const g of d.aperture ?? []) etichette.add(g.etichetta);
    const gEtichetta = gettone(regola.dove.etichetta ? `«${regola.dove.etichetta}»` : 'qualsiasi', 'gruppo', 'Quale gruppo di aperture', () =>
      [...etichette].map((e) => {
        const f = (r: G.Regola): G.Regola => ({ ...r, dove: { ...r.dove, etichetta: e } });
        return { testo: `«${e}»`, scelta: regola.dove.etichetta === e, sopra: anteprima(f), fai: applica(f) };
      }));
    const volte = typeof regola.volte === 'number' ? regola.volte : regola.volte ? 2 : 1;
    const gVolte = gettone(volte > 1 ? `×${volte} di fila` : '×1', '', 'Quante volte, una dopo l\'altra (catena)', () =>
      [1, 2, 3, 4, 5, 6, 8, 12].map((n) => {
        const f = (r: G.Regola): G.Regola => ({ ...r, volte: n === 1 ? undefined : n });
        return { testo: n === 1 ? '1 volta' : `${n} di fila`, scelta: volte === n, sopra: anteprima(f), fai: applica(f) };
      }));
    return h('span', { class: 'albero-nome' }, gEtichetta, regola.dove.parte ? ` di ${regola.dove.parte} ` : ' ', gQuali, ' ', gVolte, ' ', gCosa);
  }

  // --- trascinare una cosa su un gruppo di aperture (o su un oggetto) ---------
  function attivaTrascina(el: HTMLElement, id: string): void {
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || (ev.target as HTMLElement).closest('input,button,.albero-gettone')) return;
      const x0 = ev.clientX;
      const y0 = ev.clientY;
      let fantasma: HTMLElement | null = null;
      let sotto: HTMLElement | null = null;
      const nomeDi = (k: string) => ctx.store.get().libreria[k]?.nome ?? k;
      const muovi = (e: PointerEvent) => {
        if (!fantasma && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
        if (!fantasma) {
          trascinando = true;
          aggiorna();
          fantasma = h('div', { class: 'albero-trascina-fantasma' }, `«${nomeDi(id)}» → …`);
          document.body.append(fantasma);
        }
        fantasma.style.left = `${e.clientX + 12}px`;
        fantasma.style.top = `${e.clientY + 8}px`;
        // Vicino al bordo dell'albero, l'albero scorre da solo.
        const rr = rami.getBoundingClientRect();
        if (e.clientX >= rr.left && e.clientX <= rr.right) {
          if (e.clientY < rr.top + 36) rami.scrollTop -= 18;
          else if (e.clientY > rr.bottom - 36) rami.scrollTop += 18;
        }
        const b = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.albero-ramo') as HTMLElement | null;
        const valido = b && (b.dataset.tipo === 'gruppo' || (b.dataset.tipo === 'oggetto' && b.dataset.id !== id)) ? b : null;
        if (sotto !== valido) {
          sotto?.classList.remove('sotto');
          sotto = valido;
          sotto?.classList.add('sotto');
          if (sotto) {
            fantasma.textContent = sotto.dataset.tipo === 'gruppo' ? `attacca «${nomeDi(id)}» alle aperture «${sotto.dataset.etichetta}»` : `metti «${nomeDi(id)}» come parte di «${nomeDi(sotto.dataset.id ?? '')}»`;
            const prova = esito(id, sotto);
            ctx.mostraFantasma(prova ? prova.lib : null);
          } else {
            fantasma.textContent = `«${nomeDi(id)}» → …`;
            ctx.mostraFantasma(null);
          }
        }
      };
      const su = () => {
        window.removeEventListener('pointermove', muovi);
        window.removeEventListener('pointerup', su);
        fantasma?.remove();
        const eraTrascinando = trascinando;
        trascinando = false;
        ctx.mostraFantasma(null);
        if (eraTrascinando && !sotto) aggiorna();
        if (!sotto) return;
        sotto.classList.remove('sotto');
        const fatto = esito(id, sotto);
        if (!fatto) return;
        const st = ctx.store.get();
        ctx.store.modifica(() => fatto.lib);
        if (fatto.radice !== st.radice) ctx.store.set({ radice: fatto.radice });
        ctx.scegli(fatto.selezione);
      };
      window.addEventListener('pointermove', muovi);
      window.addEventListener('pointerup', su);
    });
  }

  /** Che cosa succede lasciando cadere `id` su un ramo. */
  function esito(id: string, sotto: HTMLElement): { lib: Libreria; radice: string; selezione: Selezione } | null {
    const st = ctx.store.get();
    const ramo = trova(ultimoAlbero, sotto.dataset.chiave ?? '');
    if (!ramo) return null;
    if (ramo.tipo === 'gruppo') return creaRegola(st.libreria, st.radice, id, ramo.padre, ramo.token, ramo.etichetta ?? 'fine', ramo.id);
    if (ramo.tipo === 'oggetto') {
      if (contiene(st.libreria, id, ramo.id)) return null;
      const def = st.libreria[ramo.id] as G.Oggetto;
      const b = minuscolo(st.libreria[id].nome).slice(0, 18);
      let pid = b;
      for (let k = 2; def.parti.some((p) => p.id === pid); k++) pid = `${b}-${k}`;
      const parte: G.Parte = { id: pid, oggetto: id, x: def.parti.length * 20 };
      return { lib: { ...st.libreria, [ramo.id]: { ...def, parti: [...def.parti, parte] } }, radice: st.radice, selezione: { tipo: 'cosa', id: ramo.id } };
    }
    return null;
  }

  function trova(r: Ramo | null, chiave: string): Ramo | null {
    if (!r) return null;
    if (r.chiave === chiave) return r;
    for (const f of r.figli) {
      const x = trova(f, chiave);
      if (x) return x;
    }
    return null;
  }

  // --- aggiornare ------------------------------------------------------------
  let ultimoAlbero: Ramo | null = null;
  function aggiorna(): void {
    const st = ctx.store.get();
    const lib = st.libreria;
    const ris = ctx.ris();
    const scroll = rami.scrollTop;
    const radice = costruisci(lib, st.radice, `r/${st.radice}`, 1, new Set());
    const scena: Ramo = { chiave: 'scena', tipo: 'scena', id: '', figli: [radice], profondita: 0 };
    const raggiunte = new Set<string>();
    const segna = (r: Ramo) => {
      if (r.tipo === 'linea' || r.tipo === 'oggetto') raggiunte.add(r.id);
      r.figli.forEach(segna);
    };
    segna(radice);
    const fuori = Object.keys(lib).filter((k) => !raggiunte.has(k)).map((k) => costruisci(lib, k, `lib/${k}`, 1, new Set()));
    ultimoAlbero = { chiave: 'tutto', tipo: 'scena', id: '', figli: [scena, ...fuori], profondita: 0 };
    const nodi: Node[] = [riga(scena, lib, ris, st.selezione)];
    if (fuori.length > 0) {
      nodi.push(h('div', { class: 'albero-sezione-albero' }, 'nella libreria, non sul foglio'));
      for (const f of fuori) {
        if (!aperti.has(f.chiave)) aperti.set(f.chiave, false);
        nodi.push(riga(f, lib, ris, st.selezione));
      }
    }
    rami.replaceChildren(...nodi);
    rami.scrollTop = scroll;
    bOggetto.textContent = ctx.multi.size > 1 ? `⊕ oggetto con ${ctx.multi.size} cose` : '⊕ oggetto';
  }

  /** Apre i rami fino alla cosa scelta e la porta in vista. */
  function rivela(sel: Selezione | null): void {
    if (!sel || !ultimoAlbero) return;
    const cammino: Ramo[] = [];
    const cerca = (r: Ramo, via: Ramo[]): boolean => {
      const qui =
        r.tipo === 'gruppo'
          ? sel.tipo === 'gruppo' && r.id === sel.id && r.etichetta === sel.etichetta
          : r.tipo === 'regola'
            ? sel.tipo === 'regola' && r.id === sel.id && r.regola === sel.nome
            : (r.tipo === 'linea' || r.tipo === 'oggetto') && sel.tipo === 'cosa' && r.id === sel.id;
      if (qui) {
        cammino.push(...via);
        return true;
      }
      return r.figli.some((f) => cerca(f, [...via, r]));
    };
    cerca(ultimoAlbero, []);
    let cambiato = false;
    for (const r of cammino) {
      if (r.chiave === 'tutto' || r.chiave === 'scena') continue;
      if (aperti.get(r.chiave) === false || (aperti.get(r.chiave) === undefined && r.tipo === 'linea')) {
        aperti.set(r.chiave, true);
        cambiato = true;
      }
    }
    if (cambiato) aggiorna();
    rami.querySelector('.albero-ramo.scelto')?.scrollIntoView({ block: 'nearest' });
  }

  return { el, aggiorna, rivela };
}
