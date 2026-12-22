/**
 * La partitura e' una VISTA sulla grammatica, non un modello in piu'.
 *
 * Un segno e' un `Oggetto` (`src/core/grammatica`): una partenza e una catena
 * di regole, ognuna attaccata alla fine della precedente. Una "mossa" e' una di
 * quelle regole. Qui si leggono e si scrivono solo i suoi indirizzi: tutto
 * quello che la pagina non conosce (altri passaggi, altri canali, altre regole)
 * resta dov'e'. Per questo un oggetto scritto altrove si apre qui, e un segno
 * fatto qui si puo' mettere dentro qualunque altro oggetto.
 */

import type {
  Canale,
  Continuita,
  ContinuitaValore,
  Giunto,
  Grafico,
  Libreria,
  Linea,
  Num,
  Oggetto,
  Quali,
  Regola,
  Ritocchi,
  Scelta,
} from '../core/grammatica';

export type TipoMossa = 'curva' | 'occhiello' | 'punto' | 'baffi' | 'corona' | 'oggetto' | 'salto';
/** Una scelta con il suo peso; `null` = niente. */
export type Pesata = [string | null, number];
/** Tra piu' cose: a caso, una per volta in giro, o dalla prima all'ultima. */
export type Modo = 'caso' | 'turno' | 'ordine';
/** Il cerchio attorno al punto dove finisce una mossa (vedi `Gruppo.area` nella grammatica). */
export const CERCHIO = 'aperture/fine/area';
export const SCHIACCIATO = 'aperture/fine/areaSchiacciata';
/** I quattro modi di passare da una mossa alla prossima (regola 3): penna alzata, spigolo, liscio, molto liscio. */
export type Passaggio4 = 'stacco' | 'spigolo' | 'liscio' | 'molto-liscio';

export interface CasoDellaMossa {
  /** ± mm sulla lunghezza. */
  l: number | null;
  /** ± gradi sul giro. */
  g: number | null;
  /** ± sulla grandezza (1 = il doppio e niente). */
  k: number | null;
  /** ± gradi su come si attacca. */
  a: number | null;
  /** Il cerchio: di quanti mm si sposta il punto da solo, senza portarsi dietro quello che segue. */
  p: number | null;
}

export interface Mossa {
  /** Nome della regola, o della parte da cui il segno comincia. */
  id: string;
  sede: 'parte' | 'regola';
  tipo: TipoMossa;
  /** Che oggetto e' (il primo, se la scelta e' a caso). */
  cosa: string;
  scelte: Pesata[];
  modo: Modo;
  /** Lunghezza in mm e quanto gira in gradi (positivo = a sinistra). Solo per le linee piegate. */
  l: number;
  g: number;
  volte: number;
  grandezza: number;
  /** Quanto varia da una copia all'altra, se l'ha deciso Gio per questa mossa; `null` = decide "quanto varia" dell'oggetto. */
  caso: CasoDellaMossa;
  /** Forma del cerchio: 0 tondo, verso 1 il punto va solo di traverso, verso −1 solo avanti e indietro. */
  schiacciato: number;
  specchiato: boolean;
  passaggio: Passaggio4;
  distanza: number;
  angolo: number;
  /** Baffi: quanti e quanto aperti. */
  n: number;
  apertura: number;
  /** Curva semplice, che si puo' piegare per portare la testa altrove. */
  morbida: boolean;
  /** Tenuta ferma a mano: sul foglio non si piega. */
  bloccata: boolean;
  rami: Rami | null;
}

/** Quello che cresce lungo una mossa. */
export interface Rami {
  quante: number;
  scelte: Pesata[];
  modo: Modo;
  quali: Quali;
  angolo: number;
  /** Tutti dalla stessa parte, o uno di qua e uno di la'. In una corona: tutti uguali, o uno si' e uno no allo specchio. */
  alterni: boolean;
  /** Vuoto fra la linea e quello che cresce, mm. */
  distanza: number;
  /** ± gradi e ± grandezza da uno all'altro; `null` = come varia l'oggetto. */
  casoA: number | null;
  casoK: number | null;
  da: number;
  a: number;
  grandezza: number;
}

export const numero = (v: unknown, partenza = 0): number => {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.fisso === 'number') return o.fisso;
    if (Array.isArray(o.turno) && typeof o.turno[0] === 'number') return o.turno[0];
    if (o.passi) return numero((o.passi as { da: number }).da, partenza);
    if (Array.isArray(o.ordine)) return (o.ordine as Grafico).reduce((s, k) => s + k.v, 0) / Math.max(1, (o.ordine as Grafico).length);
  }
  return partenza;
};

/** Cambia il numero e lascia stare come varia da una copia all'altra. */
const metti = (vecchio: unknown, n: number): Num => {
  const c = casoScritto(vecchio);
  return c === null ? n : { fisso: n, caso: c };
};
/** Il ± scritto in un valore. Anche 0 e' una decisione: "questo non varia". */
export const casoScritto = (v: unknown): number | null => (v && typeof v === 'object' && typeof (v as { caso?: unknown }).caso === 'number' ? (v as { caso: number }).caso : null);
/** Scrive o toglie il ±, e lascia stare chi va a turno, per ordine o a passi. */
const conIlCaso = (v: unknown, partenza: number, c: number | null): Num => {
  if (v && typeof v === 'object' && ('turno' in v || 'ordine' in v || 'passi' in v)) {
    const { caso: _via, ...resto } = v as { caso?: number };
    return (c === null ? resto : { ...resto, caso: c }) as Num;
  }
  return c === null ? numero(v, partenza) : { fisso: numero(v, partenza), caso: c };
};

