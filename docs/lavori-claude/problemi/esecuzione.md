# Problemi di esecuzione (21/12/2026)

Che cosa si rompe, dà risultati sbagliati, è lento o esce male. Provato su main e sulle PR 7, 8, 9, 11, 13, 14 e 17, con la precedenza al compositore nuovo di agy (PR 17). Nessun codice è stato cambiato.

**In breve.** Il compositore nuovo è veloce e non dà errori, ma i gesti di base non fanno quello che dicono: bloccare, trascinare, eliminare e riempire un'area. Nel Tratto il difetto più serio è la pressione che finisce nel punto sbagliato, e i file esportati non sono quello che si vede. I test sono tutti verdi, perché nessuno apre una pagina.

**Da correggere per primi**, perché restano veri con qualunque interfaccia:
1. E1: salvataggio automatico e file che si riapre.
2. E2, E3, E4, E5, E6: bloccare, trascinare, riempire, eliminare e aggiungere senza sorprese.
3. E7: Annulla toglie sempre l'ultima cosa fatta.
4. E27 ed E28: la pressione della penna.
5. E14, E29, E30, E31: file esportati puliti e uguali allo schermo.
6. E42: una decina di prove nel browser, così non tornano.

**Le due segnalazioni da verificare**
- **Woody blu su carta ruvida: non è così.** Con il nero acceso resta nera su tutte le carte. Diventa blu passando da Slate a White (E32).
- **Cornice e griglia sempre disegnate: vero.** Finiscono anche nei PNG (E29).

**43 problemi**: 25 alta, 16 media, 2 bassa. "Controllato di persona" vuol dire che, dopo la prima ricerca, l'ho rifatto io o ho guardato io il file prodotto. Gli altri li ha riprodotti una sola ricerca. "Anche in" indica lo stesso problema negli altri elenchi: W workflow, G generalizzazione, C chiarezza, B bellezza.

| N. | Problema | Gravità | Scelta di gusto | Con la nuova direzione | Anche in |
|---|---|---|---|---|---|
| E1 | Ricarichi la pagina e il lavoro sparisce | alta | no | resta | W1, W2, G7 |
| E2 | "Blocca" lancia via l'oggetto invece di fermarlo | alta | no | resta | — |
| E3 | L'oggetto trascinato non segue il puntatore | alta | no | resta | C16 |
| E4 | Riempi un'area con il Nastro ed escono Rosette | alta | no | resta | W12, G9 |
| E5 | "Elimina" toglie un altro oggetto e sposta il resto | alta | no | resta | G10 |
| E6 | Cambi "quanti" e i ritocchi passano a un altro fiore | alta | no | resta | W15, G11 |
| E7 | Annulla, mentre fai un nastro, cancella il lavoro di prima | alta | no | resta | W8 |
| E8 | Cancelli un'area e i suoi grafici passano a tutte le altre | alta | no | resta | — |
| E9 | Il nastro con una spina propria non si sposta più | alta | no | resta | G12 |
| E10 | Un nastro portato al bordo si schiaccia per sempre | media | no | resta | — |
| E11 | Il grafico "Densità" non segue la direzione scelta | media | no | resta | G15 |
| E12 | Tre comandi della scena fanno poco o niente | media | no | resta | G13 |
| E13 | "0 fuori margine" con gli steli che escono dal foglio | media | no | resta | — |
| E14 | Il file SVG contiene la cornice tratteggiata delle guide | alta | no | resta | W30, B4 |
| E15 | Il doppio clic per rimettere a posto un oggetto non funziona col mouse | bassa | no | resta | — |
| E16 | Col telefono in orizzontale il nastro non si può finire | alta | no | resta | — |
| E17 | Due dita fanno uno scarabocchio invece di ingrandire | alta | no | resta | — |
| E18 | Un gesto interrotto viene tenuto per buono | media | no | resta | — |
| E19 | Giri il telefono e il 40% del foglio resta fuori | media | no | resta | — |
| E20 | Tre bozze non si possono usare in verticale | media | no | cade | — |
| E21 | Attaccare un oggetto a se stesso blocca la pagina o svuota il foglio | alta | no | resta | — |
| E22 | Spine Lab: guardare θ, κ, κ′ o κ″ cambia la curva | alta | no | resta | — |
| E23 | Spine Lab: "Sblocca nel Grafico Libero" dà un'altra curva | alta | no | resta | G24 |
| E24 | Su carta scura il disegno quasi non si vede | media | no | resta | — |
| E25 | Il dado non si può annullare | media | no | resta | W9 |
| E26 | I modi C0, C1 e C2 spesso non cambiano la curva | alta | no | resta | C48 |
| E27 | La pressione della penna finisce nel punto sbagliato | alta | no | resta | — |
| E28 | Il file JSON del tratto perde pressione e inclinazione | alta | no | resta | — |
| E29 | Il PNG ha sempre cornice e griglia | alta | no | resta | W30, B4 |
| E30 | Il PNG non è quello che vedi | alta | no | resta | G44 |
| E31 | L'SVG su carta scura è quasi invisibile | alta | no | resta | G44 |
| E32 | Passi da Slate a White e l'inchiostro resta blu | media | no | resta | B15 |
| E33 | Le penne ricche bloccano la pagina a ogni passo di cursore | media | no | resta | — |
| E34 | SVG con penne a grana: fino a 69 MB | media | no | resta | — |
| E35 | Molti cursori delle penne non hanno effetto | media | no | resta | C39, W29, G43 |
| E36 | Calligrafia: numeri e maiuscole accentate sono tutti la stessa onda | media | no | resta | — |
| E37 | Due grafici uguali danno due curve diverse | alta | no | resta | G27 |
| E38 | Il giunto dice G2 o G3 ma la curvatura salta | media | no | resta | G25 |
| E39 | Un raccordo G2 può arrivare con uno spigolo | media | no | resta | — |
| E40 | Il sito pubblico mostra lo Studio vecchio | alta | no | resta | W27 |
| E41 | Dodici PR aperte, una dentro l'altra | alta | in parte | resta | W26, G40 |
| E42 | I test sono tutti verdi e nessuno apre le pagine | alta | no | resta | — |
| E43 | Main non è protetto e gli strumenti di prova hanno falle note | bassa | no | resta | — |

