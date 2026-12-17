/**
 * La rete a nodi di UN oggetto (come una sottorete di Houdini): le sue parti,
 * i gruppi di aperture da cui partono le regole, le regole, le cose che le
 * regole attaccano (una per ogni candidata della scelta) e, in fondo,
 * l'oggetto stesso. Alla radice la catena continua: Scena → Tratto → Uscita.
 *
 * Qui non c'è schermo: solo chi è collegato a chi, e in che colonna sta.
 */

import { grammatica as G } from '../../core';
import { candidati } from '../../prove/modello';

type Libreria = G.Libreria;

export type TipoNodo = 'linea' | 'gruppo' | 'regola' | 'oggetto' | 'niente' | 'uscita-oggetto' | 'scena' | 'tratto' | 'uscita';

export interface NodoRete {
  key: string;
  tipo: TipoNodo;
  /** La cosa della libreria (linee e oggetti). Per un gruppo: la cosa che ha le aperture. */
  id?: string;
  /** Se è una parte dell'oggetto: il suo id. */
  parte?: string;
  /** Se l'ha attaccato una regola (o se è la regola): il suo nome. */
  regola?: string;
  /** Per un gruppo: l'etichetta. */
  etichetta?: string;
  /** Il nodo da cui parte il gruppo (per i gruppi). */
  sorgente?: string;
  /** Le porte: le etichette di aperture da cui si può attaccare qualcosa. */
  porte: Array<{ etichetta: string; quante: string; nodo: boolean }>;
  col: number;
  /** Ordine di scoperta, per mettere i nodi in colonna. */
  ord: number;
  genitori: string[];
}

export type TipoFilo = 'porta' | 'dove' | 'giunto' | 'compone' | 'catena';

export interface FiloRete {
  key: string;
  tipo: TipoFilo;
  da: string;
  /** La porta del nodo da cui parte (per `porta` e `dove` senza nodo di gruppo). */
  porta?: string;
  a: string;
  regola?: string;
  /** Il giunto: la cosa attaccata (null = niente). */
  cosa?: string | null;
  /** In percentuale, quando la scelta è a caso; a turno: quante volte nel giro. */
  peso?: number | null;
  modo?: 'fisso' | 'turno' | 'caso' | 'ordine';
}

export interface Rete {
  oggetto: string;
  nodi: NodoRete[];
  fili: FiloRete[];
  /** Alla radice: c'è la catena Scena → Tratto → Uscita. */
  catena: boolean;
}

const quanteInParole = (q: G.Num | undefined, partenza: number): string => {
  const v = q ?? partenza;
  if (typeof v === 'number') return String(v);
  if (v.fisso !== undefined) return `${v.fisso}${v.caso ? '±' : ''}`;
  return '…';
};

/** Le porte di una cosa: per una linea i suoi gruppi; per un oggetto le etichette viste da fuori. */
export function porteDi(lib: Libreria, id: string): Array<{ etichetta: string; quante: string }> {
  const def = lib[id];
  if (!def) return [];
  if (def.tipo === 'linea') {
    const p: Array<{ etichetta: string; quante: string }> = [];
    if (def.inizio !== false) p.push({ etichetta: 'inizio', quante: quanteInParole(def.inizio?.quante, 1) });
    for (const g of def.aperture ?? []) p.push({ etichetta: g.etichetta, quante: quanteInParole(g.quante, 0) });
    if (def.fine !== false) p.push({ etichetta: 'fine', quante: quanteInParole(def.fine?.quante, 1) });
    return p;
  }
  if (def.fuori) return def.fuori.map((e) => ({ etichetta: e, quante: '' }));
  // In automatico: le etichette visibili delle sue parti e di ciò che attaccano, senza contare.
  const e = new Set<string>();
  const visto = new Set<string>();
  const giu = (x: string, prof: number) => {
    if (visto.has(x) || prof > 4) return;
    visto.add(x);
    const d = lib[x];
    if (!d) return;
    if (d.tipo === 'linea') {
      for (const q of porteDi(lib, x)) e.add(q.etichetta);
      return;
    }
    for (const p of d.parti) giu(p.oggetto, prof + 1);
    for (const r of d.regole) for (const c of candidati(r.cosa)) if (c) giu(c, prof + 1);
  };
  giu(id, 0);
  return [...e].map((etichetta) => ({ etichetta, quante: '' }));
}