export function scelteDi(s: Scelta<string | null>): Pesata[] {
  if (s === null || typeof s === 'string') return [[s, 1]];
  const o = s as { turno?: Array<string | null>; caso?: Pesata[]; ordine?: Array<[number, string | null]> };
  return o.caso ?? o.turno?.map((k): Pesata => [k, 1]) ?? o.ordine?.map(([, k]): Pesata => [k, 1]) ?? [];
}

export const modoDi = (s: Scelta<string | null>): Modo => (s && typeof s === 'object' ? ('turno' in s ? 'turno' : 'ordine' in s ? 'ordine' : 'caso') : 'caso');

export const sceltaDa = (l: Pesata[], modo: Modo = 'caso'): Scelta<string | null> =>
  l.length === 1 ? l[0][0] : modo === 'turno' ? { turno: l.map(([k]) => k) } : modo === 'ordine' ? { ordine: l.map(([k], i): [number, string | null] => [(i + 1) / l.length, k]) } : { caso: l };

/** Lunghezza di partenza di una linea dritta a due punti, prima di `allunga`. */
function basePiegata(def: Linea | Oggetto | undefined): number | null {
  if (!def || def.tipo !== 'linea' || !('punti' in def.forma) || def.forma.punti.length !== 2) return null;
  if (!def.passaggi?.some((q) => q.tipo === 'piega')) return null;
  const [a, b] = def.forma.punti;
  return Math.hypot(b.x - a.x, b.y - a.y) || null;
}

const delPasso = (def: Linea | Oggetto | undefined, tipo: string, chiave: string): unknown =>
  def?.passaggi?.find((q) => (q.nome ?? q.tipo) === tipo)?.valori?.[chiave];

const graficoDelPasso = (def: Linea | Oggetto | undefined): Grafico | undefined =>
  def?.passaggi?.find((q) => (q.nome ?? q.tipo) === 'piega')?.grafici?.lungo;

const GIU: Record<Continuita, Passaggio4> = {
  spigolo: 'spigolo',
  liscio: 'liscio',
  'liscio-pari-velocita': 'liscio',
  'liscio-in-curvatura': 'molto-liscio',
};

export const nomeDeiRami = (id: string): string => `${id} rami`;

/** Le regole in catena, dalla partenza alla punta. */
function catena(segno: Oggetto): Regola[] {
  const fuori: Regola[] = [];
  let da = segno.parti[0]?.id;
  for (let giro = 0; giro < 200 && da !== undefined; giro++) {
    const prossima = segno.regole.find((r) => r.dove.parte === da && r.dove.etichetta === 'fine' && !fuori.includes(r));
    if (!prossima) break;
    fuori.push(prossima);
    da = prossima.nome;
  }
  return fuori;
}