## A. Compositore nuovo (PR 17, la pagina pubblicata)

### E1. Ricarichi la pagina e il lavoro sparisce
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/compositore/main.ts:425`: il disegno vive solo in memoria. Vale per tutte le pagine tranne Gesti (PR 9), l'unica che salva.
- **Come rifarlo:** Posa un oggetto, disegna un'area e un nastro, ricarica. Da 9 elementi a 0, senza avviso, e Annulla è vuoto. "Copia JSON" esiste, ma nessuna pagina sa riaprire quel testo.
- **Perché conta:** Sul telefono Android chiude da solo le pagine lasciate in secondo piano: basta rispondere a un messaggio.
- **Correzione:** Salvataggio automatico a ogni modifica, più "Salva file" e "Apri file".

### E2. "Blocca" lancia via l'oggetto invece di fermarlo
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `main.ts:1571` salva solo "bloccato"; `src/core/scenePopulation.ts:4555` lo rimette nella posizione teorica, non in quella che vedi.
- **Come rifarlo:** Apri un esempio, scegli un oggetto, premi "Blocca (Pin)". Salto misurato: Nastro 76 mm, Due Fasce 53 mm (esce dal foglio), Corallo 29, Nube 28, Variazione 26, 3 Specie 2.
- **Perché conta:** È il comando per dire "questo mi piace, non toccarlo" e fa il contrario.
- **Correzione:** Quando blocchi, salvare la posizione che si vede in quel momento.

### E3. L'oggetto trascinato non segue il puntatore
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/compositore/canvasView.ts:3022`: il movimento si somma alla posizione teorica. Stessa radice del precedente.
- **Come rifarlo:** In Due Fasce trascina il nastro in alto di 100 mm: si sposta di 7. Su spostamenti di 15 mm, il 61% finisce a più di 10 mm dal puntatore.
- **Perché conta:** Comporre a mano diventa un tiro alla fune con il programma.
- **Correzione:** Partire dalla posizione visibile e far spostare i vicini mentre trascini.

