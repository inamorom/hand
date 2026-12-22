/**
 * La mappa delle variabili, come la mostra la pagina di prova (INTENTO #65:
 * "una logica ferrea su quali variabili gestire e come e dove").
 *
 * Qui non c'è schermo: solo l'elenco. Per ogni cosa della grammatica (una
 * linea, un gruppo di aperture, una regola col suo giunto, un oggetto) questa
 * funzione dà la SCHEDA: sezioni sempre nello stesso ordine, e in ogni sezione
 * le RIGHE, una per variabile. Ogni riga dice il nome, l'indirizzo, l'unità,
 * il valore di partenza, che controllo serve, chi l'ha voluta, e sa leggere e
 * scrivere il suo valore nella libreria.
 *
 * Le due interfacce (nodi, clic sul disegno) usano questo elenco e basta:
 * cambiano come ci si arriva, non che cosa si regola.
 */

import { ENVELOPE_CHANNEL_META, carryCommonCurveParams, getCurveGenerator, grammatica as G, listCurveGenerators } from '../core';
import { PEN_STRATEGY_ORDER } from '../pen/presets';

type Libreria = G.Libreria;
type Linea = G.Linea;
type Oggetto = G.Oggetto;
type Chi = G.Chi;

// ---------------------------------------------------------------------------
// Le cinque cose, coi loro colori (la legenda della pagina)
// ---------------------------------------------------------------------------

export type Cosa = 'linea' | 'gruppo' | 'giunto' | 'regola' | 'oggetto';

export const COSE: Array<{ id: Cosa; nome: string; colore: string; frase: string }> = [
  { id: 'linea', nome: 'Linea', colore: '#111214', frase: `l'unica cosa che lascia inchiostro` },
  { id: 'gruppo', nome: 'Gruppo di aperture', colore: '#0e8f83', frase: 'i punti di una linea dove si può attaccare qualcosa' },
  { id: 'giunto', nome: 'Giunto', colore: '#d6336c', frase: 'come si attacca: sta sul collegamento' },
  { id: 'regola', nome: 'Regola', colore: '#e8590c', frase: 'a quali aperture, che cosa, quante volte' },
  { id: 'oggetto', nome: 'Oggetto', colore: '#3b5bdb', frase: 'un nome dato a linee, altri oggetti e regole' },
];

export const coloreDi = (cosa: Cosa): string => COSE.find((c) => c.id === cosa)?.colore ?? '#111214';

/** Che cosa è aperto nella scheda. */
export type Selezione =
  | { tipo: 'cosa'; id: string }
  | { tipo: 'gruppo'; id: string; etichetta: string }
  | { tipo: 'regola'; id: string; nome: string };

// ---------------------------------------------------------------------------
// Righe, sezioni, schede
// ---------------------------------------------------------------------------

export interface Opzione {
  v: string | boolean | null;
  t: string;
}

/** Il controllo che serve a una riga. `valore` e `scelta` sono il Valore della grammatica: lo stesso controllo ovunque. */
export type Controllo =
  | { t: 'valore'; min: number; max: number; intero?: boolean }
  | { t: 'scelta'; opzioni: Opzione[] }
  | { t: 'uno-tra'; opzioni: Opzione[] }
  | { t: 'piu-tra'; opzioni: Opzione[]; vuoto: string }
  | { t: 'numero'; min?: number; max?: number; intero?: boolean; vuoto?: string }
  | { t: 'testo'; vuoto?: string }
  | { t: 'colore' }
  | { t: 'elenco'; vuoto?: string }
  | { t: 'si-no' }
  | { t: 'quali' }
  | { t: 'grafico'; asseX: [string, string]; asseY: string; min: number; max: number; per?: number }
  | { t: 'punti' }
  | { t: 'nota' };

export interface Riga {
  /** Unica nella scheda. */
  chiave: string;
  nome: string;
  /** L'indirizzo della variabile rispetto alla sua cosa, come lo scrive un ritocco. */
  indirizzo: string;
  unita: string;
  controllo: Controllo;
  /** Il valore quando nessuno ha scritto niente. */
  partenza: unknown;
  /** `undefined`: nessuno l'ha scritta, vale la partenza. */
  leggi: (lib: Libreria) => unknown;
  /** `undefined` la riporta alla partenza (o, per un ritocco, al valore ereditato). */
  scrivi: (lib: Libreria, v: unknown) => Libreria;
  /** Chi ha voluto questa variabile (dalla mappa `variabili.ts`). */
  chi?: Chi;
  nota?: string;
  /** Un ritocco: la riga si può togliere, e allora torna a valere quello che c'era sotto. */
  ritocco?: boolean;
  /** Non ha una partenza a cui tornare: un nome, che cosa attaccare. */
  obbligata?: boolean;
  /** Può cambiare da una copia all'altra, quindi si può ritoccare da fuori per indirizzo. */
  ritoccabile?: boolean;
  /** La riga c'è ma adesso non conta, e questo è il motivo: resta in pagina, grigia, e il valore scritto resta. */
  ferma?: string;
}

export interface Azione {
  nome: string;
  titolo?: string;
  /** Se ci sono, l'azione chiede prima di scegliere tra queste. */
  opzioni?: Opzione[];
  fai: (lib: Libreria, scelta?: string) => { lib: Libreria; selezione?: Selezione };
}

/** Un blocco di righe con un titolo suo dentro una sezione: un passaggio, una parte, una regola, un gruppo. */
export interface Blocco {
  titolo?: string;
  frase?: string;
  /** Il blocco è un'altra cosa della grammatica: il titolo la apre. */
  apri?: Selezione;
  cosa?: Cosa;
  righe: Riga[];
  azioni: Azione[];
}

export interface Sezione {
  nome: string;
  frase?: string;
  cosa: Cosa;
  blocchi: Blocco[];
  azioni: Azione[];
}

export interface Scheda {
  cosa: Cosa;
  /** "Linea", "Gruppo di aperture"… */
  tipo: string;
  titolo: string;
  frase: string;
  sezioni: Sezione[];
  azioni: Azione[];
}

// ---------------------------------------------------------------------------
// Leggere e scrivere dentro la libreria senza cambiarla sul posto
// ---------------------------------------------------------------------------

export type Via = Array<string | number>;

export function leggiIn(o: unknown, via: Via): unknown {
  let x = o;
  for (const p of via) {
    if (x === null || x === undefined || typeof x !== 'object') return undefined;
    x = (x as Record<string | number, unknown>)[p];
  }
  return x;
}

/** Mette `v` in fondo alla via; `undefined` toglie la chiave. */
export function mettiIn<T>(o: T, via: Via, v: unknown): T {
  if (via.length === 0) return v as T;
  const [p, ...resto] = via;
  if (Array.isArray(o)) {
    const a = [...o];
    a[p as number] = mettiIn(a[p as number], resto, v);
    return a as unknown as T;
  }
  const base = (o && typeof o === 'object' ? o : {}) as Record<string | number, unknown>;
  const nuovo = mettiIn(base[p], resto, v);
  const out = { ...base };
  if (nuovo === undefined) delete out[p];
  else out[p] = nuovo;
  return out as T;
}

const cambia = (lib: Libreria, id: string, f: (def: Linea | Oggetto) => Linea | Oggetto): Libreria =>
  lib[id] ? { ...lib, [id]: f(lib[id]) } : lib;
const cambiaLinea = (lib: Libreria, id: string, f: (def: Linea) => Linea): Libreria =>
  cambia(lib, id, (d) => (d.tipo === 'linea' ? f(d) : d));
const cambiaOggetto = (lib: Libreria, id: string, f: (def: Oggetto) => Oggetto): Libreria =>
  cambia(lib, id, (d) => (d.tipo === 'oggetto' ? f(d) : d));

interface DatiRiga {
  nome: string;
  indirizzo: string;
  unita?: string;
  controllo: Controllo;
  partenza?: unknown;
  nota?: string;
  /** Di quale cosa è la variabile, per cercare chi l'ha voluta quando l'indirizzo non basta. */
  di?: 'linea' | 'oggetto';
  /** Indirizzo da cercare nella mappa, quando è diverso da quello mostrato. */
  nellaMappa?: string;
  ritocco?: boolean;
  obbligata?: boolean;
}

/**
 * Quello che un ritocco può cambiare oltre ai Valori (che cambiano da una copia all'altra): il motore
 * legge da un ritocco anche la penna, il tratto di linea delle aperture, i grafici e l'acceso di un passaggio.
 */
const SI_RITOCCA = [
  /^penna\/(penna|verso|colore)$/,
  /^aperture\/[^/]+\/(da|a|irregolarita|attacchi)$/,
  /^passaggi\/[^/]+\/[^/]+$/,
  /^lungo\/[^/]+\/grafico$/,
];

function riga(id: string, via: Via, d: DatiRiga): Riga {
  const v = G.variabile(d.nellaMappa ?? d.indirizzo, d.di);
  return {
    chiave: `${id}|${d.indirizzo}`,
    nome: d.nome,
    indirizzo: d.indirizzo,
    unita: d.unita ?? '',
    controllo: d.controllo,
    partenza: d.partenza,
    nota: d.nota,
    chi: v?.chi,
    ritocco: d.ritocco,
    obbligata: d.obbligata,
    ritoccabile: (v?.valore ?? false) || SI_RITOCCA.some((r) => r.test(d.indirizzo)),
    leggi: (lib) => leggiIn(lib[id], via),
    scrivi: (lib, val) => cambia(lib, id, (def) => mettiIn(def, via, val)),
  };
}

// ---------------------------------------------------------------------------
// Parole per valori e scelte (riassunti che si leggono senza aprire niente)
// ---------------------------------------------------------------------------

const num = (n: number): string => (Math.round(n * 100) / 100).toString().replace('.', ',');

