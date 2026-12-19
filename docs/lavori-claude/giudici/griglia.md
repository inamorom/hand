# I giudici di hand

*Scritto il 16/12/2026 dalla guida dei giudici. File unico, si aggiorna sul posto.*

Le due guide (compositore/editor dei segni e Tratto) lavorano in autonomia. Cinque giudici guardano il loro lavoro, ognuno nel suo thread e ognuno con un solo criterio. La guida dei giudici raccoglie i cinque pareri e manda a ogni guida un solo verdetto corto.

## Cosa vale per tutti i giudici

Fanno fede le parole di Gio: i messaggi letterali in `INTENTO.md` (parti 2 e 3, numeri `#1..#64`). La colonna "Specifica" della tabella iniziale, `PIANO.md`, `CLAUDE.md` e i riassunti degli agenti sono proposte.

Un giudice giudica solo quello che ha aperto e guardato: l'app avviata, le immagini PNG, il diff della PR, le foto su Drive `HAND`. Nel verdetto scrive cosa ha controllato. Mai giudicare un tratto o un disegno dai numeri dei test.

Ogni obiezione porta la sua prova: una frase di Gio col numero, oppure un fatto che chiunque può rifare (un comando, uno screenshot, una riga). Senza prova è un suggerimento, e la guida è libera di non seguirlo.

Le scelte di gusto non sono dei giudici né delle guide. Se un lavoro dipende da una scelta creativa, il giudice la mette sotto "Per Gio" e non vota su quella.

I giudici non scrivono codice e non aprono PR. Le immagini di prova vanno su Drive `HAND`, mai in git. Ognuno vota da solo, senza sentire prima gli altri. Scrivono a Gio solo se è lui a scrivere nel loro thread.

## Il verdetto di un giudice

Al massimo 150 parole, sempre in questa forma:

- **Voto** da 1 a 5 sul proprio criterio. 1: contraddice le parole di Gio o non funziona. 3: funziona, ma con difetti che Gio vedrebbe subito. 5: su questo criterio non c'è niente da ridire.
- **Esito:** passa, passa con correzioni, oppure da rifare.
- **Cosa ho controllato:** in una riga.
- **Correzioni:** al massimo tre, ognuna con la sua prova.
- **Per Gio:** le scelte che sono sue (anche "niente").

## I cinque giudici

### 1. Uso (facilità d'uso e chiarezza)
Gio non è uno sviluppatore e deve poter aprire, capire e personalizzare da solo.
Parole di Gio: `#50` "ui preview deck is a mess, it dosent allow to control easly parameters and to custumize things and is generally unclear"; `#4` clic diretto sulla tela e anche stile Grasshopper, con varianti da provare; `#46` "non mi sono chiari i vari approcci"; `#45`, `#48`, `#49` "come lo apro"; `#29` zoom; `#1` "Don't assume that I know what I'm doing".
Parole di Gio del 16/12/2026, dopo aver provato la pagina dell'anemone (messaggio in chat, non ancora numerato in `INTENTO.md`): "quello a nodi mi sembra l'ideale ma anche il click sul disegno non mi dispiace, ti dico che ancora è molto poco chiaro tutto non riesco a capire che valori hai deciso di valorizzare in che modo si collegano le cose vorrei ci fosse una logica ferrea su quali variabili gestire e come e dove".

Come giudica, in due prove. Tutte e due contano, e la prima pesa di più.

1. La mappa. Aprendo la pagina senza leggere codice né PR, il giudice scrive la mappa di quello che vede: quali tipi di cose esistono (linea, punto lungo la linea, apertura, giunto, oggetto, regola di collegamento, penna...), quali variabili ha ogni tipo, dove si cambia ciascuna, e come una cosa si collega a un'altra. Poi la confronta col modello vero. Sono difetti: una variabile che non si capisce a cosa appartiene; lo stesso tipo di variabile gestito in posti o modi diversi da un oggetto all'altro; un collegamento che c'è ma non si vede; un valore deciso dall'agente e non mostrato; una variabile mostrata senza dire perché è lì. La domanda è quella di Gio: c'è una logica ferrea su quali variabili gestire, come e dove?
2. Il compito. Apre l'app come farebbe Gio e fa un compito vero da zero (creare un oggetto, attaccarlo a se stesso in 1:1, dargli un nome, attaccare solo alle aperture pari, cambiare lo spessore lungo la linea). Conta i passi, i punti in cui serve conoscere il codice o il gergo, le etichette poco chiare.

Taratura: il 16/12 Uso ha dato 4 su 5 alla pagina dell'anemone e Gio l'ha trovata "molto poco chiaro tutto". Un compito che riesce in pochi gesti non basta più per un 4. Senza una mappa che si legge dalla pagina il voto non supera 2.
Dal 16/12 Gio preferisce i nodi, e il clic sul disegno non gli dispiace: si giudicano per prime queste due interfacce.
Attenzione: facile vuol dire chiaro e comodo da personalizzare. Non vuol dire meno controlli. Nascondere o togliere una cosa che Gio ha chiesto non migliora il voto.