function leggi(lib: Libreria, segno: Oggetto, id: string, sede: 'parte' | 'regola', cosa: Scelta<string | null>, r: Ritocchi, come: Partial<Giunto>, volte: Num | undefined): Mossa {
  const scelte = scelteDi(cosa);
  const primo = scelte.find(([k]) => k !== null)?.[0] ?? '';
  const def = lib[primo];
  const base = basePiegata(def);
  const l = r['passaggi/allunga/di'] ?? delPasso(def, 'allunga', 'di') ?? 1;
  const g = r['passaggi/piega/gradi'] ?? delPasso(def, 'piega', 'gradi') ?? 0;
  const gradi = numero(g);
  const tipo: TipoMossa = scelte.length === 1 && base ? (Math.abs(gradi) > 200 ? 'occhiello' : 'curva') : primo === 'Avvio' ? 'salto' : primo === 'Punto' ? 'punto' : primo === 'Baffi' && scelte.length === 1 ? 'baffi' : primo === 'Centro' && scelte.length === 1 ? 'corona' : 'oggetto';
  const ventaglio = r['parte/centro/aperture/ventaglio/direzione'] as { ordine?: Grafico } | undefined;
  const nodi = ventaglio?.ordine;
  const continuita = (typeof come.continuita === 'string' ? come.continuita : 'liscio') as Continuita;
  const ramo = segno.regole.find((q) => q.nome === nomeDeiRami(id));
  const gruppo = tipo === 'corona' ? 'giro' : 'rami';
  const quante = Math.round(numero(r[`aperture/${gruppo}/quante`]));
  const v = Math.max(1, Math.round(numero(volte, 1)));
  const bloccata = segno.etichette?.includes(ferma(id)) ?? false;
  const direzione = r[`aperture/${gruppo}/direzione`] as { turno?: number[]; ordine?: Grafico; anello?: boolean } | number | undefined;
  const giro = typeof direzione === 'object' && direzione.ordine?.length ? (direzione.anello ? 360 : direzione.ordine[direzione.ordine.length - 1].v - direzione.ordine[0].v) : null;
  return {
    id,
    sede,
    tipo,
    cosa: primo,
    scelte,
    modo: modoDi(cosa),
    l: (base ?? 0) * numero(l, 1),
    g: gradi,
    volte: v,
    grandezza: numero(r['oggetto/grandezza'], 1),
    caso: {
      l: ((c) => (c === null ? null : c * (base ?? 0)))(casoScritto(r['passaggi/allunga/di'])),
      g: casoScritto(r['passaggi/piega/gradi']),
      k: casoScritto(r['oggetto/grandezza']),
      a: casoScritto(come.angolo),
      p: r[CERCHIO] === undefined ? null : numero(r[CERCHIO]),
    },
    schiacciato: numero(r[SCHIACCIATO]),
    specchiato: r['oggetto/specchiato'] === true,
    passaggio: come.stacco === true ? 'stacco' : GIU[continuita],
    distanza: numero(come.distanza),
    angolo: numero(come.angolo),
    n: Math.round(numero(r['parte/centro/aperture/ventaglio/quante'], 3)),
    apertura: nodi && nodi.length > 1 ? nodi[nodi.length - 1].v - nodi[0].v : 96,
    bloccata,
    morbida: !bloccata && tipo === 'curva' && v === 1 && !(r['passaggi/piega/lungo'] ?? graficoDelPasso(def)),
    rami:
      ramo && quante > 0
        ? {
            quante,
            scelte: scelteDi(ramo.cosa),
            modo: modoDi(ramo.cosa),
            quali: ramo.dove.quali ?? 'tutte',
            angolo: giro ?? numero(direzione, 55),
            alterni: tipo === 'corona' ? typeof ramo.ritocchi?.['oggetto/specchiato'] === 'object' : direzione === undefined || (typeof direzione === 'object' && (direzione.turno?.length ?? 0) > 1),
            distanza: numero(ramo.come?.distanza),
            casoA: casoScritto(ramo.come?.angolo),
            casoK: casoScritto(ramo.ritocchi?.['oggetto/grandezza']),
            da: numero(r['aperture/rami/da'], 15),
            a: numero(r['aperture/rami/a'], 85),
            grandezza: numero(ramo.ritocchi?.['oggetto/grandezza'], 1),
          }
        : null,
  };
}

/** Una mossa tenuta ferma lo dice con un'etichetta dell'oggetto: viaggia con lui, anche dentro un altro oggetto. */
const ferma = (id: string): string => `ferma ${id}`;

export function conFerma(segno: Oggetto, m: Mossa, si: boolean): Oggetto {
  const senza = (segno.etichette ?? []).filter((e) => e !== ferma(m.id));
  return { ...segno, etichette: si ? [...senza, ferma(m.id)] : senza };
}

/** Le mosse di un segno, in ordine. */
export function mosse(lib: Libreria, segno: Oggetto): Mossa[] {
  const fuori: Mossa[] = [];
  const p = segno.parti[0];
  if (p && p.oggetto !== 'Avvio') fuori.push(leggi(lib, segno, p.id, 'parte', p.oggetto, p.ritocchi ?? {}, {}, undefined));
  for (const r of catena(segno)) fuori.push(leggi(lib, segno, r.nome, 'regola', r.cosa, r.ritocchi ?? {}, r.come ?? {}, r.volte));
  return fuori;
}

/** Dove sta scritta una variabile di questa mossa, vista dal segno: serve a ritoccarla da fuori, copia per copia. */
export const indirizzo = (m: Pick<Mossa, 'id' | 'sede'>, variabile: string): string =>
  m.sede === 'parte' ? `parte/${m.id}/${variabile}` : `regole/${m.id}/cosa/${variabile}`;

export function segnoVuoto(): Oggetto {
  return { tipo: 'oggetto', nome: 'Segno', etichette: ['segno'], parti: [{ id: 'avvio', oggetto: 'Avvio' }], regole: [] };
}

// --- Modifiche: ognuna restituisce un segno nuovo ------------------------------

function ritocca(segno: Oggetto, id: string, fn: (r: Ritocchi) => void): Oggetto {
  const cambia = (r: Ritocchi | undefined): Ritocchi => {
    const n = { ...(r ?? {}) };
    fn(n);
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    return n;
  };
  return {
    ...segno,
    parti: segno.parti.map((p) => (p.id === id ? { ...p, ritocchi: cambia(p.ritocchi) } : p)),
    regole: segno.regole.map((r) => (r.nome === id ? { ...r, ritocchi: cambia(r.ritocchi) } : r)),
  };
}

const cambiaRegola = (segno: Oggetto, id: string, fn: (r: Regola) => Regola): Oggetto => ({
  ...segno,
  regole: segno.regole.map((r) => (r.nome === id ? fn(r) : r)),
});