/** Un Valore in parole: "3,6 ± 0,7 mm", "a turno 3, 5, 8", "per ordine". */
export function valoreInParole(v: unknown, unita = ''): string {
  const u = unita && unita.length <= 3 ? ` ${unita}` : '';
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return `${num(v)}${u}`;
  if (typeof v !== 'object') return String(v);
  const o = v as G.ValoreNum;
  let base = '';
  if (o.turno) base = `a turno ${o.turno.map(num).join(', ')}`;
  else if (o.ordine) base = o.anello ? 'per ordine, ad anello' : 'per ordine';
  else if (o.passi) base = `a passi da ${num(o.passi.da)}, ogni volta ${o.passi.passo >= 0 ? '+' : ''}${num(o.passi.passo)}`;
  else base = num(o.fisso ?? 0);
  if (o.caso) base += ` ± ${num(o.caso)}`;
  return `${base}${u}`;
}

/** Una scelta in parole, coi pesi in percentuale. */
export function sceltaInParole<T>(s: G.Scelta<T> | undefined, nome: (t: T) => string): string {
  if (s === undefined) return '';
  if (s !== null && typeof s === 'object') {
    const o = s as { turno?: T[]; caso?: Array<[T, number]>; ordine?: Array<[number, T]> };
    if (o.turno) return `a turno: ${o.turno.map(nome).join(', ')}`;
    if (o.caso) {
      const pesi = G.pesiInPercento(s) ?? [];
      return `a caso: ${pesi.map(([t, p]) => `${nome(t)} ${Math.round(p)}%`).join(', ')}`;
    }
    if (o.ordine) return `per ordine: ${o.ordine.map(([, t]) => nome(t)).join(', ')}`;
  }
  return nome(s as T);
}

const siNo = (b: boolean): string => (b ? 'sì' : 'no');
export const nomeCosa = (lib: Libreria, id: string | null): string => (id === null ? 'niente' : lib[id]?.nome ?? id);

/** Tutte le cose che una scelta può dare. */
export function candidati<T>(s: G.Scelta<T> | undefined): T[] {
  if (s === undefined) return [];
  if (s !== null && typeof s === 'object') {
    const o = s as { turno?: T[]; caso?: Array<[T, number]>; ordine?: Array<[number, T]> };
    if (o.turno) return o.turno;
    if (o.caso) return o.caso.map(([t]) => t);
    if (o.ordine) return o.ordine.map(([, t]) => t);
  }
  return [s as T];
}

// ---------------------------------------------------------------------------
// Pezzi di scheda condivisi
// ---------------------------------------------------------------------------

const SI_NO: Opzione[] = [
  { v: true, t: 'sì' },
  { v: false, t: 'no' },
];

const CONTINUITA: Opzione[] = [
  { v: 'spigolo', t: 'spigolo' },
  { v: 'liscio', t: 'liscio (stessa direzione)' },
  { v: 'liscio-pari-velocita', t: 'liscio a pari velocità' },
  { v: 'liscio-in-curvatura', t: 'liscio in curvatura' },
];

const CONTINUITA_VALORE: Opzione[] = [
  { v: 'libero', t: 'libero' },
  { v: 'spigolo', t: 'spigolo' },
  { v: 'liscio', t: 'liscio' },
  { v: 'liscio-in-curvatura', t: 'liscio in curvatura' },
];

export const CANALI: Record<G.Canale, string> = {
  width: 'spessore',
  pressure: 'pressione',
  tilt: 'inclinazione della penna',
  azimuth: 'direzione della punta',
  speed: 'velocità',
  wetness: 'acqua',
};

function righeNomeEMisura(id: string, di: 'linea' | 'oggetto'): Riga[] {
  return [
    riga(id, ['nome'], { nome: 'nome', indirizzo: 'oggetto/nome', controllo: { t: 'testo' }, di, obbligata: true }),
    riga(id, ['etichette'], { nome: 'etichette', indirizzo: 'oggetto/etichette', controllo: { t: 'elenco', vuoto: 'nessuna' }, di }),
    riga(id, ['grandezza'], { nome: 'grandezza', indirizzo: 'oggetto/grandezza', unita: '×', controllo: { t: 'valore', min: 0.1, max: 3 }, partenza: 1, di, nota: '1 = grande com\'è. Niente rimpicciolisce da solo.' }),
    riga(id, ['specchiato'], { nome: 'specchiato', indirizzo: 'oggetto/specchiato', controllo: { t: 'scelta', opzioni: SI_NO }, partenza: false, di }),
    riga(id, ['seme'], { nome: 'seme', indirizzo: 'oggetto/seme', controllo: { t: 'testo', vuoto: 'quello del foglio' }, di }),
    riga(id, ['ingombro'], { nome: 'ingombro', indirizzo: 'oggetto/ingombro', unita: 'mm', controllo: { t: 'numero', min: 0, vuoto: 'automatico' }, di }),
  ];
}

/** I passaggi di un posto: quelli scritti, nell'ordine, e poi quelli che ogni linea ha anche se nessuno li ha scritti. */
function sezionePassaggi(
  lib: Libreria,
  id: string,
  viaLista: Via,
  posto: G.Posto,
  indirizzo: string,
  cosa: Cosa,
  nellaMappa = indirizzo,
): Sezione {
  const scritti = (leggiIn(lib[id], viaLista) as G.Passaggio[] | undefined) ?? [];
  const nomeDi = (p: G.Passaggio) => p.nome ?? p.tipo;
  const sempre = posto === 'linea' ? G.PASSAGGI_DI_OGNI_LINEA.filter((t) => !scritti.some((p) => nomeDi(p) === t)) : [];
  const lista: Array<{ p: G.Passaggio; i: number }> = [
    ...scritti.map((p, i) => ({ p, i })),
    ...sempre.map((tipo) => ({ p: { tipo } as G.Passaggio, i: -1 })),
  ];

  /** Scrive dentro un passaggio; se è uno di quelli "che ci sono sempre" e non era scritto, lo scrive in fondo. */
  const scriviIn = (nome: string, tipo: string, dentro: Via) => (l: Libreria, val: unknown): Libreria =>
    cambia(l, id, (def) => {
      const ora = (leggiIn(def, viaLista) as G.Passaggio[] | undefined) ?? [];
      let i = ora.findIndex((p) => nomeDi(p) === nome);
      let lista2 = ora;
      if (i < 0) {
        if (val === undefined) return def;
        lista2 = [...ora, { tipo }];
        i = lista2.length - 1;
      }
      return mettiIn(def, viaLista, mettiIn(lista2, [i, ...dentro], val));
    });
  const leggiDa = (nome: string, dentro: Via) => (l: Libreria): unknown => {
    const ora = (leggiIn(l[id], viaLista) as G.Passaggio[] | undefined) ?? [];
    return leggiIn(ora.find((p) => nomeDi(p) === nome), dentro);
  };

  const blocchi: Blocco[] = lista.map(({ p, i }) => {
    const def = G.passaggio(p.tipo);
    const nome = nomeDi(p);
    const base = `${indirizzo}/${nome}`;
    const righe: Riga[] = [];
    const fatta = (chiave: string, d: DatiRiga, dentro: Via): Riga => ({
      ...riga(id, [], { ...d, nellaMappa: `${nellaMappa}/${nome}/${chiave}` }),
      leggi: leggiDa(nome, dentro),
      scrivi: scriviIn(nome, p.tipo, dentro),
    });
    // "Acceso" c'è sempre, anche nei passaggi che nessuno ha scritto: nessuna riga compare o sparisce.
    righe.push({
      ...fatta('spento', { nome: 'acceso', indirizzo: `${base}/spento`, controllo: { t: 'si-no' }, partenza: true }, ['spento']),
      leggi: (l) => {
        const s = leggiDa(nome, ['spento'])(l);
        return s === undefined ? undefined : !s;
      },
      scrivi: (l, val) => scriviIn(nome, p.tipo, ['spento'])(l, val === undefined || val === true ? undefined : true),
    });
    for (const sv of def?.valori ?? []) {
      const controllo: Controllo =
        typeof sv.partenza === 'number'
          ? { t: 'valore', min: sv.min ?? (sv.unita === '°' ? -360 : sv.unita === '×' ? 0 : Math.min(0, sv.partenza * 2)), max: sv.max ?? (sv.unita === '°' ? 360 : sv.unita === '×' ? 4 : Math.max(20, Math.abs(sv.partenza) * 4)) }
          : typeof sv.partenza === 'boolean'
            ? { t: 'si-no' }
            : { t: 'testo' };
      righe.push(
        fatta(sv.chiave, { nome: sv.nome, indirizzo: `${base}/${sv.chiave}`, unita: sv.unita, controllo, partenza: sv.partenza, nota: sv.descrizione }, ['valori', sv.chiave]),
      );
    }
    for (const g of def?.grafici ?? []) {
      righe.push(
        fatta(
          g.chiave,
          {
            nome: g.nome,
            indirizzo: `${base}/${g.chiave}`,
            controllo: { t: 'grafico', asseX: ['inizio della linea', 'fine'], asseY: g.nome, min: -1.5, max: 1.5 },
            partenza: undefined,
          },
          ['grafici', g.chiave],
        ),
      );
    }
    const azioni: Azione[] = [];
    if (i >= 0) {
      const sposta = (di: number) => (l: Libreria) => ({
        lib: cambia(l, id, (d) => {
          const ora = [...((leggiIn(d, viaLista) as G.Passaggio[] | undefined) ?? [])];
          const j = i + di;
          if (j < 0 || j >= ora.length) return d;
          [ora[i], ora[j]] = [ora[j], ora[i]];
          return mettiIn(d, viaLista, ora);
        }),
      });
      if (i > 0) azioni.push({ nome: '↑', titolo: 'Prima: i passaggi si fanno in ordine', fai: sposta(-1) });
      if (i < scritti.length - 1) azioni.push({ nome: '↓', titolo: 'Dopo', fai: sposta(1) });
      azioni.push({
        nome: 'togli',
        titolo: 'Toglie questo passaggio',
        fai: (l) => ({
          lib: cambia(l, id, (d) => mettiIn(d, viaLista, ((leggiIn(d, viaLista) as G.Passaggio[]) ?? []).filter((_, k) => k !== i))),
        }),
      });
    }
    return {
      titolo: def?.nome ?? p.tipo,
      frase: `${def?.descrizione ?? 'Passaggio non trovato nel registro.'}${i < 0 ? ' Ogni linea ce l\'ha: finché nessuno lo tocca non fa niente.' : ''}`,
      righe,
      azioni,
    };
  });

  const gia = new Set(lista.map((x) => nomeDi(x.p)));
  return {
    nome: 'Passaggi',
    frase: 'Si fanno in ordine, dall\'alto in basso. Vengono dal registro aperto.',
    cosa,
    blocchi,
    azioni: [
      {
        nome: '+ passaggio',
        opzioni: G.elencoPassaggi(posto).map((d) => ({ v: d.tipo, t: d.nome })),
        fai: (l, tipo) => {
          if (!tipo) return { lib: l };
          let nome = tipo;
          for (let k = 2; gia.has(nome); k++) nome = `${tipo}-${k}`;
          const nuovo: G.Passaggio = nome === tipo ? { tipo } : { tipo, nome };
          return { lib: cambia(l, id, (d) => mettiIn(d, viaLista, [...(((leggiIn(d, viaLista) as G.Passaggio[]) ?? [])), nuovo])) };
        },
      },
    ],
  };
}