/** Un gruppo merita un nodo suo quando ha più di un'apertura (una corona, un attacco): inizio e fine restano porte. */
function gruppoConNodo(lib: Libreria, id: string, etichetta: string): boolean {
  const def = lib[id];
  if (!def || def.tipo !== 'linea') return false;
  if (etichetta === 'inizio' || etichetta === 'fine') {
    const g = def[etichetta];
    return !!g && g.quante !== undefined && g.quante !== 1;
  }
  return (def.aperture ?? []).some((g) => g.etichetta === etichetta);
}

export function costruisciRete(lib: Libreria, oggetto: string, radice: boolean): Rete {
  const def = lib[oggetto];
  const nodi: NodoRete[] = [];
  const fili: FiloRete[] = [];
  const perKey = new Map<string, NodoRete>();
  let ord = 0;
  const aggiungi = (n: Omit<NodoRete, 'ord' | 'genitori' | 'porte'> & { porte?: NodoRete['porte'] }): NodoRete => {
    const gia = perKey.get(n.key);
    if (gia) return gia;
    const nodo: NodoRete = { porte: [], ...n, ord: ord++, genitori: [] };
    nodi.push(nodo);
    perKey.set(n.key, nodo);
    return nodo;
  };
  const conPorte = (id: string) => porteDi(lib, id).map((p) => ({ ...p, nodo: gruppoConNodo(lib, id, p.etichetta) }));

  if (!def) return { oggetto, nodi, fili, catena: false };

  if (def.tipo === 'linea') {
    // Una linea guardata da sola: un nodo, e la catena.
    aggiungi({ key: `p:${oggetto}`, tipo: 'linea', id: oggetto, porte: conPorte(oggetto), col: 0 });
  } else {
    for (const p of def.parti) {
      const d = lib[p.oggetto];
      aggiungi({ key: `p:${p.id}`, tipo: d?.tipo === 'oggetto' ? 'oggetto' : 'linea', id: p.oggetto, parte: p.id, porte: d ? conPorte(p.oggetto) : [], col: 0 });
    }
    // Chi attacca ogni regola: i nodi delle sue candidate.
    const usi = new Map<string, NodoRete[]>();
    for (const r of def.regole) {
      // Le sorgenti: una parte, ciò che attacca un'altra regola, o tutte le parti.
      let sorgenti: NodoRete[] = [];
      if (r.dove.parte === undefined) sorgenti = nodi.filter((n) => n.parte !== undefined);
      else if (perKey.has(`p:${r.dove.parte}`)) sorgenti = [perKey.get(`p:${r.dove.parte}`) as NodoRete];
      else if (r.dove.parte === r.nome) sorgenti = [];
      else sorgenti = usi.get(r.dove.parte) ?? [];
      const etichetta = r.dove.etichetta ?? 'qualsiasi';
      const nodoR = aggiungi({ key: `r:${r.nome}`, tipo: 'regola', id: oggetto, regola: r.nome, col: 0 });
      for (const s of sorgenti) {
        if (s.id && gruppoConNodo(lib, s.id, etichetta)) {
          const g = aggiungi({ key: `g:${s.key}:${etichetta}`, tipo: 'gruppo', id: s.id, etichetta, sorgente: s.key, col: s.col + 1 });
          g.col = Math.max(g.col, s.col + 1);
          if (!g.genitori.includes(s.key)) g.genitori.push(s.key);
          if (!fili.some((f) => f.key === `porta:${s.key}:${etichetta}`)) fili.push({ key: `porta:${s.key}:${etichetta}`, tipo: 'porta', da: s.key, porta: etichetta, a: g.key });
          fili.push({ key: `dove:${g.key}:${r.nome}`, tipo: 'dove', da: g.key, a: nodoR.key, regola: r.nome });
          nodoR.col = Math.max(nodoR.col, g.col + 1);
          nodoR.genitori.push(g.key);
        } else {
          if (!s.porte.some((p) => p.etichetta === etichetta)) s.porte.push({ etichetta, quante: '', nodo: false });
          fili.push({ key: `dove:${s.key}:${r.nome}`, tipo: 'dove', da: s.key, porta: etichetta, a: nodoR.key, regola: r.nome });
          nodoR.col = Math.max(nodoR.col, s.col + 1);
          nodoR.genitori.push(s.key);
        }
      }
      const cand = candidati(r.cosa);
      const pesi = G.pesiInPercento(r.cosa);
      const modo: FiloRete['modo'] =
        r.cosa !== null && typeof r.cosa === 'object' ? ('turno' in r.cosa ? 'turno' : 'caso' in r.cosa ? 'caso' : 'ordine') : 'fisso';
      const miei: NodoRete[] = [];
      const visti = new Map<string, number>();
      cand.forEach((c, k) => {
        const chiave = c === null ? '∅' : c;
        const peso = pesi ? pesi[k][1] : modo === 'turno' ? 1 : null;
        if (visti.has(chiave)) {
          // La stessa cosa due volte nella scelta: un nodo solo, il peso si somma.
          const f = fili.find((x) => x.key === `giunto:${r.nome}:${chiave}`);
          if (f && f.peso != null && peso != null) f.peso += peso;
          return;
        }
        visti.set(chiave, k);
        const d = c === null ? undefined : lib[c];
        const u = aggiungi({
          key: `u:${r.nome}:${chiave}`,
          tipo: c === null ? 'niente' : d?.tipo === 'oggetto' ? 'oggetto' : 'linea',
          id: c ?? undefined,
          regola: r.nome,
          porte: c && d ? conPorte(c) : [],
          col: nodoR.col + 1,
        });
        u.genitori.push(nodoR.key);
        if (c !== null) miei.push(u);
        fili.push({ key: `giunto:${r.nome}:${chiave}`, tipo: 'giunto', da: nodoR.key, a: u.key, regola: r.nome, cosa: c, peso, modo });
      });
      if (r.dove.parte === r.nome) {
        // La regola parte da ciò che attacca lei stessa: un filo che torna indietro.
        for (const u of miei) {
          fili.push({ key: `dove:${u.key}:${r.nome}`, tipo: 'dove', da: u.key, porta: etichetta, a: nodoR.key, regola: r.nome });
          if (!u.porte.some((p) => p.etichetta === etichetta)) u.porte.push({ etichetta, quante: '', nodo: false });
        }
      }
      usi.set(r.nome, miei);
    }
    // Le colonne crescono a destra: chi viene dopo sta dopo.
    for (let giro = 0; giro < 6; giro++) {
      for (const f of fili) {
        if (f.tipo === 'dove' && f.da.startsWith('u:') && f.regola && f.da.split(':')[1] === f.regola) continue;
        const a = perKey.get(f.a);
        const da = perKey.get(f.da);
        if (a && da && a.col <= da.col) a.col = da.col + 1;
      }
    }
  }
  const ultima = Math.max(0, ...nodi.map((n) => n.col));
  const uscita = aggiungi({ key: 'out', tipo: 'uscita-oggetto', id: oggetto, col: ultima + 1 });
  for (const n of nodi) if (n.parte !== undefined) fili.push({ key: `compone:${n.key}`, tipo: 'compone', da: n.key, a: uscita.key });
  if (radice) {
    aggiungi({ key: 'scena', tipo: 'scena', col: ultima + 1 });
    aggiungi({ key: 'tratto', tipo: 'tratto', col: ultima + 1 });
    aggiungi({ key: 'uscita', tipo: 'uscita', col: ultima + 1 });
    fili.push({ key: 'catena:out', tipo: 'catena', da: 'out', a: 'scena' });
    fili.push({ key: 'catena:scena', tipo: 'catena', da: 'scena', a: 'tratto' });
    fili.push({ key: 'catena:tratto', tipo: 'catena', da: 'tratto', a: 'uscita' });
  }
  return { oggetto, nodi, fili, catena: radice };
}

