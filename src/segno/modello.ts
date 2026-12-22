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

export type TipoMossa = 'curva' | 'occhiello' | 'punto' | 'baffi' | 'oggetto' | 'salto';
/** Una scelta con il suo peso; `null` = niente. */
export type Pesata = [string | null, number];
/** Tra piu' cose: a caso, una per volta in giro, o dalla prima all'ultima. */
export type Modo = 'caso' | 'turno' | 'ordine';
/** I quattro modi di passare da una mossa alla prossima (regola 3): penna alzata, spigolo, liscio, molto liscio. */
export type Passaggio4 = 'stacco' | 'spigolo' | 'liscio' | 'molto-liscio';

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
  caso: boolean;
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
  /** Tutti dalla stessa parte, o uno di qua e uno di la'. */
  alterni: boolean;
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

const casoDi = (v: unknown): number => (v && typeof v === 'object' && typeof (v as { caso?: unknown }).caso === 'number' ? (v as { caso: number }).caso : 0);

/** Cambia il numero e lascia stare come varia da una copia all'altra. */
const metti = (vecchio: unknown, n: number): Num => {
  const c = casoDi(vecchio);
  return c ? { fisso: n, caso: c } : n;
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

const nomeDeiRami = (id: string): string => `${id} rami`;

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
  const tipo: TipoMossa = scelte.length === 1 && base ? (Math.abs(gradi) > 200 ? 'occhiello' : 'curva') : primo === 'Avvio' ? 'salto' : primo === 'Punto' ? 'punto' : primo === 'Baffi' && scelte.length === 1 ? 'baffi' : 'oggetto';
  const ventaglio = r['parte/centro/aperture/ventaglio/direzione'] as { ordine?: Grafico } | undefined;
  const nodi = ventaglio?.ordine;
  const continuita = (typeof come.continuita === 'string' ? come.continuita : 'liscio') as Continuita;
  const ramo = segno.regole.find((q) => q.nome === nomeDeiRami(id));
  const quante = Math.round(numero(r['aperture/rami/quante']));
  const v = Math.max(1, Math.round(numero(volte, 1)));
  const bloccata = segno.etichette?.includes(ferma(id)) ?? false;
  const direzione = r['aperture/rami/direzione'] as { turno?: number[] } | number | undefined;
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
    caso: casoDi(r['passaggi/allunga/di']) > 0 || casoDi(r['oggetto/grandezza']) > 0,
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
            angolo: numero(direzione, 55),
            alterni: direzione === undefined || (typeof direzione === 'object' && (direzione.turno?.length ?? 0) > 1),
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

/** Gira dall'altra parte. */
export function specchiata(lib: Libreria, segno: Oggetto, m: Mossa): Oggetto {
  if (m.tipo === 'curva' || m.tipo === 'occhiello') return conForma(lib, segno, m, m.l, -m.g);
  return ritocca(segno, m.id, (r) => {
    r['oggetto/specchiato'] = m.specchiato ? undefined : true;
  });
}

/** Quanto cambia da una copia all'altra: si scrive nel valore stesso, come dappertutto nella grammatica. */
export function conCaso(lib: Libreria, segno: Oggetto, m: Mossa, si: boolean): Oggetto {
  const def = lib[m.cosa];
  return ritocca(segno, m.id, (r) => {
    if (m.tipo === 'curva' || m.tipo === 'occhiello') {
      const l = numero(r['passaggi/allunga/di'] ?? delPasso(def, 'allunga', 'di'), 1);
      const g = numero(r['passaggi/piega/gradi'] ?? delPasso(def, 'piega', 'gradi'));
      r['passaggi/allunga/di'] = si ? { fisso: l, caso: l * 0.32 } : l;
      r['passaggi/piega/gradi'] = si ? { fisso: g, caso: Math.abs(g) * 0.15 + 8 } : g;
    } else r['oggetto/grandezza'] = si ? { fisso: m.grandezza, caso: m.grandezza * 0.32 } : m.grandezza;
  });
}

let conta = 0;
const nomeNuovo = (segno: Oggetto): string => {
  let id: string;
  do id = `m${++conta}`;
  while (segno.regole.some((r) => r.nome === id) || segno.parti.some((p) => p.id === id));
  return id;
};

/** Una mossa nuova dopo un'altra (in punta, se non si dice dove). Restituisce anche il suo nome. */
export function aggiungi(segno: Oggetto, dopo: string | null, nuova: Omit<Regola, 'nome' | 'dove'>): { segno: Oggetto; id: string } {
  const id = nomeNuovo(segno);
  const righe = catena(segno);
  const da = dopo ?? righe[righe.length - 1]?.nome ?? segno.parti[0].id;
  const seguente = righe.find((r) => r.dove.parte === da);
  const regole = segno.regole.map((r) => (r === seguente ? { ...r, dove: { ...r.dove, parte: id } } : r));
  const posto = seguente ? regole.findIndex((r) => r.nome === seguente.nome) : regole.length;
  // Le regole si calcolano nell'ordine in cui sono scritte: la nuova va prima di quella che la segue.
  regole.splice(posto, 0, { nome: id, dove: { parte: da, etichetta: 'fine', quali: 'ultima' }, ...nuova });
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
  const senza: Oggetto = { ...segno, regole: segno.regole.filter((r) => r.nome !== nome) };
  const conAperture = ritocca(senza, m.id, (r) => {
    r['aperture/rami/quante'] = rami ? Math.round(stringi(rami.quante, 1, 40)) : undefined;
    r['aperture/rami/direzione'] = rami ? (rami.alterni ? { turno: [rami.angolo, -rami.angolo] } : rami.angolo) : undefined;
    r['aperture/rami/da'] = rami ? rami.da : undefined;
    r['aperture/rami/a'] = rami ? rami.a : undefined;
  });
  if (!rami || rami.scelte.length === 0) return conAperture;
  const regola: Regola = { nome, dove: { parte: m.id, etichetta: 'rami', quali: rami.quali }, cosa: sceltaDa(rami.scelte, rami.modo), come: { stacco: false, continuita: 'liscio' }, ritocchi: { 'oggetto/grandezza': rami.grandezza } };
  // Le altre variabili che qualcuno ha scritto sui rami restano.
  const vecchia = segno.regole.find((r) => r.nome === nome);
  return { ...conAperture, regole: [...conAperture.regole, vecchia ? { ...vecchia, dove: { ...vecchia.dove, ...regola.dove }, cosa: regola.cosa, ritocchi: { ...vecchia.ritocchi, 'oggetto/grandezza': metti(vecchia.ritocchi?.['oggetto/grandezza'], rami.grandezza) } } : regola] };
}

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
  const prima = conForma(lib, segno, m, m.l * u, m.g * u);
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
export const TASTI: Array<{ id: string; nome: string; regola: (dopoG: number) => Omit<Regola, 'nome' | 'dove'> }> = [
  { id: 'dritto', nome: 'dritto', regola: () => ({ cosa: 'Curva', ritocchi: { 'passaggi/allunga/di': 2.5, 'passaggi/piega/gradi': 0 } }) },
  { id: 'curva', nome: 'curva', regola: (g) => ({ cosa: 'Curva', ritocchi: { 'passaggi/allunga/di': 2.8, 'passaggi/piega/gradi': g > 0 ? -80 : 80 } }) },
  { id: 'occhiello', nome: 'occhiello', regola: () => ({ cosa: 'Occhiello a goccia', ritocchi: { 'passaggi/allunga/di': 5.5, 'passaggi/piega/gradi': 292 } }) },
  { id: 'punto', nome: 'punto', regola: () => ({ cosa: 'Punto', come: { stacco: true, distanza: 2.6 } }) },
  { id: 'baffi', nome: 'baffi', regola: () => ({ cosa: 'Baffi', come: { stacco: true, distanza: 0.4 } }) },
  { id: 'oggetto', nome: 'oggetto', regola: () => ({ cosa: 'Gomitolo' }) },
];

export function daElenco(lista: Array<Omit<Regola, 'nome' | 'dove'>>, angolo = 0): Oggetto {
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

/** I segni da cui si puo' partire. */
export const PARTENZE: Array<{ nome: string; segno: () => Oggetto }> = [
  {
    nome: 'Occhiello e baffi',
    segno: () => daElenco([curva(46, -40), curva(40, 82), { cosa: 'Occhiello a goccia', ritocchi: { 'passaggi/allunga/di': 6.2, 'passaggi/piega/gradi': 292 } }, curva(30, 44), { cosa: 'Punto', come: { stacco: true, distanza: 2.6 } }, { cosa: 'Baffi', come: { stacco: true, distanza: 0.4 } }]),
  },
  { nome: 'Stelo e gomitolo', segno: () => daElenco([curva(44, -30), curva(42, 54), { cosa: 'Gomitolo' }]) },
  { nome: 'Stelo e rosetta', segno: () => daElenco([curva(50, -36), curva(38, 62), { cosa: 'Rosetta', come: { stacco: true, distanza: 0.5 } }]) },
  { nome: 'Occhielli in fila', segno: () => daElenco([curva(32, 40), { cosa: 'Occhiello a goccia', ritocchi: { 'passaggi/allunga/di': 3.4, 'passaggi/piega/gradi': 350 }, volte: 3 }, curva(28, -50), { cosa: 'Stella', come: { stacco: true, distanza: 2 } }]) },
  { nome: 'Fiore a occhielli', segno: () => ({ ...segnoVuoto(), nome: 'Fiore a occhielli', parti: [{ id: 'stelo', oggetto: 'Stelo', ritocchi: { 'passaggi/allunga/di': 8.5, 'passaggi/piega/gradi': 14 } }], regole: [
    { nome: 'occhiello', dove: { parte: 'stelo', etichetta: 'fine', quali: 'ultima' }, cosa: 'Occhiello', come: { continuita: 'spigolo', angolo: 0 }, ritocchi: { 'passaggi/allunga/di': 6.4, 'passaggi/piega/gradi': 460 } },
    { nome: 'giro', dove: { parte: 'occhiello', etichetta: 'fine', quali: 'ultima' }, cosa: 'Giro', come: { continuita: 'spigolo', angolo: -145 }, ritocchi: { 'passaggi/allunga/di': 7.4, 'passaggi/piega/gradi': 345 } },
  ] }) },
];