export const LUNGHEZZA = { min: 2, max: 260 };
export const GIRO = 720;
const stringi = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Lunghezza e giro di una linea: la maniglia sul segno e la barra della partitura passano tutte e due da qui. */
export function conForma(lib: Libreria, segno: Oggetto, m: Mossa, l: number, g: number): Oggetto {
  const base = basePiegata(lib[m.cosa]) ?? 10;
  return ritocca(segno, m.id, (r) => {
    const def = lib[m.cosa];
    r['passaggi/allunga/di'] = metti(r['passaggi/allunga/di'] ?? delPasso(def, 'allunga', 'di'), stringi(l, LUNGHEZZA.min, LUNGHEZZA.max) / base);
    r['passaggi/piega/gradi'] = metti(r['passaggi/piega/gradi'] ?? delPasso(def, 'piega', 'gradi'), stringi(g, -GIRO, GIRO));
  });
}

export const conGrandezza = (segno: Oggetto, m: Mossa, k: number): Oggetto =>
  ritocca(segno, m.id, (r) => {
    r['oggetto/grandezza'] = metti(r['oggetto/grandezza'], stringi(k, 0.1, 6));
  });

export const conBaffi = (segno: Oggetto, m: Mossa, n: number, apertura: number): Oggetto =>
  ritocca(segno, m.id, (r) => {
    r['parte/centro/aperture/ventaglio/quante'] = Math.round(stringi(n, 1, 40));
    const a = stringi(apertura, 0, 360) / 2;
    r['parte/centro/aperture/ventaglio/direzione'] = {
      ordine: [
        { u: 0, v: -a, continuity: 'C0', spanMode: 'linear' },
        { u: 1, v: a, continuity: 'C0', spanMode: 'linear' },
      ],
    };
  });

export const conVolte = (segno: Oggetto, m: Mossa, volte: number): Oggetto => cambiaRegola(segno, m.id, (r) => ({ ...r, volte: Math.round(stringi(volte, 1, 24)) }));

export const conScelte = (segno: Oggetto, m: Mossa, scelte: Pesata[], modo: Modo = m.modo): Oggetto => (scelte.length === 0 ? segno : m.sede === 'parte'
      ? { ...segno, parti: segno.parti.map((p) => (p.id === m.id && scelte[0][0] ? { ...p, oggetto: scelte[0][0] } : p)) }
      : cambiaRegola(segno, m.id, (r) => ({ ...r, cosa: sceltaDa(scelte, modo) })));

export function conPassaggio(segno: Oggetto, m: Mossa, p: Passaggio4): Oggetto {
  return cambiaRegola(segno, m.id, (r) => {
    const come = { ...(r.come ?? {}) };
    if (p === 'stacco') {
      come.stacco = true;
      if (!numero(come.distanza)) come.distanza = 3;
    } else {
      come.stacco = false;
      come.distanza = 0;
      come.continuita = p === 'molto-liscio' ? 'liscio-in-curvatura' : p;
      if (p === 'spigolo' && !numero(come.angolo)) come.angolo = m.g > 0 ? -80 : 80;
      if (p !== 'spigolo') come.angolo = 0;
    }
    return { ...r, come };
  });
}

/** Il giunto prima di questa mossa: quanto stacco e di quanto gira. */
export const conGiunto = (segno: Oggetto, m: Mossa, distanza: number, angolo: number): Oggetto =>
  cambiaRegola(segno, m.id, (r) => ({
    ...r,
    come: {
      ...(r.come ?? {}),
      distanza: m.passaggio === 'stacco' ? metti(r.come?.distanza, stringi(distanza, 0.3, 120)) : 0,
      angolo: metti(r.come?.angolo, angolo),
    },
  }));

/** Come si attacca, detto con la mano: tirato in fuori si stacca, girato fa spigolo, rimesso dritto torna liscio. */
export function conAttacco(segno: Oggetto, m: Mossa, distanza: number, angolo: number): Oggetto {
  const via = distanza > 0.3;
  const dritto = !via && Math.abs(angolo) < 6 && !m.caso.a;
  const p: Passaggio4 = via ? 'stacco' : dritto ? (m.passaggio === 'molto-liscio' ? 'molto-liscio' : 'liscio') : 'spigolo';
  const s = p === m.passaggio ? segno : conPassaggio(segno, m, p);
  return conGiunto(s, { ...m, passaggio: p }, distanza, dritto ? 0 : angolo);
}

/** Gira dall'altra parte. */
export function specchiata(lib: Libreria, segno: Oggetto, m: Mossa): Oggetto {
  if (m.tipo === 'curva' || m.tipo === 'occhiello') return conForma(lib, segno, m, m.l, -m.g);
  return ritocca(segno, m.id, (r) => {
    r['oggetto/specchiato'] = m.specchiato ? undefined : true;
  });
}

