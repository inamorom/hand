/**
 * Caleidoscopi di nastri (17/12, Gio: "the ribbon one, I really want you to try
 * it out and then compose the flowers themselves, have fun").
 *
 * Qui il petalo è il nastro INTERO (o metà nastro): il "Nastro" di nastro.ts,
 * quello della regola di Gio (pieghe a caso, linee che tengono le distanze), o
 * il "Nastro ricalcato", sempre uguale, misurato sulla foto. Lo si ripete come
 * un modulo: copie girate attorno a un vuoto, copie specchiate, nastri grandi e
 * piccoli uno dentro l'altro, un nastro che fa da gambo, un mazzo.
 *
 * La regola #74 vale anche TRA le copie: ogni composizione ha il suo "non si
 * toccano" sulle linee, così una copia nuova prova più volte (gira un po', si
 * rifà le pieghe) e resta quella che passa meno vicino alle copie già fatte.
 *
 * Grandezza: per la regola 7 di Gio le copie sono 1:1; qui la scala è una scelta
 * esplicita di ogni composizione (il nastro intero è lungo 17 cm: in un
 * caleidoscopio da 5 a grandezza 1 sarebbe un disegno di 40 cm).
 *
 * Il centro di ogni caleidoscopio è un puntino senza inchiostro visibile (0,3 mm)
 * con la sua corona di aperture: è da lì che partono i nastri, staccati, così in
 * mezzo resta un vuoto.
 */

import type { Libreria, Linea, Num, Oggetto, Punto, PuntoForma, Ritocchi, Scelta } from '../../tipi';
import { valuta } from '../../valuta';
import { NASTRO } from '../nastro';
import { PEZZI, fasce, lineaPiegata } from '../pezzi';

const A_CASO: { caso: Array<[boolean, number]> } = { caso: [[true, 1], [false, 1]] };
const RICALCO = Object.keys(NASTRO).filter((n) => /^(Occhiello|Gomito) \d \(ricalco\)$/.test(n));

/** Un puntino al centro con `quante` aperture, girate come dice `direzione` (gradi). */
const centro = (quante: Num, direzione: Num): Oggetto['parti'][number] => ({
  id: 'centro',
  oggetto: 'Puntino',
  ritocchi: { 'aperture/corona/quante': quante, 'aperture/corona/direzione': direzione },
});

/** Tutt'attorno, ad anello, partendo da `da` gradi. */
const giro = (da: number, caso = 0): Num => ({ posizione: [[0, da], [1, da + 360]], anello: true, caso });

/** Una regola che mette un nastro su ogni apertura del centro, staccato (il vuoto in mezzo). */
const petali = (
  nome: string,
  cosa: Scelta<string | null>,
  vuoto: Num,
  ritocchi: Ritocchi,
  angolo: Num = { fisso: 0, caso: 6 },
  quali?: Oggetto['regole'][number]['dove']['quali'],
): Oggetto['regole'][number] => ({
  nome,
  dove: { parte: 'centro', etichetta: 'corona', quali, soloLibere: false },
  cosa,
  come: { stacco: true, distanza: vuoto, angolo },
  ritocchi,
});