### E4. Riempi un'area con il Nastro ed escono Rosette
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `scenePopulation.ts:3823`: su un foglio bianco la scelta dell'area non viene mai letta.
- **Come rifarlo:** Foglio bianco, Oggetti, Nastro, disegna un'area. Il pannello dice "Nastro", sul foglio ci sono 8 Rosette. Tutte le 9 voci del menu danno lo stesso disegno, anche gli oggetti creati da te.
- **Perché conta:** È il gesto centrale della pagina.
- **Correzione:** La scelta fatta sull'area vince sempre sul mix della scena.

### E5. "Elimina" toglie un altro oggetto e sposta il resto
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/compositore/vDirect.ts:1405`: abbassa solo il numero di uno, quindi sparisce l'ultimo.
- **Come rifarlo:** In Due Fasce scegli lo stelo 0 ed eliminalo: sparisce il numero 4, e gli altri steli si spostano di 10–21 mm.
- **Perché conta:** Non si può togliere proprio il fiore che disturba.
- **Correzione:** Segnare quel posto come vuoto, senza ricalcolare gli altri.

### E6. Cambi "quanti" e i ritocchi passano a un altro fiore
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `scenePopulation.ts:2932, 2958`: i fiori vengono rinumerati da sinistra a destra ogni volta.
- **Come rifarlo:** Area con 9 oggetti, il numero 3 bloccato e ingrandito. Porta a 10: il ritocco salta su un fiore a 167 mm di distanza.
- **Perché conta:** Aggiungere un fiore rovina quelli già sistemati.
- **Correzione:** Dare a ogni fiore un nome fisso, nell'ordine in cui nasce.

### E7. Annulla, mentre fai un nastro, cancella il lavoro di prima
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `main.ts:1445`: Annulla non conosce i punti ancora in sospeso.
- **Come rifarlo:** Posa un fiore, scegli Nastro, tocca 3 punti, Annulla. Sparisce il fiore e i 3 punti restano. Se poi premi "Fine", il fiore non torna più nemmeno con Ripeti.
- **Perché conta:** Sul telefono non c'è altro modo di togliere un punto sbagliato.
- **Correzione:** Con punti in sospeso, Annulla toglie l'ultimo punto.

### E8. Cancelli un'area e i suoi grafici passano a tutte le altre
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `scenePopulation.ts:1096` insieme a `:4299`: elenco vuoto significa "tutte le aree".
- **Come rifarlo:** Due aree, un grafico di scala (valore 2) solo sulla seconda. Cancella la seconda: i fiori della prima passano da scala 1 a 2.
- **Perché conta:** Cancelli una cosa e ne cambia un'altra che non hai toccato.
- **Correzione:** Se un grafico resta senza area, spegnerlo.

### E9. Il nastro con una spina propria non si sposta più
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `scenePopulation.ts:4863`: il disegno segue solo la spina, gli ingombri la vecchia posizione.
- **Come rifarlo:** Posa un Nastro, "+ Punto al centro", trascinalo di 120 px: si muove di 0. Rotazione 90°: niente. Una Rosetta messa nel posto lasciato libero viene spinta via di 6,7 mm da un nastro che non c'è più. Prima di quel punto, "Stile pieghe", "Continuità" e "Spessore" non fanno niente.
- **Perché conta:** Il nastro è uno dei segni principali di Gio.
- **Correzione:** Spostare e girare i punti della spina con l'oggetto, e calcolare l'ingombro sulla forma vera.

### E10. Un nastro portato al bordo si schiaccia per sempre
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `canvasView.ts:2983, 3071`: ogni punto viene fermato al bordo per conto suo.
- **Come rifarlo:** Nastro di 4 punti, trascinalo a destra oltre il foglio, poi riportalo indietro: da 128 mm di larghezza a 19.
- **Perché conta:** La forma si perde senza un avviso.
- **Correzione:** Fermare la forma intera, non i singoli punti.

### E11. Il grafico "Densità" non segue la direzione scelta
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `scenePopulation.ts:4318`: legge sempre la direzione propria dell'area.
- **Come rifarlo:** Area rettangolare con 60 oggetti, densità crescente in verticale: metà alta 29 su 60, uguale a senza grafico. Si addensano invece a destra (43).
- **Perché conta:** Il grafico promette un gradiente che sul foglio non c'è.
- **Correzione:** Leggere la densità nella direzione scelta, punto per punto.

### E12. Tre comandi della scena fanno poco o niente
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** "Steli sopra teste rigide" non è mai letto dal motore; "Steli possono sovrapporsi" è scartato in `scenePopulation.ts:4105`; "Spaziatura min." è usata solo in `:2911`.
- **Come rifarlo:** Accendi o spegni i primi due: disegno identico (13 incroci, 22 steli sopra i corpi). "Spaziatura min." da 5 a 60 mm: nessun effetto in 5 distribuzioni su 6. Nella sesta, chiedi 60 e ottieni 37–43.
- **Perché conta:** Gio ha chiesto proprio il controllo delle linee che si accavallano (#94, #95).
- **Correzione:** Farli funzionare. Fino ad allora, mostrarli spenti.

### E13. "0 fuori margine" con gli steli che escono dal foglio
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `scenePopulation.ts:5117`: conta solo le teste.
- **Come rifarlo:** 4 "Stelo e baffi" su A4: in 60 semi su 60 c'è inchiostro oltre la carta, fino a 16 mm, e il contatore dice 0. Con un'area vicina al bordo alto si arriva a 25 mm, tagliati nel file esportato.
- **Perché conta:** Ti accorgi del taglio solo quando apri il file.
- **Correzione:** Contare anche gambi e basi, e piegare dall'altra parte lo stelo che esce.

### E14. Il file SVG contiene la cornice tratteggiata delle guide
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `main.ts:1689`, `canvasView.ts:574`.
- **Come rifarlo:** Esporta un A4 qualsiasi: nel file c'è un rettangolo tratteggiato grigio di 190×277 mm.
- **Perché conta:** In stampa si vede, e un plotter lo disegnerebbe.
- **Correzione:** Mai esportare le guide, se non lo chiedi.

### E15. Il doppio clic per rimettere a posto un oggetto non funziona col mouse
- **Gravità:** bassa · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `canvasView.ts`: il foglio si ridisegna a ogni pressione, quindi il browser non riconosce il doppio clic (causa probabile).
- **Come rifarlo:** Sposta un oggetto e fai doppio clic, in tre viste: nessuna reazione. Col dito, sul telefono, invece funziona.
- **Perché conta:** Le viste Regole e Flusso lo promettono per iscritto.
- **Correzione:** Riconoscere due pressioni vicine senza dipendere dal browser.

## B. Telefono

### E16. Col telefono in orizzontale il nastro non si può finire
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/compositore/compositore.css:121-130`: la versione per telefono vale solo sotto i 780 px di larghezza.
- **Come rifarlo:** Gira il telefono, Nastro, tocca 3 punti. "Fine" e "×" hanno 0 px toccabili.
- **Perché conta:** Resta solo un doppio tocco che nessuno ti spiega.
- **Correzione:** Usare la versione per telefono anche in orizzontale e mettere "Fine" sopra il foglio.

