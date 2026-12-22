# Problemi di workflow (21/12/2026)

Il percorso da foglio bianco a segno, oggetto, composizione ed esportazione, provato con mouse e tastiera in un browser (1440×900, in parte telefono 412×915). La precedenza è al Compositore di agy (PR 17, la pagina pubblicata), poi Studio in main, sito pubblicato, PR 11, bozze 9, 13, 14 e Spine Lab. Nessun codice è stato cambiato.

**In breve.** Nessuna pagina porta fino in fondo senza inciampi. I tre buchi che contano di più: il lavoro sparisce quando la pagina si chiude, il fiore che hai creato non riempie un'area, e un disegno fatto in una pagina non si apre in un'altra.

**Direzione scelta da Gio** ("A con la partitura di B", 21/12). Ogni problema dice se resta vero:
- **resta**: riguarda il motore, il salvataggio o l'esportazione, e va risolto qualunque sia l'interfaccia;
- **lo decide la direzione**: è un requisito da rispettare quando si costruisce la nuova pagina;
- **cade**: sparisce se quella pagina non si usa più.

Le immagini sono in `immagini-workflow/`. "Visto N su N" è il numero di prove. Dove una cosa è letta solo nel codice è scritto.

**Da correggere per primi**, perché restano veri con qualunque interfaccia:
1. W1 + W2 + W3: salvataggio automatico, file che si riapre, libreria di oggetti tua.
2. W12: l'area usa l'oggetto che hai scelto. Causa già trovata.
3. W15 + W14: ciò che hai sistemato a mano non si muove, e la libreria non cambia il foglio.
4. W7 + W8 + W9 + W33: Annulla toglie sempre l'ultima cosa che hai fatto.
5. W30 + W31: il file esportato è pulito, intero e con il nome giusto.
6. W26: una sola pagina, o almeno un solo file di lavoro per tutte.

**40 problemi**: 23 alta, 15 media, 2 bassa.

| N. | Problema | Gravità | Scelta di gusto | Con la nuova direzione |
|---|---|---|---|---|
| W1 | Se chiudi o ricarichi la pagina perdi tutto, senza avviso | alta | no | resta |
| W2 | Il lavoro si copia fuori ma non si riapre | alta | no | resta |
| W3 | Gli oggetti che crei spariscono quando apri un foglio nuovo | alta | no | resta |
| W4 | Un esempio, o un cursore, sostituisce il tuo disegno | media | sì | resta |
| W5 | Nel menu "Esporta" ci sono uscite che buttano via il lavoro | alta | no | cade con una pagina sola |
| W6 | Una seconda scheda aperta cancella il lavoro della prima | media | no | resta |
| W7 | Dopo aver scritto una misura, Ctrl+Z non funziona e il campo mostra un numero falso | alta | no | resta |
| W8 | Ctrl+Z mentre costruisci qualcosa cancella un'altra cosa | alta | no | resta |
| W9 | Il dado non si può annullare | alta | no | resta |
| W10 | Un cursore mosso piano diventa otto passi di Annulla | media | no | resta |
| W11 | In alcune pagine Annulla o Ripeti non esistono | alta | no | resta |
| W12 | Riempi un'area con il tuo fiore ed escono sempre Rosette | alta | no | resta |
| W13 | Nel Creatore non si crea: si sceglie una forma pronta | alta | in parte | lo decide la direzione |
| W14 | La "×" nella libreria trasforma i fiori già sul foglio | alta | in parte | resta |
| W15 | Un fiore che hai sistemato a mano si sposta quando ne aggiungi un altro | alta | in parte | resta |
| W16 | Dal fiore sul foglio non si torna a modificarlo | media | in parte | lo decide la direzione |
| W17 | Cambi l'oggetto e le copie si aggiornano solo in parte | media | no | resta |
| W18 | Mettere tanti fiori uno a uno è faticoso | media | in parte | resta |
| W19 | Nelle bozze non si arriva a una scena | alta | in parte | lo decide la direzione |
| W20 | "Fanne una copia" non fa una copia | media | no | resta |
| W21 | Non si capisce a cosa servono le quattro viste | media | sì | cade |
| W22 | Cambiando vista si perde quello che stavi costruendo | media | no | lo decide la direzione |
| W23 | Il lavoro non ha un nome, e lo stesso fiore ne ha due | media | no | resta |
| W24 | "25 conflitti" avvisa ma non aiuta | bassa | in parte | resta |
| W25 | Filtrare le penne cambia penna e butta le regolazioni | alta | no | resta |
| W26 | Un segno non passa da una pagina all'altra, e la penna non arriva al disegno | alta | no | resta |
| W27 | L'ingresso del sito non dice da dove partire, e lo Studio pubblicato è vecchio | media | in parte | resta |
| W28 | Nel Tratto Lab non si può fare un disegno di due linee | alta | no | resta come regola |
| W29 | In Compositions molti comandi non fanno nulla | media | no | resta come regola |
| W30 | I file esportati sono sporchi | alta | no | resta |
| W31 | Da metà delle pagine non esce niente | alta | no | resta |
| W32 | "8-Glyph Font JSON" non è un font | bassa | no | resta |
| W33 | Cambi penna, premi Annulla e sparisce il disegno | alta | no | resta |
| W34 | Banco: fai un fiore, vai a Uscita e scarichi l'Anemone | alta | no | resta come regola |
| W35 | In tre versioni su cinque non si può partire da un foglio bianco | alta | in parte | lo decide la direzione |
| W36 | Le copie non si mettono dove vuoi | alta | in parte | lo decide la direzione |
| W37 | Banco: attacchi un petalo alla corona e finisce altrove | alta | no | resta come regola |
| W38 | Lente: scegli una penna e il disegno non cambia | media | in parte | resta come regola |
| W39 | Nodi: i tasti dello zoom coprono un sesto del disegno | media | no | cade |
| W40 | La scorta di pezzi cambia da una versione all'altra | media | in parte | resta |