/** Quanto varia questa mossa da una copia all'altra: si scrive nei valori stessi. `null` = torna a decidere l'oggetto. */
export function conCaso(lib: Libreria, segno: Oggetto, m: Mossa, c: Partial<CasoDellaMossa>): Oggetto {
  const def = lib[m.cosa];
  const base = basePiegata(def) ?? 10;
  let s = ritocca(segno, m.id, (r) => {
    if (c.l !== undefined) r['passaggi/allunga/di'] = conIlCaso(r['passaggi/allunga/di'] ?? delPasso(def, 'allunga', 'di'), 1, c.l === null ? null : stringi(c.l, 0, LUNGHEZZA.max) / base);
    if (c.g !== undefined) r['passaggi/piega/gradi'] = conIlCaso(r['passaggi/piega/gradi'] ?? delPasso(def, 'piega', 'gradi'), 0, c.g === null ? null : stringi(c.g, 0, 360));
    if (c.k !== undefined) r['oggetto/grandezza'] = conIlCaso(r['oggetto/grandezza'], 1, c.k === null ? null : stringi(c.k, 0, 3));
    if (c.p !== undefined) r[CERCHIO] = c.p === null ? undefined : stringi(c.p, 0, LUNGHEZZA.max);
  });
  if (c.a !== undefined) {
    const a = c.a === null ? null : stringi(c.a, 0, 180);
    s = cambiaRegola(s, m.id, (r) => {
      const come = { ...(r.come ?? {}), angolo: conIlCaso(r.come?.angolo, 0, a) };
      // Un attacco liscio segue la linea: per girare di qua e di la' deve poter fare spigolo.
      if (a && come.stacco !== true && (come.continuita === undefined || come.continuita !== 'spigolo')) come.continuita = 'spigolo';
      return { ...r, come };
    });
  }
  return s;
}

/** Quanto varia davvero: quello scritto nella mossa, altrimenti quello che chiede "quanto varia" dell'oggetto (0…1). */
export function casoVero(m: Mossa, quanto: number): { l: number; g: number; k: number; a: number; p: number } {
  const linea = m.tipo === 'curva' || m.tipo === 'occhiello';
  return {
    l: m.caso.l ?? (linea ? m.l * 0.3 * quanto : 0),
    g: m.caso.g ?? (linea ? (Math.abs(m.g) * 0.12 + 14) * quanto : 0),
    k: m.caso.k ?? (linea || m.tipo === 'salto' ? 0 : m.grandezza * 0.3 * quanto),
    a: m.caso.a ?? 0,
    p: m.caso.p ?? 0,
  };
}
export const casoDeiRami = (r: Rami, quanto: number): { a: number; k: number } => ({ a: r.casoA ?? 16 * quanto, k: r.casoK ?? r.grandezza * 0.3 * quanto });

/**
 * Lo stesso oggetto con la variazione scritta dentro, valore per valore: e' quello
 * che si vede muovere e quello che cresce sulla tela, quindi non possono dire cose diverse.
 */
export function cheVaria(lib: Libreria, segno: Oggetto, quanto: number): Oggetto {
  let s = segno;
  for (const m of mosse(lib, segno)) {
    const c = casoVero(m, quanto);
    if (m.tipo === 'curva' || m.tipo === 'occhiello') s = conCaso(lib, s, m, { l: c.l, g: c.g });
    else if (m.tipo !== 'salto') s = conCaso(lib, s, m, { k: c.k });
    const r = m.rami;
    if (r) {
      const v = casoDeiRami(r, quanto);
      s = cambiaRegola(s, nomeDeiRami(m.id), (q) => ({
        ...q,
        come: { ...(q.come ?? {}), continuita: v.a ? 'spigolo' : (q.come?.continuita ?? 'liscio'), angolo: conIlCaso(q.come?.angolo, 0, v.a) },
        ritocchi: { ...(q.ritocchi ?? {}), 'oggetto/grandezza': conIlCaso(q.ritocchi?.['oggetto/grandezza'], 1, v.k) },
      }));
    }
  }
  return s;
}

/**
 * Chi si muove quando varia: tutto quello che segue, solo questo punto dentro il
 * suo cerchio, o niente. Il cerchio nasce grande quanto l'oggetto varia adesso.
 */
export type ComeVaria = 'segue' | 'punto' | 'niente';
export const conIlCerchio = (m: Mossa): boolean => (m.tipo === 'curva' || m.tipo === 'occhiello') && m.volte === 1;
export const comeVaria = (m: Mossa): ComeVaria => (m.caso.p ? 'punto' : m.caso.l === 0 && m.caso.g === 0 ? 'niente' : 'segue');
export const conComeVaria = (lib: Libreria, segno: Oggetto, m: Mossa, come: ComeVaria, quanto: number): Oggetto =>
  conCaso(lib, segno, m, come === 'segue' ? { l: null, g: null, p: null } : come === 'niente' ? { l: 0, g: 0, p: null } : { l: 0, g: 0, p: m.caso.p || Math.max(5, m.l * 0.3 * quanto) });

/** Lo stesso oggetto senza niente a caso: la forma definita, quella che si tocca e si tira. */
export function cheStaFermo<T>(v: T): T {
  if (Array.isArray(v)) return v.map(cheStaFermo) as T;
  if (!v || typeof v !== 'object') return v;
  const o = v as Record<string, unknown>;
  const fuori: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) if (!(k === 'caso' && typeof x === 'number') && k !== 'area' && !k.endsWith('/area')) fuori[k] = cheStaFermo(x);
  return fuori as T;
}

let conta = 0;
const nomeNuovo = (segno: Oggetto): string => {
  let id: string;
  do id = `m${++conta}`;
  while (segno.regole.some((r) => r.nome === id) || segno.parti.some((p) => p.id === id));
  return id;
};