/** La firma della rete: se non cambia, i nodi restano dove sono e si aggiornano sul posto. */
export function firmaRete(r: Rete): string {
  return JSON.stringify([r.oggetto, r.nodi.map((n) => [n.key, n.col, n.porte.map((p) => p.etichetta + p.nodo)]), r.fili.map((f) => f.key + (f.porta ?? ''))]);
}

// ---------------------------------------------------------------------------
// Dal disegno alla rete e ritorno
// ---------------------------------------------------------------------------

/** I percorsi delle copie dell'oggetto che fa da contesto. */
export function percorsiDi(ris: G.Risultato, id: string): string[] {
  return ris.copie.filter((c) => c.id === id).map((c) => c.percorso);
}

const RE_REGOLA = /^(.*)\.(\d+)\.(\d+)$/;

/**
 * Il nodo della rete che ha messo sul foglio il tratto di questo percorso,
 * se il percorso sta dentro una copia dell'oggetto di contesto.
 */
export function nodoDelPercorso(lib: Libreria, ris: G.Risultato, contesto: string, percorso: string): string | null {
  const def = lib[contesto];
  if (!def) return null;
  if (def.tipo === 'linea') return ris.copie.some((c) => c.percorso === percorso && c.id === contesto) ? `p:${contesto}` : null;
  // La copia di contesto più vicina che contiene il percorso.
  let migliore: string | null = null;
  for (const cp of percorsiDi(ris, contesto)) {
    if (percorso.startsWith(`${cp}/`) && (!migliore || cp.length > migliore.length)) migliore = cp;
  }
  if (!migliore) return null;
  const pezzo = percorso.slice(migliore.length + 1).split('/')[0];
  if (def.parti.some((p) => p.id === pezzo)) return `p:${pezzo}`;
  const m = RE_REGOLA.exec(pezzo);
  if (m) {
    const g = ris.giunti.find((x) => x.percorso === `${migliore}/${pezzo}`);
    return `u:${m[1]}:${g?.cosa || '∅'}`;
  }
  return null;
}