/** Le variabili del giunto, sempre le stesse, scritte in uno dei tre gradini (apertura, regola, questa copia). */
function righeGiunto(lib: Libreria, id: string, via: Via, indirizzo: string): Riga[] {
  const g = G.GIUNTO_DI_PARTENZA;
  const r = (chiave: keyof G.Giunto, d: Omit<DatiRiga, 'indirizzo' | 'nellaMappa'>): Riga =>
    riga(id, [...via, chiave], { ...d, indirizzo: `${indirizzo}/${chiave}`, nellaMappa: `giunto/${chiave}` });
  const canali = new Set<G.Canale>(['width']);
  for (const def of Object.values(lib)) if (def.tipo === 'linea') for (const c of Object.keys(def.lungo ?? {})) canali.add(c as G.Canale);
  for (const c of Object.keys((leggiIn(lib[id], [...via, 'valori']) as object | undefined) ?? {})) canali.add(c as G.Canale);
  return [
    r('continuita', { nome: 'continuità della forma', controllo: { t: 'scelta', opzioni: CONTINUITA }, partenza: g.continuita }),
    r('stacco', { nome: 'stacco di penna', controllo: { t: 'scelta', opzioni: SI_NO }, partenza: g.stacco }),
    r('distanza', { nome: 'distanza', unita: 'mm', controllo: { t: 'valore', min: 0, max: 30 }, partenza: g.distanza, nota: 'Spazio vuoto tra l\'apertura e l\'inizio di ciò che si attacca.' }),
    r('angolo', { nome: 'angolo', unita: '°', controllo: { t: 'valore', min: -180, max: 180 }, partenza: g.angolo }),
    r('rispettoA', {
      nome: 'angolo rispetto a',
      controllo: {
        t: 'uno-tra',
        opzioni: [
          { v: 'apertura', t: 'la direzione dell\'apertura' },
          { v: 'foglio', t: 'il foglio (90 = in su)' },
          { v: 'oggetto', t: 'l\'oggetto che ha la regola' },
        ],
      },
      partenza: g.rispettoA,
    }),
    r('capo', {
      nome: 'capo dell\'oggetto attaccato',
      controllo: { t: 'uno-tra', opzioni: [{ v: 'inizio', t: 'il suo inizio' }, { v: 'fine', t: 'la sua fine' }] },
      partenza: g.capo,
    }),
    r('morbidezza', { nome: 'morbidezza del raccordo', unita: '×', controllo: { t: 'valore', min: 0.2, max: 3 }, partenza: g.morbidezza, nota: 'Sotto 1 il raccordo è teso, sopra 1 è molle. Conta quando il giunto è liscio.' }),
    ...[...canali].map((c) =>
      riga(id, [...via, 'valori', c], {
        nome: `${CANALI[c]} al giunto`,
        indirizzo: `${indirizzo}/valori/${c}`,
        nellaMappa: 'giunto/valori',
        controllo: { t: 'uno-tra', opzioni: CONTINUITA_VALORE },
        partenza: 'libero',
        nota: 'Come passa questo valore dalla linea prima a quella dopo.',
      }),
    ),
  ];
}

// ---------------------------------------------------------------------------
// Linea
// ---------------------------------------------------------------------------

function sezioneForma(id: string, def: Linea): Sezione {
  const famiglia = 'famiglia' in def.forma ? def.forma.famiglia : null;
  const nasce: Riga = {
    ...riga(id, [], {
      nome: 'nasce da',
      indirizzo: 'forma/famiglia',
      controllo: {
        t: 'uno-tra',
        opzioni: [{ v: 'punti', t: 'punti messi a mano' }, ...listCurveGenerators().map((d) => ({ v: d.id, t: d.name }))],
      },
      partenza: 'punti',
    }),
    leggi: (l) => {
      const d = l[id];
      return d?.tipo === 'linea' && 'famiglia' in d.forma ? d.forma.famiglia : undefined;
    },
    scrivi: (l, v) =>
      cambiaLinea(l, id, (d) => {
        if (v === 'punti' || v === undefined) return 'punti' in d.forma ? d : { ...d, forma: { punti: puntiDellaForma(l, id) } };
        // Changing family keeps what every line has: its length and its starting direction (list 149).
        const tenuti = 'famiglia' in d.forma ? carryCommonCurveParams(d.forma.famiglia, d.forma.parametri, String(v)) : {};
        return { ...d, forma: { famiglia: String(v), parametri: tenuti as Record<string, G.ParametroDiFamiglia> } };
      }),
  };
  const righe: Riga[] = [nasce];
  if (famiglia === null) {
    righe.push(
      riga(id, ['forma', 'punti'], {
        nome: 'punti di forma',
        indirizzo: 'forma/punti',
        unita: 'mm',
        controllo: { t: 'punti' },
        obbligata: true,
        nota: 'Trascina i punti. Doppio clic sulla linea aggiunge un punto, doppio clic su un punto lo toglie. Ogni punto ha la sua continuità.',
      }),
    );
  } else {
    const desc = getCurveGenerator(famiglia);
    const scritti = ('famiglia' in def.forma ? def.forma.parametri : undefined) ?? {};
    for (const campo of desc?.paramSchema ?? []) {
      // Un parametro che conta solo con una certa scelta resta in pagina: grigio, col motivo.
      let ferma: string | undefined;
      if (campo.showWhen) {
        const da = desc?.paramSchema.find((c) => c.key === campo.showWhen?.key);
        const ora = scritti[campo.showWhen.key] ?? da?.default;
        if (ora !== campo.showWhen.equals) {
          const voce = da?.options?.find((o) => o.value === campo.showWhen?.equals)?.label ?? String(campo.showWhen.equals);
          ferma = `Conta solo quando «${da?.label ?? campo.showWhen.key}» è «${voce}».`;
        }
      }
      const controllo: Controllo =
        campo.options && campo.options.length > 0
          ? { t: 'uno-tra', opzioni: campo.options.map((o) => ({ v: String(o.value), t: o.label })) }
          : typeof campo.default === 'number'
            ? { t: 'valore', min: campo.min ?? -100, max: campo.max ?? 100 }
            : typeof campo.default === 'boolean'
              ? { t: 'si-no' }
              : { t: 'testo' };
      righe.push({
        ...riga(id, ['forma', 'parametri', campo.key], {
          nome: campo.label,
          indirizzo: `forma/${campo.key}`,
          unita: campo.unit ?? '',
          controllo,
          partenza: campo.default,
          nota: campo.description,
        }),
        ferma,
      });
    }
  }
  return {
    nome: 'Forma',
    frase: famiglia === null ? 'La linea passa per questi punti.' : `La linea viene dalla famiglia «${getCurveGenerator(famiglia)?.name ?? famiglia}» del registro delle curve.`,
    cosa: 'linea',
    blocchi: [{ righe, azioni: [] }],
    azioni: [],
  };
}

/** I punti per cui passa la forma di una linea com'è adesso (senza passaggi): serve a tornare ai punti a mano tenendo la forma. */
export function puntiDellaForma(lib: Libreria, id: string, quanti = 9): G.PuntoForma[] {
  const def = lib[id];
  if (!def || def.tipo !== 'linea') return [];
  if ('punti' in def.forma) return def.forma.punti;
  const nuda: Linea = { tipo: 'linea', nome: def.nome, forma: def.forma, inizio: false, fine: false };
  const p = G.valuta({ [id]: nuda }, id, 'forma').tratti[0]?.punti ?? [];
  if (p.length < 2) return [{ x: 0, y: 0 }, { x: 10, y: 0 }];
  const fuori: G.PuntoForma[] = [];
  for (let k = 0; k < quanti; k++) {
    const q = p[Math.round((k / (quanti - 1)) * (p.length - 1))];
    fuori.push({ x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100 });
  }
  return fuori;
}