/** Una mossa nuova dopo un'altra (in punta, se non si dice dove). Restituisce anche il suo nome. */
export type MossaNuova = Omit<Regola, 'nome' | 'dove'> & { attorno?: Omit<Regola, 'nome' | 'dove'> };
export function aggiungi(segno: Oggetto, dopo: string | null, { attorno, ...nuova }: MossaNuova): { segno: Oggetto; id: string } {
  const id = nomeNuovo(segno);
  const righe = catena(segno);
  const da = dopo ?? righe[righe.length - 1]?.nome ?? segno.parti[0].id;
  const seguente = righe.find((r) => r.dove.parte === da);
  const regole = segno.regole.map((r) => (r === seguente ? { ...r, dove: { ...r.dove, parte: id } } : r));
  const posto = seguente ? regole.findIndex((r) => r.nome === seguente.nome) : regole.length;
  // Le regole si calcolano nell'ordine in cui sono scritte: la nuova va prima di quella che la segue.
  regole.splice(posto, 0, { nome: id, dove: { parte: da, etichetta: 'fine', quali: 'ultima' }, ...nuova });
  if (attorno) regole.push({ nome: nomeDeiRami(id), dove: { parte: id, etichetta: 'giro' }, ...attorno });
  return { segno: { ...segno, regole }, id };
}

export function togli(segno: Oggetto, m: Mossa): Oggetto {
  if (m.sede === 'parte') {
    // La partenza resta, senza inchiostro: il resto si attacca li'.
    return { ...segno, parti: segno.parti.map((p, i) => (i === 0 ? { id: p.id, oggetto: 'Avvio', angolo: p.angolo } : p)), regole: segno.regole.filter((r) => r.nome !== nomeDeiRami(m.id)) };
  }
  const suo = segno.regole.find((r) => r.nome === m.id);
  return {
    ...segno,
    regole: segno.regole
      .filter((r) => r.nome !== m.id && r.nome !== nomeDeiRami(m.id))
      .map((r) => (r.dove.parte === m.id && r.dove.etichetta === 'fine' && suo ? { ...r, dove: { ...r.dove, parte: suo.dove.parte } } : r)),
  };
}

/** Qualcosa che cresce lungo la mossa: un gruppo di aperture e una regola che ci attacca un oggetto. */
export function conRami(segno: Oggetto, m: Mossa, rami: Mossa['rami']): Oggetto {
  const nome = nomeDeiRami(m.id);
  const corona = m.tipo === 'corona';
  const g = corona ? 'aperture/giro' : 'aperture/rami';
  const senza: Oggetto = { ...segno, regole: segno.regole.filter((r) => r.nome !== nome) };
  const conAperture = ritocca(senza, m.id, (r) => {
    r[`${g}/quante`] = rami ? Math.round(stringi(rami.quante, 1, 60)) : undefined;
    if (corona) {
      r[`${g}/direzione`] = rami ? aGiro(rami.angolo) : undefined;
      return;
    }
    r[`${g}/direzione`] = rami ? (rami.alterni ? { turno: [rami.angolo, -rami.angolo] } : rami.angolo) : undefined;
    r[`${g}/da`] = rami ? rami.da : undefined;
    r[`${g}/a`] = rami ? rami.a : undefined;
  });
  if (!rami || rami.scelte.length === 0) return conAperture;
  // Le altre variabili che qualcuno ha scritto sui rami restano.
  const vecchia = segno.regole.find((r) => r.nome === nome);
  const distanza = metti(vecchia?.come?.distanza, stringi(rami.distanza, 0, 120));
  const regola: Regola = {
    ...(vecchia ?? {}),
    nome,
    dove: { ...(vecchia?.dove ?? {}), parte: m.id, etichetta: corona ? 'giro' : 'rami', quali: rami.quali },
    cosa: sceltaDa(rami.scelte, rami.modo),
    come: { continuita: 'liscio', ...(vecchia?.come ?? {}), stacco: rami.distanza > 0, distanza },
    ritocchi: { ...(vecchia?.ritocchi ?? {}), 'oggetto/grandezza': metti(vecchia?.ritocchi?.['oggetto/grandezza'], rami.grandezza) },
  };
  if (corona && regola.ritocchi) {
    if (rami.alterni) regola.ritocchi['oggetto/specchiato'] = { turno: [false, true] };
    else if (typeof regola.ritocchi['oggetto/specchiato'] === 'object') delete regola.ritocchi['oggetto/specchiato'];
  }
  return { ...conAperture, regole: [...conAperture.regole, regola] };
}

/** ± da un ramo all'altro. */
export const conCasoDeiRami = (segno: Oggetto, m: Mossa, c: { a?: number | null; k?: number | null }): Oggetto =>
  cambiaRegola(segno, nomeDeiRami(m.id), (r) => ({
    ...r,
    ...(c.a !== undefined ? { come: { ...(r.come ?? {}), ...(c.a ? { continuita: 'spigolo' as const } : {}), angolo: conIlCaso(r.come?.angolo, 0, c.a) } } : {}),
    ...(c.k !== undefined ? { ritocchi: { ...(r.ritocchi ?? {}), 'oggetto/grandezza': conIlCaso(r.ritocchi?.['oggetto/grandezza'], 1, c.k) } } : {}),
  }));