### E17. Due dita fanno uno scarabocchio invece di ingrandire
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** PR 9 `src/gesti/main.ts:634, 733`; Studio `src/studio/views/trattoLab.ts:3347, 3381`: i punti delle due dita finiscono nella stessa linea.
- **Come rifarlo:** Pizzica il foglio in Gesti, o nello Studio con il disegno a mano acceso: compare una spirale larga quasi come lo schermo. Nello Studio sostituisce il tuo tratto. Nel compositore invece funziona.
- **Perché conta:** È il gesto più naturale sul telefono.
- **Correzione:** Al secondo dito, annullare la linea e ingrandire, come fa già il compositore.

### E18. Un gesto interrotto viene tenuto per buono
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `canvasView.ts:2408, 3175`. Nelle bozze Nodi e Banco manca del tutto la gestione.
- **Come rifarlo:** Se il sistema interrompe un trascinamento, l'oggetto resta dove capita (nella prova da 53,120 a 107,237 mm). In Banco un pezzo fantasma resta attaccato allo schermo.
- **Perché conta:** Notifiche e gesti di sistema arrivano di continuo.
- **Correzione:** Se il gesto si interrompe, tornare a com'era prima.

### E19. Giri il telefono e il 40% del foglio resta fuori
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `canvasView.ts:3419`: ridisegna ma non riadatta.
- **Come rifarlo:** A4 in verticale, gira: il foglio è alto 520 px in uno spazio di 316, e l'etichetta dice ancora 100%. "Fit" lo sistema. Succede anche rimpicciolendo la finestra sul computer.
- **Perché conta:** Sembra che il disegno sia sparito.
- **Correzione:** Se il foglio era adattato, riadattarlo.

