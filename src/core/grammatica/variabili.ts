/**
 * The map of the variables ("una logica ferrea su quali variabili gestire e
 * come e dove", INTENTO #65): every variable of the five things, where it
 * lives, its unit, its starting value and WHO wanted it.
 *
 * Three kinds of origin, never mixed:
 *  - `gio`: asked by Gio in those messages of INTENTO.md (numbers only, no
 *    paraphrase passed off as his words);
 *  - `foto`: read from his photos or from his notes drawn on the plates, not
 *    said in words;
 *  - `agente`: a proposal of the agent, with its reason.
 *
 * Starting values are all choices of the agent with one criterion: the
 * starting value is the one that does nothing. The exceptions that come from
 * Gio are marked with `partenzaDa`.
 *
 * The trial page shows this table beside every value (`src/prove/modello.ts`
 * takes "who wanted it" from here for each of its rows). Two tests keep it
 * honest: every address the engine reads in the drawings has a row here
 * (`grammatica-disegni`), and every value the engine explains has a row in
 * the page with its origin (`prove-mappa`). They prove that rows exist and
 * that the cited messages exist, not that a message asks for that variable:
 * that reading is a person's.
 */

export type Chi =
  | { da: 'gio'; messaggi: number[]; nota?: string }
  | { da: 'foto'; nota: string }
  | { da: 'agente'; perche: string };

export type CosaDellaMappa = 'valore' | 'linea' | 'gruppo' | 'giunto' | 'regola' | 'oggetto';

export interface Variabile {
  cosa: CosaDellaMappa;
  /** The section of the card where it is set, always the same for that thing. */
  sezione: string;
  /**
   * Address relative to the thing, the way the engine reads it and a retouch
   * writes it. `<…>` stands for a name chosen in the drawing.
   */
  indirizzo: string;
  nome: string;
  /** mm, °, ×, %, or the kind of choice. */
  unita: string;
  /** In words. */
  partenza: string;
  /** True when it is a Valore: it can change from one copy to the next. */
  valore: boolean;
  chi: Chi;
  /** Who chose the starting value, when it is not the agent's "does nothing". */
  partenzaDa?: Chi;
}

/** Who chose the starting values, unless a row says otherwise. */
export const CHI_LA_PARTENZA: Chi = {
  da: 'agente',
  perche: 'La partenza è sempre il valore che non fa niente (distanza 0, angolo 0, nessun passaggio, nessun ritocco).',
};

const gio = (messaggi: number[], nota?: string): Chi => ({ da: 'gio', messaggi, ...(nota ? { nota } : {}) });
const foto = (nota: string): Chi => ({ da: 'foto', nota });
const agente = (perche: string): Chi => ({ da: 'agente', perche });

const riga = (
  cosa: CosaDellaMappa,
  sezione: string,
  indirizzo: string,
  nome: string,
  unita: string,
  partenza: string,
  valore: boolean,
  chi: Chi,
  partenzaDa?: Chi,
): Variabile => ({ cosa, sezione, indirizzo, nome, unita, partenza, valore, chi, ...(partenzaDa ? { partenzaDa } : {}) });

const SI = true;
const NO = false;

/** What every thing of the library has, a line as much as an object. */
const diOgniOggetto = (cosa: 'linea' | 'oggetto'): Variabile[] => [
  riga(cosa, 'Nome e misura', 'oggetto/nome', 'nome', 'testo', 'scelto da Gio', NO, gio([4, 50])),
  riga(cosa, 'Nome e misura', 'oggetto/etichette', 'etichette', 'testo', 'nessuna', NO, gio([1, 50])),
  riga(
    cosa,
    'Nome e misura',
    'oggetto/grandezza',
    'grandezza',
    '×',
    '1',
    SI,
    gio([50]),
    gio([50], 'Niente rimpicciolimento: una copia dentro un\'altra parte da 1:1 (regola 7).'),
  ),
  riga(
    cosa,
    'Nome e misura',
    'oggetto/specchiato',
    'specchiato',
    'sì · no',
    'no',
    SI,
    foto('Due fiori della cascata (23.15_#2) sono lo stesso gesto, uno specchiato: lo ha letto l\'architettura dalla foto. Gio ha detto che seguono le stesse regole, non che uno è specchiato.'),
  ),
  riga(cosa, 'Nome e misura', 'oggetto/seme', 'seme', 'una parola', 'quello del foglio', NO, agente('Serve a riavere lo stesso disegno e a rimescolare un oggetto solo.')),
  riga(cosa, 'Nome e misura', 'oggetto/ingombro', 'ingombro', 'mm', 'automatico', NO, agente('Raggio usato da "non si toccano"; di solito si misura da solo.')),
];