/** Le direzioni attorno a un punto: tutto il giro, o un ventaglio aperto di tanto. */
const aGiro = (gradi: number): Num => {
  const a = stringi(gradi, 0, 360);
  const retta = (da: number, fino: number): Grafico => [{ u: 0, v: da, continuity: 'C0', spanMode: 'linear' }, { u: 1, v: fino, continuity: 'C0', spanMode: 'linear' }];
  return a >= 359.5 ? { ordine: retta(0, 360), anello: true } : { ordine: retta(-a / 2, a / 2) };
};

/** Una cosa ripetuta attorno alla punta: petali, raggi, baffi. */
export const corona = (cosa: string, quante: number, gradi = 360, distanza = 0.6, altro: Ritocchi = {}, come: Partial<Giunto> = {}): MossaNuova => ({
  cosa: 'Centro',
  ritocchi: { 'aperture/giro/quante': quante, 'aperture/giro/direzione': aGiro(gradi) },
  attorno: { cosa, come: { continuita: 'liscio', stacco: distanza > 0, distanza, ...come }, ritocchi: { 'oggetto/grandezza': 1, ...altro } },
});

const ritocchiDi = (segno: Oggetto, m: Pick<Mossa, 'id' | 'sede'>): Ritocchi =>
  (m.sede === 'parte' ? segno.parti.find((p) => p.id === m.id)?.ritocchi : segno.regole.find((q) => q.nome === m.id)?.ritocchi) ?? {};

/** Un valore qualunque di una mossa, per indirizzo: la via per tutto cio' che la pagina non disegna. */
export const leggiValore = (segno: Oggetto, m: Pick<Mossa, 'id' | 'sede'>, dove: string): unknown => ritocchiDi(segno, m)[dove];

export const conValore = (segno: Oggetto, m: Pick<Mossa, 'id' | 'sede'>, dove: string, v: unknown): Oggetto =>
  ritocca(segno, m.id, (r) => {
    r[dove] = v;
  });

// --- Pezzi: dividere, separare, riunire -------------------------------------------

/** Un pallino in mezzo a una curva: due mosse al posto di una, e la forma non cambia (#4). Restituisce `null` se quella mossa non si puo' dividere cosi'. */
export function dividi(lib: Libreria, segno: Oggetto, m: Mossa, u: number): { segno: Oggetto; id: string } | null {
  if (m.tipo !== 'curva' || m.volte !== 1 || graficoDi(lib, segno, m, 'piega') || u <= 0.03 || u >= 0.97) return null;
  // Il cerchio resta al punto dov'era: in fondo alla seconda meta'.
  const prima = conCaso(lib, conForma(lib, segno, m, m.l * u, m.g * u), m, { p: null });
  const { segno: dopo, id } = aggiungi(prima, m.id, { cosa: m.cosa, come: { continuita: 'liscio' }, ritocchi: { ...ritocchiDi(segno, m) } });
  const nuova = mosse(lib, dopo).find((q) => q.id === id);
  return nuova ? { segno: conForma(lib, dopo, nuova, m.l * (1 - u), m.g * (1 - u)), id } : null;
}

/** Da questa mossa in su diventa un pezzo a se': un oggetto dentro l'oggetto, attaccato nello stesso modo. */
export function separa(segno: Oggetto, m: Mossa, nome: string): { resto: Oggetto; pezzo: Oggetto } | null {
  const righe = catena(segno);
  const da = righe.findIndex((r) => r.nome === m.id);
  if (da < 0) return null;
  const sue = righe.slice(da);
  const nomi = new Set(sue.map((r) => r.nome));
  const interne = segno.regole.filter((r) => nomi.has(r.nome) || (r.dove.parte !== undefined && nomi.has(r.dove.parte)));
  const testa = sue[0];
  const pezzo: Oggetto = {
    ...segnoVuoto(),
    nome,
    etichette: ['segno', ...(segno.etichette ?? []).filter((e) => e.startsWith('ferma ') && nomi.has(e.slice(6)))],
    regole: interne.map((r) => (r === testa ? { ...r, dove: { parte: 'avvio', etichetta: 'fine', quali: 'ultima' as const }, come: { continuita: 'liscio' as const } } : r)),
  };
  const posto = segno.regole.indexOf(testa);
  const regole = segno.regole.filter((r) => !interne.includes(r));
  regole.splice(Math.min(posto, regole.length), 0, { nome: testa.nome, dove: testa.dove, cosa: nome, ...(testa.come ? { come: testa.come } : {}), tiriDelPadre: true });
  return { resto: { ...segno, regole }, pezzo };
}