---

## A. Non perdere il lavoro

### W1. Se chiudi o ricarichi la pagina perdi tutto, senza avviso
- **Dove:** Compositore, Spine Lab, Studio, pagina di prova, PR 13 e 14, tutte e cinque le versioni della PR 11. Fa eccezione la PR 9 (gesti), che ritrova il foglio.
- **Prova:** Compositore, tre fiori e un oggetto creato, ricarica: foglio vuoto, oggetto sparito, Annulla spento. Visto 4 su 4, telefono compreso. PR 11: basta passare da una versione all'altra per perdere il disegno (2 su 2 in ognuna). Nel codice di queste pagine non c'è nessuna memoria e nessun avviso d'uscita.
- **Perché conta:** una composizione non si può lasciare la sera e riprendere il giorno dopo.
- **Correzione:** salvataggio automatico a ogni modifica, ripresa all'apertura, elenco dei lavori recenti.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W2. Il lavoro si copia fuori ma non si riapre
- **Dove:** Compositore, menu Esporta, "Copia JSON". Lo stesso nello Spine Lab, nello Studio e nei "dati" della PR 11.
- **Prova:** la scena completa va negli appunti, ma non esiste "Apri", "Importa" o "Incolla". Trascinare un file sul foglio non fa nulla. Visto 1 volta, assenza confermata nel codice di tutte le pagine.
- **Perché conta:** "copiato" sembra un salvataggio ed è un vicolo cieco.
- **Correzione:** "Salva lavoro" e "Apri lavoro" come file unico, uguale per tutte le pagine.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W3. Gli oggetti che crei spariscono quando apri un foglio nuovo
- **Dove:** Compositore, "Nuovo Foglio" oppure un esempio.
- **Prova:** creato un oggetto, nuovo foglio: resta solo la libreria di serie (3 su 3; con un esempio 1 su 1). Annulla lo riporta solo insieme al foglio vecchio. Causa: gli oggetti stanno dentro la scena (`src/core/scenePopulation.ts:830`).
- **Perché conta:** in #97 Gio mette al primo posto creare oggetti singoli e poi posizionarli. Senza una libreria sua si ricomincia ogni volta.
- **Correzione:** libreria personale fuori dal foglio, salvata.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W4. Un esempio, o un cursore, sostituisce il tuo disegno
- **Dove:** Compositore (pillole degli esempi, "Copia ↔ Variazione"); PR 13 (miniature in alto); Studio, Compositions ("Plant Count").
- **Prova:** Compositore: un clic su un esempio e i due fiori non ci sono più (2 su 2); un Ctrl+Z li riporta. "Copia ↔ Variazione" sembra agire sul tuo disegno, invece carica un altro esempio (1 volta). Studio: "Plant Count" sullo studio astratto carica il prato, e non si torna indietro (2 su 2; `scena-prima`, `scena-dopo-plant-count`).
- **Perché conta:** gli esempi servono da guardare; qui sono un cambio di foglio.
- **Correzione:** l'esempio si apre come foglio nuovo accanto al tuo; un cursore non cambia mai scena.
- **Gravità:** media · **gusto:** sì (foglio accanto oppure avviso con "Annulla") · **nuova direzione:** resta