export const VARIABILI: Variabile[] = [
  // --- Il Valore: come cambia un numero da una copia all'altra -----------------
  riga('valore', 'Valore', 'fisso', 'fisso', 'la sua', '—', NO, agente('Il modo che non cambia niente da una copia all\'altra.')),
  riga('valore', 'Valore', 'turno', 'a turno', 'elenco', '—', NO, gio([50], 'Pari e dispari di #50 sono il caso a due voci; l\'elenco di qualsiasi lunghezza è una proposta dell\'agente.')),
  riga('valore', 'Valore', 'ordine', 'per ordine', 'grafico', '—', NO, gio([30], 'Il grafico con la continuità a ogni nodo è di #30; usarlo dalla prima all\'ultima copia è una proposta dell\'agente.')),
  riga('valore', 'Valore', 'anello', 'ad anello', 'sì · no', 'no', NO, foto('Le corone dell\'anemone (23.14): l\'ultima linea non ripete la prima.')),
  riga('valore', 'Valore', 'passi', 'a passi', 'da, passo, minimo, massimo', '—', NO, agente('Il passo resta uguale se le copie aumentano; c\'era già nel motore vecchio.')),
  riga('valore', 'Valore', 'caso', 'più o meno a caso', '± la sua unità', '0', NO, gio([50, 57])),
  riga('valore', 'Valore', 'tendenza', 'tendenza', 'da −1 a +1', '0', NO, foto('Nell\'anemone (23.14) i viticci sono più spesso corti che lunghi.')),

  // --- Linea -------------------------------------------------------------------
  ...diOgniOggetto('linea'),
  riga('linea', 'Forma', 'forma/famiglia', 'nasce da', 'punti a mano · una famiglia di curve', 'punti a mano', NO, gio([52])),
  riga('linea', 'Forma', 'forma/punti', 'punti di forma', 'x, y in mm', '—', NO, agente('C\'era già: una linea nasce da punti messi a mano. Gio ne parla come di una cosa che esiste, senza chiederla in un messaggio.')),
  riga('linea', 'Forma', 'forma/punti/continuita', 'continuità a ogni punto di forma', 'spigolo · liscio · liscio in curvatura', 'liscio in curvatura', NO, gio([4, 30], 'Sui punti messi a mano è una proposta dell\'agente.')),
  riga('linea', 'Forma', 'forma/<parametro>', 'parametri della famiglia', 'dello schema', 'dello schema', SI, gio([52], 'Che siano Valori è una proposta dell\'agente.')),
  riga('linea', 'Passaggi', 'passaggi', 'elenco ordinato di passaggi', 'dal registro aperto', 'vuoto', NO, gio([52])),
  riga('linea', 'Passaggi', 'passaggi/<nome>/spento', 'acceso o spento', 'sì · no', 'acceso', NO, gio([52])),
  riga('linea', 'Passaggi', 'passaggi/allunga/di', 'Allunga: quanto è lunga', '×', '1', SI, gio([50], 'Gio chiede che i parametri cambino da una copia all\'altra; quali parametri è una scelta dell\'agente.')),
  riga('linea', 'Passaggi', 'passaggi/piega/gradi', 'Piega: quanto gira', '°', '0', SI, gio([50], 'Gio chiede che i parametri cambino da una copia all\'altra; quali parametri è una scelta dell\'agente.')),
  riga('linea', 'Passaggi', 'passaggi/piega/lungo', 'Piega: dove gira', 'grafico lungo la linea, in % della lunghezza', 'piatto', NO, foto('Viene dalla ricostruzione dei fiori (23.15, 23.15_#2) e dalle tavole annotate da Gio (#69–#73).')),
  riga('linea', 'Passaggi', 'passaggi/piega/spigoli', 'Piega: spigoli lungo la linea', '° in un punto', 'nessuno', NO, agente('Per le punte e i gomiti del nastro (23.14_#2) senza spezzare la linea; chiesto dal giudice Realismo.')),
  riga('linea', 'Passaggi', 'passaggi/di-lato/di', 'Di lato: quanto si allarga', '×', '1', SI, gio([50], 'Gio chiede che i parametri cambino da una copia all\'altra; quali parametri è una scelta dell\'agente.')),
  riga('linea', 'Passaggi', 'passaggi/tremolio/mm', 'Tremolio della forma', 'mm', '0', SI, gio([2, 50])),
  riga('linea', 'Passaggi', 'passaggi/tremolio/onda', 'Tremolio della forma: lunghezza dell\'onda', 'mm', '9', SI, agente('Senza una lunghezza d\'onda il tremolio viene seghettato.')),
  riga('linea', 'Passaggi', 'passaggi/<nome>/<valore>', 'valori e grafici di ogni altro passaggio', 'dello schema', 'dello schema', SI, gio([52], 'Che siano Valori è una proposta dell\'agente.')),
  riga('linea', 'Lungo la linea', 'lungo/<canale>/grafico', 'grafico lungo la linea (spessore e gli altri canali della penna)', 'moltiplicatore della penna; la pagina mostra mm', 'piatto: quello della penna', NO, gio([26, 30])),
  riga('linea', 'Lungo la linea', 'lungo/<canale>/scala', 'quanto, per questa copia', '×', '1', SI, gio([26, 50], 'Che il grafico intero cambi da una copia all\'altra è una proposta dell\'agente.')),
  riga('linea', 'Aperture', 'aperture', 'gruppi di aperture; inizio e fine ci sono sempre', 'elenco', 'inizio e fine accesi', NO, gio([4, 50])),
  riga('linea', 'Penna', 'penna/penna', 'penna', 'una penna del Tratto · nessuna', 'quella del foglio', NO, agente('Ogni linea dice con che penna si traccia; "nessuna" è la linea di costruzione, che non lascia inchiostro.')),
  riga('linea', 'Penna', 'penna/colore', 'colore', 'colore', 'nero', NO, agente('C\'era già.'), gio([23], 'Per adesso sfondo bianco e tratto nero (regola 2).')),
  riga('linea', 'Penna', 'penna/verso', 'verso del tracciato', 'avanti · indietro', 'avanti', NO, agente('C\'era già: da che capo parte la penna.')),
  riga('linea', 'Penna', 'penna/ritocchi', 'ritocchi ai parametri della penna', 'quelli del Tratto', 'nessuno', NO, gio([43])),
  riga('linea', 'Penna', 'penna/ritocchi/<parametro>', 'un parametro solo della penna', 'quello del Tratto', 'quello della penna', NO, gio([43], 'Uno alla volta, per indirizzo, è una proposta dell\'agente.')),
  riga('linea', 'Penna', 'penna/tremolio', 'tremolio del tratto', 'mm', '0', SI, agente('C\'era già; è del tratto e non della forma, quindi sta nella Penna.')),

  // --- Gruppo di aperture --------------------------------------------------------
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/etichetta', 'etichetta', 'testo', 'inizio, fine', NO, gio([50])),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/quante', 'quante', 'numero intero', '0 (1 per inizio e fine)', SI, gio([4, 50], 'Che sia un Valore è una proposta dell\'agente.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/da', 'da', '% della lunghezza', '0', SI, gio([4], 'Che sia un Valore è una proposta dell\'agente: ogni numero lo è.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/a', 'a', '% della lunghezza', '100', SI, gio([4], 'Che sia un Valore è una proposta dell\'agente: ogni numero lo è.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/irregolarita', 'irregolarità', '± % dello spazio tra due aperture', '0', SI, agente('Nota dei giudici su S1: le partenze erano tutte alla stessa distanza.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/direzione', 'direzione', '° dalla direzione della linea in quel punto', '0', SI, gio([2, 4], 'Gio parla di regole al giunto e di rami a ogni punto; la direzione in gradi come variabile è una scelta dell\'agente.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/attacchi', 'quanti attacchi regge', 'numero intero', '1', SI, agente('C\'era già.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/area', 'il cerchio: raggio dell\'area in cui il punto può spostarsi; la linea si adatta prima e dopo, quello che segue resta fermo', 'mm', '0 (fermo)', SI, gio([], 'Detto il 22/12 provando la pagina nuova: «un cerchio che posso rendere più grande intorno ad ogni punto per dire a questo punto si può spostare in quest\'area». Che si muova solo quel punto e il resto stia fermo è una proposta dell\'agente.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/areaPortata', 'fin dove la linea si adatta, prima e dopo il punto', 'mm', 'fino al punto con cerchio più vicino, o al capo della linea', SI, agente('Senza, non si potrebbe scegliere tra una linea che si adatta tutta e una piega corta vicino al punto (regola 1).')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/areaSchiacciata', 'forma dell\'area: tonda, o schiacciata lungo la linea o di traverso', 'da −1 a 1', '0 (tonda)', SI, agente('Dalla mappa dei momenti di scelta (V1): «tondo o schiacciato da una parte».')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/areaAlCentro', 'dove nell\'area: più spesso vicino al centro, o ovunque', '0 ovunque · 1 verso il centro', '1', SI, agente('Dalla mappa dei momenti di scelta (V5): «più spesso vicino al centro, o ovunque nel cerchio».')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/visibile', 'visibile da fuori', 'sì · no', 'sì', NO, agente('C\'era già: un\'apertura interna non esce dall\'oggetto.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/continuitaPermesse', 'continuità permesse', 'elenco', 'tutte', NO, gio([50])),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/passaggi/<nome>/<valore>', 'passaggi sulle aperture', 'dello schema', 'vuoto', SI, gio([52], 'Che i passaggi abbiano un posto anche sulle aperture è una proposta dell\'agente.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/passaggi', 'elenco dei passaggi sulle aperture', 'dal registro aperto', 'vuoto', NO, gio([52], 'Che i passaggi abbiano un posto anche sulle aperture è una proposta dell\'agente.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/giunto/<variabile>', 'il giunto di partenza per ciò che si attacca qui', 'le variabili del giunto', 'nessun ritocco', SI, agente('C\'era già: è il primo gradino del giunto, quello dell\'apertura.')),
  riga('gruppo', 'Gruppo di aperture', 'aperture/<etichetta>/singole', 'ritocco di una sola apertura', 'posto, direzione, attacchi, giunto', 'nessuno', NO, agente('C\'era già; serve ai disegni ricalcati.')),

  // --- Giunto ------------------------------------------------------------------
  riga('giunto', 'Giunto', 'giunto/continuita', 'continuità della forma', 'spigolo · liscio · liscio a pari velocità · liscio in curvatura', 'liscio', SI, gio([4, 50])),
  riga('giunto', 'Giunto', 'giunto/stacco', 'stacco di penna', 'sì · no', 'no', SI, foto('Nell\'anemone (23.14) le linee partono staccate dal puntino.')),
  riga('giunto', 'Giunto', 'giunto/distanza', 'distanza', 'mm', '0', SI, foto('Lo spazio vuoto attorno al puntino (23.14). Che sia un Valore è una proposta dell\'agente.')),
  riga('giunto', 'Giunto', 'giunto/angolo', 'angolo', '°', '0', SI, agente('C\'era già.')),
  riga('giunto', 'Giunto', 'giunto/rispettoA', 'angolo rispetto a', 'l\'apertura · il foglio · l\'oggetto che ha la regola', 'l\'apertura', NO, agente('Gli steli del prato vanno in su comunque giri la terra; "l\'oggetto" serve quando un disegno intero è attaccato storto.')),
  riga('giunto', 'Giunto', 'giunto/capo', 'capo dell\'oggetto attaccato', 'inizio · fine', 'inizio', NO, agente('C\'era già.')),
  riga('giunto', 'Giunto', 'giunto/morbidezza', 'morbidezza del raccordo', '×', '1', SI, agente('C\'era già (lunghezza del braccio); chiesta dal giudice Potenza.')),
  riga('giunto', 'Giunto', 'giunto/valori', 'valori al giunto, per ogni canale lungo la linea', 'libero · spigolo · liscio · liscio in curvatura', 'libero', NO, gio([26])),
  riga('giunto', 'Giunto', 'giunto/passaggi', 'elenco dei passaggi sul giunto', 'dal registro aperto', 'vuoto', NO, gio([52], 'Che i passaggi abbiano un posto anche sul giunto è una proposta dell\'agente.')),
  riga('giunto', 'Giunto', 'giunto/passaggi/<nome>/<valore>', 'passaggi sul giunto', 'dello schema', 'vuoto', SI, gio([52], 'Che i passaggi abbiano un posto anche sul giunto è una proposta dell\'agente.')),

  // --- Regola ------------------------------------------------------------------
  riga('regola', 'Dove', 'regole/<nome>/dove/parte', 'su quale parte', 'una parte · tutte', 'tutte', NO, agente('C\'era già.')),
  riga('regola', 'Dove', 'regole/<nome>/dove/etichetta', 'etichetta delle aperture', 'testo · qualsiasi', 'qualsiasi', NO, gio([50])),
  riga('regola', 'Dove', 'regole/<nome>/dove/quali', 'quali', 'tutte · una ogni N da k · pari · dispari · elenco · prima · ultima · interne', 'tutte', NO, gio([50], '"Una ogni N" è una proposta dell\'agente.')),
  riga('regola', 'Dove', 'regole/<nome>/dove/tranne', 'tutte tranne queste', 'sì · no', 'no', NO, agente('C\'era già; chiesta dal giudice Potenza.')),
  riga('regola', 'Dove', 'regole/<nome>/dove/lato', 'da che lato della linea', 'sinistra · destra · tutti e due', 'tutti e due', NO, agente('C\'era già; chiesta dal giudice Potenza.')),
  riga('regola', 'Dove', 'regole/<nome>/dove/soloLibere', 'solo le aperture libere', 'sì · no', 'sì', NO, agente('C\'era già.')),
  riga('regola', 'Cosa', 'regole/<nome>/scelta', 'oggetto da attaccare, anche "niente"', 'scelta: fisso · a turno · per ordine · a caso con i pesi', 'fisso', SI, gio([57])),
  riga('regola', 'Come', 'regole/<nome>/come/<variabile>', 'il giunto, al gradino "questa regola"', 'le variabili del giunto', 'nessun ritocco', SI, gio([2, 50])),
  riga('regola', 'Come', 'regole/<nome>/cosa/<indirizzo>', 'ritocchi a ciò che attacca', 'qualsiasi variabile, per indirizzo', 'nessuno', SI, gio([50])),
  riga('regola', 'Come', 'regole/<nome>/singoli', 'ritocchi di una singola apertura', 'gli stessi, per la numero k', 'nessuno', NO, agente('C\'era già per le aperture; esteso a ogni indirizzo per i disegni ricalcati.')),
  riga('regola', 'Quante volte', 'regole/<nome>/volte', 'quante volte, una dopo l\'altra', 'numero intero', '1', SI, gio([4, 50], 'Come numero è una proposta dell\'agente.')),
  riga('regola', 'Tiri a caso', 'regole/<nome>/tiriDelPadre', 'ciò che la regola attacca tira i suoi numeri a caso come se le sue regole fossero ancora in questo oggetto; vale per la prima copia', 'sì o no', 'no', SI, agente('Chiesto e scritto dalla pagina nuova: "da qui è un pezzo" sposta una catena di regole in un oggetto a sé, e ogni tiro deve restare dov\'era.')),

  // --- Oggetto -----------------------------------------------------------------
  ...diOgniOggetto('oggetto'),
  riga('oggetto', 'Parti', 'parte/<id>', 'parti: linee o altri oggetti, con la loro posa (x, y in mm, angolo in °)', 'elenco', '—', NO, gio([50])),
  riga('oggetto', 'Parti', 'parte/<id>/x', 'dove sta la parte: x', 'mm', '0', SI, agente('C\'era già come numero fisso; è un Valore perché ogni numero lo è.')),
  riga('oggetto', 'Parti', 'parte/<id>/y', 'dove sta la parte: y', 'mm', '0', SI, agente('C\'era già come numero fisso; è un Valore perché ogni numero lo è.')),
  riga('oggetto', 'Parti', 'parte/<id>/angolo', 'come è girata la parte', '°', '0', SI, agente('C\'era già come numero fisso; è un Valore perché ogni numero lo è.')),
  riga('oggetto', 'Parti', 'parte/<id>/oggetto', 'quale linea o oggetto è la parte', 'un nome della libreria', '—', NO, gio([50])),
  riga('oggetto', 'Parti', 'parte/<id>/tiriDelPadre', 'la parte tira i suoi numeri a caso come se fosse ancora dentro il padre: separare un pezzo in un oggetto a sé non cambia il disegno', 'sì o no', 'no', SI, agente('Chiesto dalla pagina nuova: con "da qui è un pezzo" un pezzo che varia cambiava di qualche millimetro nel momento in cui lo si separava.')),
  riga('oggetto', 'Parti', 'parte/<id>/<indirizzo>', 'ritocchi a una parte', 'qualsiasi variabile, per indirizzo', 'nessuno', SI, gio([50])),
  riga('oggetto', 'Regole', 'regole', 'regole, in ordine', 'elenco', 'vuoto', NO, gio([50])),
  riga('oggetto', 'Valori con un nome', 'valori/<nome>', 'un numero solo per copia, dato a più posti', 'la sua', '—', SI, agente('Proposta dell\'architettura dopo il prato: due archi uno sotto l\'altro devono restare larghi uguale.')),
  riga('oggetto', 'Passaggi', 'passaggi', 'elenco dei passaggi sull\'oggetto', 'dal registro aperto', 'vuoto', NO, gio([1], 'Che sia un passaggio del registro è una proposta dell\'agente.')),
  riga('oggetto', 'Passaggi', 'passaggi/<nome>/<valore>', 'passaggi sull\'oggetto ("non si toccano")', 'dello schema', 'vuoto', SI, gio([1], 'Che sia un passaggio del registro è una proposta dell\'agente.')),
  riga('oggetto', 'Verso fuori', 'oggetto/fuori', 'aperture viste da fuori', 'in automatico · queste etichette', 'in automatico', NO, agente('C\'era già.')),
];

const combacia = (modello: string, indirizzo: string): boolean => {
  const a = modello.split('/');
  const b = indirizzo.split('/');
  // `<indirizzo>` at the end swallows the rest: a retouch can reach any depth.
  if (a[a.length - 1] === '<indirizzo>') return b.length >= a.length && a.slice(0, -1).every((p, i) => p.startsWith('<') || p === b[i]);
  return a.length === b.length && a.every((p, i) => p.startsWith('<') || p === b[i]);
};

/**
 * The row of the map for an address the engine reads on a copy. `cosa` tells
 * a line from an object where the two share an address (`passaggi/…`).
 * `regole/<nome>/come/<variabile>` answers with the joint's own row.
 */
export function variabile(indirizzo: string, cosa?: 'linea' | 'oggetto'): Variabile | undefined {
  const come = /^regole\/[^/]+\/come\/(.+)$/.exec(indirizzo);
  if (come) return variabile(`giunto/${come[1]}`);
  const adatte = VARIABILI.filter((v) => v.cosa !== 'valore' && combacia(v.indirizzo, indirizzo));
  return adatte.find((v) => !cosa || v.cosa === cosa || (v.cosa !== 'linea' && v.cosa !== 'oggetto')) ?? adatte[0];
}

/** In words, for the page: who wanted this variable. */
export function chiInParole(chi: Chi): string {
  if (chi.da === 'gio') return `Chiesto da Gio (${chi.messaggi.map((n) => `#${n}`).join(', ')})${chi.nota ? `. ${chi.nota}` : ''}`;
  if (chi.da === 'foto') return `Dalle foto di Gio. ${chi.nota}`;
  return `Proposta dell'agente. ${chi.perche}`;
}

// --- The table as the one list of addresses (engine and page) -------------------

const distanza = (a: string, b: string): number => {
  const riga0 = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prima = riga0[0];
    riga0[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const sopra = riga0[j];
      riga0[j] = Math.min(riga0[j] + 1, riga0[j - 1] + 1, prima + (a[i - 1] === b[j - 1] ? 0 : 1));
      prima = sopra;
    }
  }
  return riga0[b.length];
};

const INDIRIZZI_DEL_GIUNTO = VARIABILI.filter((v) => v.cosa === 'giunto').map((v) => v.indirizzo);
const noti = new Map<string, true | string | null>();

/**
 * Is this the address of a variable of the map? The engine asks it for every
 * retouch, so a typo is said at once instead of doing nothing in silence.
 * Answers `true`, or the nearest address of the map when there is one within
 * two letters (`regole/r/come/distnza` → `regole/r/come/distanza`), or `null`.
 * A retouch goes as deep as it likes: `parte/<id>/…` and `regole/<nome>/cosa/…`
 * are followed down to the variable they name.
 */
export function indirizzoNoto(indirizzo: string): true | string | null {
  const gia = noti.get(indirizzo);
  if (gia !== undefined) return gia;
  const risposta = cercaIndirizzo(indirizzo);
  noti.set(indirizzo, risposta);
  return risposta;
}

function cercaIndirizzo(indirizzo: string): true | string | null {
  const dentro = /^(parte\/[^/]+\/|regole\/[^/]+\/cosa\/)(.+)$/.exec(indirizzo);
  if (dentro) {
    if (dentro[1].startsWith('parte/') && ['x', 'y', 'angolo', 'oggetto', 'tiriDelPadre'].includes(dentro[2])) return true;
    const sotto = indirizzoNoto(dentro[2]);
    return typeof sotto === 'string' ? dentro[1] + sotto : sotto;
  }
  const come = /^(regole\/[^/]+\/come\/|aperture\/[^/]+\/giunto\/)(.+)$/.exec(indirizzo);
  if (come) {
    const delGiunto = cercaTra(`giunto/${come[2]}`, INDIRIZZI_DEL_GIUNTO);
    return typeof delGiunto === 'string' ? come[1] + delGiunto.slice('giunto/'.length) : delGiunto;
  }
  return cercaTra(
    indirizzo,
    VARIABILI.filter((v) => v.cosa !== 'valore').map((v) => v.indirizzo),
  );
}

function cercaTra(indirizzo: string, modelli: string[]): true | string | null {
  if (modelli.some((m) => combacia(m, indirizzo))) return true;
  // The nearest address with the same number of steps: names chosen in the drawing stay as written.
  const b = indirizzo.split('/');
  let meglio: string | null = null;
  let quanto = 3;
  for (const m of modelli) {
    const a = m.split('/');
    if (a.length !== b.length || a[a.length - 1] === '<indirizzo>') continue;
    let d = 0;
    for (let i = 0; i < a.length; i++) if (!a[i].startsWith('<')) d += distanza(a[i], b[i]);
    if (d < quanto) {
      quanto = d;
      meglio = a.map((passo, i) => (passo.startsWith('<') ? b[i] : passo)).join('/');
    }
  }
  return meglio;
}