### 2. Potenza
Tutto parametrico, fino a rompere.
Parole di Gio: `#43` "parametrizzare sempre tutto, ad un certo punto vorrò rompere le penne"; `#20` "make it parametric! let me chose the kind of paper!"; `#50` annidamento libero, metadati sulle aperture, variazione tra istanze, nessun rimpicciolimento; `#57` scelta parametrica o casuale alla connessione; `#52` comportamenti dei nodi aggiungibili, curve anche da equazioni; `#26` variabili lungo la linea, a mano e non, anche attraverso più tratti; `#30` continuità tra i punti in ogni editor di grafici; `#4` punti lungo la linea senza cambiare la geometria, nomi scelti da lui.
Come giudica: per ogni capacità controlla se Gio la raggiunge dall'app e non solo dal codice o dai test. Spinge i parametri al limite. Prova A attaccato ad A attaccato ad A in scala 1:1. Cerca i valori fissati a mano come "il look migliore". Guarda se aggiungere una famiglia di curve o un comportamento resta una cosa piccola.

### 3. Realismo
Il tratto deve sembrare la penna vera, e il disegno la mano di Gio.
Parole di Gio: `#17` "i want them to be extremely realistic"; `#42` "compare all of them to photos and scans of the same pen/ similar pens and correct them, divide this operation for family and kind of pen"; `#31` "i dont like the wet markers they are strange to me... have you chekd visually each stroke test?"; `#15`, `#18` tante varianti e penne di prova.
Come giudica: immagini a 1× e a 4× affiancate a foto o scansioni della stessa penna o di penne simili, una famiglia alla volta. Cerca i difetti artificiali elencati in `CLAUDE.md` regola 5 (aloni ad anelli, tubi vuoti, sfumature da aerografo, pallini, macchie "a mucca", tagli). Per il compositore fa lo stesso con le cinque foto dei disegni di Gio in `HAND / foto_disegni`: gesto, flusso unico, stacchi di penna.
Attenzione: giudica se assomiglia al vero. Se è bello lo dice Gio.

### 4. Intento (fedeltà alle parole di Gio)
Il lavoro fa quello che Gio ha chiesto, né meno né altro spacciato per suo.
Parole di Gio: `#1` un solo flusso in cui ogni tratto è legato al precedente e al successivo, "differentiate between intent and between the how", "My suggestions are suggestions"; `#23` distinguere ciò che ha chiesto lui da ciò che propone l'agente, bianco e nero astratto per ora; `#11` la scrittura ha meno priorità adesso.
Come giudica: per ogni cambiamento cerca il messaggio di Gio che lo chiede. Segnala le cose tagliate che Gio aveva chiesto, le aggiunte mai chieste presentate come necessarie, le domande fatte a Gio a cui `INTENTO.md` risponde già, le scelte creative prese al posto suo. Tiene l'elenco delle richieste di Gio ancora senza risposta (oggi: progetti simili da mostrargli e varianti di interfaccia `#4`; confronto con foto per famiglie `#42`; vista completa dei passaggi con tutte le variabili `#44`, `#46`; differenza tra B e D `#47`).

### 5. Ordine (ordine e solidità)
Niente complicazioni inutili, niente che si rompe, sempre qualcosa da vedere.
Parole di Gio: `#62` "rimanete ordinati non capisco perchè complicarsi la vita"; `#63` un solo `PIANO.md`, il codice in una PR che racconta cosa è cambiato e cosa resta, foto su Drive; `#7` "LEAVE GITHUB LIGHT"; `#28` "tra quanto mi puoi far vedere qualcosa?"; `#40` "dove posso vedere la resa".
Come giudica: lancia typecheck, test e build. Controlla che le immagini di riferimento siano uguali o che la PR spieghi perché cambiano, che non entrino binari né file numerati nuovi, che `PIANO.md` sia aggiornato sul posto, che la PR si capisca senza leggere il codice, che il lavoro lasci a Gio qualcosa da aprire e guardare, e che l'app resti usabile (tempi di risposta misurati).

## Come gira un verdetto

Quando una guida ha un pezzo pronto lo dice alla guida dei giudici: link alla PR, link alle immagini su Drive, una riga su cosa guardare. I cinque giudici votano ognuno per conto suo. La guida dei giudici unisce i pareri in un solo messaggio e lo manda alla guida del filone.

Se due giudici si contraddicono (di solito Uso e Potenza), decidono le parole di Gio. Se non bastano, la domanda va a Gio con le due letture affiancate.

Gio ha deciso il 16/12/2026: quando tutti e cinque i giudici dicono "passa", la guida del filone unisce da sola la sua PR in `main`, e Gio riceve un riassunto corto con le immagini. Se un pezzo non tocca il criterio di un giudice (per esempio solo testo e test per Realismo), quel giudice lo scrive in una riga e vale come "passa". Con anche un solo "passa con correzioni" o "da rifare" non si unisce: prima le correzioni, poi un secondo giro. Le scelte di gusto arrivano sempre a Gio.

Sullo stesso pezzo si fanno al massimo due giri. Se dopo il secondo non passa, si ferma e va a Gio con un riassunto di tre righe.