function sezioneLungo(id: string, def: Linea): Sezione {
  // Lo spessore c'è sempre: senza grafico vale quello della penna, ma ogni copia può averne di più o di meno.
  const scritti = Object.keys(def.lungo ?? {}) as G.Canale[];
  const presenti: G.Canale[] = ['width', ...scritti.filter((c) => c !== 'width')];
  const blocchi: Blocco[] = presenti.map((c) => {
    const meta = ENVELOPE_CHANNEL_META[c];
    return {
      titolo: CANALI[c],
      frase: c === 'width' ? 'Il grafico moltiplica lo spessore della penna; l\'asse è in millimetri.' : undefined,
      righe: [
        riga(id, ['lungo', c, 'grafico'], {
          nome: `${CANALI[c]} lungo la linea`,
          indirizzo: `lungo/${c}/grafico`,
          unita: c === 'width' ? 'mm' : meta.unit,
          controllo: { t: 'grafico', asseX: ['inizio della linea', 'fine'], asseY: CANALI[c], min: 0, max: meta.max, per: c === 'width' ? -1 : undefined },
        }),
        riga(id, ['lungo', c, 'scala'], {
          nome: 'quanto, per questa copia',
          indirizzo: `lungo/${c}/scala`,
          unita: '×',
          controllo: { t: 'valore', min: 0, max: 3 },
          partenza: 1,
          nota: 'Moltiplica tutto il grafico: con "± a caso" ogni copia è un po\' più spessa o più sottile.',
        }),
      ],
      azioni: scritti.includes(c) ? [{ nome: 'togli', fai: (l) => ({ lib: cambiaLinea(l, id, (d) => mettiIn(d, ['lungo', c], undefined)) }) }] : [],
    };
  });
  const mancano = (Object.keys(CANALI) as G.Canale[]).filter((c) => !presenti.includes(c));
  return {
    nome: 'Lungo la linea',
    frase: 'Valori che cambiano dall\'inizio alla fine della linea. Senza un grafico vale quello della penna.',
    cosa: 'linea',
    blocchi,
    azioni:
      mancano.length === 0
        ? []
        : [
            {
              nome: '+ grafico',
              opzioni: mancano.map((c) => ({ v: c, t: CANALI[c] })),
              fai: (l, c) => ({
                lib: c
                  ? cambiaLinea(l, id, (d) =>
                      mettiIn(d, ['lungo', c], { grafico: [{ u: 0, v: 1, continuity: 'C1' }, { u: 1, v: 1, continuity: 'C1' }] }),
                    )
                  : l,
              }),
            },
          ],
  };
}

function riassuntoGruppo(g: Partial<G.Gruppo> | false | undefined, partenzaQuante: number): string {
  if (g === false) return 'spenta';
  const quante = valoreInParole(g?.quante ?? partenzaQuante);
  const tratto = g?.da !== undefined || g?.a !== undefined ? `, dal ${valoreInParole(g?.da ?? 0)}% al ${valoreInParole(g?.a ?? 100)}% della linea` : '';
  return `${quante}${tratto}`;
}

function sezioneAperture(id: string, def: Linea): Sezione {
  const capo = (quale: 'inizio' | 'fine'): Blocco => ({
    titolo: quale,
    frase: quale === 'inizio' ? 'L\'apertura dove la linea comincia.' : 'L\'apertura dove la linea finisce.',
    apri: { tipo: 'gruppo', id, etichetta: quale },
    cosa: 'gruppo',
    righe: [
      {
        ...riga(id, [quale], { nome: 'c\'è', indirizzo: `aperture/${quale}`, nellaMappa: 'aperture', controllo: { t: 'si-no' }, partenza: true }),
        leggi: (l) => {
          const d = l[id];
          return d?.tipo === 'linea' && d[quale] === false ? false : undefined;
        },
        scrivi: (l, v) => cambiaLinea(l, id, (d) => mettiIn(d, [quale], v === false ? false : undefined)),
      },
    ],
    azioni: [],
  });
  const gruppi: Blocco[] = (def.aperture ?? []).map((g, i) => ({
    titolo: `«${g.etichetta}»: ${riassuntoGruppo(g, 0)}`,
    apri: { tipo: 'gruppo', id, etichetta: g.etichetta },
    cosa: 'gruppo',
    righe: [],
    azioni: [
      {
        nome: 'togli',
        fai: (l) => ({ lib: cambiaLinea(l, id, (d) => ({ ...d, aperture: (d.aperture ?? []).filter((_, k) => k !== i) })) }),
      },
    ],
  }));
  return {
    nome: 'Aperture',
    frase: 'I punti di questa linea dove si può attaccare qualcosa. Inizio e fine ci sono sempre; gli altri gruppi si aggiungono.',
    cosa: 'gruppo',
    blocchi: [capo('inizio'), capo('fine'), ...gruppi],
    azioni: [
      {
        nome: '+ gruppo di aperture',
        fai: (l) => {
          let etichetta = 'aperture';
          for (let k = 2; (def.aperture ?? []).some((g) => g.etichetta === etichetta); k++) etichetta = `aperture ${k}`;
          return {
            lib: cambiaLinea(l, id, (d) => ({ ...d, aperture: [...(d.aperture ?? []), { etichetta, quante: 3 }] })),
            selezione: { tipo: 'gruppo', id, etichetta },
          };
        },
      },
    ],
  };
}

function sezionePenna(id: string): Sezione {
  return {
    nome: 'Penna',
    frase: 'Qui la penna è solo un contorno semplice: il tratto vero lo fa il Tratto.',
    cosa: 'linea',
    blocchi: [
      {
        righe: [
          riga(id, ['penna', 'penna'], {
            nome: 'penna',
            indirizzo: 'penna/penna',
            controllo: {
              t: 'uno-tra',
              opzioni: [
                { v: null, t: 'quella del foglio' },
                { v: 'nessuna', t: 'nessuna: linea di costruzione, non lascia inchiostro' },
                ...PEN_STRATEGY_ORDER.map((p) => ({ v: p as string, t: p })),
              ],
            },
            partenza: null,
          }),
          riga(id, ['penna', 'colore'], { nome: 'colore', indirizzo: 'penna/colore', controllo: { t: 'colore' }, partenza: G.COLORE_DI_PARTENZA }),
          riga(id, ['penna', 'verso'], {
            nome: 'verso del tracciato',
            indirizzo: 'penna/verso',
            controllo: { t: 'uno-tra', opzioni: [{ v: 'avanti', t: 'avanti' }, { v: 'indietro', t: 'indietro' }] },
            partenza: 'avanti',
          }),
          riga(id, ['penna', 'tremolio'], { nome: 'tremolio del tratto', indirizzo: 'penna/tremolio', unita: 'mm', controllo: { t: 'valore', min: 0, max: 2 }, partenza: 0 }),
          riga(id, ['penna', 'ritocchi'], {
            nome: 'ritocchi ai parametri della penna',
            indirizzo: 'penna/ritocchi',
            controllo: { t: 'nota' },
            nota: 'Sono i parametri del Tratto: in questa pagina di prova si vedono ma non si regolano ancora.',
          }),
        ],
        azioni: [],
      },
    ],
    azioni: [],
  };
}

function schedaLinea(lib: Libreria, id: string, def: Linea): Scheda {
  return {
    cosa: 'linea',
    tipo: 'Linea',
    titolo: def.nome,
    frase: "L'unica cosa che lascia inchiostro.",
    sezioni: [
      { nome: 'Nome e misura', cosa: 'linea', blocchi: [{ righe: righeNomeEMisura(id, 'linea'), azioni: [] }], azioni: [] },
      sezioneForma(id, def),
      sezionePassaggi(lib, id, ['passaggi'], 'linea', 'passaggi', 'linea'),
      sezioneLungo(id, def),
      sezioneAperture(id, def),
      sezionePenna(id),
    ],
    azioni: azioniDellaCosa(lib, id),
  };
}

// ---------------------------------------------------------------------------
// Gruppo di aperture
// ---------------------------------------------------------------------------

