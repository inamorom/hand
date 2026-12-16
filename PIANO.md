# PIANO.md — hand

Questo è l'unico file operativo del progetto: dove siamo, cosa facciamo dopo, cosa abbiamo deciso, cosa chiediamo a Gio. La voce di Gio, con i suoi messaggi parola per parola e la mappa tra intento e specifica, sta in [`INTENTO.md`](INTENTO.md): leggilo prima di questo. Chi comincia un lavoro lo legge, chi lo finisce lo aggiorna sul posto. Niente altri file di handoff, niente file numerati. Il codice passa sempre da un ramo e da una PR rivista dall'altro agente. Foto, scansioni e render vanno su Drive [`HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U), mai in git.

*Ultimo aggiornamento: 16/12/2026, Claude (filone Tratto riscritto dopo `INTENTO.md`; rete di sicurezza delle penne fatta).*

---

## 1. Dove siamo

`main` @ `99fa02a` (S1 e S2a unite: l'anemone dai pezzi base e un solo modello degli oggetti). In revisione dai giudici la PR 7, il motore della grammatica unica. Sul ramo della PR 7: typecheck pulito, build verde, 504 test su 504 con gli strumenti Python del font installati; senza, il test del font si salta con un avviso (verificato il 16/12, in locale e nella CI). Di questi, 151 sono le impronte delle 30 penne (T0) e 29 i test di impronte dei disegni sul motore nuovo. `ufo2ft` è dichiarato in `tools/requirements.txt`. Circa 63.000 righe in `src/`.

La review del Round 1 (15/12, in chat) ha concluso: il nucleo matematico è buono e riproducibile al pixel, ma il progetto è cresciuto più in fretta di quanto si possa controllare. Circa 9.000 righe di oggetti, curve e comportamenti non sono collegate a niente, la stessa idea di "catena di oggetti" è scritta tre volte, 9 valori delle penne sono marcati "measured" senza scansioni, il Woody bagnato è artificiale e lo Studio ha 6 schede e oltre 100 controlli. Il consiglio: smettere di aggiungere, consolidare, ripartire dalle penne vere e dai disegni di Gio.

Gio (16/12) ha chiesto di lavorare su **due filoni separati: l'editor dei segni e il tratto**, ognuno con una guida che lo porta avanti in autonomia, e un gruppo di giudici che guarda il lavoro (uso, potenza, realismo, intento, ordine). Il piano qui sotto è costruito così.

**Correzione di rotta (16/12).** Dopo aver letto le parole di Gio in `INTENTO.md`, alcune proposte della review del Round 1 risultano contrarie a ciò che Gio ha chiesto: scartare l'interfaccia a nodi (contro `#2` e `#4`), ridurre i suoi disegni a ricette con pochi cursori e nascondere annidamento e formule (contro `#50` e `#52`), togliere la continuità dei valori tra tratti diversi (contro `#26`). Nel filone S sono state tolte. Regola: si taglia solo ciò che Gio non ha mai chiesto, e "chiaro" non vuol dire "con meno controlli".

---

## 2. Il piano: due filoni, un contratto

**Filone S · Editor dei segni.** Decide *dove passa* la linea: spine, continuità nodo per nodo, aperture, ventagli di figli, motivi, poi scene. Oggi vive in `src/core/` (geometry, continuity, socket, envelopes, graph, objects, curveGenerators, nodeBehaviors) e `src/composition/`.

**Filone T · Tratto.** Decide *come appare* la linea: penna, inchiostro, carta, acqua, grana. Oggi vive in `src/pen/` (30 motori, carte, pigmenti, dinamiche).

**Il contratto tra i due è il tipo `Stroke`** (`src/core/types.ts`): una spina di curve di Bézier più gli envelope lungo la lunghezza in mm (pressione, velocità, inclinazione) e un seed. L'editor produce `Stroke[]`, il tratto li disegna. Finché il contratto non cambia, i due filoni vanno avanti in parallelo senza aspettarsi. Ogni modifica al contratto è una PR a sé, rivista da entrambi gli agenti. Una modifica è già prevista: oggi i canali lungo la linea sono un elenco chiuso, ma Gio vuole controllare con un grafico "the variables of the line, like pen inclination or whatever, along the line" (`#26`). I canali si apriranno a qualsiasi parametro numerico della penna, con una PR di contratto fatta insieme al filone Tratto.

Ogni wave ha un obiettivo, un "fatto quando" verificabile e un responsabile. Le wave segnate **⏸ in attesa** dipendono da una risposta di Gio (sezione 4) e non partono prima.

### Wave 0 · Rete di sicurezza (comune ai due filoni) · Claude
Prima di toccare qualsiasi cosa serve poter dire "non ho rotto niente".
- **Impronte delle scene (fatto, PR 2).** Per ognuna delle 10 scene preset un'impronta della geometria che il compositore consegna alle penne (`tests/scene-fingerprints.test.ts`). L'impronta è calcolata sui dati, non su un'immagine: in Node non c'è una tela, e i dati sono il contratto `Stroke`. Ogni refactor deve lasciarle identiche oppure spiegare nella PR perché cambiano (`npm run test:update`).
- **Helper comune (fatto, PR 2).** `tests/helpers/fingerprint.ts`, usato da entrambi i filoni.
- **Ambiente dei test (fatto, PR 2).** `tools/requirements.txt` con `ufo2ft`; il test del font si salta con un avviso chiaro se Python manca, in CI è obbligatorio.
- **Controlli automatici (fatto, PR 2).** Una GitHub Action che a ogni PR lancia typecheck, test, build e build del file unico offline.
- **Impronte dei 30 motori e valori "measured" → "hypothesis":** filone T, sul suo ramo.

*Fatto quando:* la CI è verde in un ambiente pulito e 30 motori + 10 scene hanno la loro impronta. Le impronte non sostituiscono la verifica a vista: ogni modifica che tocca un disegno porta anche le immagini (regola 5).

### Filone S · Editor dei segni e compositore

**Cosa vuole Gio, con le sue parole.** Un disegno è "a succession of strokes that build together into a final shape", fatto di "lines and junctions, and there are rules that appear for the line and for the junction" (`#1`, `#2`). Si mettono punti lungo una linea "without changing the geometry", e a ogni punto ci sono regole per i rami e il controllo della continuità "between what's happening behind and after" (`#4`). Gli oggetti si annidano quanto si vuole e hanno i nomi che sceglie lui: "an instance of A can be connected to another A and they can be called B"; le aperture hanno metadati ("object A has 5 openings, object C ... must connect only to even numbered openings"); le istanze variano; ripetere un oggetto non lo rimpicciolisce (`#50`). Alla connessione la scelta dell'oggetto è parametrica o casuale (`#57`). Le curve nascono in più modi, anche da "equazioni matematiche con vettori", e ai nodi si aggiungono comportamenti nuovi durante lo sviluppo (`#52`). L'interfaccia: "direct on canvas clicking, but also a Grasshopper style", con varianti da provare (`#2`, `#4`), chiara e comoda da personalizzare, al contrario di `ui_preview_deck` (`#50`). Poi il compositore mette gli oggetti in scena con regole tra loro: da dove cresce, le teste che non si sovrappongono (`#1`). Per ora tutto astratto, nero su bianco (`#23`).

Quindi hand non offre disegni pronti da regolare. Offre pochi pezzi base con cui Gio costruisce i suoi. Un fiore, uno schizzo astratto e una parola in corsivo sono lo stesso sistema.

**I pezzi base.** Linea (una spina, generata da una delle famiglie di curve del registro) · punto lungo la linea (non cambia la geometria) · apertura (un punto dove si può attaccare qualcosa, con numero, nome e metadati) · giunto (come si attacca: continuità G0, G1, G2 oppure stacco di penna con la sua distanza) · regola (a quali aperture attaccare e quale oggetto, fisso, casuale pesato, a turno o niente) · variazione tra istanze (wobble dei punti e parametri che cambiano, con seed) · oggetto (un insieme di questi pezzi con un nome, riusabile dentro altri oggetti, sempre in scala 1:1).

**S1 · Una prima cosa da vedere e toccare: l'anemone · Claude**
- L'anemone della foto `23.14` costruito solo con i pezzi base: puntino, stacco di penna, corona di aperture, viticci tutti diversi, ricciolo ogni tanto. Poggia sul motore degli oggetti che c'è già (`objects.ts`), finalmente collegato ed esportato, e non su `graph.ts` né su `botanical.ts`. Una linea può nascere dai punti messi a mano oppure da una qualsiasi famiglia del registro delle curve (`curveGenerators.ts`, anche da equazione: `#52`). I comportamenti ai nodi (`nodeBehaviors.ts`, l'altra metà di `#52`) sono stati collegati al modello in S2: sono passaggi sulla linea di un oggetto (vedi lo stato di S2). Se manca un pezzo (per esempio "puntino più stacco") si aggiunge come pezzo base, non come caso speciale dell'anemone.
- Lo stesso oggetto si prova in tre interfacce di prova: clic diretto sul disegno, blocchi tipo Scratch, nodi tipo Grasshopper (`#4`). Sono pagine di prova separate, non ancora lo Studio. In tutte e tre si arriva agli stessi controlli: numero e posizione delle aperture, continuità e stacco a ogni giunto, regola di scelta (anche "solo le aperture pari"), variazione, spessore lungo la linea, nome dell'oggetto, attaccare l'oggetto a se stesso in scala 1:1.
- Le tre interfacce si confrontano su un compito fisso, lo stesso che usano i giudici: creare un oggetto, attaccarlo a se stesso in 1:1, dargli un nome, attaccare solo alle aperture pari, cambiare lo spessore lungo la linea.
- In ogni interfaccia di prova c'è l'interruttore del color-code, spento di default: acceso, ogni controllo prende il colore di chi l'ha voluto, con la stessa gamma dello Studio (chiesto da Gio, ereditato dai suoi progetti, proposto dall'agente, ipotesi, da decidere) e il motivo in una riga (`#4`, `#23`).
- Un elenco breve di programmi che fanno già cose simili, da mostrare a Gio (`#4`, richiesta rimasta senza risposta).
- Il segno si vede con una penna vettoriale semplice che assomiglia a quella della foto: linea fine e costante tipo 308, punte che si assottigliano, nero su bianco. Questa wave non aspetta il filone T.

*Fatto quando:* Gio apre un link senza usare il terminale, vede l'anemone accanto alla sua foto, lo modifica nelle tre interfacce e dice quale è chiara. Immagini di confronto alla stessa scala della foto su Drive `HAND`: si guardano il gesto, il flusso e gli stacchi di penna (puntino più anello vuoto).

*Stato S1 (16/12): fatta e unita in `main` (PR 4, cinque "passa" dei giudici al secondo giro). Resta la risposta di Gio su quale interfaccia è chiara.*
- **Dove si apre.** Senza terminale: [pagina di prova](https://claude.ai/artifact/UWdSd4msLcEBHGBRjLj9Rk) (privata di Gio; le interfacce sono le linguette in alto, oppure `#nodi` e `#diretta` in fondo al link. Erano tre: i blocchi li ha tolti l'agente il 16/12. Gio non ha chiesto di toglierli: ha detto che i nodi sono l'ideale e che il clic sul disegno non gli dispiace (`#65`), e dei blocchi non ha parlato; se li rivuole, tornano). In locale: `npm run dev` e poi `/prove.html`; `npm run build:prove` produce un solo file in `dist-prove/prove.html`.
- **Dove sta il codice.** I pezzi base sono funzioni pure in `src/core/pieces.ts`, sopra il motore di `objects.ts` (ora esportato da `src/core/index.ts`). L'anemone è una libreria di oggetti in `src/prove/oggetti/anemone.ts`: Puntino con una corona di 20 aperture, Viticcio, Viticcio con ricciolo, e l'oggetto Anemone con una regola ("a ogni apertura della corona attacca a caso un viticcio, ogni tanto un ricciolo, ogni tanto niente, dopo uno stacco di penna"). La pagina di prova è in `src/prove/`: uno stato solo, un foglio solo, un solo elenco di controlli (`campi.ts`) che le tre interfacce dispongono in modo diverso. Per questo in tutte e tre si arriva agli stessi controlli.
- **Dopo il primo giro dei giudici.** (1) Variazione nuova "di lato" (`sideScale`, facoltativa in `objects.ts`: senza, niente cambia): allarga, raddrizza o specchia la curva a ogni copia tenendo ferma la direzione di partenza, così i viticci piegano da tutte e due le parti. (2) Anello vuoto misurato sull'ingrandimento della foto: i viticci partono a circa 4,5 mm dal puntino. (3) "Nasce da": ogni linea si può far nascere da una famiglia del registro delle curve, con i suoi parametri; una formula sbagliata resta in rosso con il motivo e la linea tiene l'ultima forma buona (`spineSource`, facoltativo in `objects.ts`). (4) Nel color-code le virgolette contengono solo parole esatte di Gio, e un test lo controlla contro `INTENTO.md`; il "niente" tra le scelte è segnato come proposta dell'agente. (5) Nel clic diretto la scheda sta a lato del foglio e non copre il disegno; in blocchi e nodi un oggetto appena creato compare in vista. (6) La penna di prova ha i suoi quattro numeri modificabili, e la pagina ha un elenco "Cosa manca".
- **Verifiche.** `tests/prove-pieces.test.ts` (27 test: pezzi base, attacco a se stesso in 1:1 con aperture pari e dispari, annidamento, giro senza fine rifiutato con il motivo, anemone riproducibile e con impronta, ogni controllo ha colore e motivo, linea da equazione e da una famiglia registrata al volo, variazione di lato, citazioni esatte). Il compito fisso riesce nelle tre interfacce, provato nel browser sul file unico: 4 tratti, attacchi alle aperture 2, 4 e 6, scala sempre 1.
- **Immagini su Drive.** [`HAND / compositore_S1_anemone`](https://drive.google.com/drive/folders/1AIYWQAKjSc__UjX9xUVv0Xt1nvpDRzBX): confronto con la foto `23.14` alla stessa scala (solo il disegno, ritagliato) e le tre interfacce.
- **Ipotesi dichiarate.** Nella foto non c'è un righello. Dalla larghezza delle dita il foglio sembra un A5 (circa 4 pixel per millimetro): viticci da 1,5 a 5 cm, anello vuoto largo circa 9 mm, linea da 0,5 mm. Se è un A4, tutto va moltiplicato per 1,41. Sono valori di partenza, tutti modificabili nella pagina.
- **Limiti noti.** La penna di prova è solo un contorno vettoriale con le punte assottigliate: non ha inchiostro né carta, quelli sono del filone T. Nella foto i viticci partono più scuri e decisi vicino al centro, ce ne sono più di corti che di lunghi e non partono a distanze uguali; la variazione di oggi è uniforme e non lo imita ancora. I parametri delle famiglie di curve hanno i nomi inglesi del registro (quelli dei comportamenti sono in italiano da S2). Il tremolio dei punti su una linea nata da equazione viene seghettato, perché quella linea ha molti punti: si rivede in S2. L'altro anemone della foto, con le anse che tornano al centro, è un oggetto diverso e va in S3. Nel motore i numeri delle aperture di una linea contano prima i punti lungo la linea e poi inizio e fine: con 4 punti, "pari" vuol dire 2, 4 e 6. Si vede accendendo "Aperture"; se a Gio non torna, si cambia in S2.
- **Programmi simili da mostrare a Gio** (`#4`; trovati con una ricerca il 16/12, non aperti uno per uno):
  - [Cuttle](https://cuttle.xyz): disegno vettoriale dove ogni forma è un componente con parametri, riusabile dentro altri. Il più vicino agli oggetti con nome, annidati.
  - [Recursive Drawing](http://recursivedrawing.com) (Toby Schachman, 2012): trascini un disegno dentro se stesso. È un oggetto attaccato a se stesso, fatto solo con il mouse.
  - [Graphite](https://graphite.art): editor vettoriale dove ogni disegno è anche un grafo di nodi. Mostra clic diretto e nodi insieme.
  - [NodeBox 3](https://nodebox.github.io/node/): solo nodi, per disegni generativi vettoriali.
  - [Context Free Art](https://contextfreeart.org): regole scritte a testo con scelta a caso pesata tra varianti. È la "regola" di hand senza interfaccia.
  - [Illustrator, ripetizione radiale](https://helpx.adobe.com/illustrator/using/repeat-patterns-desktop.html): "ripeti attorno a un centro" senza regole né variazione.
  - Grasshopper e Scratch, che Gio conosce: i riferimenti per nodi e blocchi.

**S2 · Un solo modello per gli oggetti · Claude**
- Oggi la stessa idea è scritta tre volte (`graph.ts` con `composition/`, `objects.ts`, `nodeBehaviors.ts`) e l'anti-sovrapposizione delle teste esiste in tre versioni. Diventa un modello solo, quello dichiarativo di `objects.ts`: i generatori di curve sono le sorgenti della linea, i comportamenti sono passaggi che riusano gli stessi tipi.
- Resta tutto ciò che Gio ha chiesto: annidamento libero con nomi, metadati e regole sulle aperture, scelta parametrica o casuale, variazione tra istanze, continuità ai giunti e agli estremi, continuità dei valori lungo la linea anche tra tratti diversi (`#26`), registri aperti di curve e comportamenti, formule.
- Si toglie solo ciò che nessuno ha chiesto e che la prima prova non usa. Ogni taglio è elencato nella PR con il suo motivo, e resta nella storia git.
- Regola dei Tralicci: una scelta non valida resta rossa col suo motivo, non si corregge da sola.
- La scala 1:1 sugli oggetti ripetuti (regola 7) è protetta da un test.

*Stato S2 (16/12): primo pezzo (S2a) unito in `main` con la PR 5. Il motore della grammatica nuova è scritto e in revisione; la pagina come mappa è il pezzo dopo.* S2 è divisa in pezzi piccoli, ognuno con la sua PR.

- **Cosa ha detto Gio dopo aver provato la pagina (`#65`, `#66`).** I nodi sono l'ideale e il clic sul disegno non dispiace: da ora la pagina di prova tiene queste due interfacce; mettere da parte i blocchi è una scelta dell'agente, non una richiesta di Gio. Ma la pagina è "molto poco chiaro tutto": non si capisce quali valori sono stati scelti né come si collegano le cose, e Gio vuole "una logica ferrea su quali variabili gestire e come e dove". Vuole anche gli altri disegni riprodotti con parametri scelti con intelligenza, "qualcosa di elegante e non con soluzioni ad hoc ma molto potente", e ha affidato l'architettura dei parametri a un thread dedicato. Quel thread progetta la grammatica ricostruendo i disegni (`#67`), in due fasi: un primo tentativo di ricostruzione, poi regole più semplici e facilità d'uso (`#68`). Gio ha poi corretto la prima lettura dei fiori disegnando sopra le tavole (`#69`–`#73`): gli occhielli non sono un tratto unico disegnato a mano, sono pezzi attaccati uno dopo l'altro in punti precisi; due fiori della cascata e il fiore alto del prato seguono le stesse regole, il fiore con il puntino e i tre baffi ne segue altre. Il suo prototipo è una specifica eseguibile in una cartella a parte e non entra in `main` come secondo modello: il modello resta uno, e lo porta nel motore la guida del compositore. **Quindi: niente codice nuovo sulla pagina né su S2b finché quel progetto non arriva alla guida del compositore.** Nel frattempo si prepara solo ciò che non dipende dai dettagli del progetto: la pagina ridotta a nodi (prima linguetta) e clic sul disegno, e una rete di impronte del modello degli oggetti (`tests/object-fingerprints.test.ts`, 25 casi su tre semi: aperture e lati, scelta delle aperture, scelta dell'oggetto, variazione, giunti, annidamento, comportamenti), che servirà a dimostrare "disegno identico" quando il modello verrà riordinato. Il codice resta di questo filone. Il giudice Uso giudica prima di tutto la mappa che si legge dalla sola pagina (tipi di cose, variabili di ogni tipo, dove si cambiano, come si collegano) e ha già elencato otto punti in cui la logica di oggi non regge: lo stesso tipo "linea" con variabili diverse da un oggetto all'altro; l'apertura che non è una cosa a sé; "punti" con due significati; variazione e spessore gestiti in più posti; due vocabolari per la continuità; il giunto dentro la regola; la regola del genitore nel pannello del figlio; valori senza scala.
- **S2 mappa, primo pezzo · Il motore della grammatica unica (fatto, in revisione).** La "logica ferrea" chiesta da Gio (`#65`) è ora un motore: `src/core/grammatica/`. È scritto nuovo e piccolo, sul modello del prototipo dell'architettura (PR 6, che resta bozza e non si unisce), invece di ritoccare `objects.ts` campo per campo: la seconda versione della logica cambia ogni tipo del motore vecchio, e nessuna scena dello Studio lo usa.
  - **Cinque cose, sempre le stesse:** Linea (l'unica che lascia inchiostro), Gruppo di aperture, Giunto (vive sul collegamento), Regola (dove, cosa, come, quante volte), Oggetto. Ogni linea ha le stesse sezioni nello stesso ordine: Forma, Passaggi, Lungo la linea, Aperture, Penna.
  - **Un solo modo di scrivere un numero, il Valore:** fisso, a turno, per ordine (con "ad anello"), a passi, e in più "più o meno a caso" con la tendenza. Vale per ogni numero: lunghezze, angoli, distanze, quante aperture, parametri delle famiglie di curve e dei passaggi. Le scelte (quale oggetto, che giunto) usano gli stessi modi, con i pesi letti in percentuale. Ogni variabile pesca da una sua fila di numeri: toccarne una non rimescola le altre.
  - **Un indirizzo per ogni variabile** (`passaggi/piega/gradi`, `aperture/corona/quante`, `regole/giro/come/angolo`, `parte/stelo/…`) e **una sola precedenza**: vince il valore più vicino alla copia, e sostituisce. Il giunto si scrive in tre gradini, gli stessi della logica (2.3): il gruppo di aperture, la regola, questa sola copia. Una variabile che nessuno ha scritto resta al valore di partenza, che non è un gradino. Chiedendolo, il motore dice per ogni valore calcolato dove è scritto, con i nomi: "partenza", "Linea «Viticcio»", "Oggetto «Anemone», regola «corona»", oppure il posto del ritocco e l'indirizzo che ha scritto.
  - **Niente in silenzio:** un ritocco che non trova niente, un oggetto che manca, un passaggio che non è nel registro, un giunto che l'apertura non ammette restano come sono scritti e vengono detti, col motivo.
  - **Il gesto dei disegni di Gio:** una linea dritta con tre valori (quanto è lunga, quanto gira, dove gira con un grafico lungo la linea, più gli spigoli in un punto). I grafici sono quelli dell'editor condiviso, con la continuità a ogni nodo e a ogni tratto (regola 3).
  - **Giunti esatti sul tratto:** il motore lavora su linee fitte e alla fine consegna `Stroke` con spine di Bézier entro 0,06 mm; al nodo la direzione è esatta, "a pari velocità" e "in curvatura" sono misurate nei test, la morbidezza del raccordo c'è, penna giù con una distanza disegna il raccordo da solo, i valori lungo la linea passano il giunto (`#26`).
  - **Passaggi in quattro posti (era S2b):** un registro aperto solo, e un comportamento dichiara dove agisce: linea, aperture, giunto, oggetto. I comportamenti del registro dei nodi che cambiano la forma valgono come passaggi di una linea così come sono. "Tira verso un lato" agisce in tre posti; "non si toccano" è un passaggio d'oggetto.
  - **La mappa delle variabili, con chi le ha volute (`#65`).** `src/core/grammatica/variabili.ts` è una tabella sola: ogni variabile delle cinque cose, in che sezione sta, il suo indirizzo, l'unità, il valore di partenza e chi l'ha voluta. Tre origini, mai mescolate: chiesta da Gio (con i numeri dei messaggi), letta dalle sue foto o dalle sue tavole annotate, proposta dell'agente (col motivo). I valori di partenza sono tutti scelte dell'agente con un criterio solo, "il valore che non fa niente", tranne due che vengono da Gio: grandezza 1 (`#50`) e nero su bianco (`#23`). Un test controlla che ogni indirizzo letto dal motore nei disegni abbia la sua riga e che i messaggi citati esistano in `INTENTO.md`. Anche ogni disegno dice chi ha scelto i suoi numeri (`src/composition/disegni/index.ts`): cercati sulle tracce della foto, ricalcati, o stimati a occhio dall'agente.
  - **Le parole, una per senso.** "Passo" è solo quello del Valore "a passi"; le voci dell'elenco Passaggi si chiamano passaggi anche nel codice. "Liscio" vuol dire sempre "stessa pendenza ai due lati": per la forma è la stessa direzione, e "a pari velocità" è il grado in più; per i valori lungo la linea la pendenza si misura già per millimetro di linea, quindi quel grado in più non esiste e la lista è più corta.
  - **Due aggiunte proposte dall'architettura dopo il prato, accettate dall'agente (Gio non le ha chieste):** un oggetto può avere *valori con un nome* (per esempio "larghezza"), letti una volta per copia e dati uguali a più posti, con un solo indirizzo da fuori (`valori/larghezza`): così due archi uno sotto l'altro restano larghi uguale anche quando la larghezza è a caso. E l'angolo del giunto si può misurare, oltre che dall'apertura e dal foglio, *dall'oggetto* che ha la regola: un disegno attaccato storto tiene il suo "in su".
  - **I disegni di Gio come dati** in `src/composition/disegni/`: cascata (regola A due volte, una specchiata, e regola B), fiore alto del prato, fila di fiori dalla regola, anemone fitto e rado, soffione, nastro ricalcato e dalla regola. Li ha scritti l'architettura; qui girano sul motore nuovo. I numeri dei fiori sono stati ricercati di nuovo sulle tracce delle foto: scarto medio 0,8 mm (fiore di sinistra), 1,3 (centrale), 2,3 (prato), 1,9 (fiore lungo, che prima era a occhio). Dopo il primo giro dei giudici: il fiore a occhielli è scritto come lo legge Gio (`#69`), due regole una dopo l'altra, occhiello e poi giro, invece di una regola sola che alterna; un giunto dichiarato liscio non fa mai un gomito (dove la linea ricalcata gira, è uno spigolo e lo dice; stelo, occhiello doppio e coda del fiore lungo sono lisci davvero, e per questo lo scarto sale da 0,9 a 1,9 mm); nella fila di fiori la testa ha una rientranza aperta invece di una punta che torna indietro; nell'anemone i viticci ondeggiano due o tre volte, ognuno un po' a modo suo.
  - **Limiti di oggi, detti chiari.** Gli steli dei fiori a occhielli sono archi e quelli di Gio fanno una S; le teste hanno sempre un occhiello e un giro (quelle di Gio nel prato ne hanno da due a quattro); baffi e puntino del fiore lungo sono a occhio; le scale delle foto sono stimate. La continuità "liscio in curvatura" a un punto di forma è quella di Hobby (quasi esatta, non esatta). Una linea non sa ancora tornare su un punto preciso. Il prato intero dell'architettura (festone, cuspidi, fiori) non è ancora qui: il giudice Realismo ha già detto che gli steli si aprono a ventaglio invece di salire lunghi e paralleli, e che i nastri dalla regola sono ancora lontani (groviglio fermo, gomiti tondi); entrano quando l'architettura li ha corretti. `objects.ts`, `pieces.ts` e la pagina di prova sono ancora quelli di prima: si tolgono e si rifanno nel prossimo pezzo.
  - **La regola del nastro, detta da Gio (`#74`).** Le linee del nastro non si intersecano molto, tra loro c'è "una sorta di offset" ragionato, e l'ordine delle pieghe è a caso. Il nastro dalla regola che c'è oggi fa il contrario: fissa l'ordine delle pieghe e non guarda le linee già tracciate. Va rifatto così: pieghe scelte a caso, e un passaggio d'oggetto che tiene ogni pezzo nuovo a una distanza scelta dalle linee già disegnate (parente di "non si toccano", che oggi guarda solo le teste). Lo progetta l'architettura, che ha ricevuto le stesse parole; il motore ha già il posto dove metterlo. L'architettura l'ha provato nel suo prototipo (ramo `claude/project-thread-3rlqaw`, commit `13846af`, tavola 7b) con tre cose ancora da portare nel motore: "Tiene le distanze" (il passaggio "non si toccano" che guarda anche le linee, con un margine in mm: 4 mm per il nastro), un tentativo che ritira tutti i dadi della copia e non solo i numeri, e "Arriva a" (una regola può mandare ogni copia a un'apertura con una certa etichetta: serve a far avanzare il nastro, agli archi tra le cuspidi, al ritorno su un punto). Sono proposte dell'architettura, non parole di Gio.
  - Verifiche: `tests/grammatica.test.ts` (46, le regole della logica), `tests/grammatica-disegni.test.ts` (21: i disegni, i giunti lisci senza gomiti, la mappa delle variabili) e `tests/grammatica-impronte.test.ts` (29: l'impronta di ogni disegno su tre semi e di ogni pezzo delle librerie da solo; cambiare di un centesimo la lunghezza dello Stelo fa fallire un test). Immagine accanto alle foto su Drive, in [`HAND / compositore_S2_modello`](https://drive.google.com/drive/folders/1SMYLEFL2W96nUuziQsNOG44wRl5Kj4tc): [`S2_motore_accanto_alle_foto_secondo_giro.png`](https://drive.google.com/file/d/1VfUQbY72r5ncqDNIy184K8G1o3M_fEw6/view) (dopo le correzioni chieste dai giudici; la prima versione è [`S2_motore_nuovo_accanto_alle_foto.png`](https://drive.google.com/file/d/1I4h08Zd14GZb_ne0YxAesElwtFdUbWRS/view)).
- **S2 mappa, secondo pezzo · La pagina come mappa (da fare).** Nodi e clic sul disegno sopra il motore nuovo: una scheda per ogni cosa con le stesse sezioni, il giunto sul filo, lo stesso controllo del Valore ovunque con unità, indirizzo e da dove viene il valore (da Gio col numero del messaggio, dalle foto, o scelta dell'agente col motivo), legenda delle cinque cose, numeri delle aperture sul disegno, avviso "cambia tutte le N copie". Nella stessa PR si tolgono `objects.ts`, `pieces.ts` e i cinque comportamenti doppi, e i loro test si riscrivono sul motore nuovo: la rete di 25 casi di `tests/object-fingerprints.test.ts` è l'elenco di ciò che deve restare possibile.
- **S2a · Un solo punto d'ingresso, comportamenti dentro il modello, niente rimpicciolimento (fatto).**
  - `src/core/index.ts` esporta tutto il modello: oggetti, pezzi base, registro delle curve e registro dei comportamenti. Prima curve e comportamenti si importavano a parte.
  - I comportamenti del registro aperto (`#52`) sono passaggi sulla linea di un oggetto (`behaviors`, facoltativo su ogni linea in `objects.ts`: senza, niente cambia). Il motore li applica a ogni copia, sul foglio, dopo la variazione e prima del giunto: l'estremo attaccato non si sposta mai e la scala resta 1:1. Un comportamento nuovo che cambia la forma della linea, registrato domani, compare da solo, come le famiglie di curve.
  - **Limite di oggi, detto chiaro.** Gio ha chiesto comportamenti "nei nodi" (`#52`) e regole "for the line and for the junction" (`#2`). Oggi il modello ha un posto solo per i comportamenti sulla linea. Un comportamento nuovo per un giunto, un attacco o le aperture si può registrare, ma non ha ancora un punto in cui agire: lì si usano solo le regole, i giunti e la variazione degli oggetti. Dare un posto anche a giunti e aperture è S2b. Un test descrive questo limite, così non si dimentica.
  - I tipi dei comportamenti sono quelli degli oggetti: `VariationParamSpec` è `VariationSpec`, `BehaviorOpening` estende `OpeningMetadata`. Non ci sono più due descrizioni della stessa cosa.
  - Sulla linea si propongono i comportamenti che cambiano la forma (categorie `geometry`, `field`, `custom`: oggi "piega verso un lato", "segue un campo", "trasforma la linea"). "Piega verso un lato" è stato corretto dopo il primo giro dei giudici: prima schiacciava riccioli e uncini in punte, ora ogni pezzo della linea tiene la sua curva e tutta la linea si inclina in modo continuo (un test misura che non nascono punte, in tutte le direzioni). Gli altri cinque del registro rifanno cose che il modello ha già: `opening-filter` è la regola, `radial-fan` è la corona di aperture, `instance-variation` è la variazione, `continuity-enforcer` è il giunto, `head-collision-tag` sono le teste di S5. Restano nel registro, non toccati; se toglierli o riscriverli sopra il modello si decide in S2b, con l'elenco dei tagli.
  - Regola dei Tralicci: un comportamento che non è più nel registro, una formula sbagliata o un comportamento che non cambia la linea restano dove sono, in rosso, col motivo. Un comportamento che restituisce una linea rotta viene scartato con un avviso e la linea tiene la sua forma.
  - Nella pagina di prova la sezione "Comportamenti" sta dentro la forma della linea, uguale nelle tre interfacce: aggiungi, accendi o spegni, sposta prima o dopo, togli, cambia i valori. Nel riquadro della forma la linea di partenza resta tratteggiata. Nei nodi una scatola che cresce fa posto: quelle sotto scendono.
  - La catena annidata dello Studio non rimpicciolisce più: tutti i moduli sono lunghi 42 mm (prima 42, 37, 32, 27). Un fattore diverso si sceglie solo dal nuovo cursore "Scale per Repetition", che parte da 1,00 (`src/composition/nestedChain.ts`).
  - Costo: ogni comportamento si ricalcola a ogni ridisegno per ogni copia. Nella pagina di prova, con l'anemone: un ridisegno costa circa 17 ms senza comportamenti, 80 ms con tre sul viticcio, 240 ms con sei (misurato il 16/12, nelle tre interfacce). Cresce più che in proporzione perché ogni passaggio riadatta la linea con fino al doppio dei pezzi: da sistemare in S2b.
  - Verifiche: `tests/one-model.test.ts` (14 test: un solo punto d'ingresso, registro aperto, disegno identico senza comportamenti, giunti fermi anche per una linea appesa dalla fine, ordine dei passaggi, scelte non valide col motivo, salvataggio, 1:1 su A dentro A dentro A e sulla catena dello Studio). Impronte delle scene, delle penne e dell'anemone invariate. Immagini su Drive [`HAND / compositore_S2_modello`](https://drive.google.com/drive/folders/1SMYLEFL2W96nUuziQsNOG44wRl5Kj4tc).
- **S2b · Un posto per giunti e aperture, una sola versione di catena e di teste (da fare).** Un punto del modello dove un comportamento del registro può agire su un giunto e sulle aperture, non solo sulla linea (`#52`, `#2`). Prima di togliere i cinque comportamenti doppi, la pagina deve offrire quello che fanno: oggi "Quali" propone solo tutte, pari e dispari (manca "una ogni N"), e la continuità dei valori al giunto (`#26`) non si raggiunge. Poi `composeModuleChain` di `graph.ts` e le tre versioni dell'anti-sovrapposizione delle teste, riportate sul modello degli oggetti; elenco dei tagli col motivo. Le impronte delle scene devono restare uguali, oppure cambiare con spiegazione e immagini.
- **S2c · Note dei giudici su S1 (da fare).** Partenze dei viticci non tutte alla stessa distanza e lunghezze non uniformi (più corti che lunghi, come nella foto), niente fasci paralleli; tremolio liscio sulle linee con molti punti; nomi italiani per i parametri delle famiglie di curve e per gli errori delle formule; parole "attacco" e "stacco" del menu Penna; numerazione delle aperture, se Gio la vuole diversa.

*Fatto quando:* un solo modello esportato da `src/core/index.ts`; le impronte delle scene invariate, oppure cambiate con spiegazione e immagini; l'anemone di S1 identico prima e dopo; la catena annidata dello Studio non rimpicciolisce più a ogni ripetizione, oppure è tolta (oggi `compositionView.ts` accorcia ogni modulo con `len = Math.max(22, 42 - i*5)`, contro `#50`).

**S3 · Gli altri disegni di Gio, con gli stessi pezzi · Claude**
- La raggiera dopo il puntino e il nastro che alterna curve lisce e spigoli (`23.14_#2`), gli archi a cuspide con steli e teste-nuvola che non si toccano (`23.15`), la cascata di loop con i tre baffi (`23.15_#2`, `#3`).
- Servono a provare che i pezzi bastano. Ogni volta che un disegno chiede qualcosa che manca, quel qualcosa diventa un pezzo base o un comportamento nel registro.
- Ogni disegno si verifica a vista: immagine accanto alla foto su Drive `HAND`. Se il gesto è suo lo dice Gio.

*Fatto quando:* i cinque disegni esistono come oggetti costruiti dai pezzi, con i confronti su Drive, e Gio ha detto sì o cosa cambiare.

**S4 · L'editor dei segni nello Studio · Antigravity (UI), Claude (motore e revisione)**
- L'interfaccia che Gio ha scelto in S1 diventa la vista dello Studio. Se ne sceglie più di una, convivono sullo stesso oggetto.
- Dall'app, senza leggere codice, Gio crea un oggetto da zero, gli dà un nome, mette punti e aperture, sceglie la continuità a ogni giunto, scrive le regole, annida, sceglie la famiglia di curve (formule comprese) e aggiunge comportamenti ai nodi.
- Chiaro vuol dire ordinato e leggibile, non nascosto: i controlli si organizzano per sezioni, non si tolgono.
- Ogni grafico lungo la linea rispetta la regola 3 sulla continuità.
- La vista color-code dello Studio copre anche l'editor: ogni controllo dichiara se l'ha chiesto Gio o se è una proposta dell'agente, e perché (`#4`, `#23`).

*Fatto quando:* Gio ricostruisce uno dei suoi disegni da zero nello Studio, e la verifica a vista è allegata alla PR.

**S5 · Compositore di scene · Claude**
- Regole tra oggetti interi (`#1`): da dove cresce ogni oggetto, quali parti non si possono sovrapporre (le "teste"). Il resto delle regole di piantumazione arriva quando Gio le porta, "a seconda di cosa mi viene in mente" (`#23`).
- Le scene diventano dati (oggetti più regole) invece di 3.000 righe di coordinate scritte a mano.
- Le scene di oggi (`abstract-bw-study`, `meadow`) sono tratti staccati e fiori da clip-art. I disegni di Gio sono una linea fine e continua, con anelli e stacchi di penna (`#1`): le scene nuove partono da lì.
- I fiori decorativi di `botanical.ts` non li ha chiesti Gio. Archiviarli, oppure rifarli come esempi costruiti con i pezzi base, è una scelta di gusto e la fa Gio (sezione 4). Un fiore in hand è un oggetto che Gio costruisce, non una specie botanica.

*Fatto quando:* una scena astratta in nero su bianco composta da oggetti di Gio, con le due regole di `#1` attive e visibili, e le scene preset rimaste passano da dati.

### Filone T · Tratto

*Guida: thread "Guidare il progetto Tratto". Riscritto il 16/12 dopo aver riletto [`INTENTO.md`](INTENTO.md): la prima versione tagliava cose che Gio ha chiesto. Qui non si mette da parte nessuna penna (`#11`, `#15`, `#18`), non si nasconde nessun parametro (`#43`, `#46`) e non si aspettano le scansioni di Gio per correggere (`#42`).*

**T0 · Rete di sicurezza delle penne · Claude · fatta**
- `tests/pen-fingerprints.test.ts`: 4 tratti di prova fissi (retta, esse, occhiello, gomiti) per ognuna delle 30 penne, con l'impronta di contorni e pixel. Se un motore cambia anche un solo pixel il test dice quale penna e quale tratto.
- `tools/render/`: `node tools/render/render.mjs --pens <id> --zoom 1,4` salva i PNG degli stessi tratti a 1× e 4× senza aprire lo Studio. Serve a guardare ogni modifica (regola 5).
- I 9 valori di larghezza marcati "measured" senza scansione sono tornati "hypothesis".

**T1 · Confronto con la penna vera e correzione, una famiglia alla volta · Claude** (`#17`, `#31`, `#42`)
- Per ogni famiglia: tavola con il tratto simulato a 1× e 4× accanto a foto o scansioni della stessa penna o di penne simili, elenco dei difetti visibili, correzione nel motore, tavola prima/dopo su Drive `HAND`.
- Tutte le famiglie, in quest'ordine, con i difetti già visti dal giudice del Realismo su `main` (immagini in Drive `HAND / giudice_realismo`):
  1. **Woody** (bagnato, secco, di lato): manicotto grigio sfumato attorno a un nucleo a coriandoli; grana che non segue la carta.
  2. **Gessi** (pastello morbido, Conté): stessa grana a coriandoli; pallini grigi tondi a 4×.
  3. **Carboncino e grafite**: pallini grigi tondi nel carboncino; la grafite esce nera come inchiostro.
  4. **Pennelli** (Pocket Brush, 36 setole, Sailor fude, sumi): bordi a poligono e linea fantasma.
  5. **Bic**: grumi come perline fuori dalla linea.
  6. **Punte fini** (308, Lumocolor): reggono a 1×, da verificare a 4×.
  7. **Pennini** (broad, pointed flex, architect, quill, bambù, Kakimori, Parallel, tiralinee): buco esagonale bianco nel pointed flex, righe del Kakimori.
  8. **Grafici e sperimentali** (quilted, hybrid grain, hatch, stipple, bulino, multipass, nastro 3D, skeletal): confronto con stampe e incisioni vere dove ha senso.
- Prima di correggere una famiglia: 2–3 foto o scansioni della stessa penna o di penne simili in Drive `HAND / riferimenti_penne`, con la fonte, affiancate al render alla stessa scala in mm.
- I numeri fissi che decidono l'aspetto diventano parametri mentre si corregge (`#43`); "Rompi la penna" deve allargare anche i cursori della carta.
- Ogni correzione resta parametrica: nessun look fissato a mano, i nuovi comportamenti sono parametri in più (regola 1).
- Finché non ci sono le scansioni di Gio valgono foto di penne uguali o simili, e la tavola lo dichiara.
- **Stato Woody (16/12): corretto in due giri, senza foto di confronto.** Il bagnato non è più un alone sfumato: ora è il pastello secco con sopra l'acqua del pennello. Il pennello è un secondo gesto che non ricalca la linea: devia da un lato e dall'altro e cambia larghezza, quindi la velatura non è mai una fascia a spessore costante. Il pigmento esce dalla cera e resta dentro l'acqua, e dove asciuga resta una riga sottile più scura. Senza acqua è identico al Woody secco, pixel per pixel. Secco e di lato: la cera si rompe sulla grana della carta in scaglie dai bordi netti, con buchi a forma di grana, e il tratto di lato non finisce più con un taglio tondo. Tredici parametri nuovi con cursore nel laboratorio del tratto, tutti marcati "ipotesi". Tavole prima/dopo in Drive `HAND / tratto_woody`. **Manca ancora (`#42` resta aperto):** il confronto affiancato con foto o scansioni di un Woody vero o di pastelli simili. Il limite è tecnico: da questa sessione non si scaricano immagini dal web. Vanno bene foto di chiunque, non solo di Gio, messe in `HAND / riferimenti_penne` con la fonte. I valori di serie dell'acqua sono scelti a occhio.

*Fatto quando:* per ogni famiglia i giudici del Realismo non trovano più i difetti della regola 5 a 4×, e Gio ha visto la tavola.

**T2 · Vedere tutti i passaggi dal vettore al raster · Claude (motore), Antigravity (Studio)** (`#44`, `#46`, `#47`)
- Prende il posto della scheda "Proposals" nello Studio, e le cinque proposte A–E restano tutte visibili dentro la nuova vista, ognuna con i suoi passaggi (`#15`). Per ogni approccio (non per ogni penna) mostra tutti i passaggi in ordine: spina, campionamento, mano sintetica (pressione, velocità, inclinazione), forma della punta, deposito, carta, acqua, immagine finale. A ogni passaggio si vedono le variabili che agiscono lì, con il loro valore.
- I parametri restano tutti, raggruppati per quello che fanno alla linea e con nomi semplici in italiano (oggi "Hobby 1986", "Plamondon", "LER RMS").
- La differenza tra B e D in parole semplici: **D è l'ossatura, B è la materia.** D dice che ogni tratto nasce da una sola linea d'asse e può uscire in due modi, pulito (vettore) o ricco (raster). B è il modo ricco: simula cera, acqua, setole e carta. Non sono alternative: B vive dentro D. Lo stesso tratto fatto nei due modi lo mostra.

*Fatto quando:* Gio apre la vista, sceglie un approccio e vede ogni passaggio con le sue variabili senza leggere codice.

**T3 · Un motore comune, dietro le quinte · Claude**
- Un'interfaccia comune per i motori e un registro al posto dello `switch` di 335 righe nel renderer; funzioni matematiche e di rasterizzazione condivise (oggi `clamp` esiste in 38 copie che si comportano in due modi).
- Non toglie niente: tutte le 30 penne, tutti i 57 parametri e "Rompi la penna" restano dove sono (regola 8). Aggiungere una penna nuova diventa un file e una riga nel registro.

*Fatto quando:* le impronte di T0 sono identiche al pixel prima e dopo.

**T4 · Disegnare in modo fluido · Claude (motore), Antigravity (Studio)**
- Mentre trascini un cursore vedi subito un'anteprima veloce; la grana fisica completa si calcola al rilascio.
- Obiettivo: nessun cursore sopra i 100 ms durante il trascinamento. Oggi i 4 tratti di prova a 1× costano circa 2,0 s al Woody di lato, 2,2 s al gesso morbido e 2,6 s al Conté (misurato il 16/12 con `tools/render`). La correzione del Woody ha aggiunto fisica e quindi tempo: per gli stessi 4 tratti il bagnato passa da circa 1,0 a 1,5–2,1 s a 1× e da circa 4,3 a 5,1 s a 4×; il secco a 4× da circa 1,9 a 2,9 s; il lato a 4× da circa 6,5 a 7,2 s.

*Fatto quando:* tempi misurati e scritti nella PR, prova a mano nel browser.

**T5 · Taratura sulle scansioni di Gio · parte quando Gio stampa e scansiona**
- Un foglio di tratti di prova per penna, scansionato a 1200 dpi sul vetro, in PNG o TIFF, più un foglio bianco della stessa carta (protocollo del vecchio progetto Segno). I gessi non sono nel kit di stampa: serve una pagina apposta.
- Script di lettura in `tools/capture/`: raddrizza, toglie il magenta, misura spessori, bordi e profili.
- I valori passano da "hypothesis" a "measured" solo con un confronto scansione/render affiancato.

*Fatto quando:* per ogni penna che Gio ha scansionato c'è un confronto che lui approva.

### Dopo i due filoni
- **Scrittura e font · ⏸ in attesa della domanda 2.** Usa l'editor dei segni (S1–S4) e le penne tarate (T5). Il metodo, contorno scansionato o asse più penna simulata, lo sceglie Gio.
- **Ponte verso Rhino/Grasshopper · non ora.** Gio (`#20`): "for now work bounded only by custom code ignore other program boundaries"; per l'uscita bastano raster, PDF e SVG. Si riprende quando lo chiede lui.
- **GPU (Proposta E):** solo se una scena reale misurata va sotto i tempi di T4. Per ora no.

### Come si lavora in ogni wave
Una wave si spezza in PR piccole, una per argomento, ognuna con cosa cambia, come è stata verificata (test, impronte, PNG) e cosa resta. Claude usa subagenti in parallelo dentro una wave quando i pezzi sono indipendenti, per esempio un gruppo di motori per subagente in T1, e prima di aprire la PR fa rileggere il diff a un revisore con occhi nuovi. Antigravity rivede le PR di Claude, Claude rivede quelle di Antigravity: nessuno approva il proprio codice. Alla fine di ogni wave si aggiorna questo file e, solo dopo la verifica a vista, `gh-pages`.

Ordine consigliato: Wave 0 (per il tratto è T0), poi S1 e T1 in parallelo, poi S2–S3 insieme a T2–T4, poi S4 e S5. T5 parte quando Gio stampa e scansiona, perché richiede tempo suo.

---

## 3. Decisioni

| Data | Decisione | Chi | Stato | Perché |
|---|---|---|---|---|
| 15/12/2026 | Un solo `PIANO.md`, codice via PR rivista dall'altro agente, media su Drive `HAND` | Gio | decisa | repo ordinato, revisione incrociata, git leggero |
| 15/12/2026 | Zone: Antigravity = Studio/UI, verifiche nel browser, `gh-pages`, kit PDF e font; Claude = nucleo e architettura, Drive, revisione | Gio | decisa | non pestarsi i piedi |
| 15/12/2026 | Wave 2 originale (`gioMotifs`, `objectsView`) in pausa fino alla review | Gio | decisa | consolidare prima di aggiungere |
| 15/12/2026 | Una spina comune per vettore e raster (Proposta D), fisica solo dove conta la texture (B) | Claude | proposta | è l'idea del vecchio A2 |
| 16/12/2026 | Lavorare su due filoni separati: editor dei segni e tratto | Gio | decisa | richiesta diretta |
| 16/12/2026 | Uscite: raster, PDF, SVG. Niente Rhino/Grasshopper per ora | Gio | decisa | "niente di troppo coomplicato per ora" (`#75`); `#20` |
| 16/12/2026 | Filone S riscritto sulle parole di `INTENTO.md`: pezzi base invece di ricette, interfaccia diretta e anche a blocchi/nodi con varianti da provare, nessun taglio a ciò che Gio ha chiesto | Claude | in corso | la review del Round 1 contraddiceva `#2`, `#4`, `#26`, `#50`, `#52` |
| 16/12/2026 | Prima una cosa da vedere (l'anemone dai pezzi base), poi il riordino del motore | Claude | in corso | il riordino segue l'uso vero; Gio chiede spesso "dove posso vedere" (`#28`, `#40`) |
| 16/12/2026 | Le tre interfacce di prova usano lo stesso stato e lo stesso elenco di controlli; cambia solo come sono disposti | Claude | in corso | così Gio confronta il modo di lavorare e non tre programmi diversi, e nessuna interfaccia ha meno controlli delle altre (`#4`) |
| 16/12/2026 | I comportamenti ai nodi sono passaggi sulla linea di un oggetto, applicati sul foglio a ogni copia; aperture, regole, giunti e variazione restano del modello degli oggetti | Claude | in corso | `#52` chiede un posto dove aggiungere comportamenti, non un secondo modello; un comportamento non può staccare un giunto né cambiare la scala (`#50`) |
| 16/12/2026 | Le impronte dei test sono sui dati (`Stroke`), le immagini restano la verifica a vista | Claude | in corso | in Node non c'è una tela; regola 5 |
| 16/12/2026 | Contratto tra i filoni = tipo `Stroke`; piano a wave della sezione 2 | Claude | proposta | i due filoni avanzano senza aspettarsi |
| 16/12/2026 | Il filone delle penne si chiama "Tratto" | Gio | decisa | scelta sua tra tre nomi |
| 16/12/2026 | Le guide dei due filoni vanno avanti in autonomia; cinque giudici (Uso, Potenza, Realismo, Intento, Ordine) valutano ogni pezzo | Gio | decisa | richiesta diretta |
| 16/12/2026 | Tratto: tutte le 30 penne restano visibili e tutti i parametri restano raggiungibili; i gessi contano quanto le 4 penne vere | Gio | decisa | `INTENTO.md` `#15`, `#18`, `#20`, `#43`, `#46` |
| 16/12/2026 | Tratto: le penne si correggono subito, per famiglia, contro foto di penne uguali o simili; le scansioni di Gio servono dopo per la taratura fine | Claude | proposta | è quello che chiede `#42`; sostituisce "nessuna taratura prima delle scansioni" |
| 16/12/2026 | Uscita del tratto: raster (più PDF/SVG semplici), senza vincoli di altri programmi per ora | Gio | decisa | `INTENTO.md` `#20` |

---

## 4. Domande per Gio

Dalla review del Round 1. Ognuna sblocca una wave. Alle domande 3 e 4 rispondono già le parole di Gio.

Il filone S non ha domande che lo bloccano. Alla prima ha risposto Gio il 16/12 (`#65`: nodi, e anche clic sul disegno; vedi lo stato di S2). Ne resta una aperta, senza fretta: prima di S5, se i fiori decorativi di oggi (`botanical.ts`) si archiviano o si rifanno come esempi costruiti con i pezzi base. Un dettaglio utile ma non urgente: il formato del foglio della foto `23.14` (A5 o A4), per fissare le misure dell'anemone.

1. **Penne (per T1 e T5).** Risposto: nessuna penna viene messa da parte, i gessi contano quanto le penne vere, la Bic resta (`#20`). Restano solo due dettagli, senza fretta: quali larghezze del 308 hai, e se il Lumocolor è il 318 o il 348.
2. **Font (sblocca Scrittura).** Dal contorno vero scansionato, oppure dalla linea d'asse più una penna simulata?
3. **Fiori: risolta.** Un fiore in hand è un oggetto che Gio costruisce con i pezzi base (`#1`, `#2`); non serve scegliere tra "gesto" e "botanica". La geometria botanica esatta resta nel vecchio progetto Alberi.
4. **Rhino/Grasshopper: risolta, non ora.** Gio: "for now work bounded only by custom code ignore other program boundaries" (`#20`), e il 16/12: per l'uscita bastano raster, PDF e SVG, "niente di troppo coomplicato per ora" (`#75`).
5. **Prova delle penne su carta (sblocca T5).** Quando riesci a stampare, disegnare e scansionare un foglio di tratti di prova per penna? Non blocca T1–T4.

---

## 5. Riferimenti

- **Foto dei disegni:** [`HAND / foto_disegni`](https://drive.google.com/drive/folders/1mH-0BpOD9pajOfcgMp_FpifEFlIRy_pb)

| Foto | Cosa c'è da imparare |
|---|---|
| [`23.14.jpg`](https://drive.google.com/file/d/1uHAOfLjLORMakJn2VqrrL3Y6hW4biNKo/view) | 2 anemoni: 15–22 viticci sinuosi da un puntino centrale, anello vuoto di 2–3 mm, riccioli occasionali |
| [`23.14_#2.jpg`](https://drive.google.com/file/d/1V-xTgTjpuxRcPKn23i3KWu1uiRSHoR3_/view) | stelo, puntino, stacco, raggiera dritta; sotto, un nastro corsivo che alterna loop G2 e gomiti G0 |
| [`23.15.jpg`](https://drive.google.com/file/d/1uZ8GaFYcd3GfN0GsD-7jbjV24HrPhuS1/view) | archi uniti a cuspidi G0, steli a quote sfalsate dopo un micro-stacco, teste-nuvola che non si toccano |
| [`23.15_#2.jpg`](https://drive.google.com/file/d/1VkcmTvKx6MEa8Qd47mlFOTXUt_k9wGc-/view) | dettaglio: cascata di loop da 3 steli, loop a "e", puntino, stacco, 3 baffi a ventaglio |
| [`23.15_#3.jpg`](https://drive.google.com/file/d/1y8nq65HJ9AfY5W4bLK1ATQMgxK7DShSy/view) | lo stesso foglio intero |

- **Preview pubbliche** (`gh-pages`, ancora pre-Wave 1): [hub](https://inamorom.github.io/hand/) · [Studio](https://inamorom.github.io/hand/tratto_lab.html) · [pipeline](https://inamorom.github.io/hand/pipeline.html)
- **Teoria nel repo:** [`curve-theory.md`](docs/references/curve-theory.md) · [`curve-generation-research.md`](docs/references/curve-generation-research.md) · [`tratto-experiments.md`](docs/references/tratto-experiments.md)
- **Archivi su Drive, sola lettura:** [`1RF - 2611 - segno`](https://drive.google.com/drive/folders/16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt) · [`1AA - vegetali`](https://drive.google.com/drive/folders/1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW) · [`Fiori e visione animale`](https://drive.google.com/drive/folders/1acE5uichkmCBD08q5XVf-jQwSWShnj3L) · [`tralicci alta tensione`](https://drive.google.com/drive/folders/1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y)
- **PC di Gio:** `C:\Users\giova\raccolta progetti personali`, leggibile solo quando il PC è acceso e Gio approva la cartella.