### E20. Tre bozze non si possono usare in verticale
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** cade
- **Dove:** Prova: `src/prove/prove.css:154, 167`. Banco dei pezzi (PR 14): `src/banco/banco.css:14`. Gesti (PR 9): `src/gesti/gesti.css:68`.
- **Come rifarlo:** Prova: il disegno è largo 0 px. Banco: la pagina è larga 558 px su 412 e non scorre. Gesti: 9 pezzi su 14 del vassoio sono irraggiungibili.
- **Perché conta:** Aperte dal telefono sembrano rotte.
- **Correzione:** Correggere solo ciò che entra nella nuova interfaccia, e provarla prima di tutto sul telefono.

## C. Spine Lab e bozze di interfaccia

### E21. Attaccare un oggetto a se stesso blocca la pagina o svuota il foglio
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/core/grammatica/valuta.ts:885` (PR 7, 13, 17) e `:915` (PR 11): il motore limita la profondità a 16, ma non il numero di copie.
- **Come rifarlo:** PR 11, Banco, "+ regola: attacca…", Anemone su Anemone: 5 secondi fermo, poi foglio bianco ed errore. Nella pagina di prova della PR 13, 17 secondi. In Albero era ancora fermo dopo 50.
- **Perché conta:** Gio ha chiesto di poter attaccare lo stesso oggetto dopo se stesso (#4, #50).
- **Correzione:** Un limite al totale delle copie, un messaggio chiaro, e "A più A" costruito come oggetto nuovo.

### E22. Spine Lab: guardare θ, κ, κ′ o κ″ cambia la curva
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/spine/main.ts:2367-2476`.
- **Come rifarlo:** Esempio "Occhiello", clicca κ″ e poi κ: la linea girava di 288°, ora di 647°. L'occhiello è diventato una spirale. Un solo clic sposta la curva fino a 52 mm.
- **Perché conta:** Sembrano modi di guardare la stessa curva, invece la riscrivono. Annulla la recupera.
- **Correzione:** Farne pulsanti di sola vista e convertire solo su richiesta, con un errore sotto 0,3 mm.

### E23. Spine Lab: "Sblocca nel Grafico Libero" dà un'altra curva
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/spine/main.ts:4245-4300`: al massimo 7 punti, valori arrotondati.
- **Come rifarlo:** "Serpentina stretta": la curva si sposta di 143 mm su una linea di 148. 16 esempi su 28 si spostano di 1 mm o più. Cancella anche la catena che avevi già costruito.
- **Perché conta:** Il passaggio dal facile al preciso butta via la forma che ti piaceva.
- **Correzione:** Aggiungere punti finché la curva coincide, e affiancare invece di sostituire.

### E24. Su carta scura il disegno quasi non si vede
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** PR 11, `src/core/grammatica/valuta.ts:501`: scrive nero su ogni linea, e il nero vince sulla penna.
- **Come rifarlo:** Scegli la lavagna in Foglio, Nodi, Albero o Lente: contrasto 1,2 a 1 nel PNG.
- **Perché conta:** La regola 2 chiede il passaggio automatico ai gessi.
- **Correzione:** Lasciare vuoto il colore se non lo hai scelto tu.

### E25. Il dado non si può annullare
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** PR 9 `src/gesti/main.ts:1072`; pagina di prova `src/prove/stato.ts:65`; PR 13 `src/nodi/main.ts:347`.
- **Come rifarlo:** In Gesti posa l'Anemone, premi il dado, Annulla: sparisce tutto l'Anemone. Nelle altre il seme non viene ricordato.
- **Perché conta:** Con il caso, tornare alla variante di prima è essenziale.
- **Correzione:** Il seme entra nella storia di Annulla.

### E26. I modi C0, C1 e C2 spesso non cambiano la curva
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/core/grammatica/valore.ts:28`: i tratti nascono "linear", che vince sul punto.
- **Come rifarlo:** Pagina di prova della PR 13, "dove gira", punto centrale: scegli C0, C1, C2 e la curva è identica.
- **Perché conta:** È la regola 3 di Gio, obbligatoria in ogni grafico.
- **Correzione:** Scegliendo C1 o C2, i tratti vicini passano ad "auto".