function schedaGruppo(lib: Libreria, id: string, def: Linea, etichetta: string): Scheda | null {
  const capo = etichetta === 'inizio' || etichetta === 'fine';
  const indice = capo ? -1 : (def.aperture ?? []).findIndex((g) => g.etichetta === etichetta);
  if (!capo && indice < 0) return null;
  const via: Via = capo ? [etichetta] : ['aperture', indice];
  const gruppo = (capo ? def[etichetta as 'inizio' | 'fine'] : def.aperture?.[indice]) as Partial<G.Gruppo> | false | undefined;
  const base = `aperture/${etichetta}`;
  const r = (chiave: string, d: Omit<DatiRiga, 'indirizzo'>): Riga => riga(id, [...via, chiave], { ...d, indirizzo: `${base}/${chiave}` });
  const righe: Riga[] = [];
  if (!capo) righe.push(r('etichetta', { nome: 'etichetta', controllo: { t: 'testo' }, obbligata: true, nota: 'Il nome con cui le regole chiamano queste aperture.' }));
  righe.push(
    r('quante', { nome: 'quante', controllo: { t: 'valore', min: 0, max: 60, intero: true }, partenza: capo ? 1 : 0 }),
    r('da', { nome: 'da', unita: '%', controllo: { t: 'numero', min: 0, max: 100 }, partenza: 0, nota: 'In percentuale della lunghezza della linea.' }),
    r('a', { nome: 'a', unita: '%', controllo: { t: 'numero', min: 0, max: 100 }, partenza: 100 }),
    r('irregolarita', { nome: 'irregolarità', unita: '± %', controllo: { t: 'numero', min: 0, max: 100 }, partenza: 0, nota: 'Quanto ogni apertura si sposta a caso, in percentuale dello spazio tra due aperture.' }),
    r('direzione', { nome: 'direzione', unita: '°', controllo: { t: 'valore', min: -180, max: 360 }, partenza: 0, nota: 'Da che parte guarda l\'apertura, a partire dalla direzione della linea in quel punto. "Per ordine" da 0 a 360 fa una corona.' }),
    r('area', { nome: 'il cerchio: di quanto può spostarsi', unita: 'mm', controllo: { t: 'valore', min: 0, max: 60 }, partenza: 0, nota: 'Raggio dell\'area in cui ogni punto può spostarsi a caso. La linea si adatta prima e dopo senza spigoli; la linea che continua dalla fine torna al suo posto, così quello che segue resta fermo. Un ramo, un oggetto o una cosa staccata vanno col punto.' }),
    r('areaPortata', { nome: 'il cerchio: fin dove la linea si adatta', unita: 'mm', controllo: { t: 'numero', min: 0, vuoto: 'fino al cerchio vicino o al capo' }, nota: 'Prima e dopo il punto. Vuoto: fino al punto con cerchio più vicino da ogni parte, o al capo della linea.' }),
    r('areaSchiacciata', { nome: 'il cerchio: tondo o schiacciato', controllo: { t: 'numero', min: -1, max: 1 }, partenza: 0, nota: '0 tondo. Verso 1 il punto si muove solo di traverso alla linea; verso −1 solo lungo la linea.' }),
    r('areaAlCentro', { nome: 'il cerchio: più spesso vicino al centro', controllo: { t: 'numero', min: 0, max: 4 }, partenza: 1, nota: '0: ovunque nel cerchio con la stessa probabilità. 1: più spesso vicino al centro. Oltre: sempre più vicino.' }),
    r('attacchi', { nome: 'quanti attacchi regge', controllo: { t: 'numero', min: 1, intero: true }, partenza: 1 }),
    r('visibile', { nome: 'visibile da fuori', controllo: { t: 'si-no' }, partenza: true, nota: 'Se un oggetto più grande può attaccarsi qui.' }),
    r('continuitaPermesse', { nome: 'continuità permesse', controllo: { t: 'piu-tra', opzioni: CONTINUITA, vuoto: 'tutte' }, nota: 'Un giunto diverso da queste viene segnalato, non corretto di nascosto.' }),
  );
  const singole = (gruppo && gruppo.singole) || {};
  const blocchiSingole: Blocco[] = Object.keys(singole).map((k) => ({
    titolo: `apertura numero ${k}`,
    righe: [
      riga(id, [...via, 'singole', k, 'dove'], { nome: 'posto sulla linea', indirizzo: `${base}/singole/${k}/dove`, nellaMappa: `${base}/singole`, unita: '%', controllo: { t: 'numero', min: 0, max: 100, vuoto: 'dove cade' } }),
      riga(id, [...via, 'singole', k, 'direzione'], { nome: 'direzione', indirizzo: `${base}/singole/${k}/direzione`, nellaMappa: `${base}/singole`, unita: '°', controllo: { t: 'valore', min: -180, max: 360 } }),
      riga(id, [...via, 'singole', k, 'attacchi'], { nome: 'quanti attacchi regge', indirizzo: `${base}/singole/${k}/attacchi`, nellaMappa: `${base}/singole`, controllo: { t: 'numero', min: 1, intero: true, vuoto: 'come le altre' } }),
    ],
    azioni: [{ nome: 'togli', fai: (l) => ({ lib: cambia(l, id, (d) => mettiIn(d, [...via, 'singole', k], undefined)) }) }],
  }));
  return {
    cosa: 'gruppo',
    tipo: 'Gruppo di aperture',
    titolo: `«${etichetta}» di ${def.nome}`,
    frase: capo ? `L'apertura dove la linea ${etichetta === 'inizio' ? 'comincia' : 'finisce'}: c'è sempre, salvo spegnerla.` : 'Punti della linea dove si può attaccare qualcosa.',
    sezioni: [
      { nome: 'Gruppo di aperture', cosa: 'gruppo', blocchi: [{ righe, azioni: [] }], azioni: [] },
      {
        nome: 'Giunto: primo gradino',
        frase: 'Come si attacca qualunque cosa a queste aperture, se la regola non dice altro.',
        cosa: 'giunto',
        blocchi: [{ righe: righeGiunto(lib, id, [...via, 'giunto'], `${base}/giunto`), azioni: [] }],
        azioni: [],
      },
      sezionePassaggi(lib, id, [...via, 'passaggi'], 'aperture', `${base}/passaggi`, 'gruppo'),
      {
        nome: 'Una sola apertura',
        frase: 'Ritocchi a una sola apertura del gruppo, per numero.',
        cosa: 'gruppo',
        blocchi: blocchiSingole,
        azioni: [
          {
            nome: '+ ritocca un\'apertura',
            opzioni: Array.from({ length: 24 }, (_, k) => ({ v: String(k + 1), t: `numero ${k + 1}` })).filter((o) => !(String(o.v) in singole)),
            fai: (l, k) => ({ lib: k ? cambia(l, id, (d) => mettiIn(d, [...via, 'singole', k], {})) : l }),
          },
        ],
      },
    ],
    azioni: [{ nome: `apri la linea «${def.nome}»`, fai: (l) => ({ lib: l, selezione: { tipo: 'cosa', id } }) }],
  };
}

// ---------------------------------------------------------------------------
// Ritocchi: una variabile di un'altra cosa, per indirizzo
// ---------------------------------------------------------------------------

/** Tutte le righe di una cosa: la sua scheda più quelle dei suoi gruppi di aperture o delle sue regole. */
const RIGHE_GIA_FATTE = new WeakMap<Libreria, Map<string, Riga[]>>();

/** Tutte le righe di una cosa: le sue, quelle dei suoi gruppi di aperture e quelle delle sue regole. */
export function tutteLeRighe(lib: Libreria, id: string): Riga[] {
  // La libreria non cambia mai sul posto: lo stesso elenco si fa una volta sola.
  let fatte = RIGHE_GIA_FATTE.get(lib);
  if (!fatte) RIGHE_GIA_FATTE.set(lib, (fatte = new Map()));
  let righe = fatte.get(id);
  if (!righe) fatte.set(id, (righe = righeDi(lib, id)));
  return righe;
}

function righeDi(lib: Libreria, id: string): Riga[] {
  const def = lib[id];
  if (!def) return [];
  const schede: Array<Scheda | null> = [scheda(lib, { tipo: 'cosa', id })];
  if (def.tipo === 'linea') {
    for (const e of ['inizio', 'fine', ...(def.aperture ?? []).map((g) => g.etichetta)]) schede.push(schedaGruppo(lib, id, def, e));
  } else {
    for (const r of def.regole) schede.push(scheda(lib, { tipo: 'regola', id, nome: r.nome }));
  }
  return schede.flatMap((s) => s?.sezioni.flatMap((z) => z.blocchi.flatMap((b) => b.righe)) ?? []);
}

export interface Bersaglio {
  /** La riga della variabile ritoccata, nella cosa dove vive. */
  riga: Riga;
  /** In parole, dalla cosa più esterna alla variabile. */
  parole: string;
}

/** Trova la variabile che un indirizzo di ritocco nomina, a partire da una cosa. */
export function bersaglio(lib: Libreria, id: string | null, indirizzo: string, profondita = 0): Bersaglio | null {
  if (id === null || !lib[id] || profondita > 8) return null;
  const def = lib[id];
  const parte = /^parte\/([^/]+)\/(.+)$/.exec(indirizzo);
  // Dove sta la parte (x, y, angolo) e che cosa è sono righe dell'oggetto che la contiene, non della parte.
  if (parte && def.tipo === 'oggetto' && !['x', 'y', 'angolo', 'oggetto', 'tiriDelPadre'].includes(parte[2])) {
    const p = def.parti.find((x) => x.id === parte[1]);
    const sotto = p ? bersaglio(lib, p.oggetto, parte[2], profondita + 1) : null;
    return sotto ? { riga: sotto.riga, parole: `parte «${parte[1]}» › ${sotto.parole}` } : null;
  }
  const cosa = /^regole\/([^/]+)\/cosa\/(.+)$/.exec(indirizzo);
  if (cosa && def.tipo === 'oggetto') {
    const regola = def.regole.find((x) => x.nome === cosa[1]);
    for (const c of candidati(regola?.cosa)) {
      const sotto = bersaglio(lib, c, cosa[2], profondita + 1);
      if (sotto) return { riga: sotto.riga, parole: `ciò che attacca «${cosa[1]}» › ${sotto.parole}` };
    }
    return null;
  }
  const giunto = /^giunto\/(.+)$/.exec(indirizzo);
  if (giunto) {
    const r = righeGiunto(lib, id, ['__nessuno__'], 'giunto').find((x) => x.indirizzo === indirizzo);
    return r ? { riga: r, parole: `giunto › ${r.nome}` } : null;
  }
  const r = tutteLeRighe(lib, id).find((x) => x.indirizzo === indirizzo);
  if (!r) return null;
  const regola = /^regole\/([^/]+)\//.exec(indirizzo);
  const gruppo = /^aperture\/([^/]+)\//.exec(indirizzo);
  const dove = regola ? `regola «${regola[1]}» › ` : gruppo ? `aperture «${gruppo[1]}» › ` : '';
  return { riga: r, parole: `${dove}${r.nome}` };
}

/** Le variabili di una cosa che si possono ritoccare da fuori, con l'indirizzo da scrivere. */
export function ritoccabili(lib: Libreria, id: string | null, profondita = 0): Array<{ indirizzo: string; parole: string; riga: Riga }> {
  if (id === null || !lib[id] || profondita > 2) return [];
  const def = lib[id];
  const fuori = tutteLeRighe(lib, id)
    .filter((r) => r.ritoccabile && !r.ritocco)
    .map((r) => ({ indirizzo: r.indirizzo, parole: bersaglio(lib, id, r.indirizzo)?.parole ?? r.nome, riga: r }));
  if (def.tipo === 'oggetto') {
    for (const p of def.parti) {
      for (const x of ritoccabili(lib, p.oggetto, profondita + 1)) {
        fuori.push({ indirizzo: `parte/${p.id}/${x.indirizzo}`, parole: `parte «${p.id}» › ${x.parole}`, riga: x.riga });
      }
    }
    for (const r of def.regole) {
      const primo = candidati(r.cosa).find((c) => c !== null) ?? null;
      for (const x of ritoccabili(lib, primo, profondita + 1)) {
        fuori.push({ indirizzo: `regole/${r.nome}/cosa/${x.indirizzo}`, parole: `ciò che attacca «${r.nome}» › ${x.parole}`, riga: x.riga });
      }
    }
  }
  return fuori;
}

/** Le righe di un elenco di ritocchi (di una parte, di una regola, di una sola apertura). */
function righeRitocchi(
  lib: Libreria,
  id: string,
  via: Via,
  ritocchi: G.Ritocchi | undefined,
  versoChi: (string | null)[],
  mostrato: (indirizzo: string) => string,
  inMappa: string,
): Riga[] {
  return Object.keys(ritocchi ?? {}).map((indirizzo) => {
    let b: Bersaglio | null = null;
    for (const c of versoChi) {
      b = bersaglio(lib, c, indirizzo);
      if (b) break;
    }
    const base = riga(id, [...via, indirizzo], {
      nome: b?.parole ?? indirizzo,
      indirizzo: mostrato(indirizzo),
      nellaMappa: inMappa,
      unita: b?.riga.unita,
      controllo: b?.riga.controllo ?? { t: 'nota' },
      partenza: b?.riga.partenza,
      nota: b ? b.riga.nota : 'Questo ritocco non trova niente da ritoccare.',
      ritocco: true,
    });
    return { ...base, chi: b?.riga.chi ?? base.chi };
  });
}