/** Il contrario: il pezzo torna mosse di questo oggetto. */
export function riunisci(segno: Oggetto, m: Mossa, pezzo: Oggetto): Oggetto | null {
  const posto = segno.regole.findIndex((r) => r.nome === m.id);
  if (posto < 0 || m.volte !== 1 || pezzo.parti.length !== 1 || pezzo.parti[0].oggetto !== 'Avvio' || pezzo.regole.length === 0) return null;
  const esterna = segno.regole[posto];
  const nuovi = new Map<string, string>();
  let finto: Oggetto = { ...segno, regole: segno.regole.filter((r) => r !== esterna) };
  for (const r of catena(pezzo)) {
    // Il nome di prima, se e' libero: dal nome dipendono anche i tiri di dado.
    const id = finto.regole.some((x) => x.nome === r.nome || x.nome === nomeDeiRami(r.nome)) ? nomeNuovo(finto) : r.nome;
    nuovi.set(r.nome, id);
    finto = { ...finto, regole: [...finto.regole, { ...r, nome: id }] };
  }
  const n = (x: string | undefined): string | undefined => (x === undefined ? x : (nuovi.get(x) ?? (x.endsWith(' rami') && nuovi.has(x.slice(0, -5)) ? nomeDeiRami(nuovi.get(x.slice(0, -5)) as string) : x)));
  const prima = catena(pezzo)[0];
  const ultima = nuovi.get(catena(pezzo)[catena(pezzo).length - 1].nome) as string;
  const dentro = pezzo.regole.map((r) => ({ ...r, nome: n(r.nome) as string, dove: r === prima ? esterna.dove : { ...r.dove, parte: n(r.dove.parte) }, ...(r === prima ? { come: { ...(r.come ?? {}), ...(esterna.come ?? {}) } } : {}) }));
  const regole = segno.regole.flatMap((r) => (r === esterna ? dentro : [r.dove.parte === m.id ? { ...r, dove: { ...r.dove, parte: ultima } } : r]));
  return { ...segno, regole };
}

/** I grafici lungo una mossa: dove gira, e i canali della penna. */
export type Corsia = 'piega' | Canale;

const dovStaLaCorsia = (c: Corsia): string => (c === 'piega' ? 'passaggi/piega/lungo' : `lungo/${c}/grafico`);

export function graficoDi(lib: Libreria, segno: Oggetto, m: Mossa, c: Corsia): Grafico | undefined {
  const def = lib[m.cosa];
  const suo = ritocchiDi(segno, m)[dovStaLaCorsia(c)] as Grafico | undefined;
  if (suo) return suo;
  return c === 'piega' ? graficoDelPasso(def) : def?.tipo === 'linea' ? def.lungo?.[c]?.grafico : undefined;
}

export const conGrafico = (segno: Oggetto, m: Mossa, c: Corsia, g: Grafico | undefined): Oggetto => conValore(segno, m, dovStaLaCorsia(c), g);

/** Come passa un valore della penna da una mossa alla successiva, attraverso il giunto (#26). */
export function valoreAlGiunto(segno: Oggetto, m: Mossa, c: Canale): ContinuitaValore {
  return segno.regole.find((r) => r.nome === m.id)?.come?.valori?.[c] ?? 'libero';
}

export const conValoreAlGiunto = (segno: Oggetto, m: Mossa, c: Canale, v: ContinuitaValore): Oggetto =>
  cambiaRegola(segno, m.id, (r) => ({ ...r, come: { ...(r.come ?? {}), valori: { ...(r.come?.valori ?? {}), [c]: v } } }));

/** Le mosse nuove che la tastiera aggiunge. */
export const TASTI: Array<{ id: string; nome: string; regola: (dopoG: number) => MossaNuova }> = [
  { id: 'dritto', nome: 'dritto', regola: () => ({ cosa: 'Curva', ritocchi: { 'passaggi/allunga/di': 2.5, 'passaggi/piega/gradi': 0 } }) },
  { id: 'curva', nome: 'curva', regola: (g) => ({ cosa: 'Curva', ritocchi: { 'passaggi/allunga/di': 2.8, 'passaggi/piega/gradi': g > 0 ? -80 : 80 } }) },
  { id: 'occhiello', nome: 'occhiello', regola: () => ({ cosa: 'Occhiello schiacciato', ritocchi: { 'passaggi/allunga/di': 5.5, 'passaggi/piega/gradi': 335 } }) },
  { id: 'punto', nome: 'punto', regola: () => ({ cosa: 'Punto', come: { stacco: true, distanza: 2.6 } }) },
  { id: 'corona', nome: 'in giro', regola: () => corona('Petalo tondo', 6, 360, 2.4) },
];

export function daElenco(lista: MossaNuova[], angolo = 0): Oggetto {
  let s = segnoVuoto();
  s.parti[0].angolo = angolo;
  for (const r of lista) s = aggiungi(s, null, r).segno;
  return s;
}

/** Alza la penna e riparte altrove: il resto si attacca li'. */
export const salto = (distanza: number, angolo: number): Omit<Regola, 'nome' | 'dove'> => ({ cosa: 'Avvio', come: { stacco: true, distanza, angolo } });

export const curva = (l: number, g: number, angolo = 0): Omit<Regola, 'nome' | 'dove'> => ({
  cosa: 'Curva',
  ritocchi: { 'passaggi/allunga/di': l / 10, 'passaggi/piega/gradi': g },
  ...(angolo ? { come: { continuita: 'spigolo' as const, angolo } } : {}),
});