## D. Studio e penne (main)

### E27. La pressione della penna finisce nel punto sbagliato
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/studio/views/trattoLab.ts:3423`, `src/pen/dynamics.ts:489, 666, 687`: la pressione è distribuita in parti uguali sulla lunghezza.
- **Come rifarlo:** Linea dritta, leggera a sinistra e forte a destra. A velocità costante è giusta. Rallentando nella prima metà, il tratto resta sottile anche dopo il centro. Provato con penna simulata.
- **Perché conta:** È il cuore del Tratto: lo spessore deve stare dove hai premuto.
- **Correzione:** Salvare con ogni pressione il punto della linea in cui è avvenuta.

### E28. Il file JSON del tratto perde pressione e inclinazione
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/core/stroke.ts:74`: la copia salta quei due campi.
- **Come rifarlo:** Disegna con la penna ed esporta. Riletto, a metà della linea lo spessore passa da 2,40 a 1,64 mm.
- **Perché conta:** Il gesto registrato non si può più recuperare.
- **Correzione:** Copiare i due campi e aggiungere una prova di andata e ritorno.

### E29. Il PNG ha sempre cornice e griglia
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/pen/renderer.ts:1378-1401`, chiamato da `src/studio/app.ts:923`. **Segnalazione confermata.** Anche nel PNG di Nodi e Albero (PR 11).
- **Come rifarlo:** Esporta un PNG dallo Studio: circa 17.900 pixel sono griglia. Manca anche la misura in dpi, quindi non si apre a grandezza vera.
- **Perché conta:** Nessun PNG è pronto per la stampa.
- **Correzione:** Interruttore per cornice e griglia, spento nelle esportazioni, e dpi scritti nel file.

### E30. Il PNG non è quello che vedi
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `trattoLab.ts:3570-3576` e `app.ts:940` (colore e carta), `trattoLab.ts:2737` (riquadro fisso).
- **Come rifarlo:** Gesso nero su Slate: avorio sullo schermo, nero su nero nel file. Carta "laid" sullo schermo, "cold-press" nel file. Una linea larga 129 mm perde circa 33 mm ai lati.
- **Perché conta:** Il risultato va controllato ogni volta.
- **Correzione:** Un solo calcolo per schermo e file, e riquadro preso dall'inchiostro vero.

### E31. L'SVG su carta scura è quasi invisibile
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/pen/exportSvg.ts:289, 314`: non schiarisce l'inchiostro come fa lo schermo.
- **Come rifarlo:** Fineliner su Slate: avorio sullo schermo, quasi nero nel file. Su Kraft anche il Woody cambia colore.
- **Perché conta:** Schermo e file raccontano due disegni diversi.
- **Correzione:** Usare le stesse regole di colore nei due posti.

### E32. Passi da Slate a White e l'inchiostro resta blu
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `src/studio/app.ts:850`. **È il caso vero dietro la segnalazione "Woody blu".**
- **Come rifarlo:** Woody, clicca Slate, poi White: "Black on White" resta spento e il tratto è blu. La carta ruvida non c'entra: con il nero acceso, 3 Woody su 5 carte e 4 toni chiari restano neri. Da codice, anche lo strumento interno `tools/render/render.mjs` non accende mai il nero.
- **Perché conta:** Va contro la regola 2: nero su bianco di serie.
- **Correzione:** Ricordare che il cambio era automatico e ripristinarlo.

### E33. Le penne ricche bloccano la pagina a ogni passo di cursore
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `trattoLab.ts`, `applyNumericValue`: tutto il calcolo a ogni scatto. `src/studio/views/experimentMatrix.ts:358`: 30 schede insieme.
- **Come rifarlo:** Per un tratto: Conté 0,87 s, Woody bagnato 0,83, di lato 0,80, gesso 0,67. La scena dei gessi 6,5 s. In "Break the pen", base a 60: 11–18 s. Con il processore rallentato 4 volte, come un telefono, l'Atlante ne chiede 8.
- **Perché conta:** Le penne a cui Gio tiene di più sono le più lente.
- **Correzione:** Bozza veloce mentre muovi, qualità piena quando ti fermi, calcolo fuori dalla pagina.