/** Le copie (percorsi) che un nodo mette sul foglio: si accendono quando il nodo è scelto. */
export function percorsiDelNodo(lib: Libreria, ris: G.Risultato, contesto: string, n: NodoRete): string[] {
  const ctx = percorsiDi(ris, contesto);
  const def = lib[contesto];
  if (n.tipo === 'uscita-oggetto' || n.tipo === 'scena' || n.tipo === 'tratto' || n.tipo === 'uscita') return ctx;
  if (def?.tipo === 'linea') return ctx;
  if (n.parte !== undefined) return ctx.map((cp) => `${cp}/${n.parte}`);
  if (n.tipo === 'gruppo' && n.sorgente) {
    const s = { key: n.sorgente } as NodoRete;
    const sorg = n.sorgente.startsWith('p:') ? { ...s, parte: n.sorgente.slice(2), tipo: 'linea' as const } : null;
    if (sorg) return ctx.map((cp) => `${cp}/${sorg.parte}`);
    const [, regola, cosa] = n.sorgente.split(':');
    return ris.giunti.filter((g) => ctx.includes(g.padre) && g.regola === regola && (g.cosa || '∅') === cosa).map((g) => g.percorso);
  }
  if (n.regola) {
    const [, , cosa] = n.key.split(':');
    return ris.giunti
      .filter((g) => ctx.includes(g.padre) && g.regola === n.regola && (n.tipo === 'regola' || (g.cosa || '∅') === cosa))
      .map((g) => g.percorso);
  }
  return [];
}
