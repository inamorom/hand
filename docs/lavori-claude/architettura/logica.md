# La logica di hand: quali cose esistono, quali variabili hanno, come si collegano, dove si regolano

*Seconda versione, 16/12/2026 (la prima resta in `logica-v1.md`). Scritta dal thread "Progettare l'architettura dei parametri di hand" per la guida del compositore (che scrive il codice) e per i giudici. Parte dai fatti di `/mnt/project-files/compositore/inventario-variabili.md` (main `99fa02a`), dalle parole di Gio in `INTENTO.md` e dalle cinque foto in Drive `HAND / foto_disegni`, guardate una per una. File di lavoro tra thread, non va nel repo: quello che viene accettato lo riporta la guida in `PIANO.md`.*

*Cosa cambia dalla prima versione, in breve. (a) Le cinque correzioni della guida del compositore (`/mnt/project-files/compositore/note-su-logica-v1.md`). (b) La lettura di Gio dei suoi fiori, annotata a mano sulle tavole (INTENTO #69–#73): gli occhielli sono pezzi attaccati ai nodi, non parte della linea dello stelo. (c) Quello che la prima ricostruzione ha chiesto alla grammatica: è stata fatta davvero, con un prototipo che gira (`src/prove/grammatica/`, ramo `claude/project-thread-3rlqaw`, PR 6 in bozza, da non unire), su cascata, fiore alto del prato, due anemoni e soffione. Le parti nuove sono segnate **[v2]**.*

*Ritocco dopo i pareri dei giudici (Uso, Intento, Potenza, Realismo, 16/12 16:16 UTC), segnato **[v2.1]**: una parola un senso (sezione 0.1), il giunto in un posto solo, il Valore "a passi", le perdite piccole recuperate, chi ha scelto i valori di partenza, la sezione 10 rifatta senza cassetti. Per il motore cambiano quattro tipi: sono elencati in fondo alla sezione 6.*

*Terzo ritocco, segnato **[v2.3]** (16/12, 17:15 UTC). Gio ha detto la regola del nastro (INTENTO #74): le linee si incrociano poco e tengono una distanza tra loro, l'ordine delle pieghe è a caso. Da qui due cose nuove: il passaggio d'oggetto "tiene le distanze" misurato sulle linee, e "arriva a" nella regola. Il nastro e il prato sono rifatti dopo le note del giudice Realismo, il fiore lungo è una linea sola, e ci sono cinque fiori inventati chiesti da Gio (tavole 7b, 9b). Per il motore: capitolo 6, punti 21–23.*

*Quarto ritocco, segnato **[v2.4]** (16/12, 17:25 UTC), dopo i pareri dei giudici Uso e Intento sul capitolo 10.1: il conteggio è di come l'agente ha scritto i disegni, non dell'uso di Gio; nessuna riga sparisce (resta al suo posto, in grigio, col motivo); l'ordine delle righe è fisso; il tremolio resta dov'è; "un giunto liscio non ha angolo" è una scelta di Gio, provata nel prototipo (commit `c00ef45`). Corretti anche i numeri del nastro (29%, non 31%) e dichiarato il limite del prato.*

Gio, 16/12: "vorrei ci fosse una logica ferrea su quali variabili gestire e come e dove". E poi: riprodurre anche gli altri disegni, con parametri scelti con intelligenza, "elegante e non con soluzioni ad hoc ma molto potente".

---

## 0. Tutto in una pagina

**Cinque cose, sempre le stesse.**

| Cosa | Che cos'è | Parole di Gio |
|---|---|---|
| **Linea** | l'unica cosa che lascia inchiostro | "lines and junctions" (#2) |
| **Apertura** | un punto di una linea dove si può attaccare qualcosa; non cambia la forma | "without changing the geometry" (#4), "object A has 5 openings" (#50) |
| **Giunto** | come si attacca: liscio o a spigolo, con o senza stacco di penna | "rules that appear for the line and for the junction" (#2) |
| **Regola** | a quali aperture, cosa attaccare, come | #50, #57 |
| **Oggetto** | un nome dato a linee, altri oggetti e regole; si riusa dentro altri oggetti, 1:1 | "they can be called B" (#50) |

**Un solo modo di scrivere un numero: il Valore.** Ogni numero di ogni cosa (una lunghezza, un angolo, uno spazio vuoto, quante aperture) risponde alla stessa domanda, "come cambia da una copia all'altra?", con le stesse risposte: **fisso**, **a turno**, **per ordine**, **a passi**, e in più **più o meno a caso**. I valori che vivono lungo una linea (lo spessore) hanno in più **lungo la linea**, con il grafico. Non esiste più un elenco a parte chiamato "variazione".

**Un solo modo di collegare.** Un'apertura, un giunto, un oggetto: `apertura → giunto → oggetto`. Chi decide quali aperture e quale oggetto è la regola. Non ci sono altri tipi di collegamento.

**Un solo posto per ogni variabile.** Ogni variabile vive su una cosa sola e si regola nella scheda di quella cosa. Le schede hanno sempre le stesse sezioni nello stesso ordine. Altrove si vede un rimando, mai una copia.

**Una sola precedenza.** Vince il valore più vicino alla copia, e sostituisce (non si somma): penna → oggetto → regola → ritocco di una singola apertura.

**Un solo gesto per le linee. [v2]** Stelo, occhiello, giro, coda, viticcio, ansa e raggio dei disegni di Gio sono la stessa cosa: una linea dritta con tre valori. **Quanto è lunga**, **quanto gira**, **dove gira** stretto o largo (un grafico lungo la linea). È il passaggio Piega con il suo grafico (2.1). Misurato sulle foto: lo stesso gesto fa tre fiori diversi di Gio con uno scarto medio tra 0,8 e 2,3 mm dal suo tratto.

**Un solo indirizzo per ogni variabile. [v2]** Ogni variabile ha un indirizzo stabile, scritto sempre allo stesso modo (3.1). È quello che la pagina mostra accanto al valore, quello che una regola usa per ritoccare, e quello che dice chi ha voluto quel valore.

### 0.1 Una parola, un senso **[v2.1]**

I giudici hanno trovato parole usate in due sensi. Da qui in poi ogni parola ne ha uno solo, in questo documento e nella pagina.

| Parola | Vuol dire solo | L'altro senso ora si chiama |
|---|---|---|
| **Penna** | lo strumento che traccia (una delle penne del Tratto) e la sezione della linea che lo sceglie | "la penna si alza" resta nel parlato; la variabile è **stacco** |
| **Passaggi** | l'elenco ordinato di comportamenti di una cosa (linea, aperture, giunto, oggetto) | i passi di una catena si chiamano **volte** ("alla terza volta") |
| **Piega** | il passaggio con "quanto gira" e "dove gira" | il comportamento del registro `tropism-vector` si chiama **Tira verso un lato** |
| **per ordine** | il modo del Valore che va dalla prima all'ultima copia (prima era "per ordine") | dove sta una cosa sul foglio (x, y, angolo) si chiama **posa** |
| **Tremolio della forma** | il passaggio che sposta i punti della linea | quello della penna (`Stroke.wobble`) si chiama **Tremolio del tratto** e sta nella sezione Penna |
| **Spessore** | il valore lungo la linea, in mm, in un posto solo | quello della penna si vede lì come "ereditato dalla penna" |
| **Punti di forma** | i punti che disegnano una linea | i punti dove si attacca qualcosa si chiamano sempre **aperture** |

**Le parole della continuità, le stesse ovunque.** Una lista sola: **gradino** (il valore salta), **spigolo**, **liscio**, **liscio a pari velocità**, **liscio in curvatura**. Punti di forma: spigolo, liscio, liscio in curvatura. Giunto, forma: spigolo, liscio, liscio a pari velocità, liscio in curvatura. Nodi di un grafico e valori al giunto: gradino, spigolo, liscio, liscio in curvatura; "libero" al giunto vuol dire che i due valori non si guardano. Le sigle (C0, G1, …) stanno solo nel codice e, piccole, accanto alla parola.

```
OGGETTO  (nome · etichette · grandezza · seme)
 ├─ parti: LINEE o altri OGGETTI
 │    LINEA:  Forma → Passaggi → Lungo la linea → Aperture → Penna
 │              └─ GRUPPO DI APERTURE: quante · dove · direzione · giunto di partenza
 └─ REGOLE:  Dove (quali aperture) → Cosa (quale oggetto) → Come (GIUNTO) → Quante volte
```

---

## 1. Il Valore

È il pezzo che rende il resto piccolo. Oggi alla domanda "come cambia questo valore" il motore risponde in quattro modi diversi (`VariationSpec`, `choice`, `parity`, `envelopes`), e solo per sette variabili scelte dall'agente. Qui la risposta è una, e vale per ogni numero.

**Valore di un numero** (lunghezze, angoli, distanze, quantità, parametri di una famiglia di curve o di un passaggio):

| Parte | Scelte | Note |
|---|---|---|
| quanto | **fisso** `v` · **a turno** `[v1, v2, …]` ripetuto · **per ordine**: grafico dalla prima all'ultima copia · **lungo la linea**: grafico sulla lunghezza (solo per i valori che vivono lungo una linea) | i due grafici usano lo stesso editor, con la continuità a ogni nodo e a ogni tratto (regola 3, #30) |
| a passi **[v2.1]** | **a passi**: parte da `v`, ogni copia aggiunge `passo`, con minimo e massimo | c'è oggi (`progression`: base + passo × numero d'ordine, con `min` e `max`). Non è "per ordine": lì il grafico va dalla prima all'ultima qualunque sia il numero delle copie, qui il passo resta uguale se le copie aumentano |
| più o meno a caso | `± r` (0 = niente) e **tendenza** da −1 a +1 (più valori bassi, pari, più valori alti) | la tendenza serve a "più corti che lunghi" della foto 23.14 |
| unità e limiti | li dichiara la variabile: mm, °, ×, numero intero | sempre scritti accanto al numero |

**Valore di una scelta** (quale oggetto attaccare, che tipo di giunto): **fisso** · **a turno** · **per ordine** (a fasce) · **a caso** con i pesi mostrati in percentuale ("83% · 6% · 10%", non "8 / 0,6 / 1"). Sono le quattro modalità che `ConnectionObjectChoice` ha già (`single`, `cycle`, `by-progress`, `weighted-random`, #57): diventano il caso generale.

**Ordine** vuol dire sempre la stessa cosa **[v2, correzione 3 della guida]**: il numero d'ordine della cosa **dentro la ripetizione più vicina che la crea**. Per un'apertura è il suo ordine nel gruppo. Per una copia attaccata da una regola a più aperture è l'ordine tra le sorelle. In una catena ("Quante volte") è il numero del passo. Una regola che attacca una cosa sola non è una ripetizione: l'ordine resta quello del genitore. Per una cosa non attaccata vale 0.

**Ad anello [v2, correzione 4].** Un grafico per ordine ha una casella "ad anello": l'ultima copia non ripete la prima (t = k/N invece di k/(N−1)). Serve alle corone: direzione da 0° a 360° ad anello dà N aperture a giro senza doppione. Così non servono più numeri furbi come "da 8° a 368°".

**Seme.** Un oggetto ha un seme, una parola. Cambiarlo rimescola tutti i "a caso" di quell'oggetto. Ogni variabile pesca da una sua fila di numeri (seme + percorso della copia + nome della variabile): toccare una variabile non rimescola le altre.

Schizzo per il codice (i nomi li sceglie la guida):

```ts
type Valore<T = number> = {
  quanto:
    | { modo: 'fisso'; v: T }
    | { modo: 'a-turno'; lista: T[] }
    | { modo: 'per-ordine'; grafico: ParamEnvelope; anello?: boolean } // t = numero d'ordine 0..1
    | { modo: 'a-passi'; da: T; passo: T; min?: T; max?: T }
    | { modo: 'lungo-la-linea'; grafico: ParamEnvelope }; // s in mm, solo canali della linea
  caso?: { ampiezza: number; tendenza: number };          // per le scelte: { pesi: number[] }
};
```

`ParamEnvelope` di `envelopes.ts` c'è già e porta con sé la continuità per nodo e per tratto: va usato per tutti i grafici. Migrazione senza cambiare le impronte: `fixed` → fisso; `random` → fisso ± r con tendenza 0 e la stessa fila di numeri di oggi; `progression` → a passi **[v2.1: nella prima versione era scritto "per posizione", ed era sbagliato]**.

---

## 2. Le variabili, cosa per cosa

Legenda dell'ultima colonna **[v2.1]**: **#n** = chiesto da Gio in quel messaggio · **foto** = letto dalle sue foto o dalle sue annotazioni, non detto a parole · **c'è** = esiste oggi nel motore; è una proposta dell'agente, come **nuovo** = non c'è ancora, proposta di questo progetto. "C'è" non vuol dire che Gio l'abbia chiesto.

**Chi ha scelto i valori di partenza (#65) [v2.1].** Tutti i valori della colonna Partenza sono scelte dell'agente, con un criterio solo: la partenza è il valore che non fa niente (grandezza 1, distanza 0, angolo 0, nessun passaggio, nessun ritocco). Fanno eccezione, perché vengono da Gio: grandezza 1 senza rimpicciolire (#50, regola 7) e nero su bianco (regola 2). Nella pagina ogni valore dice da dove viene: "partenza (scelta dell'agente: non fa niente)", "da Gio, #n", "dalle foto di Gio", "ritoccato qui". "V" nella colonna Tipo vuol dire che la variabile è un Valore (sezione 1).

### 2.1 Linea

Una linea è già un oggetto: ha nome, etichette, grandezza e seme come ogni oggetto (2.5). In più ha cinque sezioni, sempre in quest'ordine.

| Sezione | Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|---|
| **Forma** | nasce da | a mano (punti) · una famiglia del registro (oggi 8, comprese equazione e curvatura) | a mano | #52 |
| | punti di forma | x, y in mm | — | #4 |
| | continuità a ogni punto di forma | spigolo (C0) · liscio (C1) · liscio in curvatura (C2) | C2 | #4, #30; **nuovo** per i punti a mano |
| | parametri della famiglia | V, unità dello schema | dello schema | #52; **nuovo** che siano Valori |
| | lunghezza | mm; **[v2]** scriverla cambia il passaggio Allunga, come lo spessore in mm cambia il moltiplicatore | misurata | c'è |
| **Passaggi** | elenco ordinato di comportamenti del registro aperto, ognuno acceso o spento | — | vuoto | #52 |
| | parametri di ogni passaggio | V | dello schema | **nuovo** che siano Valori |
| **Lungo la linea** | spessore | V con grafico. **[v2, correzione 1]** Il modello tiene il moltiplicatore che ha oggi (`envelopes.width`); la pagina mostra e scrive millimetri, con i numeri sull'asse | quello della penna | #26 |
| | pressione, inclinazione, direzione della penna, velocità, bagnato | V con grafico | quelli della penna | #26 |
| **Aperture** | gruppi di aperture (2.2). "inizio" e "fine" ci sono sempre e si possono spegnere | — | inizio e fine accesi | #4, #50 |
| **Penna** | penna | una delle penne del Tratto, oppure **nessuna** (linea di costruzione, non lascia inchiostro) | quella del foglio | "nessuna" è **nuovo** |
| | colore, verso del tracciato | colore, avanti o indietro | nero, avanti | c'è |
| | ritocchi ai parametri della penna | quelli del Tratto | nessuno | #43 |
| | tremolio del tratto | mm. **[v2, correzione 2]** Non è un passaggio: scrive `Stroke.wobble`, che è del tratto, quindi sta qui | 0 | c'è (`wobbleNormalMm`) |

La vecchia "variazione" sta nei Passaggi. Allungare, piegare, allargare di lato, far tremare i punti sono quattro passaggi come gli altri, con un Valore ciascuno:

| Passaggio | Valore | Partenza | Oggi si chiama |
|---|---|---|---|
| Allunga | × | fisso 1 | `lengthScale` |
| Piega | °, più il grafico "dove gira" lungo la linea **[v2]** | fisso 0, grafico piatto | `bendDeg` |
| Di lato | × (negativo = specchiato) | fisso 1 | `sideScale` |
| Tremolio della forma | mm | fisso 0 | `controlPointWobbleMm` |
| Tira verso un lato, Segue un campo, Trasforma la linea | i loro | i loro | `tropism-vector`, `vector-field-warp`, `curve-transform` |

Così far cambiare ogni copia (#50) e aggiungere comportamenti (#52) sono la stessa lista, e l'ordine si vede. Tutti i passaggi lavorano sulla linea già posata e misurano rispetto alla sua partenza: l'ordine è libero e il capo attaccato non si muove mai.

**Piega, con il grafico. [v2]** È il passaggio che la ricostruzione ha usato di più.

| Valore | Cosa dice | Note |
|---|---|---|
| quanto gira | gradi, somma di tutto quello che la linea gira dalla partenza alla fine; V | 360° = un giro. Un occhiello di Gio gira tra 445° e 489° |
| dove gira | grafico lungo la linea, **in percentuale della lunghezza** | alto = stretto, basso = largo, sotto lo zero = gira dall'altra parte (un'onda, una S). Piatto = arco uguale dappertutto, com'è oggi `bendDeg` |

**Spigoli lungo la linea [v2.1, dal giudice Realismo].** A un nodo del grafico si può dire "qui gira di colpo di tanti gradi": è lo spigolo, la stessa parola dei punti di forma. Serve alle punte a cuore e ai gomiti del nastro senza spezzare la linea in due pezzi. Il **ritorno su un punto preciso** (una linea che si chiude dove vuole chi disegna) questa linea non lo sa fare: resta la proposta della linea attaccata dai due capi (sezione 8), da decidere quando si rifà il prato intero.

Il grafico è in percentuale e non in mm (proposta della guida, accettata): se Allunga cambia a caso, l'occhiello cresce insieme alla linea e resta lo stesso gesto. Calcolo, come "piega verso un lato" di oggi: ogni pezzetto ruota di quanto si è girato fin lì, la lunghezza non cambia, il capo attaccato resta fermo. Il grafico usa lo stesso editor dello spessore, con la continuità a ogni nodo (regola 3).

Con una linea dritta (due punti) e questo passaggio si fanno, con valori diversi: stelo (30 mm, gira 30°), occhiello (64 mm, 467°, stretto poi largo), giro (74 mm, 352°, stretto in punta), coda, viticcio (un'onda: sopra e sotto lo zero), ansa (gira tutta in punta), raggio (0°). Una linea disegnata a mano, punto per punto, resta possibile: lo stelo a S del fiore lungo è fatto così.

**Dalla foto al gesto. [v2]** Si ricalca un tratto sulla foto con pochi punti; lo strumento misura lunghezza, quanto gira e il grafico (`/mnt/project-files/architettura/strumenti/misura.ts`). È così che i due fiori della cascata sono risultati lo stesso gesto. È uno strumento da portare nella pagina: "ricalca e misura".

### 2.2 Gruppo di aperture

Un'apertura sta sempre su una linea. Le aperture nascono a gruppi; un gruppo è sempre descritto dalle stesse variabili, su qualunque linea. La "corona" del puntino e i "punti lungo la linea" del viticcio sono lo stesso gruppo con numeri diversi.

| Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|
| etichetta | testo | "inizio", "fine", "lungo" | #50 |
| quante | V intero | 0 (1 per inizio e fine) | #4, #50; **nuovo** che sia un Valore |
| da … a | % della lunghezza della linea | 0 … 100 | #4 |
| irregolarità | ± % del passo tra due aperture | 0 | **nuovo** (nota dei giudici su S1) |
| direzione | V in °, rispetto alla direzione della linea in quel punto | fisso 0 | #2; oggi `stationAngleOffsetDeg`, `stationSidePattern` e il ventaglio di `ringOpenings` |
| quanti attacchi regge | intero | 1 | c'è |
| visibile da fuori | sì · no | sì | c'è (`exposed`) |
| giunto di partenza | **[v2.1]** non si regola qui: è un rimando alla scheda del Giunto (2.3), al gradino "vale per tutte le aperture di questo gruppo" | 2.3 | #50 |
| continuità permesse | elenco | tutte | #50 |
| passaggi | comportamenti del registro che agiscono sulle aperture | vuoto | #52; **nuovo** |
| ritocco di una sola apertura | qualsiasi variabile qui sopra, per la numero k | nessuno | c'è (`openingOverrides`) |

Esempi con le stesse variabili: corona dell'anemone = 25 aperture, da 50 a 50, direzione per ordine da 0° a 360° ad anello **[v2]**. Rami alterni su uno stelo = 6 aperture, da 10 a 90, direzione a turno [+50°, −50°]. Tre baffi = 3 aperture alla fine, direzione per ordine da −35° a +35°.

**Numeri. [v2]** Il numero di un'apertura si conta tra quelle con la stessa etichetta, libere o occupate: non cambia quando un'altra regola ne occupa una (nel soffione lo stelo prende la numero 28 e i raggi le altre, senza rinumerare). Ogni apertura ha un numero che si vede sempre sul disegno. Proposta: contarle nell'ordine in cui la penna le incontra, dall'inizio alla fine della linea. "Pari" e "dispari" contano tra le aperture che la regola ha scelto per etichetta: "corona, pari" è la seconda, la quarta, la sesta della corona, e la fine della linea non c'entra. È una scelta di Gio (sezione 8).

### 2.3 Giunto

Un giunto è l'incontro tra un'apertura e un capo (inizio o fine) dell'oggetto attaccato. Ha sempre le stesse variabili. Vive in un posto solo: **il collegamento**. Nei nodi è il filo, sul disegno è il punto di attacco.

**Una scheda sola, tre gradini [v2.1, dal giudice Uso].** Il giunto si regola solo nella sua scheda, che si apre dal collegamento. La scheda dice a quale gradino si sta scrivendo: "tutte le aperture di questo gruppo" (la partenza), "questa regola", "solo questa copia". È la precedenza della sezione 3, mostrata come sempre con "ereditato da…" e il tasto per tornare indietro. Il gruppo di aperture e la parte "Come" della regola non hanno copie di queste variabili: hanno un rimando che apre la stessa scheda al gradino giusto.

| Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|
| continuità della forma | spigolo (G0) · liscio (G1) · liscio con la stessa velocità (C1) · liscio in curvatura (G2); V di scelta | G1 | #4, #50 |
| stacco di penna | no · sì; V di scelta | no | c'è; serve alla foto 23.14 |
| distanza | V in mm | fisso 0 | c'è (`gapMm`); **nuovo** che sia un Valore |
| angolo | V in ° | fisso 0 | c'è |
| angolo rispetto a | l'apertura · il foglio (90° = verso l'alto) | l'apertura | **nuovo** |
| capo dell'oggetto attaccato | inizio · fine | inizio | c'è |
| morbidezza del raccordo **[v2.1]** | quanto è tesa o morbida la curva che unisce, quando il giunto è liscio | quella di oggi | c'è (`handleRatio`); la prima versione la perdeva |
| valori al giunto, per ogni canale lungo la linea | libero · C0 · C1 · C2 | libero | #26 |
| passaggi | comportamenti del registro che agiscono sul giunto | vuoto | #52; **nuovo** |

Con la penna giù e una distanza maggiore di zero il motore disegna il raccordo: `useFairBridge` smette di essere una variabile.

Lo spazio vuoto attorno al puntino si dice in un solo modo, con la distanza del giunto. La "distanza dal centro" della corona (`radiusMm`) si toglie.

### 2.4 Regola

Sta dentro un oggetto. Quattro parti, sempre in quest'ordine.

| Parte | Variabile | Tipo | Partenza | Origine |
|---|---|---|---|---|
| **Dove** | su quale parte | una parte · tutte | la prima | c'è |
| | etichetta | testo · qualsiasi | qualsiasi | #50 |
| | quali | tutte · una ogni N a partire da k · elenco di numeri · prima · ultima · interne; in più **tutte tranne** queste **[v2.1]** (oggi `invert`) e **da che lato** della linea, sinistra o destra, letto dalla direzione regolare del gruppo prima dell'irregolarità **[v2.1]**. "Pari" e "dispari" sono due scorciatoie di "una ogni 2" | tutte | #50; "una ogni N" è **nuovo** nella regola |
| | solo le libere | sì · no | sì | c'è |
| **Cosa** | oggetto da attaccare, anche "niente" | V di scelta | fisso | #57 |
| **Come** | giunto | **[v2.1]** rimando alla scheda del Giunto (2.3), al gradino "questa regola" | nessun ritocco | #2, #50 |
| | ritocchi | qualsiasi variabile dell'oggetto attaccato, per indirizzo (3.1), solo per questo uso | nessuno | #50 |
| | ritocchi di una singola apertura **[v2]** | gli stessi, ma solo per la copia attaccata all'apertura numero k | nessuno | c'è per le aperture (`openingOverrides`); **nuovo** che arrivi a ogni indirizzo |
| | arriva a **[v2.3]** | niente · un'apertura (su quale parte, con quale etichetta). Ogni copia va alla prima apertura con quell'etichetta che la regola non ha ancora raggiunto. Due modi: **esatto** (si ritoccano due numeri soli: con il giunto liscio lunghezza e gradi, con il giunto a spigolo angolo del giunto e lunghezza) oppure **entro N mm** (non si ritocca niente: tra i tentativi resta quello che finisce più vicino) | niente | **nuovo**; nel motore c'è già `connectSocketsFair` |
| **Quante volte** | ripeti la regola su ciò che ha appena attaccato | V intero | 1 | #4 (attaccare lo stesso stelo dopo lo stelo), #50; **nuovo** come numero |

**Regola o ricalco: la stessa grammatica, due usi. [v2]** Con i valori "più o meno a caso" una regola fa un disegno della stessa famiglia (gli anemoni, il soffione: nessuna linea è messa a mano). Con i ritocchi della singola apertura la stessa regola rifà un disegno preciso (i due fiori della cascata hanno ognuno i suoi numeri). Non serve un Valore "a due dimensioni": basta la precedenza.

**Con Cosa a scelta, i ritocchi sono per oggetto. [v2]** Se la regola sceglie tra più oggetti (ansa o viticcio), un ritocco scritto per uno non deve arrivare all'altro. Due modi, tutti e due provati: scrivere i ritocchi oggetto per oggetto nella scelta, oppure dare un nome all'uso ("Viticcio lungo" = un oggetto con una parte sola, Viticcio, e i suoi ritocchi) e scegliere quello. Il secondo non chiede niente di nuovo ed è quello raccomandato. Nel prototipo il primo non c'è ancora, e un ritocco a un passaggio che la linea non ha lo aggiunge: limite segnato.

"Quante volte" è la catena: "alla fine attacca il prossimo, sette volte". Con Cosa a turno e continuità del giunto a turno, la catena alterna oggetti e giunti. Sostituisce `composeModuleChain` di `graph.ts`.

### 2.5 Oggetto

| Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|
| nome | testo | scelto da Gio | #4, #50 |
| etichette | testo (per esempio "testa") | nessuna | #1, #50 |
| parti | linee o altri oggetti; una parte non attaccata ha la sua posa (x mm, y mm, angolo °) | — | #50 |
| regole | elenco ordinato (2.4) | vuoto | #50 |
| grandezza | V in × | fisso 1 | #50 (niente rimpicciolimento), regola 7 |
| specchiato | no · sì; V di scelta. **[v2]** Vale per ogni oggetto, non solo per le linee. Si specchia rispetto alla direzione dell'apertura a cui l'oggetto è attaccato (se non è attaccato, rispetto alla sua direzione di partenza). Scambia sinistra e destra delle aperture e il segno di angoli e pieghe dentro l'oggetto, a tutti i livelli | no | **nuovo** come variabile a sé |
| seme | una parola | "a" | c'è |
| aperture verso fuori | le libere, in automatico · scelte a mano | automatico | c'è |
| ingombro | automatico · mm | automatico | c'è (`headBoundRadiusMm`) |
| passaggi | comportamenti del registro che agiscono sulle parti tra loro; il primo è **tiene le distanze** **[v2.3]**: che cosa si misura (le parti con un'etichetta · le linee), distanza in mm, quanti tentativi. Ogni copia nuova prova più volte e resta quella che disturba meno | vuoto | #1, #74; **nuovo** come posto |

Il **foglio** è l'oggetto in cima: in più ha formato in mm e penna di partenza. Il punto da cui cresce un segno (#1) è un'apertura su una linea di costruzione del foglio: non serve un tipo nuovo per il compositore di scene.

### 2.6 I comportamenti hanno quattro posti, non uno

Questo risponde a S2b. Il registro aperto (#52) resta uno. Ogni comportamento dichiara dove agisce, anche in più di un posto **[v2.1]**, e ognuna delle quattro cose che hanno una geometria ha la stessa sezione "Passaggi": **linea** (cambia la forma, c'è già), **aperture** (sposta, filtra o orienta le aperture di un gruppo), **giunto** (cambia la posa di chi si attacca), **oggetto** (guarda le parti tra loro: non toccarsi). La Regola non ha passaggi: sceglie soltanto.

---

## 3. Precedenza e ordine di calcolo

**Precedenza.** Una riga sola, scritta nella pagina e visibile accanto a ogni valore ("ereditato da…", "ritoccato qui", con il tasto per tornare al valore ereditato):

`penna del foglio → oggetto (come è definito) → apertura del genitore (giunto di partenza) → regola (questo uso) → ritocco di una singola apertura`

Vince il più a destra e **sostituisce**. Una combinazione non permessa (per esempio un giunto che l'apertura non ammette) resta in rosso col suo motivo e non si corregge da sola (regola dei Tralicci).

La grandezza non è un'eccezione alla precedenza: una copia a 0,5 dentro una copia a 0,5 misura 0,25 sul foglio perché è dentro l'altra. È geometria, e va scritta così.

### 3.1 Gli indirizzi **[v2, correzione 5 della guida]**

Ogni variabile ha un indirizzo, sempre `sezione/variabile`. Gli indirizzi si mettono in fila per entrare nelle cose attaccate. Sono quelli usati dal prototipo.

| Indirizzo | Cosa tocca |
|---|---|
| `passaggi/<passaggio>/<valore>` | un valore di un passaggio della linea: `passaggi/piega/gradi`, `passaggi/allunga/di` |
| `aperture/<etichetta>/<variabile>` | un gruppo di aperture: `aperture/corona/quante`, `aperture/corona/direzione` |
| `oggetto/grandezza`, `oggetto/specchiato` | le variabili di ogni oggetto |
| `parte/<nome>/…` | entra in una parte: `parte/stelo/passaggi/piega/gradi` |
| `regole/<nome>/volte` | Quante volte |
| `regole/<nome>/scelta` | Cosa (quale oggetto) |
| `regole/<nome>/come/<variabile>` | il giunto: `regole/testa/come/angolo` |
| `regole/<nome>/cosa/…` | entra in ciò che la regola attacca: `regole/testa/cosa/passaggi/piega/gradi` |

Primo taglio per il motore, come chiede la guida: ritocchi solo sulle variabili proprie dell'oggetto attaccato (le prime tre righe). Le altre righe servono per i disegni a più livelli (l'anemone rado ritocca l'anemone; la cascata dà i numeri a ogni fiore) e possono arrivare dopo, senza cambiare le prime.

Accanto a ogni valore la pagina mostra l'indirizzo, da dove viene il valore ("ereditato da…", "ritoccato qui") e chi l'ha voluto: Gio, col numero del messaggio, o l'agente, col motivo (#65).

**Ordine di calcolo di una linea**, fisso e mostrato: Forma → posa sul giunto → Passaggi in ordine → blocco del capo attaccato → Lungo la linea → Aperture → Regole.

---

## 4. Dove si regola ogni cosa

Una scheda per ogni cosa, con le sezioni delle tabelle sopra, nello stesso ordine in ogni interfaccia.

| | Nodi (interfaccia principale) | Clic sul disegno |
|---|---|---|
| Oggetto, Linea | una scatola, con le sezioni dentro | clic sulla linea |
| Gruppo di aperture | una porta sul bordo della scatola, col nome e quante sono | clic su un pallino numerato |
| Regola | un filo dalla porta alla scatola dell'oggetto attaccato; se la scelta è tra più oggetti il filo si apre a ventaglio con le percentuali | clic sul punto di attacco |
| Giunto | sul filo | sul punto di attacco |
| Valore | lo stesso piccolo controllo ovunque: numero, unità, modo (fisso, a turno, per ordine, ± a caso), da dove viene | uguale |

Clic su una copia: la scheda dice "copia di Viticcio, attaccata dalla regola Viticci attorno al centro" e offre due strade, l'oggetto o la regola. Non mescola le due cose. Un ritocco alla regola avvisa "cambia tutte le N copie".

**Sempre in pagina [v2.1, dal giudice Uso]:** la legenda delle cinque cose con i loro colori; i numeri delle aperture sul disegno; "ereditato da…" con il tasto per tornare al valore ereditato; i pesi delle scelte in percentuale; l'unità accanto a ogni numero; l'avviso "cambia tutte le N copie" quando si tocca una regola.

Lo spessore si scrive in un posto (Linea, Lungo la linea), in millimetri, con i numeri sull'asse. La penna dà il valore di partenza. Nell'anteprima la penna resta un contorno vettoriale semplice: il tratto vero lo fa il Tratto.

---

## 5. Prova sui disegni **[v2: non più sulla carta]**

La prima versione provava la grammatica sulla carta. Ora c'è un prototipo che gira e ridisegna (`src/prove/grammatica/`): i disegni sono scritti come dati con le cinque cose, e il risultato si confronta con la foto. Le tavole sono in `/mnt/project-files/architettura/bozza/` (5 e 6) e sono state mandate a Gio.

**Come Gio legge i suoi fiori** (annotazioni a mano sulle tavole 3 e 4, INTENTO #69–#73). Sul fiore centrale della cascata ha numerato 1 lo stelo, 2 l'occhiello, 3 il giro grande, con un nodo tra un pezzo e l'altro. Il fiore di sinistra "segue le stesse regole". Il fiore lungo "usa delle regole separate". Nel prato "si vede ancora piu evidente". Quindi gli occhielli sono pezzi attaccati ai nodi, non parte della linea dello stelo: la prima versione su questo sbagliava.

| Disegno | Stato | Come è scritto | Risultato |
|---|---|---|---|
| **Cascata, regola A** (23.15_#2): due fiori a occhielli | ridisegnato | Fiore a occhielli = Stelo, poi una regola in catena (Quante volte: 2) che attacca a turno Occhiello e Giro; giunto a turno liscio e a spigolo, al secondo nodo la linea torna indietro (angolo circa −170°). Il fiore di sinistra è lo stesso oggetto specchiato. I numeri di ogni fiore sono ritocchi della singola apertura | Occhiello: 68 mm e 489° al centro, 60 mm e 445° a sinistra. Giro: 76 mm e 345°, 73 mm e 341°. Con lo stesso gesto per tutti e due, scarto medio dal tratto ricalcato 1,3 e 0,8 mm |
| **Prato, fiore alto** (23.15) | ridisegnato | lo stesso Fiore a occhielli, con i suoi numeri | Occhiello 58 mm e 445°; giro più piccolo (37 mm). Scarto medio 2,3 mm: lo stelo di Gio fa una S, il mio è un arco semplice |
| **Cascata, regola B**: fiore lungo **[v2.3]** | ridisegnato | una linea sola, "Linea lunga", come la legge Gio: 188 mm, 711°, grafico a 36 fasce misurato sulla foto; poi stacco, Puntino con corona di 3 aperture strette a ventaglio, tre Baffi | scarto medio dal tratto ricalcato 0,4 mm, massimo 0,8; i baffi sono ancora punti messi a mano |
| **Altri fiori dalla regola A** | generati | Fiore a occhielli con i suoi valori "più o meno a caso", nessun numero a mano | provato su sei semi: restano fiori della stessa famiglia |
| **Anemone fitto** (23.14) | ridisegnato, non ricalcato | Anemone = Puntino con corona di 25 aperture ad anello; regola: a caso tra Viticcio, Viticcio con ricciolo, niente; giunto con stacco a 3,6 mm ± 0,7; lunghezza 33 mm ± 15; gira 100° ± 45; specchiato una volta su cinque | stessa famiglia del disegno, non uguale linea per linea |
| **Anemone rado** (23.14) | ridisegnato, non ricalcato | lo stesso oggetto Anemone con tre ritocchi: 12 aperture, scelta tra Ansa e Viticcio lungo, stacco 2,6 mm | come sopra |
| **Soffione** (23.14_#2) | ridisegnato, non ricalcato | lo stesso Puntino con 36 aperture; una regola dà lo stelo all'apertura che guarda in giù, un'altra i Raggi alle altre; distanza a turno [4, 4,5, 11] mm fa le due file | come sopra |
| **Nastro corsivo** (23.14_#2) **[v2.2]** | ridisegnato, tavola 7 | una linea sola: Ingresso, poi una regola in catena (Quante volte: 10) che attacca a turno dieci pezzi, ognuno con lunghezza, gradi e grafico misurati sulla foto; giunti lisci, uno spigolo di 143° alla punta del triangolo. I nodi li ho messi io nei tratti più dritti tra un giro e l'altro: Gio non li ha ancora confermati | scarto medio dal tratto ricalcato 0,6 mm, massimo 2,5 (nel gomito con gli angoli più secchi) |
| **Altri nastri dalla regola** **[v2.3, rifatti con la regola detta da Gio]** | generati, tavola 7b | Cosa = a caso tra le nove pieghe misurate sul suo nastro; specchiato a caso; grandezza 1 ± 0,15. L'oggetto tiene le distanze sulle linee (4 mm, 12 tentativi **[v2.4]**: con 30 la ricerca provava quasi tutte le combinazioni e semi diversi davano nastri quasi uguali). Ogni tanto, una volta su nove, il giunto è a spigolo e fa una punta **[v2.4]**. Una Strada senza inchiostro con nove tappe, e la regola arriva alla tappa dopo entro 10 mm: è quello che lo fa avanzare da sinistra a destra | stessa famiglia della foto su dodici semi. Il nastro di Gio, con la coda, si incrocia 13 volte e ha il 29% della linea a meno di 4 mm da un'altra (prima avevo scritto 31%: era senza la coda). **[v2.4]** Quelli dalla regola, su sedici semi: da 2 a 18 incroci (mediana 10) e dall'11 al 39% (mediana 29). La punta ora c'è, ma capita a caso e non dove la mette Gio |
| **Prato intero** (23.15) **[v2.2]** | ridisegnato, non ricalcato, tavola 8 | Festone = catena di Archi doppi (l'arco e, sotto, la stessa linea più fonda con "di lato"); alla fine di ogni arco la Cuspide, un'apertura che regge due attacchi; Prato = a ogni cuspide un Fiore di prato oppure niente, giunto con stacco di 1,5 mm e direzione verso l'alto (86° ± 5 sul foglio **[v2.3]**: steli quasi paralleli); Fiore di prato = stelo a S (grafico che cambia segno), Occhiello, poi una catena di Giri da uno a tre con il nodo a spigolo; specchiato a caso; le teste cercano di non toccarsi | stessa famiglia della foto su sei semi. **[v2.4] Limite:** a sinistra, dove le cuspidi sono fitte, le teste non trovano sempre posto: su 48 semi circa un prato su quattro tiene una testa che ne tocca un'altra per 2–6 mm, e l'avviso lo dice. Più tentativi aiutano poco (da 120 a 400: da 14 a 7 su 48), perché ogni copia cerca posto con le altre già ferme; mancano la foglia chiusa a destra e le due righe d'ingresso a sinistra |
| **Cinque fiori inventati** **[v2.3]** (chiesti da Gio, non da una foto) | generati, tavola 9b | Nodo (stelo, poi le pieghe del nastro in catena, piccole, che tengono le distanze), Saetta (catena di tratti dritti con giunti a spigolo rispetto al foglio, poi stacco, puntino, tre raggi), Scoppio (puntino con viticci; in fondo ai viticci un altro puntino con viticci: un oggetto dentro l'altro), Morse (catena con lo stacco: file di trattini), Due ricci (un nodo con due attacchi, due spirali) | nessun tipo nuovo oltre a "tiene le distanze". Il primo giro (chiocciola, margherita, mughetto, ombrella, rosa) a Gio non è piaciuto: li ha chiesti più astratti |

Tre cose da notare. Il **Puntino con la sua corona** è lo stesso pezzo in quattro disegni (anemone fitto, anemone rado, soffione, fiore lungo della cascata): cambiano solo quante aperture e quanto è largo il ventaglio. La **linea con tre valori** fa quasi tutte le linee di tutti i disegni provati. La **catena** fa la testa dei fiori e tutto il nastro. Nessun disegno ha chiesto un pezzo che serva solo a lui.

**Cosa dice il giudice Realismo, e ha ragione [v2.1].** Lo scheletro regge, ma i ridisegni sono troppo regolari e girano quasi tutti dallo stesso verso; gli steli sono archi e quelli di Gio fanno una S; le teste hanno un lobo solo, mentre nella 23.15 ne hanno tre o quattro e ce n'è una a otto. Si corregge con quello che c'è già: lo stelo con un grafico che cambia segno, la testa come catena di tre o quattro volte, più caso sui versi. Va fatto rifacendo il prato intero, non a parole.

**Cosa ha insegnato il nastro [v2.2].** Non è servita nessuna cosa nuova e nessun tipo nuovo. Quattro punti per il motore e per la pagina:
- **Il verso del giro è Specchiato.** Un pezzo gira sempre dalla stessa parte; per farlo girare dall'altra lo si specchia. Così "quanto gira" resta un numero senza segno e il verso è una scelta con il suo Valore (fisso, a turno, per ordine, a caso).
- **Una catena a caso perde la strada.** Con i gradi "più o meno a caso" la direzione va a zonzo e il nastro si aggomitola. Nella v2.2 scrivevo che Gio alterna un giro scarso e uno abbondante: era una mia ipotesi, e Gio l'ha smentita (#74: l'ordine delle pieghe è a caso). **[v2.3]** Vedi sotto.
- **Quello che fa avanzare il nastro è il tratto dritto** all'inizio e alla fine di ogni giro (il grafico vicino a zero ai capi). Se manca, i giri si chiudono su sé stessi.
- **I gomiti chiedono gli spigoli nel grafico** (punto 18 del capitolo 6). Con 24 fasce un angolo secco viene arrotondato: è lì lo scarto più grande.

Nel prototipo, da questo giro, una linea allungata resta fitta (prima i pezzi lunghi avevano un punto ogni 2–4 mm, e la direzione ai capi era approssimata). I numeri dei fiori sono stati cercati di nuovo: stessi scarti di prima.

**La regola del nastro, detta da Gio [v2.3].** Parole sue (#74): "La regola del nastro è che non si intersecano le linee molto. C'è una spazialità, una sorta di offset tra le linee ben ragionato. Meno l'ordine specifico delle piegature, che in realtà è randomico." Tre conseguenze:
- **Le pieghe sono un insieme, non una sequenza.** La regola sceglie a caso tra le nove pieghe misurate sul suo nastro, e a caso il verso. Niente "a turno", niente "per ordine".
- **La distanza tra le linee è un passaggio d'oggetto.** È lo stesso "non si toccano" del prato, misurato sulle linee invece che sull'ingombro: si contano i millimetri di linea nuova che passano a meno di N mm da quelle già fatte. Un incrocio netto costa poco, due linee appiccicate o un incrocio di striscio costano molto. Così "si incrociano poco" e "tengono la distanza" sono una misura sola, con un numero solo (la distanza) più i tentativi.
- **Serve ancora un verso.** Con pieghe a caso e la sola distanza il nastro va dove trova posto, anche in giù. Una linea di costruzione (Strada, senza inchiostro) con le tappe, e "arriva a" entro 10 mm, lo fa andare da sinistra a destra. La strada può essere una linea qualsiasi: un nastro lungo un arco costa zero.

Due cose imparate per strada. **Arrivare esatti con un giro intero è mal posto**: un giro si sposta poco rispetto a quanto è lungo, e per portarlo su un punto il conto lo gonfia o lo schiaccia. Per questo "arriva a" ha due modi. E **un tentativo deve ritirare tutti i dadi della copia** (che cosa, giunto, numeri), non solo i numeri: altrimenti con una Cosa a scelta la ricerca ha poco da provare.

**Cosa ha insegnato il prato [v2.2].** Risponde alle note del giudice Realismo con quello che c'era: steli a S, teste da due a quattro lobi, tutti e due i versi. Ha anche trovato due buchi veri, che propongo alla guida (capitolo 6, punti 19 e 20):
- **Un valore che due parti leggono insieme.** L'arco di sopra e quello di sotto devono essere larghi uguale, altrimenti non si incontrano alla cuspide. Oggi ogni parte tira il suo "più o meno a caso" per conto suo, quindi nel prototipo la larghezza degli archi va solo "per ordine", senza caso: è un limite segnato, non aggirato. Serve che l'oggetto possa avere **valori suoi con un nome** ("larghezza"), ognuno collegato a uno o più indirizzi delle sue parti e calcolato una volta sola per copia. È anche la cosa che serve alla fase 2: sono le poche manopole che l'oggetto mette davanti.
- **"Rispetto a" ha bisogno di una terza voce: l'oggetto.** Gli archi ripartono in piano e gli steli vanno in su. Oggi lo dico con "rispetto al foglio", ma se il prato viene attaccato storto a qualcos'altro archi e steli restano dritti sul foglio. La voce giusta è "rispetto all'oggetto che ha la regola".
- **"Non si toccano" sceglie anche il verso.** Metà dei fiori nasce specchiata; dopo la ricerca restano più spesso quelli che pendono a destra, dove gli archi sono larghi. È un effetto giusto (nella foto pendono quasi tutti a destra), ma la pagina deve dirlo, altrimenti "a caso, metà e metà" sembra rotto.
- **Chiudere una forma su un punto che c'è già** (la foglia a destra del festone) resta aperto, insieme al "ritorno su un punto" del capitolo 2.1. Un arco tra due punti dati non si può ancora dire: la catena lo evita perché ogni arco decide dove cade la cuspide dopo.

**Limiti, detti chiari.** Le scale delle foto sono stimate (5 px per mm nella 23.15_#2, 3,6 nella 23.15, 3,9 nella 23.14, 4,5 nella 23.14_#2): i millimetri sono indicativi, i rapporti no. Gli steli dei fiori a occhielli sono archi semplici. Il secondo nodo del fiore di sinistra l'ho messo sulla punta a cuore: Gio non ha ancora detto se è lì. **[v2.3]** "Tiene le distanze" è provato sul prato (teste) e sul nastro (linee). **[v2.4]** Nel nastro dalla regola la punta a spigolo ora c'è: il prototipo prova "l'angolo vale solo quando il giunto è a spigolo o ha lo stacco" (capitolo 10.1, scelta di Gio). Nel prato circa una volta su quattro una testa ne tocca ancora un'altra: per toglierlo servirebbe che l'oggetto potesse rifare tutte le copie insieme, o lasciare vuota la cuspide quando non c'è posto; non l'ho aggiunto. Il festone non usa ancora "arriva a": la foglia chiusa a destra resta da fare.

---

## 6. Cosa va aggiunto al motore, in ordine

Ogni voce è un campo facoltativo: se manca, il disegno resta identico e le impronte non cambiano. Il tipo `Stroke` non si tocca.

1. **Valore** al posto di `VariationSpec`, delle modalità di `choice` e di `parity`. Serve a tutti i disegni.
2. **Giunto** come tipo unico, usato dall'apertura (partenza) e dalla regola (ritocco), con distanza e angolo come Valori e "angolo rispetto al foglio".
3. **Gruppo di aperture** unico, con direzione come Valore. `ringOpenings`, le stazioni e le aperture libere diventano tre modi di riempire lo stesso gruppo.
4. **Regola**: "una ogni N" e "Quante volte".
5. **Variazione come passaggi**; parametri delle famiglie e dei passaggi come Valori. Risolve anche il tremolio seghettato delle linee nate da equazione: si fa variare l'ampiezza dell'onda, non i punti.
6. **Continuità per punto di forma** nei punti messi a mano.
7. **Penna: nessuna** (linea di costruzione).
8. **Quattro posti per i comportamenti** (S2b) e "non si toccano" come passaggio d'oggetto (S5).

Per la pagina di prova conviene partire da 1, 2 e 3: bastano a rifare la mappa con una logica sola. Valore, Giunto e Gruppo entrano nel motore con un convertitore dai campi di oggi (scelta della guida: niente strato sottile in `pieces.ts`).

**Aggiunte della seconda versione**, tutte già accettate dalla guida come fattibili nel motore:

9. **Piega con il grafico "dove gira"**, in percentuale della lunghezza (2.1).
10. **Ritocco della singola apertura** che arriva a ogni indirizzo dell'oggetto attaccato (2.4).
11. **Indirizzi** stabili, compresi quelli che entrano nelle regole (3.1).
12. **Specchiato** su ogni oggetto, rispetto alla direzione di attacco (2.5).
13. **"Quali" contato per etichetta**, tra libere e occupate (2.2).
14. **Ordine**: una regola che attacca una cosa sola non è una ripetizione (1).

**Cambi di tipo della v2.1, per la guida** (rispetto al prototipo `0b23802`):

15. **Valore "a passi"**: `{ da, passo, min?, max? }`.
16. **Quali**: "tutte tranne" e "da che lato".
17. **Giunto**: morbidezza del raccordo (`handleRatio`).
18. **Piega**: spigoli ai nodi del grafico (un angolo secco in un punto della linea).
19. **[v2.2, proposta dal prato] Valori dell'oggetto con un nome**: `valori: { larghezza: { valore: Valore, a: [indirizzi delle parti] } }`. Si calcolano una volta per copia e arrivano a tutti gli indirizzi collegati. Indirizzo da fuori: `valori/<nome>`.
20. **[v2.2, proposta dal prato] Giunto, "rispetto a"**: terza voce `oggetto` (la direzione dell'oggetto che ha la regola), accanto ad apertura e foglio.
21. **[v2.3, dalla regola del nastro] Tiene le distanze sulle linee**: `nonSiToccano: { etichetta?, linee?: boolean, margineMm, tentativi? }`. Con `linee` il costo di un tentativo è: millimetri di linea nuova più vicini di `margineMm` alle linee già tracciate dell'oggetto; non si contano i primi 2 × margine di una linea legata, che lì tocca per forza quella da cui parte.
22. **[v2.3] Un tentativo ritira tutti i dadi della copia**: Cosa, giunto e numeri. Il "niente" lo decide solo il primo tiro, altrimenti la ricerca farebbe sparire le copie che danno fastidio.
23. **[v2.3] Regola, "arriva a"**: `arrivaA: { parte?, etichetta, entroMm? }`. Senza `entroMm` esatto (due numeri ritoccati, provato sugli archi con giunto liscio e a spigolo); con `entroMm` il costo dei tentativi aggiunge due volte i millimetri oltre la tolleranza. Aperto: una regola in catena continua solo su aperture con la stessa etichetta di partenza, quindi "da ogni tappa un arco fino alla tappa dopo" si scrive senza catena.

Note di costo e di lavoro della guida, da tenere: i parametri delle famiglie come Valori chiedono di rigenerare la curva a ogni copia (costo da misurare); i tagli al selettore toccano 19 test, da riscrivere sulle etichette; `widthProfile` si può togliere dall'oggetto ma non da `Stroke`.

---

## 7. Cosa si toglie

Regola del piano: si taglia solo ciò che Gio non ha mai chiesto, e ogni taglio dice cosa prende il suo posto. Nessuna di queste voci toglie una cosa che Gio sa fare oggi nella pagina.

| Si toglie | Perché si può | Cosa prende il suo posto |
|---|---|---|
| `widthProfile` | doppione di `envelopes.width`; mai chiesto | Spessore lungo la linea (#26) |
| `variation.widthScale` | terzo posto dello spessore | Spessore con ± a caso |
| elenco chiuso `InstanceVariationParams` | l'elenco di sette voci è una scelta dell'agente; Gio chiede "other general parameters that can change" (#50) | Valore su ogni variabile; passaggi Allunga, Piega, Di lato, Tremolio |
| comportamenti `opening-filter`, `instance-variation`, `continuity-enforcer`, `radial-fan`, `head-collision-tag` | rifanno cose del modello; il registro aperto (#52) resta | Regola (Dove), Valore, Giunto, Gruppo di aperture, passaggio "non si toccano" |
| nel selettore: `roleFilter`, `sideFilter`, `requiredContinuity`, modo `manual-filter` | mai chiesti; inizio, fine e lato si dicono con l'etichetta | etichetta + quali |
| i circa venti campi `entry…`, `exit…`, `station…` e `stationSidePattern` | tre copie delle stesse variabili | tre gruppi di aperture uguali |
| aperture fuori dalla linea (`pos` + `tangent`), `radiusMm` della corona | Gio chiede punti lungo la linea (#4); lo spazio vuoto è del giunto. **[v2.1]** Si tolgono solo dopo che esiste "Penna: nessuna": fino ad allora un'apertura fuori linea non ha un altro modo di dirsi | gruppo su una linea di costruzione + distanza del giunto |
| `side` salvato | si ricava dal segno della direzione | direzione |
| `useFairBridge` | si ricava da stacco e distanza | Giunto |
| `extraStrokes` | un oggetto con due linee è un oggetto composto | Oggetto con più parti (se un'impronta lo usa, si converte) |
| `composeModuleChain` di `graph.ts` | già previsto in S2b | Regola con Quante volte |
| penna di prova fuori dal modello | — | sezione Penna della linea |

---

## 8. Scelte che restano a Gio, e proposte per dopo

**Scelte di Gio** (poche, nessuna blocca il lavoro):
- **[v2]** Dove sono i nodi nei fiori, in particolare il secondo nodo del fiore di sinistra della cascata (chiesto il 16/12 con la tavola 5). Da questo dipende come si tagliano nastro e prato.
- I numeri delle aperture nell'ordine in cui la penna le incontra, con "pari" contato dentro l'etichetta scelta. Raccomandato.
- I nomi delle cinque cose e dei modi del Valore, se gli suonano.
- **[v2.4]** Se un giunto liscio può avere un angolo (capitolo 10.1, scelta A).
- **[v2.4]** Quali delle sei semplificazioni del capitolo 10.1 vuole.

**Lasciato fuori apposta, da riprendere solo se serve:**
- **Linea attaccata da tutti e due i capi** (un ponte tra due aperture). L'inventario la segnala per le anse; guardando la foto non serve, le anse non si chiudono su un punto. Entra se Gio vuole forme che si chiudono esatte.
- **Linea che nasce dal gesto**: nella prima versione era qui, tra le cose per dopo. **[v2]** La ricostruzione l'ha portata al centro: è il passaggio Piega con il grafico (2.1).
- **Canali lungo la linea aperti a ogni parametro della penna** (#26): è una modifica al contratto `Stroke`, PR a parte con il Tratto, già prevista nel piano.

---

## 9. Gli otto difetti di logica trovati dal giudice Uso, uno per uno **[v2]**

Il prossimo pezzo della pagina è giudicato su questi. Qui c'è la risposta del progetto a ognuno; quando la pagina sarà rifatta si controlla lì.

| Difetto visto nella pagina (main `99fa02a`) | Risposta |
|---|---|
| Puntino e Viticcio sono tutti e due "linea" ma hanno variabili diverse | ogni linea ha le stesse cinque sezioni nello stesso ordine (2.1); il puntino è una linea cortissima con un gruppo di aperture |
| l'apertura non è una cosa visibile | il gruppo di aperture è una cosa con la sua scheda e le sue variabili (2.2); ogni apertura ha il numero sul disegno |
| "punti" vuol dire due cose | "punti di forma" sono solo quelli della Forma; gli altri si chiamano sempre "aperture" |
| la variazione sta in due posti | non c'è più un elenco "variazione": ogni numero ha il suo Valore, nel suo posto (1) |
| lo spessore sta in tre posti | un posto solo, Linea → Lungo la linea, in mm (2.1) |
| due vocabolari per la continuità | uno solo: spigolo, liscio, liscio in curvatura, per i punti di forma e per i giunti |
| la regola del genitore sta nel pannello del figlio | clic su una copia offre due strade separate, l'oggetto o la regola (4); il giunto vive sul collegamento |
| peso e seme senza scala | ogni variabile dichiara unità e limiti accanto al numero; i pesi delle scelte si leggono in percentuale (1) |

## 10. Per la fase 2 (regole più semplici, facilità d'uso) **[v2.1: rifatta]**

Chiesta da Gio (#68) dopo il primo tentativo di ricostruzione. Non è ancora fatta.

**Niente cassetti.** La prima stesura proponeva di aprire la scheda su tre valori e tenere chiuso il resto: è il cassetto che Gio ha già bocciato (#43, #46). Quindi: tutte le sezioni restano visibili, ognuna con il nome, i valori e il numero di quelli toccati. Cambia solo l'**ordine**, che è fisso per tipo di cosa. **[v2.4, dal giudice Uso]** I valori toccati non saltano in cima: una riga che si sposta mentre la regoli si perde. Restano al loro posto e sono segnati. Se una scheda deve aprirsi su qualcosa, che cosa lo sceglie Gio.

Cose viste nei ridisegni, da proporgli:

- Per le linee, come le ho scritte io ricostruendo i suoi disegni, contano quasi sempre tre valori: lunghezza, quanto gira, dove gira. **[v2.4]** È un conteggio mio, non un uso suo.
- Un anemone ha 6 valori toccati, il soffione 7: l'ordine "toccati in cima" li mette tutti nella prima schermata.
- **Ricalca e misura** (2.1) come gesto di partenza: Gio disegna o ricalca, la pagina propone lunghezza, giri e grafico.
- **Dare un nome a un uso** ("Viticcio lungo") invece di ritocchi sparsi.
- Da decidere con Gio: quanto del grafico "dove gira" vuole regolare a mano, e se gli servono forme pronte (piatto, stretto all'inizio, stretto in punta, onda).

### 10.1 Fase 2, primo passo: come ho scritto i disegni, e che cosa ne propongo **[v2.3, riscritto in v2.4]**

**Che cosa conta questa tabella, detto chiaro [v2.4, dai giudici Uso e Intento].** Non è l'uso di Gio: lui i disegni li ha fatti a penna e la pagina non l'ha ancora usata. È il conteggio di come l'agente ha scritto i disegni nel prototipo. I gruppi sono cinque: quattro sono disegni di Gio ricostruiti dall'agente (fiori, corone, nastro, prato) e uno sono i fiori inventati dall'agente. Serve a capire che cosa la grammatica adopera per davvero, non a decidere che cosa conta per Gio. Lo fa `strumenti/inventario-uso.ts`: per ogni variabile, in quanti dei cinque gruppi compare e con quale Valore.

| In quanti gruppi l'ho usata | Variabili |
|---|---|
| in tutti e cinque | linea: quanto è lunga, quanto gira, dove gira (il grafico); regola: dove, cosa; specchiato; ritocco dei gradi |
| in quattro | giunto: stacco, distanza, continuità, angolo; regola: quali, quante volte; ritocco della lunghezza |
| in tre | aperture lungo la linea (quante, da, a); corona: quante e ventaglio; grandezza |
| in due | giunto "rispetto a"; attacchi di un'apertura; "di lato"; linea di costruzione; tiene le distanze sulle linee; forma con punti a mano |
| in uno | spessore lungo la linea; irregolarità delle aperture; arriva a; ritocchi di una singola apertura (solo nel ricalco); etichette |
| mai | tremolio; Valore "a passi" |

**Il tremolio non l'ho usato io, ma è di Gio.** È il suo esempio in #50 ("wobble of the points that define the curve"). Che io non l'abbia messo nei ridisegni dice una mancanza dei ridisegni, non che conti poco: resta al suo posto nella scheda della linea.

Come ho scritto i Valori che cambiano da una copia all'altra (stesso strumento, ricontato sul commit `c00ef45`): "numero ± a caso" 62 volte su 88; "per ordine" 17, e 10 sono la direzione delle aperture di una corona; "a turno" 9 sui numeri e 5 sulle scelte. Specchiato, quando c'è, è sempre "a caso" (13 su 13). Lo stacco è sempre fisso (16 su 16).

**Sei proposte.** Nessuna toglie o nasconde una variabile (#46: "tutte tutte le variabili"). Quali vuole lo decide Gio (#68).

1. **Un ordine fisso delle righe.** Ogni tipo di cosa ha il suo ordine, uguale in tutte le schede di quel tipo: prima le righe che servono a quasi ogni disegno (lunghezza, quanto gira, dove gira), poi le altre. L'ordine non cambia mentre si lavora: una riga toccata resta dov'è e prende un segno. Il tremolio non scende in fondo per un mio conteggio.
2. **Una riga che oggi non ha effetto resta al suo posto, in grigio, e dice perché.** Esempio: la distanza del giunto, in grigio, con scritto "vale con lo stacco" e un clic che accende lo stacco. "Rispetto a" in grigio finché non c'è un angolo. Un valore già scritto resta visibile e non si perde quando la condizione si spegne. Non è un cassetto: la riga c'è sempre.
3. **Il Valore si apre su "numero ± a caso".** "A turno" e "per ordine" a un clic, nello stesso controllo. Per le scelte (che cosa, specchiato) la partenza è "a caso" con i pesi. Il modo è sempre scritto accanto al numero, anche quando è quello di partenza.
4. **Il ventaglio non è un nome nuovo.** Nella direzione di una corona il modo si legge "ventaglio (per ordine)": "da … a … gradi", più "giro intero", con gli stessi punti che si vedono nel grafico di "per ordine". Sotto è lo stesso Valore.
5. **I gesti di partenza.** Il grafico "dove gira" serve a tutti i disegni ed è la cosa più lunga da regolare. Una piccola raccolta da cui partire (occhiello, giro, ansa, viticcio, spirale, S, gomito, le nove pieghe del nastro), da scegliere e poi ritoccare nel grafico, con la continuità a ogni nodo (regola 3 di CLAUDE.md). Occhiello, giro e coda sono già nomi di linee: per non avere due sensi, la linea dice da dove viene, "dal gesto occhiello, ritoccato", e il gesto non è una cosa nuova accanto alle cinque.
6. **Le manopole dell'oggetto** (punto 19): ogni oggetto mette davanti pochi valori con un nome suo. Il Nastro ne avrebbe tre: le pieghe tra cui scegliere, la distanza tra le linee, la strada. Il Prato quattro: larghezza degli archi, quanti fiori, quanto sono alti, quanto si evitano. **Il legame si vede dai due lati [v2.4, dal giudice Uso]:** la manopola elenca le righe che muove; la riga mossa, nella scheda della parte, dice "dalla manopola «larghezza» del Prato", ha un clic per andarci ed è bloccata finché non la si stacca. Oggi nel prototipo la manopola vince sui ritocchi della parte senza dirlo: va corretto così.

**Scelta A, di Gio: un giunto liscio può avere un angolo? [v2.4]** Nella versione 2.3 l'avevo scritto come una semplificazione. I giudici hanno ragione: cambia un significato, quindi è una scelta sua.
- *Oggi nel motore:* sì. "Liscio con 5°" è permesso, ed è un piccolo gomito che si chiama liscio (il giudice Realismo l'ha già trovato una volta: 40° nella cascata).
- *Proposta:* no. L'angolo vale solo se il giunto è a spigolo o ha lo stacco. La riga dell'angolo resta in vista, in grigio, con scritto "vale a spigolo o con lo stacco" (proposta 2).
- *Provato nel prototipo* (commit `c00ef45`): i fiori ricalcati si spostano al più di 0,5 mm (cascata), prato e corone di 0. I due fiori singoli che avevano un angolo vero ora dichiarano lo spigolo. La Fila di fiori cambia (7–9 mm), perché è fatta dalla regola e i dadi escono in un altro ordine.
- Se Gio dice di no, si torna indietro con una riga.

Con le manopole, la regola del nastro si legge in tre righe: *pieghe: le tue nove, a caso, da una parte o dall'altra · tiene le distanze: 4 mm · va lungo la strada, entro 10 mm*.