### E34. SVG con penne a grana: fino a 69 MB
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `exportSvg.ts:123`: le immagini dentro il file non sono compresse.
- **Come rifarlo:** Composizione di serie: 29 MB, che compressi sono 1,1. In Banco (PR 11) con il gesso: 69 MB e 18 secondi di blocco solo ad aprire "Uscita".
- **Perché conta:** Il file non si manda e molti programmi non lo aprono.
- **Correzione:** Compressione vera, e file costruito solo quando lo scarichi.

### E35. Molti cursori delle penne non hanno effetto
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `trattoLab.ts:132` mostra lo stesso gruppo per ogni penna; `src/composition/presets.ts` ignora la penna scelta.
- **Come rifarlo:** Provati ai due estremi: "Edge Roughness" non cambia 10 penne a grana su 11, "Base Width" 7 pennini, i cursori della carta 16 penne su 30. In Compositions la penna principale non fa niente in 5 tavole su 8.
- **Perché conta:** Non si distingue "non lo capisco" da "non funziona".
- **Correzione:** Collegarli o mostrarli spenti con il motivo, e ripetere questa prova a ogni PR.

### E36. Calligrafia: numeri e maiuscole accentate sono tutti la stessa onda
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/calligraphy/glyphs.ts:870`.
- **Come rifarlo:** Scrivi "ÀÈÉ 12 @#€": 8 onde identiche. "1829": 4. Nessun avviso.
- **Perché conta:** Sembra un errore di stile, invece la lettera non esiste ancora.
- **Correzione:** Accento sopra la maiuscola, e un segno chiaro "lettera mancante".

## E. Matematica delle curve

### E37. Due grafici uguali danno due curve diverse
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/core/spineRules.ts:298-403` contro `src/core/envelopes.ts`.
- **Come rifarlo:** Nel grafico di spine e scene, un punto C2 accanto a un C1 ha un salto di curvatura in 614 casi su 841. Un C1 accanto a un tratto dritto fa quasi sempre un angolo. Il grafico delle penne questi casi li fa giusti.
- **Perché conta:** La continuità è il centro del progetto: C2 deve voler dire C2 ovunque.
- **Correzione:** Un solo motore dei grafici, quello delle penne. Lì resta da correggere il C2 accanto a un tratto dritto.

