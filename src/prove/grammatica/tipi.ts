/**
 * PROTOTIPO della grammatica unica (specifica eseguibile, non un secondo modello).
 *
 * Serve a provare sui disegni di Gio la logica di
 * `/mnt/project-files/architettura/logica.md`: cinque cose (linea, apertura,
 * giunto, regola, oggetto) e un solo modo di scrivere un numero (il Valore).
 * Non entra in `main` così com'è: la guida del compositore porta nel motore
 * (`src/core/objects.ts`) quello che regge. Per questo lavora su linee
 * spezzate fitte e non sul tipo `Stroke`.
 *
 * Unità: millimetri, gradi; y verso l'alto come tutto hand.
 */

export interface Punto {
  x: number;
  y: number;
}

/** Punti (t, valore) uniti da tratti dritti. Nel motore sarà un `ParamEnvelope`. */
export type Grafico = Array<[number, number]>;

/**
 * Il Valore di un numero: come cambia da una copia all'altra.
 * Una sola tra `fisso`, `turno`, `posizione`; in più, se serve, `caso`.
 */
export interface ValoreNum {
  fisso?: number;
  /** A turno: la lista si ripete in ordine. */
  turno?: number[];
  /** Per posizione: grafico dalla prima (t = 0) all'ultima (t = 1). */
  posizione?: Grafico;
  /** Ad anello: l'ultima non ripete la prima (t = k/N invece di k/(N−1)). */
  anello?: boolean;
  /** Più o meno a caso: ± questo numero. */
  caso?: number;
  /** Tendenza del caso: −1 più valori bassi, 0 pari, +1 più valori alti. */
  tendenza?: number;
  intero?: boolean;
}
export type Num = number | ValoreNum;

/** Il Valore di una scelta: fisso, a turno, per posizione (a fasce) o a caso con i pesi. */
export type Scelta<T> =
  | T
  | { turno: T[] }
  | { caso: Array<[T, number]> }
  | { posizione: Array<[number, T]> };

export type Continuita = 'spigolo' | 'liscio';

/** Come si attacca un oggetto a un'apertura. Sempre le stesse variabili. */
export interface Giunto {
  continuita: Scelta<Continuita>;
  stacco: Scelta<boolean>;
  /** mm tra l'apertura e la partenza di chi si attacca. */
  distanza: Num;
  /** Gradi. Vale solo se il giunto è a spigolo o ha lo stacco: un giunto liscio non ha angolo. */
  angolo: Num;
  rispettoA: 'apertura' | 'foglio';
  /** Con quale capo si attacca l'oggetto. */
  capo: 'inizio' | 'fine';
}

/** Un gruppo di aperture su una linea. Sempre le stesse variabili. */
export interface Gruppo {
  etichetta: string;
  quante: Num;
  /** Da … a, in % della lunghezza della linea. */
  da?: number;
  a?: number;
  /** ± % del passo tra due aperture. */
  irregolarita?: number;
  /** Gradi rispetto alla direzione della linea in quel punto. */
  direzione?: Num;
  /** Quanti attacchi regge ogni apertura. */
  attacchi?: number;
  /** Giunto di partenza per chi si attacca qui. */
  giunto?: Partial<Giunto>;
}

export interface PuntoForma extends Punto {
  /** Continuità in questo punto: spigolo (C0) invece di liscio. */
  spigolo?: boolean;
}

export type Passaggio =
  | { tipo: 'allunga'; di: Num }
  | { tipo: 'piega'; gradi: Num; lungo?: Grafico }
  | { tipo: 'di-lato'; di: Num }
  | { tipo: 'tremolio'; mm: Num; passoMm?: number };

export interface Linea {
  tipo: 'linea';
  nome: string;
  etichette?: string[];
  /** Forma: punti messi a mano, in mm. La linea parte dal primo punto. */
  punti: PuntoForma[];
  passaggi?: Passaggio[];
  /** Spessore lungo la linea: moltiplicatore dello spessore della penna (u da 0 a 1). */
  spessore?: Grafico;
  aperture?: Gruppo[];
  /** Le due aperture che ci sono sempre; `false` le spegne. */
  inizio?: false | Partial<Gruppo>;
  fine?: false | Partial<Gruppo>;
  /** `nessuna` = linea di costruzione, non lascia inchiostro. */
  penna?: 'nessuna';
  grandezza?: Num;
  specchiato?: Scelta<boolean>;
}