const azioneRitocco = (lib: Libreria, id: string, via: Via, versoChi: string | null, gia: G.Ritocchi | undefined, conGiunto = false): Azione => {
  // L'elenco si fa solo quando serve (quando si apre il menu): fare una scheda non deve costare.
  let fatte: Array<{ indirizzo: string; parole: string; riga: Riga }> | undefined;
  const tutte = () => {
    if (fatte) return fatte;
    const voci = ritoccabili(lib, versoChi).filter((x) => !(x.indirizzo in (gia ?? {})));
    const giunto = conGiunto
      ? righeGiunto(lib, id, ['__nessuno__'], 'giunto')
          .filter((r) => !(r.indirizzo in (gia ?? {})) && !r.indirizzo.includes('/valori/'))
          .map((r) => ({ indirizzo: r.indirizzo, parole: `giunto › ${r.nome}`, riga: r }))
      : [];
    return (fatte = [...giunto, ...voci]);
  };
  return {
    nome: '+ ritocco',
    titolo: 'Sceglie una variabile e le dà un valore solo per questo uso',
    get opzioni() {
      return tutte().map((x) => ({ v: x.indirizzo, t: x.parole }));
    },
    fai: (l, indirizzo) => {
      const x = tutte().find((y) => y.indirizzo === indirizzo);
      if (!x || !indirizzo) return { lib: l };
      // Parte dal valore che c'è adesso, così aggiungere il ritocco non cambia il disegno.
      const ora = x.riga.leggi(l) ?? x.riga.partenza ?? 0;
      return { lib: cambia(l, id, (d) => mettiIn(d, [...via, indirizzo], ora)) };
    },
  };
};

// ---------------------------------------------------------------------------
// Regola (col suo giunto)
// ---------------------------------------------------------------------------

/** Le etichette di aperture che esistono nella libreria. */
export function etichetteDellaLibreria(lib: Libreria): string[] {
  const e = new Set<string>(['inizio', 'fine']);
  for (const def of Object.values(lib)) if (def.tipo === 'linea') for (const g of def.aperture ?? []) e.add(g.etichetta);
  return [...e];
}

export function quanteVolte(v: G.Num | undefined): string {
  return v === undefined || v === 1 ? '' : `, ${valoreInParole(v)} volte una dopo l'altra`;
}

export function qualiInParole(q: G.Quali | undefined): string {
  if (q === undefined || q === 'tutte') return 'tutte';
  if (typeof q === 'string') return { prima: 'la prima', ultima: "l'ultima", interne: 'quelle in mezzo', pari: 'le pari', dispari: 'le dispari' }[q];
  if (Array.isArray(q)) return `le numero ${q.join(', ')}`;
  return `una ogni ${q.ogni} dalla numero ${q.da}`;
}

/** Una regola in una frase. */
export function regolaInParole(lib: Libreria, r: G.Regola): string {
  const dove = `${r.dove.tranne ? 'tutte tranne ' : ''}${qualiInParole(r.dove.quali)}`;
  const etichetta = r.dove.etichetta ? ` «${r.dove.etichetta}»` : '';
  const parte = r.dove.parte ? ` di «${r.dove.parte}»` : '';
  return `Alle aperture${etichetta}${parte} (${dove}) attacca ${sceltaInParole(r.cosa, (c) => nomeCosa(lib, c))}${quanteVolte(r.volte)}.`;
}

