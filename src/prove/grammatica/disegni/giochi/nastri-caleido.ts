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

import type { Libreria, Num, Oggetto, Ritocchi, Scelta } from '../../tipi';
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

export const CALEIDO: Libreria = {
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

  // --- 1 · Caleidoscopio: 3, 5 o 7 nastri interi girati attorno a un vuoto. Ogni nastro
  // ha le sue pieghe (a caso, la regola di Gio): da lontano è una stella, da vicino no.
  Caleidoscopio: {
    tipo: 'oggetto',
    nome: 'Caleidoscopio',
    parti: [centro({ fisso: 5, caso: 2.2, intero: true }, giro(90, 4))],
    regole: [
      petali('nastri', 'Nastro', { fisso: 16, caso: 2 }, {
        'oggetto/grandezza': { fisso: 0.42, caso: 0.04 },
        'oggetto/specchiato': A_CASO,
      }),
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 10 },
  },

  // --- 2 · Caleidoscopio vero: da quattro a sei copie dello stesso nastro ricalcato, tutte uguali.
  // L'unica cosa a caso è di quanto gira ogni copia: tra i tentativi resta quella che incrocia meno.
  'Caleidoscopio ricalcato': {
    tipo: 'oggetto',
    nome: 'Caleidoscopio ricalcato',
    parti: [centro({ fisso: 5, caso: 1.4, intero: true }, giro(90))],
    regole: [
      petali('nastri', 'Nastro ricalcato', 16, { 'oggetto/grandezza': 0.42 }, { fisso: 0, caso: 14 }),
    ],
    nonSiToccano: { linee: true, margineMm: 2.5, tentativi: 16 },
  },

  // --- 3 · Farfalla: quattro nastri specchiati due a due attorno all'asse verticale.
  // Sopra due nastri interi, sotto due mezzi nastri: ali grandi e ali piccole.
  Farfalla: {
    tipo: 'oggetto',
    nome: 'Farfalla',
    parti: [centro(4, { turno: [28, 152, -30, -150], caso: 6 })],
    regole: [
      petali('ali', { turno: ['Nastro', 'Nastro', 'Mezzo nastro', 'Mezzo nastro'] }, 6, {
        'oggetto/grandezza': { turno: [0.5, 0.5, 0.42, 0.42] },
        // Le due di sinistra sono lo specchio di quelle di destra.
        'oggetto/specchiato': { turno: [false, true, true, false] },
      }, 0),
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 10 },
  },

  // --- 4 · Cuore: due mezzi nastri che partono dallo stesso punto in basso, uno lo
  // specchio dell'altro, e salgono aprendosi. In mezzo, piccolo, un terzo che va dritto su.
  Cuore: {
    tipo: 'oggetto',
    nome: 'Cuore',
    parti: [centro(3, { turno: [72, 108, 90], caso: 5 })],
    regole: [
      petali('lati', 'Mezzo nastro', 2, {
        'oggetto/grandezza': { turno: [0.55, 0.55, 0.3] },
        'oggetto/specchiato': { turno: [true, false, false] },
      }, 0),
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 10 },
  },

  // --- 5 · Rosone: due anelli uno dentro l'altro. Fuori sei nastri grandi, dentro sei
  // piccoli, girati di mezzo passo: i piccoli stanno nei vuoti tra i grandi.
  Rosone: {
    tipo: 'oggetto',
    nome: 'Rosone',
    parti: [
      centro(6, giro(90, 3)),
      { id: 'fuori', oggetto: 'Puntino', ritocchi: { 'aperture/corona/quante': 6, 'aperture/corona/direzione': giro(120, 3) } },
    ],
    regole: [
      petali('piccoli', 'Mezzo nastro', 6, { 'oggetto/grandezza': { fisso: 0.34, caso: 0.03 }, 'oggetto/specchiato': A_CASO }),
      {
        ...petali('grandi', 'Nastro', { fisso: 26, caso: 2 }, { 'oggetto/grandezza': { fisso: 0.42, caso: 0.03 }, 'oggetto/specchiato': A_CASO }),
        dove: { parte: 'fuori', etichetta: 'corona', soloLibere: false },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 3, tentativi: 10 },
  },

  // --- 6 · Pila: tre nastri uno sopra l'altro, grande, medio, piccolo, tutti verso destra.
  // Partono da una linea obliqua senza inchiostro, così i tre stanno centrati come una pagoda.
  'Scala di partenza': {
    tipo: 'linea',
    nome: 'Scala di partenza',
    punti: [
      { x: 0, y: 0 },
      { x: 50, y: 100 },
    ],
    penna: 'nessuna',
    inizio: false,
    fine: false,
    aperture: [{ etichetta: 'gradino', quante: 3, da: 0, a: 100 }],
  },
  Pila: {
    tipo: 'oggetto',
    nome: 'Pila',
    parti: [{ id: 'scala', oggetto: 'Scala di partenza' }],
    regole: [
      {
        nome: 'nastri',
        dove: { parte: 'scala', etichetta: 'gradino' },
        cosa: 'Nastro',
        come: { stacco: true, distanza: 0.5, rispettoA: 'foglio', angolo: { fisso: 0, caso: 6 } },
        ritocchi: {
          'oggetto/grandezza': { turno: [0.9, 0.6, 0.38] },
          'oggetto/specchiato': A_CASO,
        },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 14 },
  },

  // --- 7 · Gambo: un nastro intero sale (fa da gambo, le sue pieghe sono le foglie);
  // in cima, staccato, un caleidoscopio di nastri piccoli.
  'Caleido piccolo': {
    tipo: 'oggetto',
    nome: 'Caleido piccolo',
    parti: [centro({ fisso: 5, caso: 1.4, intero: true }, giro(0, 6))],
    regole: [petali('nastri', 'Mezzo nastro', 5, { 'oggetto/grandezza': { fisso: 0.34, caso: 0.03 }, 'oggetto/specchiato': A_CASO })],
    nonSiToccano: { linee: true, margineMm: 2.5, tentativi: 10 },
  },
  'Nastro con caleido': {
    tipo: 'oggetto',
    nome: 'Nastro con caleido',
    parti: [{ id: 'gambo', oggetto: 'Nastro', angolo: 80, ritocchi: { 'oggetto/grandezza': 0.6 } }],
    regole: [
      {
        nome: 'cima',
        dove: { parte: 'gambo', etichetta: 'fine', quali: 'ultima' },
        cosa: 'Caleido piccolo',
        come: { stacco: true, distanza: 22, rispettoA: 'foglio', angolo: { fisso: 90, caso: 15 } },
      },
    ],
    nonSiToccano: { linee: true, margineMm: 4, tentativi: 8 },
  },

  // --- 8 · Mazzo: tre nastri dallo stesso punto, a ventaglio verso l'alto, grandezze diverse.
  Mazzo: {
    tipo: 'oggetto',
    nome: 'Mazzo',
    parti: [centro(3, { turno: [40, 90, 140], caso: 8 })],
    regole: [
      petali('nastri', 'Nastro', 1.5, {
        'oggetto/grandezza': { turno: [0.5, 0.62, 0.44], caso: 0.05 },
        'oggetto/specchiato': { turno: [true, false, false] },
      }, 0),
    ],
    nonSiToccano: { linee: true, margineMm: 5, tentativi: 14 },
  },
};
