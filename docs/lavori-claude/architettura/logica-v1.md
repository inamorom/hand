# La logica di hand: quali cose esistono, quali variabili hanno, come si collegano, dove si regolano

*Prima versione, 16/12/2026. Scritta dal thread "Progettare l'architettura dei parametri di hand" per la guida del compositore (che scrive il codice) e per i giudici. Parte dai fatti di `/mnt/project-files/compositore/inventario-variabili.md` (main `99fa02a`), dalle parole di Gio in `INTENTO.md` e dalle cinque foto in Drive `HAND / foto_disegni`, guardate una per una. File di lavoro tra thread, non va nel repo: quello che viene accettato lo riporta la guida in `PIANO.md`.*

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

**Un solo modo di scrivere un numero: il Valore.** Ogni numero di ogni cosa (una lunghezza, un angolo, uno spazio vuoto, quante aperture) risponde alla stessa domanda, "come cambia da una copia all'altra?", con le stesse quattro risposte: **fisso**, **a turno**, **per posizione**, **più o meno a caso**. I valori che vivono lungo una linea (lo spessore) hanno in più **lungo la linea**, con il grafico. Non esiste più un elenco a parte chiamato "variazione".

**Un solo modo di collegare.** Un'apertura, un giunto, un oggetto: `apertura → giunto → oggetto`. Chi decide quali aperture e quale oggetto è la regola. Non ci sono altri tipi di collegamento.

**Un solo posto per ogni variabile.** Ogni variabile vive su una cosa sola e si regola nella scheda di quella cosa. Le schede hanno sempre le stesse sezioni nello stesso ordine. Altrove si vede un rimando, mai una copia.

**Una sola precedenza.** Vince il valore più vicino alla copia, e sostituisce (non si somma): penna → oggetto → regola → ritocco di una singola apertura.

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
| quanto | **fisso** `v` · **a turno** `[v1, v2, …]` ripetuto · **per posizione**: grafico dalla prima all'ultima copia · **lungo la linea**: grafico sulla lunghezza (solo per i valori che vivono lungo una linea) | i due grafici usano lo stesso editor, con la continuità a ogni nodo e a ogni tratto (regola 3, #30) |
| più o meno a caso | `± r` (0 = niente) e **tendenza** da −1 a +1 (più valori bassi, pari, più valori alti) | la tendenza serve a "più corti che lunghi" della foto 23.14 |
| unità e limiti | li dichiara la variabile: mm, °, ×, numero intero | sempre scritti accanto al numero |

