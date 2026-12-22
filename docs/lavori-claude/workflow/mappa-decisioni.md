# Tutte le decisioni, dal foglio bianco al file

21/12/2026. 53 momenti in cui Gio può decidere qualcosa, dentro le cinque macrofasi che per adesso gli vanno bene. La versione breve e disegnata per lui è una pagina a parte. Questo file serve a chi costruisce `segno.html`. Nasce da `sorgenti/mappa.mjs`: si corregge lì e si rilancia `node scrivi-md.mjs`.

I numeri con # sono messaggi di Gio in `INTENTO.md`. "Proposta dell'agente" vuol dire che Gio non l'ha mai detto. W, G e C sono i problemi in `/mnt/project-files/problemi/` (workflow, generalizzazione, chiarezza). "Motore" dice se la cosa esiste nella PR 17.

| Fase | Momenti | La domanda |
|---|---|---|
| Segno | 12 | Che linea è? |
| Oggetto | 16 | Cosa cresce, dove, e come si attacca? |
| Foglio | 13 | Quanti, da dove, quanto vicini? |
| Inchiostro | 7 | Con cosa è disegnato? |
| Esporta | 5 | Cosa esce, e in che forma? |

Nel motore: 19 ci sono, 27 in parte, 7 mancano.

## Il passaggio che non era chiaro: dal segno all'oggetto

**Non c'è un momento in cui il segno "diventa" oggetto.** Un segno è già un oggetto fatto di un pezzo solo. Quando ci cresce sopra qualcosa, i pezzi sono due e resta la stessa cosa. Nessun bottone "crea oggetto", nessun modulo, nessun cambio di pagina.