function schedaRegola(lib: Libreria, id: string, def: Oggetto, nome: string, apertura?: number): Scheda | null {
  const i = def.regole.findIndex((r) => r.nome === nome);
  if (i < 0) return null;
  const regola = def.regole[i];
  const via: Via = ['regole', i];
  const base = `regole/${nome}`;
  const cose = Object.keys(lib);
  const attaccati = candidati(regola.cosa);

  const dove: Riga[] = [
    riga(id, [...via, 'dove', 'parte'], {
      nome: 'su quale parte',
      indirizzo: `${base}/dove/parte`,
      controllo: {
        t: 'uno-tra',
        opzioni: [
          { v: null, t: 'tutte le parti' },
          ...def.parti.map((p) => ({ v: p.id, t: `la parte «${p.id}» (${nomeCosa(lib, p.oggetto)})` })),
          ...def.regole.filter((r) => r.nome !== nome).map((r) => ({ v: r.nome, t: `ciò che attacca la regola «${r.nome}»` })),
          ...(def.regole.some((r) => r.nome === nome) ? [{ v: nome, t: 'ciò che attacca questa stessa regola' }] : []),
        ],
      },
      partenza: null,
    }),
    riga(id, [...via, 'dove', 'etichetta'], {
      nome: 'etichetta delle aperture',
      indirizzo: `${base}/dove/etichetta`,
      controllo: {
        t: 'uno-tra',
        opzioni: [{ v: null, t: 'qualsiasi' }, ...[...new Set([...etichetteDellaLibreria(lib), ...(regola.dove.etichetta ? [regola.dove.etichetta] : [])])].map((e) => ({ v: e, t: `«${e}»` }))],
      },
      partenza: null,
    }),
    riga(id, [...via, 'dove', 'quali'], { nome: 'quali', indirizzo: `${base}/dove/quali`, controllo: { t: 'quali' }, partenza: 'tutte', nota: 'I numeri si contano dentro l\'etichetta, da 1: sono quelli scritti sul disegno.' }),
    riga(id, [...via, 'dove', 'tranne'], { nome: 'tutte tranne queste', indirizzo: `${base}/dove/tranne`, controllo: { t: 'si-no' }, partenza: false }),
    riga(id, [...via, 'dove', 'lato'], {
      nome: 'da che lato della linea',
      indirizzo: `${base}/dove/lato`,
      controllo: { t: 'uno-tra', opzioni: [{ v: null, t: 'tutti e due' }, { v: 'sinistra', t: 'sinistra' }, { v: 'destra', t: 'destra' }] },
      partenza: null,
    }),
    riga(id, [...via, 'dove', 'soloLibere'], { nome: 'solo le aperture libere', indirizzo: `${base}/dove/soloLibere`, controllo: { t: 'si-no' }, partenza: true }),
  ];
  const cosa: Riga[] = [
    riga(id, [...via, 'cosa'], {
      nome: 'che cosa attacca',
      indirizzo: `${base}/scelta`,
      controllo: { t: 'scelta', opzioni: [...cose.map((c) => ({ v: c, t: nomeCosa(lib, c) })), { v: null, t: 'niente' }] },
      obbligata: true,
      nota: 'Fisso, a turno, per ordine o a caso coi pesi. "Niente" lascia l\'apertura vuota.',
    }),
  ];
  const volte: Riga[] = [
    riga(id, [...via, 'volte'], {
      nome: 'quante volte, una dopo l\'altra',
      indirizzo: `${base}/volte`,
      controllo: { t: 'valore', min: 1, max: 24, intero: true },
      partenza: 1,
      nota: 'Ripete la regola su ciò che ha appena attaccato: fa una catena.',
    }),
    riga(id, [...via, 'tiriDelPadre'], {
      nome: 'ciò che attacca tira i numeri a caso come questo oggetto',
      indirizzo: `${base}/tiriDelPadre`,
      controllo: { t: 'si-no' },
      partenza: false,
      nota: 'Per un pezzo separato in un oggetto a sé: i suoi numeri a caso restano quelli di prima. Vale per la prima copia.',
    }),
  ];

  const singoli = regola.singoli ?? {};
  const numeri = [...new Set([...Object.keys(singoli), ...(apertura !== undefined ? [String(apertura)] : [])])].sort((a, b) => Number(a) - Number(b));
  const blocchiSingoli: Blocco[] = numeri.map((k) => ({
    titolo: `apertura numero ${k}${apertura !== undefined && String(apertura) === k ? ' (quella toccata sul disegno)' : ''}`,
    righe: righeRitocchi(lib, id, [...via, 'singoli', k], singoli[Number(k)], attaccati, (a) => `${base}/singoli/${k}/${a}`, `${base}/singoli`),
    azioni: [
      azioneRitocco(lib, id, [...via, 'singoli', k], attaccati.find((c) => c !== null) ?? null, singoli[Number(k)], true),
      ...(k in singoli ? [{ nome: 'togli tutti', fai: (l: Libreria) => ({ lib: cambia(l, id, (d) => mettiIn(d, [...via, 'singoli', k], undefined)) }) }] : []),
    ],
  }));

  return {
    cosa: 'regola',
    tipo: 'Regola',
    titolo: `«${nome}» di ${def.nome}`,
    frase: regolaInParole(lib, regola),
    sezioni: [
      { nome: 'Dove', frase: 'A quali aperture.', cosa: 'regola', blocchi: [{ righe: dove, azioni: [] }], azioni: [] },
      { nome: 'Cosa', frase: 'Che cosa ci attacca.', cosa: 'regola', blocchi: [{ righe: cosa, azioni: [] }], azioni: [] },
      {
        nome: 'Come: il giunto, secondo gradino',
        frase: 'Come lo attacca. Quello che scrivi qui vince sul giunto delle aperture; il ritocco di una sola apertura vince su questo.',
        cosa: 'giunto',
        blocchi: [{ righe: righeGiunto(lib, id, [...via, 'come'], `${base}/come`), azioni: [] }],
        azioni: [],
      },
      { ...sezionePassaggi(lib, id, [...via, 'come', 'passaggi'], 'giunto', `${base}/come/passaggi`, 'giunto', 'giunto/passaggi'), nome: 'Passaggi sul giunto' },
      {
        nome: 'Ritocchi a ciò che attacca',
        frase: 'Variabili della cosa attaccata che valgono solo quando la attacca questa regola. Tolto il ritocco, torna il valore ereditato.',
        cosa: 'regola',
        blocchi: [
          {
            righe: righeRitocchi(lib, id, [...via, 'ritocchi'], regola.ritocchi, attaccati, (a) => `${base}/cosa/${a}`, `${base}/cosa/x`),
            azioni: [azioneRitocco(lib, id, [...via, 'ritocchi'], attaccati.find((c) => c !== null) ?? null, regola.ritocchi)],
          },
        ],
        azioni: [],
      },
      {
        nome: 'Una sola apertura: terzo gradino',
        frase: 'Ritocchi che valgono per una sola apertura, per numero. Vincono su tutto il resto.',
        cosa: 'giunto',
        blocchi: blocchiSingoli,
        azioni: [
          {
            nome: '+ ritocca un\'apertura',
            opzioni: Array.from({ length: 24 }, (_, k) => ({ v: String(k + 1), t: `numero ${k + 1}` })).filter((o) => !numeri.includes(String(o.v))),
            fai: (l, k) => ({ lib: k ? cambia(l, id, (d) => mettiIn(d, [...via, 'singoli', k], {})) : l }),
          },
        ],
      },
      { nome: 'Quante volte', cosa: 'regola', blocchi: [{ righe: volte, azioni: [] }], azioni: [] },
    ],
    azioni: [
      { nome: `apri l'oggetto «${def.nome}»`, fai: (l) => ({ lib: l, selezione: { tipo: 'cosa', id } }) },
      {
        nome: 'togli questa regola',
        fai: (l) => ({ lib: cambiaOggetto(l, id, (d) => ({ ...d, regole: d.regole.filter((r) => r.nome !== nome) })), selezione: { tipo: 'cosa', id } }),
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Oggetto
// ---------------------------------------------------------------------------

function schedaOggetto(lib: Libreria, id: string, def: Oggetto): Scheda {
  const cose = Object.keys(lib).filter((c) => c !== id);
  const parti: Blocco[] = def.parti.map((p, i) => ({
    titolo: `parte «${p.id}»: ${nomeCosa(lib, p.oggetto)}`,
    apri: lib[p.oggetto] ? { tipo: 'cosa', id: p.oggetto } : undefined,
    cosa: lib[p.oggetto]?.tipo === 'oggetto' ? 'oggetto' : 'linea',
    righe: [
      riga(id, ['parti', i, 'oggetto'], { nome: 'che cosa è', indirizzo: `parte/${p.id}`, controllo: { t: 'uno-tra', opzioni: cose.map((c) => ({ v: c, t: nomeCosa(lib, c) })) }, obbligata: true }),
      riga(id, ['parti', i, 'x'], { nome: 'x', indirizzo: `parte/${p.id}/x`, nellaMappa: `parte/${p.id}`, unita: 'mm', controllo: { t: 'numero' }, partenza: 0 }),
      riga(id, ['parti', i, 'y'], { nome: 'y', indirizzo: `parte/${p.id}/y`, nellaMappa: `parte/${p.id}`, unita: 'mm', controllo: { t: 'numero' }, partenza: 0 }),
      riga(id, ['parti', i, 'angolo'], { nome: 'angolo', indirizzo: `parte/${p.id}/angolo`, nellaMappa: `parte/${p.id}`, unita: '°', controllo: { t: 'numero', min: -360, max: 360 }, partenza: 0 }),
      riga(id, ['parti', i, 'tiriDelPadre'], { nome: 'tira i numeri a caso come il padre', indirizzo: `parte/${p.id}/tiriDelPadre`, nellaMappa: `parte/${p.id}`, controllo: { t: 'si-no' }, partenza: false }),
      ...righeRitocchi(lib, id, ['parti', i, 'ritocchi'], p.ritocchi, [p.oggetto], (a) => `parte/${p.id}/${a}`, `parte/${p.id}/x`),
    ],
    azioni: [
      azioneRitocco(lib, id, ['parti', i, 'ritocchi'], p.oggetto, p.ritocchi),
      { nome: 'togli', fai: (l) => ({ lib: cambiaOggetto(l, id, (d) => ({ ...d, parti: d.parti.filter((_, k) => k !== i) })) }) },
    ],
  }));
  const regole: Blocco[] = def.regole.map((r, i) => ({
    titolo: `regola «${r.nome}»`,
    frase: regolaInParole(lib, r),
    apri: { tipo: 'regola', id, nome: r.nome },
    cosa: 'regola',
    righe: [],
    azioni: [
      ...(i > 0
        ? [{
            nome: '↑',
            titolo: 'Prima: le regole si applicano in ordine',
            fai: (l: Libreria) => ({ lib: cambiaOggetto(l, id, (d) => { const a = [...d.regole]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return { ...d, regole: a }; }) }),
          }]
        : []),
      ...(i < def.regole.length - 1
        ? [{
            nome: '↓',
            fai: (l: Libreria) => ({ lib: cambiaOggetto(l, id, (d) => { const a = [...d.regole]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return { ...d, regole: a }; }) }),
          }]
        : []),
    ],
  }));
  const valori: Blocco[] = Object.keys(def.valori ?? {}).map((n) => ({
    titolo: `«${n}»`,
    righe: [
      riga(id, ['valori', n, 'valore'], { nome: 'valore', indirizzo: `valori/${n}`, controllo: { t: 'valore', min: 0, max: 100 }, obbligata: true, nota: 'Un numero solo per ogni copia dell\'oggetto, dato uguale a tutti i posti qui sotto.' }),
      riga(id, ['valori', n, 'a'], { nome: 'lo ricevono', indirizzo: `valori/${n}/a`, nellaMappa: `valori/${n}`, controllo: { t: 'elenco' }, nota: 'Indirizzi, come nei ritocchi.' }),
    ],
    azioni: [{ nome: 'togli', fai: (l) => ({ lib: cambia(l, id, (d) => mettiIn(d, ['valori', n], undefined)) }) }],
  }));
  const libero = (base: string, presi: string[]): string => {
    let n = base;
    for (let k = 2; presi.includes(n); k++) n = `${base} ${k}`;
    return n;
  };
  return {
    cosa: 'oggetto',
    tipo: 'Oggetto',
    titolo: def.nome,
    frase: 'Un nome dato a linee, altri oggetti e regole. Dentro un altro oggetto resta grande uguale.',
    sezioni: [
      { nome: 'Nome e misura', cosa: 'oggetto', blocchi: [{ righe: righeNomeEMisura(id, 'oggetto'), azioni: [] }], azioni: [] },
      {
        nome: 'Parti',
        frase: 'Le cose messe sul foglio da cui tutto parte.',
        cosa: 'oggetto',
        blocchi: parti,
        azioni: [
          {
            nome: '+ parte',
            opzioni: cose.map((c) => ({ v: c, t: nomeCosa(lib, c) })),
            fai: (l, c) => ({ lib: c ? cambiaOggetto(l, id, (d) => ({ ...d, parti: [...d.parti, { id: libero(c.toLowerCase(), d.parti.map((p) => p.id)), oggetto: c }] })) : l }),
          },
        ],
      },
      {
        nome: 'Regole',
        frase: 'Si applicano in ordine, dall\'alto in basso.',
        cosa: 'regola',
        blocchi: regole,
        azioni: [
          {
            nome: '+ regola',
            opzioni: Object.keys(lib).map((c) => ({ v: c, t: `attacca ${nomeCosa(lib, c)}` })),
            fai: (l, c) => {
              if (!c) return { lib: l };
              const nome = libero('regola', def.regole.map((r) => r.nome));
              const nuova: G.Regola = { nome, dove: { etichetta: 'fine' }, cosa: c };
              return { lib: cambiaOggetto(l, id, (d) => ({ ...d, regole: [...d.regole, nuova] })), selezione: { tipo: 'regola', id, nome } };
            },
          },
        ],
      },
      {
        nome: 'Valori con un nome',
        frase: 'Numeri dell\'oggetto dati uguali a più posti, per esempio la larghezza di due archi disegnati uno sotto l\'altro.',
        cosa: 'oggetto',
        blocchi: valori,
        azioni: [{ nome: '+ valore', fai: (l) => ({ lib: cambia(l, id, (d) => mettiIn(d, ['valori', libero('valore', Object.keys(def.valori ?? {}))], { valore: 1, a: [] })) }) }],
      },
      sezionePassaggi(lib, id, ['passaggi'], 'oggetto', 'passaggi', 'oggetto'),
      {
        nome: 'Verso fuori',
        cosa: 'oggetto',
        blocchi: [
          {
            righe: [riga(id, ['fuori'], { nome: 'aperture viste da fuori', indirizzo: 'oggetto/fuori', controllo: { t: 'elenco', vuoto: 'in automatico: tutte le visibili' }, nota: 'Le etichette a cui un oggetto più grande può attaccarsi.' })],
            azioni: [],
          },
        ],
        azioni: [],
      },
    ],
    azioni: azioniDellaCosa(lib, id),
  };
}

// ---------------------------------------------------------------------------
// Azioni su una cosa della libreria
// ---------------------------------------------------------------------------

/** Chi usa una cosa: gli oggetti che l'hanno come parte o che la attaccano con una regola. */
export function usataDa(lib: Libreria, id: string): string[] {
  return Object.entries(lib)
    .filter(([altro, d]) => altro !== id && d.tipo === 'oggetto' && (d.parti.some((p) => p.oggetto === id) || d.regole.some((r) => candidati(r.cosa).includes(id))))
    .map(([altro]) => altro);
}

export function nomeLibero(lib: Libreria, base: string): string {
  let n = base;
  for (let k = 2; lib[n]; k++) n = `${base} ${k}`;
  return n;
}

function azioniDellaCosa(lib: Libreria, id: string): Azione[] {
  const usata = usataDa(lib, id);
  return [
    {
      nome: 'fanne una copia',
      titolo: 'Una cosa nuova, uguale a questa, da cambiare senza toccare l\'originale',
      fai: (l) => {
        const nuovo = nomeLibero(l, `${l[id].nome} copia`);
        return { lib: { ...l, [nuovo]: { ...l[id], nome: nuovo } }, selezione: { tipo: 'cosa', id: nuovo } };
      },
    },
    ...(usata.length === 0
      ? [{
          nome: 'elimina',
          fai: (l: Libreria) => {
            const { [id]: _via, ...resto } = l;
            return { lib: resto };
          },
        }]
      : []),
  ];
}

/** Una linea nuova: dritta, 30 mm. */
export function nuovaLinea(lib: Libreria): { lib: Libreria; selezione: Selezione } {
  const nome = nomeLibero(lib, 'Linea nuova');
  const linea: Linea = { tipo: 'linea', nome, forma: { punti: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, passaggi: [{ tipo: 'allunga', valori: { di: 3 } }] };
  return { lib: { ...lib, [nome]: linea }, selezione: { tipo: 'cosa', id: nome } };
}

/** Un oggetto nuovo con una parte. */
export function nuovoOggetto(lib: Libreria, parte: string): { lib: Libreria; selezione: Selezione } {
  const nome = nomeLibero(lib, 'Oggetto nuovo');
  const oggetto: Oggetto = { tipo: 'oggetto', nome, parti: lib[parte] ? [{ id: 'base', oggetto: parte }] : [], regole: [] };
  return { lib: { ...lib, [nome]: oggetto }, selezione: { tipo: 'cosa', id: nome } };
}

// ---------------------------------------------------------------------------
// La scheda di una selezione
// ---------------------------------------------------------------------------

export function scheda(lib: Libreria, sel: Selezione, apertura?: number): Scheda | null {
  const def = lib[sel.id];
  if (!def) return null;
  if (sel.tipo === 'cosa') return def.tipo === 'linea' ? schedaLinea(lib, sel.id, def) : schedaOggetto(lib, sel.id, def);
  if (sel.tipo === 'gruppo') return def.tipo === 'linea' ? schedaGruppo(lib, sel.id, def, sel.etichetta) : null;
  return def.tipo === 'oggetto' ? schedaRegola(lib, sel.id, def, sel.nome, apertura) : null;
}

/** Quante righe di una sezione sono state scritte (non sono alla partenza). */
export function toccate(lib: Libreria, s: Sezione): number {
  return s.blocchi.reduce((n, b) => n + b.righe.filter((r) => r.controllo.t !== 'nota' && r.leggi(lib) !== undefined).length, 0);
}

// ---------------------------------------------------------------------------
// La mappa a nodi: scatole, porte, fili
// ---------------------------------------------------------------------------

export interface Porta {
  etichetta: string;
  /** Quante sono, in parole. Vuoto per una porta di un oggetto. */
  quante: string;
}

export interface Nodo {
  id: string;
  tipo: 'linea' | 'oggetto';
  nome: string;
  colonna: number;
  porte: Porta[];
  /** Per un oggetto: le sue parti, e quante variabili della parte ritocca. */
  parti: Array<{ id: string; oggetto: string; ritocchi: number }>;
}

export interface Filo {
  /** L'oggetto che ha la regola. */
  oggetto: string;
  regola: string;
  da: Array<{ nodo: string; porta: string }>;
  /** Che cosa attacca: `null` è "niente". Il peso c'è quando la scelta è a caso. */
  a: Array<{ nodo: string | null; peso: number | null }>;
  modo: 'fisso' | 'a turno' | 'a caso' | 'per ordine';
  parole: string;
}

export interface Mappa {
  nodi: Nodo[];
  fili: Filo[];
}

/** Le cose che si raggiungono dalla radice, con le porte e i fili delle regole. */
export function mappa(lib: Libreria, radice: string): Mappa {
  const colonna = new Map<string, number>();
  const fili: Filo[] = [];
  const porteInPiu = new Map<string, Set<string>>();
  const coda: string[] = [];
  const visita = (id: string | null, col: number) => {
    if (id === null || !lib[id] || colonna.has(id)) return;
    colonna.set(id, col);
    coda.push(id);
  };
  visita(radice, 0);
  while (coda.length > 0) {
    const id = coda.shift() as string;
    const def = lib[id];
    const col = colonna.get(id) ?? 0;
    if (def.tipo !== 'oggetto') continue;
    for (const p of def.parti) visita(p.oggetto, col + 1);
    const attaccatiDa = new Map<string, string[]>();
    for (const r of def.regole) {
      const cand = candidati(r.cosa);
      attaccatiDa.set(r.nome, cand.filter((c): c is string => c !== null && !!lib[c]));
      const sorgenti: string[] = [];
      if (r.dove.parte === undefined) sorgenti.push(...def.parti.map((p) => p.oggetto));
      else {
        const parte = def.parti.find((p) => p.id === r.dove.parte);
        if (parte) sorgenti.push(parte.oggetto);
        else if (r.dove.parte === r.nome) sorgenti.push(...cand.filter((c): c is string => c !== null));
        else sorgenti.push(...(attaccatiDa.get(r.dove.parte) ?? []));
      }
      const unici = [...new Set(sorgenti)].filter((s) => lib[s]);
      const porta = r.dove.etichetta ?? 'qualsiasi';
      for (const s of unici) {
        if (!porteInPiu.has(s)) porteInPiu.set(s, new Set());
        porteInPiu.get(s)?.add(porta);
      }
      const colDa = Math.max(col, ...unici.map((s) => colonna.get(s) ?? col + 1));
      for (const c of cand) visita(c, colDa + 1);
      const pesi = G.pesiInPercento(r.cosa);
      const modo: Filo['modo'] =
        r.cosa !== null && typeof r.cosa === 'object' ? ('turno' in r.cosa ? 'a turno' : 'caso' in r.cosa ? 'a caso' : 'per ordine') : 'fisso';
      fili.push({
        oggetto: id,
        regola: r.nome,
        da: unici.map((s) => ({ nodo: s, porta })),
        a: cand.map((c, k) => ({ nodo: c, peso: pesi ? pesi[k][1] : null })),
        modo,
        parole: regolaInParole(lib, r),
      });
    }
  }
  const nodi: Nodo[] = [...colonna.entries()].map(([id, col]) => {
    const def = lib[id];
    const porte: Porta[] = [];
    if (def.tipo === 'linea') {
      if (def.inizio !== false) porte.push({ etichetta: 'inizio', quante: valoreInParole(def.inizio?.quante ?? 1) });
      for (const g of def.aperture ?? []) porte.push({ etichetta: g.etichetta, quante: valoreInParole(g.quante) });
      if (def.fine !== false) porte.push({ etichetta: 'fine', quante: valoreInParole(def.fine?.quante ?? 1) });
    }
    for (const e of porteInPiu.get(id) ?? []) if (!porte.some((p) => p.etichetta === e)) porte.push({ etichetta: e, quante: '' });
    return {
      id,
      tipo: def.tipo,
      nome: def.nome,
      colonna: col,
      porte,
      parti: def.tipo === 'oggetto' ? def.parti.map((p) => ({ id: p.id, oggetto: p.oggetto, ritocchi: Object.keys(p.ritocchi ?? {}).length })) : [],
    };
  });
  return { nodi, fili };
}

// ---------------------------------------------------------------------------
// Le copie sul foglio
// ---------------------------------------------------------------------------

export interface CopiaSpiegata {
  /** La cosa di cui è copia. */
  id: string;
  /** Se è una parte di un oggetto: quale oggetto e quale parte. */
  parte?: { oggetto: string; id: string };
  /** La regola che l'ha attaccata, se c'è, con l'oggetto che ha la regola e il numero dell'apertura. */
  regola?: { oggetto: string; nome: string; apertura: number; etichetta: string };
}

/** Di che cosa è copia un percorso del foglio, e chi l'ha attaccato. */
export function spiegaCopia(lib: Libreria, ris: G.Risultato, percorso: string): CopiaSpiegata | null {
  const copia = ris.copie.find((c) => c.percorso === percorso);
  if (!copia) return null;
  const g = ris.giunti.find((x) => x.percorso === percorso);
  const oggetto = g ? Object.keys(lib).find((k) => lib[k].tipo === 'oggetto' && lib[k].nome === g.oggetto) : undefined;
  const taglio = percorso.lastIndexOf('/');
  const padre = taglio > 0 ? ris.copie.find((c) => c.percorso === percorso.slice(0, taglio)) : undefined;
  const idParte = percorso.slice(taglio + 1);
  const padreDef = padre ? lib[padre.id] : undefined;
  const parte = !g && padre && padreDef?.tipo === 'oggetto' && padreDef.parti.some((p) => p.id === idParte) ? { oggetto: padre.id, id: idParte } : undefined;
  return { id: copia.id, parte, regola: g && oggetto ? { oggetto, nome: g.regola, apertura: g.apertura, etichetta: g.etichetta } : undefined };
}

/** Quante copie cambia una modifica alla selezione. */
export function quanteCopie(lib: Libreria, ris: G.Risultato, sel: Selezione): number {
  if (sel.tipo === 'regola') return ris.giunti.filter((g) => g.regola === sel.nome && g.oggetto === lib[sel.id]?.nome).length;
  return ris.copie.filter((c) => c.id === sel.id).length;
}

/** Dove porta il "da" di un valore spiegato: la cosa (o la regola, o il gruppo) dove quel valore è scritto. */
export function selezioneDa(lib: Libreria, da: string): Selezione | null {
  const m = /^(Linea|Oggetto) «([^»]+)»(?:, (regola|aperture|parte) «([^»]+)»)?/.exec(da);
  if (!m) return null;
  const id = Object.keys(lib).find((k) => lib[k].nome === m[2] && (m[1] === 'Linea') === (lib[k].tipo === 'linea'));
  if (!id) return null;
  if (m[3] === 'regola') return { tipo: 'regola', id, nome: m[4] };
  if (m[3] === 'aperture') return { tipo: 'gruppo', id, etichetta: m[4] };
  return { tipo: 'cosa', id };
}

export { siNo };