export type Quali = 'tutte' | 'prima' | 'ultima' | 'interne' | { ogni: number; da: number } | number[];

/** Ritocchi: indirizzo della variabile → valore, solo per questo uso. */
export type Ritocchi = Record<string, Num | Scelta<boolean> | Scelta<string | null>>;

export interface Regola {
  nome: string;
  dove: { parte?: string; etichetta?: string; quali?: Quali; soloLibere?: boolean };
  cosa: Scelta<string | null>;
  come?: Partial<Giunto>;
  ritocchi?: Ritocchi;
  /**
   * Ritocchi di una singola apertura (numero da 1): l'ultimo gradino della
   * precedenza, vince su tutto il resto solo per quella copia.
   */
  singoli?: Record<number, Ritocchi>;
  /** Quante volte: ripete la regola su ciò che ha appena attaccato (catena). */
  volte?: Num;
  /**
   * Arriva a: la linea attaccata non finisce dove capita, finisce su un'altra
   * apertura. Ogni copia prende la prima apertura con questa etichetta che la
   * regola non ha ancora raggiunto né superato.
   * Senza `entroMm` arriva esatta: si ritoccano due numeri soli (giunto liscio:
   * lunghezza e gradi, la partenza resta quella; giunto a spigolo: angolo del
   * giunto e lunghezza). Va bene per archi e linee semplici.
   * Con `entroMm` basta finire lì vicino: non si ritocca niente, tra i
   * tentativi resta quello che finisce più vicino. Va bene per i giri interi,
   * che non si possono tirare fino a un punto senza sformarli.
   */
  arrivaA?: { parte?: string; etichetta: string; entroMm?: number };
}

export interface Parte {
  id: string;
  oggetto: string;
  x?: number;
  y?: number;
  angolo?: number;
  ritocchi?: Ritocchi;
}

export interface Oggetto {
  tipo: 'oggetto';
  nome: string;
  etichette?: string[];
  parti: Parte[];
  regole: Regola[];
  grandezza?: Num;
  specchiato?: Scelta<boolean>;
  /**
   * Passaggio d'oggetto: tiene le distanze. Ogni copia nuova prova più volte
   * (ogni tentativo ritira i suoi dadi) e resta quella che disturba meno.
   * `etichetta`: le parti con questa etichetta non si toccano (si misura
   * l'ingombro). `linee`: le linee stanno ad almeno `margineMm` da quelle già
   * tracciate; si contano i millimetri di linea troppo vicini, così un incrocio
   * netto costa poco e due linee appiccicate costano molto.
   */
  nonSiToccano?: { etichetta?: string; linee?: boolean; margineMm: number; tentativi?: number };
}

export type Libreria = Record<string, Linea | Oggetto>;

// --- Risultato ---------------------------------------------------------------

export interface Tratto {
  punti: Punto[];
  linea: string;
  percorso: string;
  spessore?: Grafico;
  /** Capi legati a un'altra linea senza stacco: lì la penna non si assottiglia. */
  legatoInizio: boolean;
  legatoFine: boolean;
}

export interface AperturaPosata {
  etichetta: string;
  pos: Punto;
  /** Direzione in radianti, sul foglio. */
  dir: number;
  /** Numero d'ordine nel gruppo, da 0. */
  k: number;
  n: number;
  capienza: number;
  usate: number;
  giunto?: Partial<Giunto>;
  /** Chi l'ha messa nell'oggetto che la sta guardando: id della parte o nome della regola. */
  parte: string;
  percorso: string;
  tratto?: Tratto;
  u: number;
}

export interface GiuntoPosato {
  pos: Punto;
  stacco: boolean;
  continuita: Continuita;
  regola: string;
}

export interface Ingombro {
  etichetta: string;
  centro: Punto;
  raggio: number;
}

export interface Risultato {
  tratti: Tratto[];
  aperture: AperturaPosata[];
  giunti: GiuntoPosato[];
  ingombri: Ingombro[];
  /** Cose che il prototipo non sa ancora fare, incontrate valutando. */
  avvisi: string[];
}