**Segno, oggetto e foglio sono tre distanze della stessa cosa** (proposta). Da vicino vedi una linea e le sue mosse. Un passo indietro vedi i pezzi e come si attaccano. Un altro passo indietro vedi il foglio. Doppio tocco per entrare, "indietro" per uscire. Un oggetto dentro un oggetto è solo un passo in più, senza un limite (#50).

**Ci si arriva da due strade, e finiscono nello stesso posto:**
- **Prima tutto, poi i pezzi.** Disegni il fiore di seguito, come lo faresti a penna, poi metti un pallino dove finisce un pezzo. È quello che Gio ha fatto sulle tavole (#69–#73).
- **Un pezzo alla volta.** Disegni la linea, tocchi il "+" in punta, disegni il pezzo dopo. È come lo racconta al #2 ("then from this dot we have a radiation of lines") e al #80 (non dover pensare già dall'inizio alla fine).

Quale delle due si vede per prima lo decide Gio (domanda aperta). La pagina deve reggere tutte e due.

**Cinque domande bastano per attaccare qualunque cosa**, sempre in quest'ordine: dove (O3, O5), cosa (O4, O6), come (O7, O8), quante volte (O9), quanto diversi (O10). Sono le parti della Regola nella grammatica.

## Vale in ogni momento

- **C'è sempre una scelta già fatta.** Si vede, si può cambiare, e hand non si ferma mai ad aspettare una risposta. È il tuo "never force me" (#84).
- **Ogni numero può restare fisso o cambiare.** Fisso, a turno, dal primo all'ultimo, più o meno a caso. Sempre lo stesso comando, ovunque ci sia un numero (#50, #57).
- **Chi cambia: tutti, alcuni, solo questo.** Quattro disegnini, sempre gli stessi, ogni volta che tocchi una cosa ripetuta.
- **Quello che metti a mano resta fermo.** Rimescolare, aggiungere o cambiare una regola non lo sposta. Si vede che l'hai toccato tu, e puoi ridarlo alla regola.
- **Annulla prende tutto.** Un gesto è un passo. Vale per forma, regole, penna, carta e dado, anche dopo essere passato da un'altra parte (#88).
- **Si salva da solo.** Riapri e sei dov'eri. I tuoi pezzi restano, anche con un foglio nuovo.

## Segno: Che linea è?

*Nel caso vero (fiore lungo della cascata, foto 23.15_#2): Una linea sola, lunga 188 mm, che sale a S, fa due giri e finisce con una coda.*

### S1 · Da cosa parti
- **Ha davanti:** Un foglio bianco, un punto da cui cominciare e in basso i tuoi pezzi già fatti.
- **Può decidere:** disegni a mano libera; monti mosse: dritto, curva, occhiello; fai crescere la linea dal punto di partenza con le regole della curva; scrivi una formula; ricalchi una foto; riapri un tuo pezzo.
- **Se non decide niente:** Mano libera: tocchi il foglio e disegni.
- **Agisce su:** Il segno nuovo.
- **Torna indietro:** Annulla toglie il segno. Il modo di partire si cambia anche dopo: un segno fatto a mano si può poi regolare con le mosse.
- **Chi l'ha chiesto:** #97, #80, #52, #86 · **Motore:** in parte. A mano, a mosse e a formula ci sono (8 famiglie di curve). Manca il ricalco dalla foto dentro la pagina: oggi è uno strumento a parte (architettura/strumenti/misura.ts).

### S2 · Quanto resta com'è uscito dalla mano
- **Ha davanti:** Il gesto appena fatto, e sopra la versione pulita da hand.
- **Può decidere:** la tieni com'è; la pulisci poco o tanto; sposti i tagli tra una mossa e l'altra.
- **Se non decide niente:** Pulizia leggera, e hand divide il gesto in mosse da solo. Il gesto vero resta salvato sotto.
- **Agisce su:** Questo segno.
- **Torna indietro:** "Torna al gesto" riprende la mano originale, anche giorni dopo.
- **Chi l'ha chiesto:** #2, #86, **proposta dell'agente** · **Motore:** in parte. Il gesto diviso in mosse c'è solo nel mockup. Il gesto originale salvato sotto manca.

### S3 · Da dove parte e verso dove
- **Ha davanti:** Il primo punto della linea, con una freccia corta.
- **Può decidere:** il punto di partenza; l'inclinazione all'inizio; il verso: la partenza può diventare l'arrivo.
- **Se non decide niente:** Parte dove hai appoggiato il dito, nella direzione in cui sei andato.
- **Agisce su:** Questo segno. Tutto quello che viene dopo lo segue.
- **Torna indietro:** Annulla. "Inverti" due volte è come non averlo toccato.
- **Chi l'ha chiesto:** #80, #1 · **Motore:** c'è. "Verso: indietro" oggi non cambia niente con nessuna penna (G42).

### S4 · Ogni mossa: quanto è lunga e quanto gira
- **Ha davanti:** La mossa accesa sul disegno, con una maniglia e due numeri: millimetri e gradi.
- **Può decidere:** la lunghezza; quanto gira; da che parte gira.
- **Se non decide niente:** I numeri letti dal tuo gesto.
- **Agisce su:** Questa mossa. Quello che viene dopo si sposta con lei e tiene la sua forma.
- **Torna indietro:** Annulla, oppure tocchi il numero e torna quello di prima.
- **Chi l'ha chiesto:** #80, #86 · **Motore:** c'è. Passaggi allunga e piega.

### S5 · Dove gira stretto e dove largo
- **Ha davanti:** Il grafico della curva, sotto il disegno: alto dove la linea stringe, basso dove si distende.
- **Può decidere:** la forma del grafico; per ogni punto del grafico: scalino, spigolo, liscio, molto liscio; per ogni tratto tra due punti: dritto, morbido, a scalino.
- **Se non decide niente:** Il grafico letto dal gesto. In una mossa nuova gira uguale dappertutto.
- **Agisce su:** Questa mossa, o la linea intera.
- **Torna indietro:** Annulla. "Piatto" rimette la curva uguale dappertutto.
- **Chi l'ha chiesto:** #80, #30, #86 · **Motore:** c'è. Grafici piega/lungo e piega/spigoli. Le curve fatte coi grafici si perdono dentro un oggetto (G26): da correggere.

### S6 · Come passa da una mossa all'altra
- **Ha davanti:** Un pallino tra due mosse.
- **Può decidere:** spigolo; liscio; molto liscio, senza scatti nella curva.
- **Se non decide niente:** Liscio dove la mano era liscia, spigolo dove hai fatto una punta.
- **Agisce su:** Questo passaggio.
- **Torna indietro:** Annulla, o ritocchi il pallino.
- **Chi l'ha chiesto:** #4, #30 · **Motore:** c'è. Nella pagina servono quattro parole sole, sempre le stesse: scalino, spigolo, liscio, molto liscio (C49, G29).

### S7 · Aggiungere, togliere, ripetere, specchiare
- **Ha davanti:** Una mossa accesa e pochi comandi accanto.
- **Può decidere:** ne aggiungi una in punta o in mezzo; la togli; la ripeti di seguito: tre occhielli in fila; la specchi; la fai saltare: qui la penna si alza.
- **Se non decide niente:** La linea resta com'è.
- **Agisce su:** La mossa accesa.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #4, #50 · **Motore:** c'è. Una mossa ripetuta resta grande uguale (1:1).

### S8 · Lo spessore, e tutto ciò che cambia lungo la linea
- **Ha davanti:** Un secondo grafico, lungo quanto la linea.
- **Può decidere:** quale valore: spessore, pressione, inclinazione, velocità, quanto è bagnata; la sua forma; la continuità a ogni punto.
- **Se non decide niente:** Decide la penna del foglio.
- **Agisce su:** Questa linea, dalla partenza alla fine, anche attraverso più mosse.
- **Torna indietro:** Annulla. "Come la penna" cancella il grafico.
- **Chi l'ha chiesto:** #26, #30 · **Motore:** in parte. I grafici ci sono; valgono solo per alcune penne (G43).

### S9 · Quanto è rigida e quanto è morbida
- **Ha davanti:** La linea divisa in zone: ferma, elastica.
- **Può decidere:** quale tratto tiene la sua forma; quale si può stirare e piegare quando sposti la testa; cosa non cambia mai: lunghezza, occhielli o direzione di partenza.
- **Se non decide niente:** Una linea che regge qualcosa in punta è morbida. Gli occhielli restano occhielli.
- **Agisce su:** Questo segno, ovunque lo usi.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #94, #80 · **Motore:** in parte. Rigido e morbido esistono nel Compositore di PR 17, non nella grammatica. Resta da chiedere a Gio cosa non deve cambiare mai.

### S10 · Segue qualcosa
- **Ha davanti:** La linea e, in grigio, la guida che segue.
- **Può decidere:** niente: va dove dici tu; si piega lungo un'altra linea, come un nastro sulla sua spina; la tira qualcosa: il peso, la luce, un lato del foglio.
- **Se non decide niente:** Non segue niente.
- **Agisce su:** Questo segno.
- **Torna indietro:** Annulla. Togliendo la guida la linea torna quella di prima.
- **Chi l'ha chiesto:** #97, #52, #80 · **Motore:** in parte. Nastro su spina solo nel Compositore, e in due versioni diverse (G4). Tira verso un lato e segue un campo sono passaggi della grammatica.

### S11 · Aperta o chiusa
- **Ha davanti:** La punta vicino alla partenza.
- **Può decidere:** lasci la linea aperta; la chiudi in un anello.
- **Se non decide niente:** Aperta.
- **Agisce su:** Questo segno.
- **Torna indietro:** Annulla, o tiri via la punta.
- **Chi l'ha chiesto:** dalle foto di Gio, **proposta dell'agente** · **Motore:** manca. Serve agli anelli del foglio corallo (094452905). Chiudere una forma su un punto già esistente è un buco noto (logica.md 2.1).

### S12 · Ti basta così?
- **Ha davanti:** Il segno finito, un "+" in punta e l'ingresso al foglio.
- **Può decidere:** lo porti sul foglio così; ci fai crescere qualcosa; fai un altro segno.
- **Se non decide niente:** Resta lì, già salvato. Non devi confermare niente.
- **Agisce su:** Questo segno.
- **Torna indietro:** Lo riapri quando vuoi.
- **Chi l'ha chiesto:** #97, #84 · **Motore:** manca. Manca il salvataggio (W1, W2).

## Oggetto: Cosa cresce, dove, e come si attacca?

*Nel caso vero (fiore lungo della cascata, foto 23.15_#2): In punta alla linea, dopo un piccolo vuoto, un puntino. Dal puntino, tre baffi a ventaglio.*

### O1 · Un pezzo o tanti pezzi
- **Ha davanti:** Quello che hai disegnato, tutto di seguito o a pezzi.
- **Può decidere:** resta una linea sola; metti un pallino dove finisce un pezzo e comincia l'altro, senza cambiare la forma; unisci due pezzi in uno.
- **Se non decide niente:** Un pezzo per ogni volta che hai alzato la penna.
- **Agisce su:** Questo disegno.
- **Torna indietro:** Togli il pallino e i due pezzi tornano uno.
- **Chi l'ha chiesto:** #4, #69, #71 · **Motore:** in parte. È il modo in cui Gio ha annotato le tavole: fiore già fatto, pezzi 1, 2, 3 e un pallino tra uno e l'altro. Nella grammatica i pezzi ci sono, manca il gesto che divide una linea disegnata in due pezzi.

### O2 · Sono lo stesso pezzo?
- **Ha davanti:** Tre baffi disegnati a mano, uno per uno.
- **Può decidere:** restano tre pezzi diversi, come li hai fatti; diventano un pezzo solo ripetuto tre volte.
- **Se non decide niente:** Restano diversi. hand può dirti "si somigliano", ma non li cambia.
- **Agisce su:** I pezzi che hai scelto.
- **Torna indietro:** "Separa" li ridà come li avevi disegnati.
- **Chi l'ha chiesto:** #50, #84, **proposta dell'agente** · **Motore:** manca. È il punto in cui un disegno diventa una regola. Le differenze tra i tre diventano il "quanto sono diversi" di O10.

### O3 · Dove può crescere qualcosa
- **Ha davanti:** La linea con i suoi punti di attacco. Partenza e fine ci sono sempre.
- **Può decidere:** quanti punti lungo la linea, e da dove a dove; quanti attorno a un puntino; regolari o irregolari; in che direzione guardano.
- **Se non decide niente:** Solo la partenza e la fine.
- **Agisce su:** Questo pezzo, ovunque lo usi.
- **Torna indietro:** Annulla. Togliere un punto occupato chiede cosa fare di ciò che ci cresce.
- **Chi l'ha chiesto:** #4, #50 · **Motore:** c'è. I punti non cambiano mai la forma della linea (#4). Aprire gruppi con quante, da, a, irregolarità, direzione.

### O4 · Cosa cresce lì
- **Ha davanti:** Un "+" sul punto di attacco e i tuoi pezzi in miniatura.
- **Può decidere:** un segno nuovo, disegnato lì; un tuo pezzo; lo stesso pezzo un'altra volta; un oggetto intero, con dentro altri oggetti; niente.
- **Se non decide niente:** Il punto resta vuoto.
- **Agisce su:** I punti scelti in O5.
- **Torna indietro:** Annulla. Scambiare un pezzo con un altro tiene il posto e il modo di attaccarsi.
- **Chi l'ha chiesto:** #2, #4, #50 · **Motore:** c'è. Nella libreria di PR 17 un oggetto creato non può contenerne un altro (G2); nella grammatica sì.

### O5 · Su quali punti
- **Ha davanti:** I punti numerati, quelli scelti accesi.
- **Può decidere:** tutti; uno sì e uno no; uno ogni tre; il primo o l'ultimo; solo da un lato; quelli che tocchi col dito.
- **Se non decide niente:** Solo il punto che hai toccato.
- **Agisce su:** Questa regola.
- **Torna indietro:** Annulla, o ritocchi i punti.
- **Chi l'ha chiesto:** #50 · **Motore:** c'è. Campo "quali". Se nessun punto risponde bisogna dirlo sul disegno (G39).

### O6 · Sempre lo stesso o a scelta
- **Ha davanti:** I pezzi che possono crescere lì, con quanto spesso ognuno.
- **Può decidere:** sempre lo stesso; a turno; dal primo all'ultimo, cambiando piano; a caso, con più peso a uno o all'altro; a volte niente.
- **Se non decide niente:** Sempre lo stesso.
- **Agisce su:** Tutti i punti di questa regola.
- **Torna indietro:** Annulla. Il dado rimescola solo questa scelta.
- **Chi l'ha chiesto:** #57, #50 · **Motore:** c'è. turno, ordine, caso con pesi, null.

### O7 · Come si attacca
- **Ha davanti:** L'incontro tra due pezzi, ingrandito.
- **Può decidere:** continua: la penna non si alza; fa una punta; salta un vuoto, e quanto grande; incrocia; con che angolo; quale capo del pezzo tocca.
- **Se non decide niente:** Continua liscio. Se lo hai disegnato staccato, tiene il tuo vuoto.
- **Agisce su:** Questa regola, quindi tutti i pezzi che ha attaccato.
- **Torna indietro:** Annulla, o "come prima".
- **Chi l'ha chiesto:** #2, #4, #50 · **Motore:** in parte. Liscio, spigolo, vuoto e angolo ci sono. "Incrocia" manca e serve al foglio corallo.

### O8 · Cosa passa da un pezzo all'altro
- **Ha davanti:** I due grafici dello spessore, uno accanto all'altro, col punto di incontro.
- **Può decidere:** lo spessore continua; riparte da capo; continua anche la pendenza; lo stesso per pressione, inclinazione e gli altri valori.
- **Se non decide niente:** Se la penna non si alza lo spessore continua. Se si alza, riparte. È scritto lì, non deciso di nascosto.
- **Agisce su:** Questo incontro.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #26, #84 · **Motore:** in parte. Oggi la partenza del motore è "libero". Gio al #84 vuole deciderlo sempre lui. Lo spessore passa bene in un caso solo (G37).

### O9 · Quante volte di seguito
- **Ha davanti:** Un pezzo e la sua copia attaccata in punta.
- **Può decidere:** quante volte; sempre uguale o che cambia piano; se sale, scende o gira.
- **Se non decide niente:** Una volta. Le copie restano grandi uguali.
- **Agisce su:** Questa catena.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #4, #50 · **Motore:** c'è. Campo "volte". Non si può ancora toccare un anello solo della catena (G35).

### O10 · Quanto sono diversi tra loro
- **Ha davanti:** Tutte le copie insieme, e in trasparenza come potrebbero venire.
- **Può decidere:** quali valori cambiano: lunghezza, giro, angolo, spessore; di quanto; a caso, a turno o dal primo all'ultimo; un altro tiro di dado; quale copia tenere ferma.
- **Se non decide niente:** Tutte uguali.
- **Agisce su:** Le copie di questa regola.
- **Torna indietro:** I tiri di dado restano in fila: torni a quello che ti piaceva.
- **Chi l'ha chiesto:** #50, #57 · **Motore:** in parte. "± a caso" c'è, ma non su ogni numero (G34). La fila dei tiri manca (W9).

### O11 · Ne tocchi uno: cambia chi?
- **Ha davanti:** Un baffo tirato col dito, e quattro disegnini.
- **Può decidere:** tutti; uno sì e uno no; i vicini, sfumando; solo questo.
- **Se non decide niente:** Tutti (ipotesi nostra, da provare).
- **Agisce su:** Quello che scegli qui. Vale fino a quando non cambi.
- **Torna indietro:** Annulla, oppure "torna come gli altri" sulla copia ritoccata, che resta segnata.
- **Chi l'ha chiesto:** chat 21/12, **proposta dell'agente** · **Motore:** in parte. Parole di Gio: "deve poter essere gestito". Nel motore: tutti = regola, solo questo = singoli. Sfumare sui vicini manca.

### O12 · Le linee si possono toccare?
- **Ha davanti:** L'oggetto, con in evidenza i punti dove le linee passano vicine.
- **Può decidere:** si incrociano libere; si incrociano poco; tengono una distanza, e quanta.
- **Se non decide niente:** Libere.
- **Agisce su:** Le linee dentro questo oggetto.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #74, #1 · **Motore:** in parte. Il motore di PR 17 tiene separate solo le teste. La distanza tra le linee c'è nel prototipo PR 6. Due regole insieme si annullano (G38).

### O13 · Qual è la testa
- **Ha davanti:** I pezzi dell'oggetto, con un alone attorno a quelli fermi.
- **Può decidere:** quale parte è la testa; quanto spazio vuole attorno; quali parti sono molli.
- **Se non decide niente:** Quello che cresce in punta è la testa. La linea sotto è molle.
- **Agisce su:** Questo oggetto, ovunque lo usi.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #1, #94 · **Motore:** in parte. C'è nel Compositore di PR 17, non nella grammatica. Sul foglio serve a F7 e F8.

### O14 · Come si chiama
- **Ha davanti:** La miniatura dell'oggetto e un nome già proposto.
- **Può decidere:** il nome; se tenerlo tra i tuoi pezzi.
- **Se non decide niente:** Un nome provvisorio, per esempio "Fiore 1". È già tra i tuoi pezzi.
- **Agisce su:** Questo oggetto.
- **Torna indietro:** Lo rinomini quando vuoi, e cambia dappertutto.
- **Chi l'ha chiesto:** #4, #50 · **Motore:** in parte. La libreria oggi muore con il foglio (W3).

### O15 · Quali manopole restano davanti
- **Ha davanti:** L'oggetto finito e l'elenco di tutti i suoi valori.
- **Può decidere:** le 3–5 manopole che vuoi vedere subito; il loro nome; fin dove arrivano.
- **Se non decide niente:** Le ultime che hai toccato. Le altre restano tutte, un tocco più in là.
- **Agisce su:** Questo oggetto.
- **Torna indietro:** Cambi le manopole quando vuoi, il disegno non si muove.
- **Chi l'ha chiesto:** #43, #46, #89, **proposta dell'agente** · **Motore:** in parte. "Valori con un nome" ci sono. Una linea ha 16 manopole, un fiore 3 (G33).

### O16 · Lo cambi e lo stavi già usando
- **Ha davanti:** Il pezzo aperto e scritto "usato 4 volte".
- **Può decidere:** cambiano tutte le volte che lo usi; ne fai uno nuovo, simile.
- **Se non decide niente:** Cambiano tutte, tranne quello che avevi ritoccato a mano.
- **Agisce su:** Tutti i posti in cui è usato.
- **Torna indietro:** Annulla riporta tutti i posti insieme.
- **Chi l'ha chiesto:** #50, **proposta dell'agente** · **Motore:** in parte. Nel Compositore si aggiornano solo in parte (W17), e "Duplica" non duplica (W20, G18).

## Foglio: Quanti, da dove, quanto vicini?

*Nel caso vero (fiore lungo della cascata, foto 23.15_#2): Tre fiori partono quasi dallo stesso punto: due a occhielli e il fiore lungo.*

### F1 · Che foglio è
- **Ha davanti:** Un rettangolo bianco con la sua misura.
- **Può decidere:** la misura; verticale o orizzontale; i margini, e se si possono superare.
- **Se non decide niente:** A4 verticale.
- **Agisce su:** Il foglio.
- **Torna indietro:** Annulla. Cambiare misura non sposta i fiori: ti chiede se scalarli.
- **Chi l'ha chiesto:** #97 · **Motore:** c'è. Formati A5, A4, A3, quadrato, panoramico, libero.

### F2 · Uno alla volta o tanti insieme
- **Ha davanti:** I tuoi oggetti in fila accanto al foglio.
- **Può decidere:** ne appoggi uno col dito; ne semini tanti in una zona; parti da una disposizione che hai già.
- **Se non decide niente:** Uno, dove tocchi.
- **Agisce su:** Il foglio.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #97, #93 · **Motore:** c'è. Oggi l'area semina sempre rosette (W12, G9).

### F3 · Da dove crescono
- **Ha davanti:** La zona di partenza disegnata sul foglio.
- **Può decidere:** da un punto; da una linea, dritta o curva; da un'area; lungo un nastro; da tutto il foglio.
- **Se non decide niente:** Da una linea in basso.
- **Agisce su:** Questa zona. Ce ne possono essere più di una.
- **Torna indietro:** Annulla. La zona si sposta e si piega quando vuoi, i fiori la seguono.
- **Chi l'ha chiesto:** #1, #94, #97 · **Motore:** in parte. Il nastro come terreno non funziona se lo pieghi (G4).

### F4 · Quali oggetti, e quanto di ognuno
- **Ha davanti:** La zona e i pezzi che ci crescono, con una barra per ciascuno.
- **Può decidere:** quali; in che parti; se cambiano andando da una parte all'altra; a turno o a caso.
- **Se non decide niente:** Quello che avevi in mano.
- **Agisce su:** Questa zona.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #94, #57 · **Motore:** c'è. typeMix con pesi, turno e sfumatura.

### F5 · Quanti e quanto fitti
- **Ha davanti:** La zona piena.
- **Può decidere:** quanti; a passo regolare, irregolare o a mucchi; più fitti da una parte.
- **Se non decide niente:** Cinque, un po' irregolari.
- **Agisce su:** Questa zona.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #94 · **Motore:** c'è. Il campo "Densità" ignora la direzione scelta (G15).

### F6 · Direzione e grandezza
- **Ha davanti:** Una freccia per la zona, e il grafico da un lato all'altro.
- **Può decidere:** verso dove crescono; tutti paralleli o a ventaglio; grandi uguali, o che cambiano attraverso il foglio.
- **Se non decide niente:** Verso l'alto, grandi come li hai disegnati.
- **Agisce su:** Questa zona.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #50, #94, dalle foto di Gio · **Motore:** c'è. Niente rimpicciolisce da solo. Il foglio corallo invece vuole la grandezza che cambia.

### F7 · Quanto si possono toccare
- **Ha davanti:** Il foglio, con un alone attorno alle teste.
- **Può decidere:** le teste: mai, poco, libere; gli steli: mai, poco, liberi; chi si sposta per far posto.
- **Se non decide niente:** Le teste quasi mai, gli steli liberi.
- **Agisce su:** Tutto il foglio, o due oggetti scelti.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #1, #94 · **Motore:** in parte. Due comandi oggi non fanno niente (G13). Nel foglio 094448525 le teste si intrecciano: non può essere un divieto fisso.

### F8 · Sposti una testa
- **Ha davanti:** Un fiore preso dalla testa o dal piede.
- **Può decidere:** dove va la testa: lo stelo segue; dove va il piede: la testa resta; lo giri, lo specchi; lo sblocchi.
- **Se non decide niente:** Resta dove l'hai messo. Da lì in poi si scansano gli altri.
- **Agisce su:** Questo fiore, o quelli scelti in F9.
- **Torna indietro:** Annulla, oppure "rimetti al suo posto".
- **Chi l'ha chiesto:** #94, #80 · **Motore:** in parte. Oggi un fiore sistemato a mano si sposta quando ne aggiungi un altro (W15).

### F9 · Ne tocchi uno: cambia chi?
- **Ha davanti:** Gli stessi quattro disegnini di O11.
- **Può decidere:** tutti; uno sì e uno no; i vicini, sfumando; solo questo.
- **Se non decide niente:** Sul foglio, spostare vale solo per questo. Cambiare la forma vale per tutti.
- **Agisce su:** Quello che scegli qui.
- **Torna indietro:** "Torna come gli altri".
- **Chi l'ha chiesto:** chat 21/12, **proposta dell'agente** · **Motore:** in parte. La differenza tra spostare e cambiare forma è una proposta, da provare.

### F10 · Un altro tiro
- **Ha davanti:** Il foglio e gli ultimi tiri in miniatura.
- **Può decidere:** rimescoli tutto; rimescoli solo una cosa: posizione, tipo, forma; cosa tieni fermo.
- **Se non decide niente:** Resta il tiro che vedi, sempre uguale quando riapri.
- **Agisce su:** Tutto ciò che non è fermato a mano.
- **Torna indietro:** Tocchi una miniatura.
- **Chi l'ha chiesto:** #57, #96 · **Motore:** in parte. Il seme c'è. Mancano le miniature (W9) e i ritocchi seguono il posto, non il fiore (G11).

### F11 · I fiori sono legati tra loro?
- **Ha davanti:** Due fiori vicini, con i loro capi liberi accesi.
- **Può decidere:** ognuno per sé; una linea sola passa da uno all'altro; escono dallo stesso ceppo; sono agganciati in catena.
- **Se non decide niente:** Ognuno per sé.
- **Agisce su:** I fiori scelti, o la zona.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #1, #95 · **Motore:** in parte. "Attaccato a" oggi non attacca niente (G14). Serve ai fogli 094415976, 094444151 e 094452905.

### F12 · Chi sta davanti
- **Ha davanti:** Due oggetti che si coprono.
- **Può decidere:** le linee si vedono tutte; quello davanti interrompe quello dietro; l'ordine.
- **Se non decide niente:** Si vedono tutte, come con la penna vera.
- **Agisce su:** I due oggetti scelti.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** **proposta dell'agente** · **Motore:** manca. Mai chiesto. Serve solo quando arrivano gessi e colore.

### F13 · Riapri un fiore dal foglio
- **Ha davanti:** Un doppio tocco e il fiore si apre grande, col foglio in trasparenza.
- **Può decidere:** cambi tutti quelli uguali; cambi solo questo; esci.
- **Se non decide niente:** Cambiano tutti. Il foglio si aggiorna mentre lavori.
- **Agisce su:** Come O16.
- **Torna indietro:** Annulla vale anche dopo essere uscito.
- **Chi l'ha chiesto:** #97, #86 · **Motore:** manca. Oggi il doppio tocco seleziona soltanto (W16).

## Inchiostro: Con cosa è disegnato?

*Nel caso vero (fiore lungo della cascata, foto 23.15_#2): Linea fine nera su carta bianca. Poi, se vuoi, un gesso.*

### I1 · Quando scegli la penna
- **Ha davanti:** La penna in uso, sempre visibile in un angolo.
- **Può decidere:** prima di disegnare; mentre disegni; alla fine.
- **Se non decide niente:** Linea fine nera fin dal primo segno.
- **Agisce su:** Il foglio.
- **Torna indietro:** Cambiare penna non cambia mai la forma del segno.
- **Chi l'ha chiesto:** #23, #84 · **Motore:** manca. Il Compositore non usa nessuna penna (G5). Gio non ha ancora detto se la sceglie prima.

### I2 · Quale penna, e per chi
- **Ha davanti:** Le penne, provate sul tuo disegno e non su un campione.
- **Può decidere:** quale; per tutto il foglio, per un oggetto, per un pezzo solo.
- **Se non decide niente:** Una penna per tutto il foglio.
- **Agisce su:** Vince la scelta più vicina alla linea: pezzo, poi oggetto, poi foglio.
- **Torna indietro:** "Come il foglio" toglie la penna messa a un pezzo.
- **Chi l'ha chiesto:** #15, #17, #20 · **Motore:** in parte. La regola "vince il più vicino" c'è nella grammatica.

### I3 · Che carta
- **Ha davanti:** Il foglio con la sua grana.
- **Può decidere:** la grana; il tono; quanto si sente.
- **Se non decide niente:** Bianca e liscia.
- **Agisce su:** Il foglio.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #20, #23 · **Motore:** c'è. 5 grane, 5 toni.

### I4 · Nero o colore
- **Ha davanti:** Il disegno.
- **Può decidere:** tutto nero; il colore della penna; un colore per oggetto.
- **Se non decide niente:** Nero.
- **Agisce su:** Come la penna: foglio, oggetto, pezzo.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #23 · **Motore:** c'è

### I5 · Quanto è vera
- **Ha davanti:** La linea ingrandita e i valori della penna.
- **Può decidere:** tutti i suoi valori: acqua, secco, grana, setole, inclinazione; fin dove arrivano: "rompi la penna".
- **Se non decide niente:** Come la penna vera.
- **Agisce su:** Questa penna.
- **Torna indietro:** "Penna di serie" la rimette com'era. Ogni penna ricorda le sue regolazioni.
- **Chi l'ha chiesto:** #17, #43, #46 · **Motore:** c'è. Nel Tratto Lab. Filtrare le penne oggi cancella le regolazioni (W25).

### I6 · In che ordine va la penna
- **Ha davanti:** Il percorso della mano, animato.
- **Può decidere:** cosa viene prima; da che capo parte ogni linea; dove si alza.
- **Se non decide niente:** L'ordine in cui hai disegnato.
- **Agisce su:** Un oggetto.
- **Torna indietro:** Annulla.
- **Chi l'ha chiesto:** #1, **proposta dell'agente** · **Motore:** in parte. Cambia attacchi e code dell'inchiostro. "Verso" non funziona ancora (G42).

### I7 · Quanto trema la mano
- **Ha davanti:** La linea pulita e, sopra, quella che trema.
- **Può decidere:** quanto; a onde lunghe o corte; la forma o solo il bordo.
- **Se non decide niente:** Zero.
- **Agisce su:** Foglio, oggetto o pezzo.
- **Torna indietro:** Riportalo a zero: la linea pulita è sempre lì sotto.
- **Chi l'ha chiesto:** #2, #50, #80 · **Motore:** c'è. #80: per ora non interessa. Resta al suo posto, spento.

## Esporta: Cosa esce, e in che forma?

*Nel caso vero (fiore lungo della cascata, foto 23.15_#2): La cascata intera, pulita, alla misura vera.*

### E1 · Cosa esce
- **Ha davanti:** L'anteprima di quello che uscirà.
- **Può decidere:** tutto il foglio; solo quello che hai scelto; un pezzo.
- **Se non decide niente:** Tutto il foglio.
- **Agisce su:** Il file.
- **Torna indietro:** Esportare non cambia il disegno.
- **Chi l'ha chiesto:** #75 · **Motore:** in parte. Esce sempre ciò che hai davanti (W34).

### E2 · In che forma
- **Ha davanti:** Tre scelte con un ingrandimento ciascuna.
- **Può decidere:** linea pulita: SVG o PDF; inchiostro vero: PNG; tutti e due.
- **Se non decide niente:** PNG con l'inchiostro.
- **Agisce su:** Il file.
- **Torna indietro:** Ne fai un altro.
- **Chi l'ha chiesto:** #75, #20 · **Motore:** in parte. Il Compositore oggi non fa PNG (W31).

### E3 · Quanto grande
- **Ha davanti:** La misura in millimetri.
- **Può decidere:** la misura vera del foglio o un'altra; quanto è fitto il PNG; con o senza la carta.
- **Se non decide niente:** Misura vera, 300 punti per pollice, sfondo bianco.
- **Agisce su:** Il file.
- **Torna indietro:** Ne fai un altro.
- **Chi l'ha chiesto:** #97, **proposta dell'agente** · **Motore:** in parte. La cornice dei margini non deve mai uscire (W30).

### E4 · Uno o una serie
- **Ha davanti:** Gli ultimi tiri di F10.
- **Può decidere:** solo questo; più tiri della stessa regola.
- **Se non decide niente:** Solo questo.
- **Agisce su:** I file.
- **Torna indietro:** —
- **Chi l'ha chiesto:** #96, **proposta dell'agente** · **Motore:** manca

### E5 · Come si chiama
- **Ha davanti:** Il nome del lavoro.
- **Può decidere:** il nome.
- **Se non decide niente:** Il nome del foglio con la data.
- **Agisce su:** Il file.
- **Torna indietro:** —
- **Chi l'ha chiesto:** **proposta dell'agente** · **Motore:** in parte. Oggi il file si chiama sempre uguale (W31).