### W5. Nel menu "Esporta" ci sono uscite che buttano via il lavoro
- **Dove:** Compositore, Esporta, voci Hub, Spine Lab e Tratto Studio (`menu-esporta`). Simile nello Spine Lab.
- **Prova:** la freccia ↗ promette una scheda nuova, ma la pagina si apre nella stessa. Tornando indietro: foglio vuoto (2 su 2 con Spine Lab; le altre voci hanno lo stesso tipo di link). Un browser normale a volte può ripristinare la pagina.
- **Perché conta:** si cerca di esportare e si perde tutto.
- **Correzione:** i passaggi tra pagine fuori da "Esporta" e in una scheda nuova. Con W1 il danno sparisce.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** cade se resta una pagina sola

### W6. Una seconda scheda aperta cancella il lavoro della prima
- **Dove:** PR 9 (gesti), l'unica pagina che salva.
- **Prova:** due steli nella prima scheda; nella seconda, vuota, un giro di rotella; ricaricata la prima, il foglio è vuoto (3 su 3).
- **Perché conta:** se il salvataggio nuovo parte da questo codice, si porta dietro il difetto.
- **Correzione:** salvare solo quando cambia il disegno; più fogli con un nome.
- **Gravità:** media · **gusto:** no · **nuova direzione:** resta, da evitare nel salvataggio nuovo

## B. Annullare senza sorprese

### W7. Dopo aver scritto una misura, Ctrl+Z non funziona e il campo mostra un numero falso
- **Dove:** Compositore, Larghezza, Altezza e Seme.
- **Prova:** Larghezza 150, Invio, Ctrl+Z: il foglio resta 150 e il campo dice 210 (4 su 4, più una mia verifica; `annulla-dopo-misura`). Il primo clic sul bottone Annulla sembra non fare nulla, serve il secondo. Causa: `src/compositore/main.ts:2035` ignora i tasti finché il campo è attivo.
- **Perché conta:** Annulla è la rete di sicurezza chiesta in #88. Se una volta mente, non ci si fida più.
- **Correzione:** Invio o un clic sul foglio chiudono il campo; Ctrl+Z annulla sempre il foglio.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W8. Ctrl+Z mentre costruisci qualcosa cancella un'altra cosa
- **Dove:** Compositore, durante un nastro o nel modulo "Crea nuovo oggetto".
- **Prova:** due fiori, tre punti di nastro, Ctrl+Z: sparisce il secondo fiore e i tre punti restano (3 su 3). Nel modulo succede lo stesso (3 su 3).
- **Perché conta:** correggi l'ultimo punto e perdi un fiore, forse senza accorgertene.
- **Correzione:** mentre si costruisce, Ctrl+Z toglie l'ultimo punto o l'ultima regolazione.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta (vale anche dentro la partitura)

### W9. Il dado non si può annullare
- **Dove:** PR 9 e 13 (dado), pagina di prova ("Un'altra variante").
- **Prova:** due steli, dado, un Annulla: sparisce il secondo stelo e il tiro nuovo resta (2 su 2 in ciascuna bozza, 1 volta nella prova). Nel Compositore e nella PR 14 il seme si annulla bene.
- **Perché conta:** si tira il dado per provare. Se esce una variante bella e poi una brutta, quella bella è persa.
- **Correzione:** ogni tiro è un passo di Annulla; meglio ancora, gli ultimi tiri restano come miniature.
- **Gravità:** alta · **gusto:** no (le miniature sì) · **nuova direzione:** resta

### W10. Un cursore mosso piano diventa otto passi di Annulla
- **Dove:** Compositore, tutti i cursori.
- **Prova:** un solo trascinamento con pause di mezzo secondo fa 8 passi, 5 su telefono; veloce ne fa 1 (4 su 4). La storia tiene 60 passi. Causa: `src/compositore/main.ts:77`.
- **Perché conta:** regolare con attenzione consuma la storia e obbliga a premere Annulla tante volte.
- **Correzione:** dal premere al lasciare è un passo solo.
- **Gravità:** media · **gusto:** no · **nuova direzione:** resta