/** I pezzi di partenza: il nastro di Gio e il mezzo nastro. */
const BASE: Libreria = {
  ...PEZZI,
  ...NASTRO,

  // --- Mezzo nastro: la stessa regola del Nastro, ma con quattro pieghe e una strada corta.
  'Strada corta': {
    ...lineaPiegata('Strada corta', 5, 0, fasce([1, 0.2, -0.8, -0.4])),
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'tappa', quante: 4, da: 18, a: 100, irregolarita: 35 }],
  },
  'Mezzo nastro': {
    tipo: 'oggetto',
    nome: 'Mezzo nastro',
    parti: [
      { id: 'ingresso', oggetto: 'Ingresso (ricalco)', angolo: 27.1 },
      { id: 'strada', oggetto: 'Strada corta', x: 33.6, y: 34.8, angolo: -8 },
    ],
    regole: [
      {
        nome: 'continua',
        dove: { parte: 'ingresso', etichetta: 'fine' },
        arrivaA: { parte: 'strada', etichetta: 'tappa', entroMm: 10 },
        cosa: { caso: RICALCO.map((n): [string, number] => [n, 1]) },
        volte: 4,
        come: { continuita: { caso: [['liscio', 8], ['spigolo', 1]] }, angolo: { turno: [143, -143], caso: 25 } },
        ritocchi: { 'oggetto/grandezza': { fisso: 1, caso: 0.15 }, 'oggetto/specchiato': A_CASO },
      },
      {
        nome: 'coda',
        dove: { parte: 'continua', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Coda (ricalco)',
        ritocchi: { 'passaggi/piega/gradi': { fisso: 27, caso: 50 }, 'oggetto/specchiato': A_CASO },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 12 },
  },
};

// --- Nastri fermi (giri 2 e 3) -----------------------------------------------
// Due copie del Nastro a caso non escono mai uguali (il caso dipende da dove sta
// la copia). Allora lo si disegna una volta con un seme, si prende la linea che ne
// esce e la si tiene come una linea fatta a mano: due copie hanno le STESSE pieghe.
// Giro 3: si provano 160 semi e si tengono i 12 che si incrociano meno (#74); i
// nastri a fasci li moltiplicano per nove, ogni incrocio, quindi servono quasi puliti.

/** Quante volte una linea spezzata incrocia se stessa (segmenti non vicini). */
const incrociDi = (p: Punto[]): number => {
  const o = (a: Punto, b: Punto, c: Punto): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let n = 0;
  for (let i = 0; i + 1 < p.length; i++)
    for (let j = i + 3; j + 1 < p.length; j++)
      if (o(p[i], p[i + 1], p[j]) * o(p[i], p[i + 1], p[j + 1]) < 0 && o(p[j], p[j + 1], p[i]) * o(p[j], p[j + 1], p[i + 1]) < 0) n++;
  return n;
};

/** La linea intera di un nastro, un punto ogni ~1,5 mm; spigolo dove gira di colpo. */
const congela = (radice: string, seme: string): PuntoForma[] => {
  const tutti = valuta(BASE, radice, seme).tratti.flatMap((t) => t.punti);
  const radi: Punto[] = [tutti[0]];
  for (const q of tutti) if (Math.hypot(q.x - radi.at(-1)!.x, q.y - radi.at(-1)!.y) >= 1.5) radi.push(q);
  radi.push(tutti.at(-1)!);
  return radi.map((q, i) => {
    if (i === 0 || i === radi.length - 1) return { x: q.x, y: q.y };
    const a = Math.atan2(q.y - radi[i - 1].y, q.x - radi[i - 1].x);
    const b = Math.atan2(radi[i + 1].y - q.y, radi[i + 1].x - q.x);
    const giro = Math.abs(((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    return giro > 1.2 ? { x: q.x, y: q.y, spigolo: true } : { x: q.x, y: q.y };
  });
};

/** I `quanti` semi migliori (meno incroci propri) tra `tra`. */
const migliori = (radice: string, quanti: number, tra: number): Array<{ p: PuntoForma[]; n: number }> =>
  Array.from({ length: tra }, (_, i) => congela(radice, `c${i}`))
    .map((p) => ({ p, n: incrociDi(p) }))
    .sort((a, b) => a.n - b.n)
    .slice(0, quanti);

/**
 * Filo parallelo: la stessa linea spostata di lato di `d` (unità del nastro).
 * Dove il nastro gira più stretto di `d` il filo farebbe un cappio: quei punti si saltano.
 */
const parallelo = (p: PuntoForma[], d: number): { punti: PuntoForma[]; x: number; y: number } => {
  const fuori: PuntoForma[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const q = { x: p[i].x - ((b.y - a.y) / l) * d, y: p[i].y + ((b.x - a.x) / l) * d };
    // Troppo vicino a un altro punto del nastro: qui il filo si annoderebbe.
    if (p.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < Math.abs(d) * 0.85)) continue;
    fuori.push(q);
  }
  return { punti: fuori, x: fuori[0].x - p[0].x, y: fuori[0].y - p[0].y };
};

const INTERI = migliori('Nastro', 12, 160);
const MEZZI = migliori('Mezzo nastro', 12, 160);
const K = Array.from({ length: 12 }, (_, i) => i + 1);
const linea = (nome: string, punti: PuntoForma[]): Linea => ({ tipo: 'linea', nome, punti });
const unoDei = (prefisso: string, quali = K): { caso: Array<[string, number]> } => ({
  caso: quali.map((k): [string, number] => [`${prefisso} ${k}`, 1]),
});
/** I nastri fermi quasi puliti: al massimo 3 incroci propri (se sono meno di 4, i 4 migliori). */
const puliti = (lista: Array<{ n: number }>): number[] => {
  const k = K.filter((k) => lista[k - 1].n <= 3);
  return k.length >= 4 ? k : K.slice(0, 4);
};
const INTERI_PULITI = puliti(INTERI);
const MEZZI_PULITI = puliti(MEZZI);

/** Grandezza dei petali a fasci: pieghe più ampie, così i fili ci stanno dentro. */
const G_FASCIO = 1.2;
/** Distanza tra i fili, in mm sul foglio. */
const FILO_MM = 3.5;

/** Un nastro a fasci: il nastro fermo più i suoi fili paralleli (`lati`: multipli di FILO_MM). */
const fascio = (nome: string, base: string, punti: PuntoForma[], lati: number[], grandezza: number): Libreria => {
  const fuori: Libreria = {};
  const fili = lati.map((m) => parallelo(punti, (m * FILO_MM) / grandezza));
  fili.forEach((f, j) => (fuori[`${nome} filo ${j}`] = linea(`${nome} filo ${j}`, f.punti)));
  fuori[nome] = {
    tipo: 'oggetto',
    nome,
    parti: [{ id: 'mezzo', oggetto: base }, ...fili.map((f, j) => ({ id: `filo${j}`, oggetto: `${nome} filo ${j}`, x: f.x, y: f.y }))],
    regole: [],
  };
  return fuori;
};

const CONGELATI: Libreria = {};
K.forEach((k, i) => {
  CONGELATI[`Nastro fermo ${k}`] = linea(`Nastro fermo ${k}`, INTERI[i].p);
  CONGELATI[`Mezzo fermo ${k}`] = linea(`Mezzo fermo ${k}`, MEZZI[i].p);

  // Farfalla allo specchio: le ali di destra e di sinistra hanno le stesse pieghe.
  CONGELATI[`Ali ${k}`] = {
    tipo: 'oggetto',
    nome: `Ali ${k}`,
    parti: [centro(4, { turno: [24, 156, -32, -148] })],
    regole: [
      {
        ...petali('ali', { turno: [`Nastro fermo ${k}`, `Nastro fermo ${k}`, `Mezzo fermo ${k}`, `Mezzo fermo ${k}`] }, 7, {
          'oggetto/grandezza': { turno: [0.62, 0.62, 0.6, 0.6] },
          'oggetto/specchiato': { turno: [false, true, true, false] },
        }, 0),
        come: { stacco: true, continuita: 'spigolo', distanza: 7, angolo: 0 },
      },
    ],
  };

  // Fasci: tre fili (uno per lato) o due fili (il secondo da una parte sola).
  Object.assign(CONGELATI, fascio(`Fascio a tre ${k}`, `Mezzo fermo ${k}`, MEZZI[i].p, [-1, 1], G_FASCIO));
  Object.assign(CONGELATI, fascio(`Fascio a due ${k}`, `Mezzo fermo ${k}`, MEZZI[i].p, [1], G_FASCIO));
  Object.assign(CONGELATI, fascio(`Largo ${k}`, `Nastro fermo ${k}`, INTERI[i].p, [-1, 1], 1));

  // Eco: lo stesso nastro tre volte, a 0,8 / 0,64 / 0,51, uno sopra l'altro.
  const avvita = { stacco: true, continuita: 'spigolo' as const, distanza: 0, angolo: 0 };
  CONGELATI[`Eco ${k}`] = {
    tipo: 'oggetto',
    nome: `Eco ${k}`,
    parti: [{ id: 'scala', oggetto: 'Scala alta' }],
    regole: [
      {
        nome: 'echi',
        dove: { parte: 'scala', etichetta: 'gradino' },
        cosa: `Nastro fermo ${k}`,
        come: { ...avvita, rispettoA: 'foglio' },
        ritocchi: { 'oggetto/grandezza': { turno: [0.8, 0.64, 0.51] } },
      },
    ],
  };
  // Eco in giro: le stesse tre copie, ma attorno a un vuoto, una ogni 120°.
  CONGELATI[`Eco in giro ${k}`] = {
    tipo: 'oggetto',
    nome: `Eco in giro ${k}`,
    parti: [centro(3, giro(90))],
    regole: [
      {
        ...petali('echi', `Nastro fermo ${k}`, 12, { 'oggetto/grandezza': { turno: [0.8, 0.64, 0.51] } }, 0),
        come: { ...avvita, distanza: 12 },
      },
    ],
  };
});

/** Un fiore di petali a fasci, attorno a un vuoto. Ogni seme prende un nastro fermo pulito per tutti i petali. */
const fioreAFasci = (nome: string, quanti: number, prefisso: string): Libreria => {
  const fuori: Libreria = {};
  for (const k of MEZZI_PULITI) {
    fuori[`${nome} ${k}`] = {
      tipo: 'oggetto',
      nome: `${nome} ${k}`,
      parti: [centro(quanti, giro(90, 6))],
      regole: [
        {
          ...petali('petali', `${prefisso} ${k}`, 0, { 'oggetto/grandezza': G_FASCIO, 'oggetto/specchiato': A_CASO }),
          come: { stacco: true, continuita: 'spigolo', distanza: { fisso: 14, caso: 2 }, angolo: { fisso: 0, caso: 6 } },
        },
      ],
      nonSiToccano: { linee: true, margineMm: 5, tentativi: 20 },
    };
  }
  fuori[nome] = { tipo: 'oggetto', nome, parti: [centro(1, 0)], regole: [{ ...petali('fiore', unoDei(nome, MEZZI_PULITI), 0, {}, 0), come: { stacco: true, continuita: 'spigolo', distanza: 0, angolo: 0 } }] };
  return fuori;
};

/** Sceglie per seme uno degli oggetti `prefisso k` (tutti i pezzi dentro restano uguali tra loro). */
const unoPerSeme = (nome: string, prefisso: string, quali = K): Oggetto => ({
  tipo: 'oggetto',
  nome,
  parti: [centro(1, 0)],
  regole: [{ ...petali('uno', unoDei(prefisso, quali), 0, {}, 0), come: { stacco: true, continuita: 'spigolo', distanza: 0, angolo: 0 } }],
});

export const CALEIDO: Libreria = {
  ...BASE,
  ...CONGELATI,
  'Scala alta': {
    tipo: 'linea',
    nome: 'Scala alta',
    punti: [
      { x: 0, y: 0 },
      { x: 28, y: 120 },
    ],
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'gradino', quante: 3, da: 0, a: 100 }],
  },

  // --- 1 · Fiori a fasci: ogni petalo è un mezzo nastro fermo, quasi senza incroci, con i
  // suoi fili paralleli a 3,5 mm: un nastro LARGO, con i bordi. Tre o cinque petali, tre o due fili.
  ...fioreAFasci('Fascio da 3', 3, 'Fascio a tre'),
  ...fioreAFasci('Fascio da 5', 5, 'Fascio a tre'),
  ...fioreAFasci('Fascio da 3 a due fili', 3, 'Fascio a due'),
  ...fioreAFasci('Fascio da 5 a due fili', 5, 'Fascio a due'),

  // --- 2 · Nastro largo: un solo nastro intero a fasci, senza fiore. Il nastro di Gio come nastro vero.
  'Nastro largo': unoPerSeme('Nastro largo', 'Largo', INTERI_PULITI),

  // --- 3 · Eco: lo stesso nastro fermo tre volte, uno sopra l'altro, sempre più piccolo.
  // Qui bastano i dodici nastri fermi (4–6 incroci propri): l'eco non li moltiplica, e i semi variano di più.
  Eco: unoPerSeme('Eco', 'Eco'),
  // --- 4 · Eco in giro: le tre copie attorno a un vuoto, a 120°: un fiore a eco.
  'Eco in giro': unoPerSeme('Eco in giro', 'Eco in giro'),

  // --- 5 · Farfalla allo specchio: dodici nastri fermi, le ali di sinistra sono lo specchio
  // esatto di quelle di destra (sopra intero, sotto mezzo).
  Farfalla: unoPerSeme('Farfalla', 'Ali'),

  // --- 6 · Cuore: due mezzi nastri a caso che partono dallo stesso punto, specchiati, verso l'alto.
  Cuore: {
    tipo: 'oggetto',
    nome: 'Cuore',
    parti: [centro(2, { turno: [72, 108], caso: 5 })],
    regole: [petali('lati', 'Mezzo nastro', 2, { 'oggetto/grandezza': 0.55, 'oggetto/specchiato': { turno: [true, false] } }, 0)],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 10 },
  },
};

/** Per il resoconto: quanti incroci propri hanno i nastri fermi. */
export const INCROCI_FERMI = { interi: INTERI.map((x) => x.n), mezzi: MEZZI.map((x) => x.n) };