**Valore di una scelta** (quale oggetto attaccare, che tipo di giunto): **fisso** · **a turno** · **per posizione** (a fasce) · **a caso** con i pesi mostrati in percentuale ("83% · 6% · 10%", non "8 / 0,6 / 1"). Sono le quattro modalità che `ConnectionObjectChoice` ha già (`single`, `cycle`, `by-progress`, `weighted-random`, #57): diventano il caso generale.

**Posizione** vuol dire sempre la stessa cosa: il numero d'ordine della copia tra quelle che la regola ha attaccato (prima = 0, ultima = 1). In una catena è il numero del passo.

**Seme.** Un oggetto ha un seme, una parola. Cambiarlo rimescola tutti i "a caso" di quell'oggetto. Ogni variabile pesca da una sua fila di numeri (seme + percorso della copia + nome della variabile): toccare una variabile non rimescola le altre.

Schizzo per il codice (i nomi li sceglie la guida):

```ts
type Valore<T = number> = {
  quanto:
    | { modo: 'fisso'; v: T }
    | { modo: 'a-turno'; lista: T[] }
    | { modo: 'per-posizione'; grafico: ParamEnvelope }   // t = numero d'ordine 0..1
    | { modo: 'lungo-la-linea'; grafico: ParamEnvelope }; // s in mm, solo canali della linea
  caso?: { ampiezza: number; tendenza: number };          // per le scelte: { pesi: number[] }
};
```

`ParamEnvelope` di `envelopes.ts` c'è già e porta con sé la continuità per nodo e per tratto: va usato per tutti i grafici. Migrazione senza cambiare le impronte: `fixed` → fisso; `random` → fisso ± r con tendenza 0 e la stessa fila di numeri di oggi; `progression` → per posizione.

---

## 2. Le variabili, cosa per cosa

Legenda dell'ultima colonna: **#n** = chiesto da Gio in quel messaggio · **c'è** = esiste oggi nel motore, proposta dell'agente · **nuovo** = non c'è ancora, proposta di questo progetto. "V" nella colonna Tipo vuol dire che la variabile è un Valore (sezione 1).

### 2.1 Linea

Una linea è già un oggetto: ha nome, etichette, grandezza e seme come ogni oggetto (2.5). In più ha cinque sezioni, sempre in quest'ordine.

| Sezione | Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|---|
| **Forma** | nasce da | a mano (punti) · una famiglia del registro (oggi 8, comprese equazione e curvatura) | a mano | #52 |
| | punti di forma | x, y in mm | — | #4 |
| | continuità a ogni punto di forma | spigolo (C0) · liscio (C1) · liscio in curvatura (C2) | C2 | #4, #30; **nuovo** per i punti a mano |
| | parametri della famiglia | V, unità dello schema | dello schema | #52; **nuovo** che siano Valori |
| | lunghezza | mm, solo lettura | misurata | c'è |
| **Passaggi** | elenco ordinato di comportamenti del registro aperto, ognuno acceso o spento | — | vuoto | #52 |
| | parametri di ogni passaggio | V | dello schema | **nuovo** che siano Valori |
| **Lungo la linea** | spessore | V con grafico, mm | quello della penna | #26 |
| | pressione, inclinazione, direzione della penna, velocità, bagnato | V con grafico | quelli della penna | #26 |
| **Aperture** | gruppi di aperture (2.2). "inizio" e "fine" ci sono sempre e si possono spegnere | — | inizio e fine accesi | #4, #50 |
| **Penna** | penna | una delle penne del Tratto, oppure **nessuna** (linea di costruzione, non lascia inchiostro) | quella del foglio | "nessuna" è **nuovo** |
| | colore, verso del tracciato | colore, avanti o indietro | nero, avanti | c'è |
| | ritocchi ai parametri della penna | quelli del Tratto | nessuno | #43 |

La vecchia "variazione" sta nei Passaggi. Allungare, piegare, allargare di lato, far tremare i punti sono quattro passaggi come gli altri, con un Valore ciascuno:

| Passaggio | Valore | Partenza | Oggi si chiama |
|---|---|---|---|
| Allunga | × | fisso 1 | `lengthScale` |
| Piega | ° | fisso 0 | `bendDeg` |
| Di lato | × (negativo = specchiato) | fisso 1 | `sideScale` |
| Tremolio dei punti | mm | fisso 0 | `controlPointWobbleMm` |
| Tremolio fine | mm | fisso 0 | `wobbleNormalMm` |
| Piega verso un lato, Segue un campo, Trasforma la linea | i loro | i loro | `tropism-vector`, `vector-field-warp`, `curve-transform` |

Così "ogni copia è diversa" (#50) e "aggiungere comportamenti" (#52) sono la stessa lista, e l'ordine si vede. Tutti i passaggi lavorano sulla linea già posata e misurano rispetto alla sua partenza: l'ordine è libero e il capo attaccato non si muove mai.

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
| giunto di partenza | un Giunto (2.3) | 2.3 | #50 |
| continuità permesse | elenco | tutte | #50 |
| passaggi | comportamenti del registro che agiscono sulle aperture | vuoto | #52; **nuovo** |
| ritocco di una sola apertura | qualsiasi variabile qui sopra, per la numero k | nessuno | c'è (`openingOverrides`) |

Esempi con le stesse variabili: corona dell'anemone = 20 aperture, da 0 a 0, direzione per posizione da 8° a 368°. Rami alterni su uno stelo = 6 aperture, da 10 a 90, direzione a turno [+50°, −50°]. Tre baffi = 3 aperture alla fine, direzione per posizione da −35° a +35°.

**Numeri.** Ogni apertura ha un numero che si vede sempre sul disegno. Proposta: contarle nell'ordine in cui la penna le incontra, dall'inizio alla fine della linea. "Pari" e "dispari" contano tra le aperture che la regola ha scelto per etichetta: "corona, pari" è la seconda, la quarta, la sesta della corona, e la fine della linea non c'entra. È una scelta di Gio (sezione 8).

### 2.3 Giunto

Un giunto è l'incontro tra un'apertura e un capo (inizio o fine) dell'oggetto attaccato. Ha sempre le stesse variabili. Vive in un posto solo: **il collegamento**. Nei nodi è il filo, sul disegno è il punto di attacco. L'apertura ne dà il valore di partenza, la regola lo può cambiare.

| Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|
| continuità della forma | spigolo (G0) · liscio (G1) · liscio con la stessa velocità (C1) · liscio in curvatura (G2); V di scelta | G1 | #4, #50 |
| stacco di penna | no · sì; V di scelta | no | c'è; serve alla foto 23.14 |
| distanza | V in mm | fisso 0 | c'è (`gapMm`); **nuovo** che sia un Valore |
| angolo | V in ° | fisso 0 | c'è |
| angolo rispetto a | l'apertura · il foglio (90° = verso l'alto) | l'apertura | **nuovo** |
| capo dell'oggetto attaccato | inizio · fine | inizio | c'è |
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
| | quali | tutte · una ogni N a partire da k · elenco di numeri · prima · ultima · interne. "Pari" e "dispari" sono due scorciatoie di "una ogni 2" | tutte | #50; "una ogni N" è **nuovo** nella regola |
| | solo le libere | sì · no | sì | c'è |
| **Cosa** | oggetto da attaccare, anche "niente" | V di scelta | fisso | #57 |
| **Come** | giunto | ritocco al giunto di partenza dell'apertura | nessun ritocco | #2, #50 |
| | ritocchi | qualsiasi variabile dell'oggetto attaccato, solo per questo uso | nessuno | #50 |
| **Quante volte** | ripeti la regola su ciò che ha appena attaccato | V intero | 1 | #4 (attaccare lo stesso stelo dopo lo stelo), #50; **nuovo** come numero |

"Quante volte" è la catena: "alla fine attacca il prossimo, sette volte". Con Cosa a turno e continuità del giunto a turno, la catena alterna oggetti e giunti. Sostituisce `composeModuleChain` di `graph.ts`.

### 2.5 Oggetto

| Variabile | Tipo, unità | Partenza | Origine |
|---|---|---|---|
| nome | testo | scelto da Gio | #4, #50 |
| etichette | testo (per esempio "testa") | nessuna | #1, #50 |
| parti | linee o altri oggetti; una parte non attaccata ha la sua posa (x mm, y mm, angolo °) | — | #50 |
| regole | elenco ordinato (2.4) | vuoto | #50 |
| grandezza | V in × | fisso 1 | #50 (niente rimpicciolimento), regola 7 |
| specchiato | no · sì; V di scelta | no | **nuovo** come variabile a sé |
| seme | una parola | "a" | c'è |
| aperture verso fuori | le libere, in automatico · scelte a mano | automatico | c'è |
| ingombro | automatico · mm | automatico | c'è (`headBoundRadiusMm`) |
| passaggi | comportamenti del registro che agiscono sulle parti tra loro; il primo è "le parti con questa etichetta non si toccano" | vuoto | #1; **nuovo** come posto |

Il **foglio** è l'oggetto in cima: in più ha formato in mm e penna di partenza. "Da dove cresce" (#1) sono aperture su una linea di costruzione del foglio: non serve un tipo nuovo per il compositore di scene.

### 2.6 I comportamenti hanno quattro posti, non uno

Questo risponde a S2b. Il registro aperto (#52) resta uno. Ogni comportamento dichiara dove agisce, e ognuna delle quattro cose che hanno una geometria ha la stessa sezione "Passaggi": **linea** (cambia la forma, c'è già), **aperture** (sposta, filtra o orienta le aperture di un gruppo), **giunto** (cambia la posa di chi si attacca), **oggetto** (guarda le parti tra loro: non toccarsi). La Regola non ha passaggi: sceglie soltanto.

---

## 3. Precedenza e ordine di calcolo

**Precedenza.** Una riga sola, scritta nella pagina e visibile accanto a ogni valore ("ereditato da…", "ritoccato qui", con il tasto per tornare al valore ereditato):

`penna del foglio → oggetto (come è definito) → apertura del genitore (giunto di partenza) → regola (questo uso) → ritocco di una singola apertura`

Vince il più a destra e **sostituisce**. Una combinazione non permessa (per esempio un giunto che l'apertura non ammette) resta in rosso col suo motivo e non si corregge da sola (regola dei Tralicci).

La grandezza non è un'eccezione alla precedenza: una copia a 0,5 dentro una copia a 0,5 misura 0,25 sul foglio perché è dentro l'altra. È geometria, e va scritta così.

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
| Valore | lo stesso piccolo controllo ovunque: numero, unità, modo (fisso, a turno, per posizione, ± a caso), da dove viene | uguale |

Clic su una copia: la scheda dice "copia di Viticcio, attaccata dalla regola Viticci attorno al centro" e offre due strade, l'oggetto o la regola. Non mescola le due cose. Un ritocco alla regola avvisa "cambia tutte le N copie".

Lo spessore si scrive in un posto (Linea, Lungo la linea), in millimetri, con i numeri sull'asse. La penna dà il valore di partenza.

---

## 5. Prova sui cinque disegni

Le foto sono state guardate una per una. La prova è sulla carta: dice che la grammatica basta a descriverli, non che il risultato somigli. Quello lo dicono la costruzione in S3 e l'occhio di Gio.

| Disegno | Oggetti | Come si dice con le cinque cose | Cosa oggi manca |
|---|---|---|---|
| **Anemone fitto** (23.14, in basso) | Puntino, Viticcio, Viticcio con ricciolo | Puntino: gruppo "corona" di circa 25 aperture a giro. Regola: tutte → a caso tra viticcio, ricciolo, niente. Giunto: stacco, distanza 4,5 mm ± 1. Viticcio: Allunga ± a caso con tendenza verso il corto, Di lato ± a caso | distanza come Valore; tendenza; irregolarità delle direzioni |
| **Anemone rado** (23.14, in alto) | Puntino, Ansa, Viticcio lungo | Stesso Puntino con 12 aperture. Scelta a caso tra Ansa (una linea a occhiello che torna verso il centro) e Viticcio lungo. Allunga a caso molto largo | niente oltre alla riga sopra. Le anse nella foto non si chiudono su un punto preciso: basta una linea a occhiello attaccata da un capo solo |
| **Soffione** (23.14_#2, in alto) | Stelo, Puntino, Raggio | Stelo, alla sua fine il Puntino. Corona di circa 35 aperture → Raggio dritto. Giunto: stacco, distanza a turno [2, 7] mm ± a caso (i raggi su due giri). Allunga ± a caso | distanza come Valore (a turno) |
| **Nastro corsivo** (23.14_#2, in basso) | Occhiello, Gomito, Coda | Catena: "alla fine attacca il prossimo", una decina di volte. Cosa a turno e a caso tra Occhiello e Gomito. Continuità del giunto a turno [G2, G0]. Grandezza per posizione, da grande a piccola. Il Gomito ha punti di forma a spigolo | Quante volte; continuità come Valore; continuità per punto di forma |
| **Prato** (23.15) | Arco, Foglia, Stelo, Testa a nuvola | Festone = catena di Archi con giunto a spigolo; i punti dove si incontrano restano aperture ("cuspide", due attacchi). Regola: cuspidi → Stelo o niente; giunto con piccolo stacco e angolo rispetto al foglio, 90° ± 8. Stelo: Allunga ± a caso largo (le quote sfalsate). Alla fine dello stelo: Testa, giunto liscio senza stacco. Testa = catena di 2 o 3 occhielli (Quante volte a caso). Passaggio d'oggetto: le parti "testa" non si toccano. Ultima apertura → Foglia | angolo rispetto al foglio; Quante volte; passaggio "non si toccano" sul modello degli oggetti |
| **Cascata** (23.15_#2 e #3) | Base, Stelo con occhielli, Puntino, Baffo | Base: linea di costruzione con 3 aperture vicine. Tre steli, ognuno una linea a mano con occhielli di grandezza diversa. Il più lungo arriva al Puntino; stacco; gruppo di 3 aperture a ventaglio stretto → Baffo | linea di costruzione; ventaglio su qualunque linea |

Tre cose da notare. Il **Puntino con la sua corona** è lo stesso oggetto in quattro disegni su cinque (anemone fitto, anemone rado, soffione, baffi): cambiano solo quante aperture e quanto è largo il ventaglio. L'**occhiello** torna in quattro (ricciolo, nastro, teste, cascata). La **catena** torna in tre (nastro, festone, testa). Nessun disegno chiede un pezzo che serva solo a lui.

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

Per la pagina di prova conviene partire da 1, 2 e 3: bastano a rifare la mappa con una logica sola. Un primo passo senza toccare il motore è possibile: Valore, Giunto e Gruppo come strato sottile in `pieces.ts` che scrive i campi di oggi dove esistono.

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
| aperture fuori dalla linea (`pos` + `tangent`), `radiusMm` della corona | Gio chiede punti lungo la linea (#4); lo spazio vuoto è del giunto | gruppo sulla linea + distanza del giunto |
| `side` salvato | si ricava dal segno della direzione | direzione |
| `useFairBridge` | si ricava da stacco e distanza | Giunto |
| `extraStrokes` | un oggetto con due linee è un oggetto composto | Oggetto con più parti (se un'impronta lo usa, si converte) |
| `composeModuleChain` di `graph.ts` | già previsto in S2b | Regola con Quante volte |
| penna di prova fuori dal modello | — | sezione Penna della linea |

---

## 8. Scelte che restano a Gio, e proposte per dopo

**Scelte di Gio** (poche, nessuna blocca il lavoro):
- I numeri delle aperture nell'ordine in cui la penna le incontra, con "pari" contato dentro l'etichetta scelta. Raccomandato.
- I nomi delle cinque cose e dei modi del Valore, se gli suonano.

**Lasciato fuori apposta, da riprendere solo se serve:**
- **Linea attaccata da tutti e due i capi** (un ponte tra due aperture). L'inventario la segnala per le anse; guardando la foto non serve, le anse non si chiudono su un punto. Entra se Gio vuole forme che si chiudono esatte.
- **Linea che nasce dal gesto**: un grafico di quanto gira la penna lungo il percorso, con lo stesso editor dello spessore. La famiglia `cesaro-curvature` lo fa già con una formula. Sarebbe il modo più diretto di disegnare occhielli e riccioli; è una proposta sperimentale, non serve per i cinque disegni.
- **Canali lungo la linea aperti a ogni parametro della penna** (#26): è una modifica al contratto `Stroke`, PR a parte con il Tratto, già prevista nel piano.