### E38. Il giunto dice G2 o G3 ma la curvatura salta
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/core/spineChains.ts` (~590): mantiene solo l'angolo.
- **Come rifarlo:** Catena con un tratto a curvatura e poi uno ad angolo: G1, G2 e G3 danno la stessa linea, con lo stesso salto.
- **Perché conta:** L'etichetta promette quello che la linea non fa.
- **Correzione:** Raccordare l'inizio del tratto, o mostrare la continuità ottenuta davvero.

### E39. Un raccordo G2 può arrivare con uno spigolo
- **Gravità:** media · **Scelta di gusto:** no · **Nuova direzione:** resta
- **Dove:** `src/core/socket.ts:439`: tiene la curvatura e rinuncia alla direzione, senza dirlo.
- **Come rifarlo:** 3000 raccordi a caso: il 25% arriva con un angolo visibile. In calligrafia con G2, 4 giunti su 19. G1 non sbaglia mai.
- **Perché conta:** Chiedi più liscio e ottieni una piega.
- **Correzione:** Usare due curve in quel caso, o tornare a G1 e dirlo.

## F. Rami, PR, test e sito

### E40. Il sito pubblico mostra lo Studio vecchio
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** Ramo `gh-pages`, `tratto_lab.html`: ultimo aggiornamento 17/12, ma contiene lo Studio di prima della Wave 1.
- **Come rifarlo:** Apri lo Studio dall'indice del sito: "Break the pen" non c'è, e i comandi sono 337 contro i 453 di main.
- **Perché conta:** Gio giudica penne già rifatte guardando quelle di prima.
- **Correzione:** Ripubblicare da main a ogni unione, con data e versione visibili.

### E41. Dodici PR aperte, una dentro l'altra
- **Gravità:** alta · **Scelta di gusto:** in parte · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** La PR 17 contiene già la 7 e la 8. Le PR 9, 10, 11, 13 e 14 contengono la 7. La 11 contiene anche la 8.
- **Come rifarlo:** Provata l'unione di ogni coppia: 8 coppie in conflitto, quasi sempre su `vite.config.ts`, `package.json` o `.gitignore`. Unite 7, 8, 17 e 13 in fila: nessun conflitto e 348 test verdi (penne e calligrafia non rilanciate). La 11 invece si ferma.
- **Perché conta:** Main è fermo al 16/12 e ogni nuova pagina parte da una base diversa.
- **Correzione:** Unire la 7, poi la 8, poi decidere sulla 17. Tenere le 9, 11, 13 e 14 come archivio di idee per la nuova interfaccia, senza unirle.

### E42. I test sono tutti verdi e nessuno apre le pagine
- **Gravità:** alta · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** `.github/workflows/ci.yml` e `tests/`: provano i calcoli, mai un clic.
- **Come rifarlo:** Lanciati su main e su 7 PR: tutti passano (552 sulla 17), con tutti i problemi di questo elenco dentro. Il controllo automatico non prova nemmeno a costruire `compositore` e `spine` come file unico.
- **Perché conta:** Verde non vuol dire che funziona, e i difetti li trova Gio.
- **Correzione:** Una decina di prove nel browser: posa, trascina, blocca, elimina, annulla, ricarica, esporta, su computer e telefono.

### E43. Main non è protetto e gli strumenti di prova hanno falle note
- **Gravità:** bassa · **Scelta di gusto:** no · **Nuova direzione:** resta · **Controllato di persona**
- **Dove:** Impostazioni GitHub del ramo `main`; `package.json` (vitest 2, vite 6).
- **Come rifarlo:** GitHub risponde "non protetto": si può scrivere su main anche con i test rossi. `npm audit` segnala 6 falle, 3 critiche, tutte negli strumenti di sviluppo e non nelle pagine che apri.
- **Perché conta:** Rischio basso, ma si sistema in poco.
- **Correzione:** Richiedere i test verdi per unire, e aggiornare vitest in una PR a parte.

## Difetti minori, riprodotti e non contati
- Compositore: un foglio da 148,5 mm diventa 149. "Duplica" perde scala e posizione. "Reset pos." cancella anche la scala. Il tasto Canc non elimina. Dopo Annulla il cursore resta sul valore vecchio. Eliminare un oggetto creato da te trasforma le copie in Rosette (W14).
- Studio: "Clear Canvas" lascia una macchia (11 mm con il Woody di lato). In "3-Segment Chain" disegnare e scegliere un gesto non fa niente. Un secondo tratto sostituisce il primo (W28).
- PR 11: un disegno chiamato "Rosa & …" esporta un SVG che non si apre. In Albero "elimina" può svuotare il foglio.
- Motore: la stessa scena, risolta dopo un'altra, può differire di 0,17 mm.

## Provato e a posto
- Stesso seme, stesso disegno. Scala 1:1 rispettata in una catena di 11 pezzi.
- 250 scene a caso senza numeri rotti. Quando il compositore dice "0 conflitti", i corpi che non devono toccarsi non si toccano (eccezione: E9).
- Compositore: 1–5 ms per passo negli esempi. Rallenta solo con 80 oggetti (62 ms per fotogramma).
- Annulla e Ripeti tra le viste del compositore. Le misure in mm degli SVG controllati.
- Kit PDF di calligrafia: 100 mm misurano 99,998. Il font di prova si costruisce, e il test saltato passa con gli strumenti Python installati.

## Immagini
[tavola-esecuzione.png](immagini-esecuzione/tavola-esecuzione.png): sei problemi, prima e dopo.

## Limiti di questa ricerca
- Telefono e penna sono simulati: niente Pixel 10a, tastiera vera, palmo appoggiato o iPad.
- I tempi vengono da un computer condiviso con altre prove: valgono come ordine di grandezza.
- Non esiste un'uscita PDF in nessuna pagina, quindi non c'era niente da provare. Gio la immagina (#75).
- Non ho premuto ogni pulsante di Regole e Flusso.