### W11. In alcune pagine Annulla o Ripeti non esistono
- **Dove:** Studio in main (nessuno dei due), PR 14 (manca Ripeti).
- **Prova:** Studio: Ctrl+Z non fa nulla e il codice non ha una storia. PR 14: Ctrl+Maiusc+Z e Ctrl+Y non fanno nulla (2 su 2), e "ricomincia" rimette anche la prima penna.
- **Perché conta:** richiesta esplicita di Gio (#88).
- **Correzione:** una storia sola per disegno, penna e carta.
- **Gravità:** alta per lo Studio · **gusto:** no · **nuova direzione:** resta quando le penne dello Studio entrano nella pagina nuova

## C. Dall'oggetto alla composizione

### W12. Riempi un'area con il tuo fiore ed escono sempre Rosette
- **Dove:** Compositore, foglio vuoto: scegli un oggetto, strumento Area, trascini.
- **Prova:** scelto l'Anemone, sul foglio escono otto Rosette mentre il pannello dice "Mix tipologie: Anemone" (8 aree su 8, più una mia verifica; `area-anemone-escono-rosette`). Cambiare quel menu non cambia nulla. Unico rimedio trovato: Regole, "Mix & Rigidezza", "Per zona". Causa: il foglio vuoto nasce con un tipo unico (`src/core/scenePopulation.ts:869` e `:3823`).
- **Perché conta:** è il passaggio centrale di #97, creo un oggetto e popolo il campo. Qui si ferma, e il pannello dice il falso.
- **Correzione:** l'oggetto assegnato a un'area vince sempre.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta (è nel motore)

### W13. Nel Creatore non si crea: si sceglie una forma pronta
- **Dove:** Compositore, "+ Crea nuovo oggetto" (`creatore`).
- **Prova:** otto forme in un menu, sei cursori, un'anteprima piccola che si può solo guardare. Nessuna linea da disegnare, nessun punto da tirare. La spina si modifica solo sul Nastro, dopo averlo messo sul foglio. Gli oggetti pronti non si possono duplicare e cambiare. Cursori come "Lunghezza stelo" e scelte come "Rigidità" non muovono l'anteprima (8 forme su 8).
- **Perché conta:** Gio disegna. Il passo "faccio il mio fiore" è l'unico che non si fa con le mani.
- **Correzione:** l'oggetto si apre grande sul foglio con linea, aperture e punti da tirare; "Duplica e modifica" su quelli pronti.
- **Gravità:** alta · **gusto:** solo il come · **nuova direzione:** lo decide la direzione; è il primo pezzo da costruire

### W14. La "×" nella libreria trasforma i fiori già sul foglio
- **Dove:** Compositore, scheda Oggetti.
- **Prova:** copie del mio fiore sul foglio, clic su "×": nessuna domanda e diventano tutte Rosette (5 prove su 5; `libreria-prima`, `libreria-dopo`). Annulla le riporta. Causa: `src/core/scenePopulation.ts:1072`.
- **Perché conta:** pensi di riordinare la libreria e cambi il disegno.
- **Correzione:** "usato 4 volte sul foglio": tieni le copie, toglile, oppure annulla.
- **Gravità:** alta · **gusto:** in parte (che cosa succede di partenza) · **nuova direzione:** resta

### W15. Un fiore che hai sistemato a mano si sposta quando ne aggiungi un altro
- **Dove:** Compositore.
- **Prova:** testa lasciata a 74,5 mm; messo un secondo fiore vicino, finisce a 52,5 mm, 22 mm più in là (2 su 2 con due fiori diversi; `sistemato-prima`, `sistemato-dopo`). C'è "Blocca (Pin)", ma bisogna saperlo prima.
- **Perché conta:** la composizione non si finisce mai, e va contro #84 ("never force me into anything").
- **Correzione:** ciò che muovi a mano resta fermo; si scansano gli altri.
- **Gravità:** alta · **gusto:** in parte (quanto si scansano gli altri) · **nuova direzione:** resta

### W16. Dal fiore sul foglio non si torna a modificarlo
- **Dove:** Compositore. Nella PR 14 un oggetto salvato torna come scatola chiusa.
- **Prova:** il doppio clic seleziona soltanto (1 volta). Il pannello non ha "Modifica oggetto": bisogna trovarlo nella libreria. In modifica il bottone è "Salva & Posiziona", e il clic dopo aggiunge un fiore non voluto. PR 14: niente stelo né petali da toccare nell'oggetto riaperto (2 su 2). La PR 9 invece lo fa bene, il doppio clic apre il disegno nelle sue parti.
- **Perché conta:** guardare la composizione, correggere il fiore e riguardare è il giro che si fa di continuo.
- **Correzione:** doppio clic = entri nel fiore, Esc = torni al foglio, con scelta "tutte le copie" o "solo questa".
- **Gravità:** media · **gusto:** in parte · **nuova direzione:** lo decide la direzione

### W17. Cambi l'oggetto e le copie si aggiornano solo in parte
- **Dove:** Compositore.
- **Prova:** petali, baffi, anse e scala cambiano su tutte le copie; lo stelo portato a circa 30 mm resta 82 su quelle già messe (3 su 3).
- **Perché conta:** non si capisce se le copie sono legate all'originale.
- **Correzione:** legate in tutto, finché non cambi a mano una copia; quella diversa si riconosce e si può ripristinare.
- **Gravità:** media · **gusto:** no · **nuova direzione:** resta

### W18. Mettere tanti fiori uno a uno è faticoso
- **Dove:** Compositore, strumento Oggetto.
- **Prova:** nessuna sagoma sotto il puntatore, e il fiore compare 82 mm sopra il clic. Lo strumento si spegne ogni volta: tre clic fanno un fiore. Canc non elimina il fiore scelto (5 prove su 5); nella PR 11 funziona solo in Nodi. Frecce, Ctrl+D e Ctrl+C/V non fanno nulla (1 volta ciascuno).
- **Perché conta:** sono i gesti che un programma professionale tipo Illustrator dà per scontati (#97).
- **Correzione:** sagoma sotto il puntatore, strumento attivo fino a Esc, tasti soliti.
- **Gravità:** media · **gusto:** in parte (strumento che resta acceso) · **nuova direzione:** resta

### W19. Nelle bozze non si arriva a una scena
- **Dove:** PR 9, 13 e 14.
- **Prova:** il proprio fiore non si può rimettere dove si vuole. PR 9: niente copia, si rifà da capo, e la vista cambia grandezza a ogni pezzo (da 6 a 3,61 a 2,57; `gesti-vista-salta`). PR 13: tre fiori lasciati in tre punti finiscono in fila a 25 mm. PR 14: un pezzo lasciato sul foglio ne fa dodici a raggiera (`banco-dodici`). In nessuna si sceglie la misura del foglio. Visto almeno 2 volte ciascuno.
- **Perché conta:** le bozze sono buone per fare il fiore e si fermano lì.
- **Correzione:** foglio con misura fissa del Compositore, più i gesti della PR 9 e il cassetto con nome della PR 14. La vista si muove solo se lo chiedi.
- **Gravità:** alta · **gusto:** solo il formato iniziale · **nuova direzione:** lo decide la direzione

### W20. "Fanne una copia" non fa una copia
- **Dove:** PR 13, e per il codice anche la pagina di prova sullo stesso ramo.
- **Prova:** aggiungi un pezzo all'originale e compare anche nella copia. Metti la copia nel disegno e si infila in se stessa, da 14 a 224 tratti, con avvisi rossi (2 su 2; `nodi-copia`). Causa: `src/prove/modello.ts:1272`, copia superficiale.
- **Perché conta:** è l'unico modo, in quella pagina, di riusare un fiore proprio.
- **Correzione:** copia completa e un test "cambio l'originale, la copia resta com'era".
- **Gravità:** media (è una bozza) · **gusto:** no · **nuova direzione:** resta se si riusa quel modello

## D. Sapere dove sei

### W21. Non si capisce a cosa servono le quattro viste
- **Dove:** Compositore: Studio, Regole, Flusso, Confronta 3 (`confronta-3`).
- **Prova:** la stessa vista si chiama "Studio" in alto e "Tavolo Diretto" dentro Confronta. "Confronta 3" mostra tre volte lo stesso disegno: confronta le interfacce, non i disegni. Libreria e strumento Oggetto sono solo in Studio. Il rimedio a W12 sta invece in Regole.
- **Perché conta:** è la domanda di #89, "su cosa sto lavorando".
- **Correzione:** un solo ambiente; regole come pannello che si apre. "Confronta" solo per due varianti dello stesso disegno.
- **Gravità:** media · **gusto:** sì · **nuova direzione:** cade, la scelta di Gio lo risolve

### W22. Cambiando vista si perde quello che stavi costruendo
- **Dove:** Compositore.
- **Prova:** quattro punti di nastro, vai in Regole, torni: i punti non ci sono più ma la barra dice ancora "4 punti · Fine (4)" (2 su 2; `nastro-perso`). Si perde anche la bozza di un nuovo oggetto (1 volta). Lo zoom torna al 100% (3 su 3).
- **Perché conta:** vai a controllare una cosa e torni in un punto diverso da dove eri.
- **Correzione:** lavoro a metà, zoom e posizione restano.
- **Gravità:** media · **gusto:** no · **nuova direzione:** lo decide la direzione: aprire e chiudere la partitura non deve far perdere nulla

### W23. Il lavoro non ha un nome, e lo stesso fiore ne ha due
- **Dove:** Compositore, PR 11 (Banco e Albero).
- **Prova:** a computer il nome del lavoro non compare; su telefono resta "Copia 3S" anche dopo che l'hai cambiato (1 volta). Tocchi la corolla e il pannello dice "Oggetto", tocchi la base dello stelo dello stesso fiore e dice "Area" con altri comandi (3 su 3). PR 11: nel Banco lo stesso disegno esce come `Anemone.svg` e `Scena.png` (3 su 3).
- **Perché conta:** è di nuovo #89.
- **Correzione:** nome sempre visibile e modificabile, con "modificato"; un fiore è un fiore ovunque lo tocchi.
- **Gravità:** media · **gusto:** no · **nuova direzione:** resta

### W24. "25 conflitti" avvisa ma non aiuta
- **Dove:** Compositore, pastiglia in alto.
- **Prova:** il clic accende solo i riquadri (dal codice; cliccato con 0 conflitti). Il numero 25 è stato visto 1 volta con un oggetto mio in un'area.
- **Perché conta:** un allarme rosso senza una via d'uscita sembra un tuo errore, e magari quella sovrapposizione la vuoi.
- **Correzione:** il clic mostra quali fiori e offre "sistema", "meno fiori", "va bene così".
- **Gravità:** bassa · **gusto:** in parte · **nuova direzione:** resta

### W25. Filtrare le penne cambia penna e butta le regolazioni
- **Dove:** Studio in main, Tratto Lab.
- **Prova:** larghezza a 6,7, clic sul filtro "Bic & Gessi": passa alla Bic e la regolazione è persa (2 su 2). Anche "Inspect in Lab" sulla stessa penna azzera tutto.
- **Perché conta:** volevi solo guardare l'elenco.
- **Correzione:** il filtro filtra. Ogni penna ricorda le sue regolazioni.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta quando si porta dentro la scelta della penna

## E. Passare da una parte all'altra

### W26. Un segno non passa da una pagina all'altra, e la penna non arriva al disegno
- **Dove:** sito pubblicato, Studio in main, tutte le bozze.
- **Prova:** una curva dello Spine Lab non si apre nel Compositore, né come testo incollato né come file trascinato (1 volta; confermato nel codice). Il codice che rilegge i segni esiste, ma nessuna pagina lo usa. Nel Compositore la penna non si sceglie (dal codice). Nello Studio la penna scelta nel Lab e la linea disegnata non arrivano in Compositions, che ha solo scene già fatte e nessun foglio vuoto.
- **Perché conta:** è il cuore del progetto: linea, oggetto, scena, tratto, uscita. Oggi sono cinque isole.
- **Correzione:** un solo file di lavoro letto da tutte le parti. La penna è un modo di guardare lo stesso disegno.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta; è la ragione per farne una pagina sola

### W27. L'ingresso del sito non dice da dove partire, e lo Studio pubblicato è vecchio
- **Dove:** <https://inamorom.github.io/hand/> (provata la copia identica nel ramo `gh-pages`).
- **Prova:** quattro schede senza ordine; la stessa pagina ha quattro nomi. Tratto Lab e Pipeline non hanno un collegamento per tornare. Allo Studio pubblicato mancano "Show All Params", "Break the Pen" e "Mutate / Break", che in main ci sono (confronto dei file, verificato da me). La pagina di prova e le cinque versioni della PR 11 non sono pubblicate lì.
- **Perché conta:** Gio giudica una pagina senza i comandi che aveva chiesto in #43.
- **Correzione:** ripubblicare lo Studio da main; una pagina principale e le altre come "laboratori"; data e versione su ognuna.
- **Gravità:** media · **gusto:** in parte (ordine e nomi) · **nuova direzione:** resta, l'ingresso diventa la pagina nuova

### W28. Nel Tratto Lab non si può fare un disegno di due linee
- **Dove:** Studio in main, Freehand Draw.
- **Prova:** la seconda linea cancella la prima e il file esportato contiene un segno solo (2 su 2). Con "3-Segment Chain" acceso disegni, il tratteggio sparisce e il foglio resta identico, ma la pagina scrive "Fitted 10 cubics" (2 su 2). "Clear Canvas" lascia un punto nero, che finisce anche nei file esportati (2 su 2).
- **Perché conta:** sbagliare la seconda linea costa quella buona.
- **Correzione:** ogni linea si aggiunge; "sostituisci" è una scelta; foglio davvero vuoto.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** cade come pagina, resta la regola

### W29. In Compositions molti comandi non fanno nulla
- **Dove:** Studio in main.
- **Prova:** punti di divisione, tremolio e penna principale non cambiano nulla in 4 scene su 6; "Non-Overlap" agisce solo sul prato (tabella fatta 1 volta).
- **Perché conta:** muovi un comando, non succede niente, e pensi di aver sbagliato tu.
- **Correzione:** mostrare solo i comandi che agiscono sulla scena aperta.
- **Gravità:** media · **gusto:** no · **nuova direzione:** resta come regola

## F. Portare fuori il disegno

### W30. I file esportati sono sporchi
- **Dove:** Compositore (SVG), Studio (PNG), PR 11.
- **Prova:** l'SVG contiene la cornice tratteggiata dei margini (3 file su 3; `svg-con-cornice`; `src/compositore/main.ts:1685`). Il PNG dello Studio contiene griglia, cornice e, nel prato, etichette come "dot-1" e "P2-low:exit" (2 su 2; `png-con-etichette`). Con la riproduzione al 40% il PNG esce disegnato a metà. PR 11: griglia nel PNG di Nodi (2 file) e Albero (1 file); l'SVG del Foglio è identico con due penne diverse (1 confronto); il PNG della scena in Lente è a circa 74 punti per pollice (2 file).
- **Perché conta:** è il momento in cui il disegno esce dal programma, e va ripulito a mano.
- **Correzione:** si esporta sempre il disegno pulito e intero; "con griglia" e "con guide" solo se lo chiedi.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W31. Da metà delle pagine non esce niente
- **Dove:** PR 9, 13, 14 e pagina di prova (nessuna esportazione); Compositore (niente PNG).
- **Prova:** nessun comando sullo schermo e nessun codice di scaricamento nelle tre bozze. Nel Compositore il file si chiama sempre `hand-studio-foglio-bianco.svg`, per ogni foglio.
- **Perché conta:** il percorso finisce con una foto dello schermo.
- **Correzione:** un solo "Esporta" con SVG in mm, PNG con la grandezza scelta e file di lavoro, con il nome del lavoro.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W32. "8-Glyph Font JSON" non è un font
- **Dove:** Studio in main, Calligraphy.
- **Prova:** il file contiene sempre le stesse 8 voci, qualunque testo si scriva. Per il font serve uno script a parte.
- **Perché conta:** sembra l'ultimo passo della parte 4 e non lo è.
- **Correzione:** nome onesto ("prova di 8 lettere") finché il font non si costruisce dalla pagina.
- **Gravità:** bassa · **gusto:** no · **nuova direzione:** resta

## G. Le cinque versioni della PR 11

Lo stesso compito in ognuna. I numeri sono i clic contati dall'apertura della pagina, da leggere come ordine di grandezza.

| Compito | Foglio | Nodi | Banco | Albero | Lente |
|---|---|---|---|---|---|
| Foglio bianco | riesce | riesce | manca | manca | manca |
| Un fiore | 13 | 15 | 22, a fatica | 11 | 10, il migliore |
| Più copie nella scena | non trovato | sono varianti, non copie | riesce | una sopra l'altra | solo in fila |
| Penna e carta | riesce | riesce | riesce | riesce | non si vede sul disegno |
| SVG | ignora la penna | una copia sola | rischia il disegno sbagliato | riesce | riesce |
| PNG | riesce | griglia dentro | riesce | griglia dentro | bassa risoluzione |
| Annullare la penna | no | no | riesce | no | no |
| Ricaricare, o cambiare versione | perso | perso | perso | perso | perso |

### W33. Cambi penna, premi Annulla e sparisce il disegno
- **Dove:** Foglio, Nodi, Albero, Lente. Il Banco è corretto.
- **Prova:** creata una linea, scelta una penna, Ctrl+Z: la penna resta e la linea sparisce (2 su 2 in Foglio, Nodi e Albero). In Lente la penna resta (3 su 3) e sparisce l'ultima copia (1 volta). Causa: la storia ricorda il disegno ma non la penna (`src/versioni/lente/stato.ts:86`, `albero/stato.ts:65`, `foglio/stato.ts`).
- **Perché conta:** provare le penne è il gesto più frequente, e qui costa un pezzo di disegno.
- **Correzione:** penna, carta e tono dentro la storia, come fa già il Banco.
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta

### W34. Banco: fai un fiore, vai a Uscita e scarichi l'Anemone
- **Dove:** Banco, dal passo 2 Oggetto al passo 5 Uscita.
- **Prova:** costruito il fiore, l'uscita mostra e scarica `Anemone.svg` (3 su 3; `banco-fiore-fatto`, `banco-esce-anemone`). Serve prima un collegamento piccolo, "+ scena nuova con…".
- **Perché conta:** le frecce tra i passi promettono che il lavoro scorra. Qui si interrompe in silenzio e consegna un altro disegno.
- **Correzione:** esce sempre ciò che hai in mano, oppure un tasto evidente "metti nella scena".
- **Gravità:** alta · **gusto:** no · **nuova direzione:** resta come regola

### W35. In tre versioni su cinque non si può partire da un foglio bianco
- **Dove:** Banco, Albero, Lente.
- **Prova:** i menu hanno dieci disegni e nessun "nuovo". In Lente il fiore nuovo si aggiunge in fondo a dieci già fatti, da togliere uno a uno (a ogni apertura).
- **Perché conta:** #97, "si parte da un canvas bianco", e #89, "troppe cose già esposte".
- **Correzione:** foglio nuovo come prima scelta, esempi a parte. Il Compositore lo fa già bene.
- **Gravità:** alta · **gusto:** solo che cosa si vede all'apertura · **nuova direzione:** lo decide la direzione

### W36. Le copie non si mettono dove vuoi
- **Dove:** Foglio, Nodi, Albero, Lente.
- **Prova:** Nodi: "copie" sono varianti da guardare e il file ne contiene una sola (3 su 3). Albero: la seconda nasce esattamente sopra la prima e non si vede (2 su 2; `albero-copie-sovrapposte`). Lente: trascinarne una sposta tutto il foglio (2 su 2). Foglio: nel pannello Scena il comando non c'è; la scheda intera non è stata provata.
- **Perché conta:** il posizionamento nel campo è la priorità di #97 ed è il passaggio più debole di tutte le versioni.
- **Correzione:** prendi l'oggetto e lo trascini; con Alt ne lasci una copia. La copia nuova nasce accanto, mai sopra.
- **Gravità:** alta · **gusto:** solo il gesto esatto · **nuova direzione:** lo decide la direzione

### W37. Banco: attacchi un petalo alla corona e finisce altrove
- **Dove:** Banco, "+ regola: attacca…".
- **Prova:** cliccata un'apertura della corona e scelto il petalo, la regola nasce su "fine", già occupata, e sul foglio non compare nulla (3 su 3). In Foglio e Lente lo stesso gesto funziona.
- **Perché conta:** il comando sembra guasto proprio nel passo che fa nascere il fiore.
- **Correzione:** la regola parte da ciò che hai in mano. Se il risultato è vuoto, si vede sul disegno.
- **Gravità:** alta nel Banco · **gusto:** no · **nuova direzione:** cade come pagina, resta la regola

### W38. Lente: scegli una penna e il disegno non cambia
- **Dove:** Lente, livelli Scena e Fiore.
- **Prova:** cambia solo la scritta sul cartellino (2 su 2 al livello Fiore). L'inchiostro arriva solo avvicinandosi ancora, o con una casella spenta.
- **Perché conta:** un'azione senza risposta fa pensare di aver sbagliato.
- **Correzione:** scegliere una penna la mostra subito, dove sei.
- **Gravità:** media · **gusto:** in parte · **nuova direzione:** resta come regola

### W39. Nodi: i tasti dello zoom coprono un sesto del disegno
- **Dove:** Nodi, pannello del disegno (`nodi-zoom-copre`).
- **Prova:** i tre tasti sono alti quanto il pannello, 94 × 816 punti, a ogni apertura della pagina in un file solo. Causa: una classe con lo stesso nome di quella della versione Foglio (`nodi.css:62`, `foglio.css:2`).
- **Perché conta:** parte del disegno resta nascosta mentre lavori.
- **Correzione:** cambiare nome alla classe.
- **Gravità:** media · **gusto:** no · **nuova direzione:** cade

### W40. La scorta di pezzi cambia da una versione all'altra
- **Dove:** tutte e cinque.
- **Prova:** Occhiello e Giro ci sono in Foglio, Albero e Lente; mancano in Nodi (foglio nuovo) e in Banco (2 su 2). Lente mostra circa 45 pezzi, compresi "Gomito 5 (ricalco)".
- **Perché conta:** un pezzo imparato sembra scomparso, e il fiore diventa più lungo da fare.
- **Correzione:** una scorta unica con miniature, pezzi base in cima e ricalchi in fondo.
- **Gravità:** media · **gusto:** in parte (quali pezzi in cima) · **nuova direzione:** resta

---

## Che cosa funziona e va tenuto
- **Compositore:** scelta della misura del foglio, SVG alla misura giusta in mm (210×297, 420×297, 500×200), nastro su spina (tocchi i punti, poi li tiri), Annulla solido per le azioni fatte sul foglio.
- **PR 9 (gesti):** l'unico vero foglio bianco delle bozze, un fiore in quattro gesti, linea a mano libera, ripresa dopo la ricarica, doppio clic che apre il disegno nelle sue parti.
- **PR 14 (banco):** il cassetto con i propri oggetti e il loro nome.
- **PR 11:** Lente ha il modo più chiaro di far crescere un fiore (il "+" sull'apertura con le miniature); Albero, trascinare un pezzo su un'apertura; Banco, l'uscita con anteprima, punti per mm e margini, e l'unico Annulla che copre la penna.
- **Spine Lab:** SVG pulito in millimetri.

## Limiti di questa ricerca
- Browser senza finestra, non il computer di Gio. L'indirizzo pubblico non è stato aperto: è stata provata la copia nel ramo `gh-pages`.
- La pagina Pipeline prende lo stile da un indirizzo esterno che qui era bloccato, quindi non è stata giudicata.
- Su telefono è stato provato solo il percorso minimo del Compositore, che riesce.
