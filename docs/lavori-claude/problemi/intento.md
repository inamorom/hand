# Problemi nell'intento di hand

21 dicembre 2026. Venti problemi, in quattro gruppi: manca il centro (1), contraddizioni vere (2–9), obiettivi difficili (10–14), cose che fanno male al progetto (15–20). In fondo ci sono i cambi di idea, che non sono contraddizioni, e una proposta di intento in una pagina da correggere.

Le frasi tra «» sono parole di Gio. Il numero è quello di `INTENTO.md` sul ramo della PR 17. Quando c'è una data, il messaggio è nella chat del progetto e in `INTENTO.md` manca. Tutto il resto è lettura mia. `INTENTO.md` non è stato toccato.

| # | Problema | Gravità |
|---|---|---|
| 1 | Non è scritto a cosa serve hand alla fine, né per chi è (Gio ha risposto il 21/12) | alta |
| 2 | Controllare tutto, ma vedere poco | alta |
| 3 | Comanda la partenza o comanda l'arrivo? | alta |
| 4 | Toccare il segno o cambiare la regola? | alta |
| 5 | Copia esatta, ma niente soluzioni ad hoc | alta |
| 6 | Un flusso solo, ma nei disegni ci sono pezzi staccati | media |
| 7 | Le teste non si sovrappongono, ma nei disegni a volte sì | media |
| 8 | Fiori sì, fiori no | media |
| 9 | «Never force me» e «una logica ferrea» | bassa |
| 10 | Realismo estremo per 30 penne, senza confronto con quelle vere | alta |
| 11 | Potente come Illustrator, chiaro a chi non sa niente, senza testi | alta |
| 12 | Tutto anche sul telefono | media |
| 13 | Inchiostro realistico, vettore pulito e risposta immediata insieme | media |
| 14 | La distanza ragionata tra le linee non è ancora una regola | media |
| 15 | Sempre versioni nuove, mai una scelta | alta |
| 16 | Più lavoro in parallelo di quanto se ne possa guardare | alta |
| 17 | Autonomia piena, ma il gusto è solo di Gio | alta |
| 18 | Ogni desiderio vale per sempre | alta |
| 19 | Due agenti sullo stesso pezzo, due motori | alta |
| 20 | Foto importanti su GitHub, ma GitHub è pubblico e deve restare leggero | media |

---

## Manca il centro

### 1. Non è scritto a cosa serve hand alla fine, né per chi è · alta

- «I want to build something that draws flowers» (#1)
- «prepara il sito come se fosse un software professionale» (#97)
- «I want people that know nothing about what they're doing to be able to understand it» (17/12)
- «Il nostro obiettivo è quello di... Cioè, trova almeno 50 problemi da risolvere.» (21/12)

**Perché pesa.** Sono tre progetti diversi: uno strumento personale per fare i tuoi disegni, un programma professionale, un programma per chiunque. Chiedono cose diverse a ogni bivio. Nel tuo strumento un gesto strano va bene se lo conosci tu; in uno per chiunque no. Senza questa scelta nessuno può dire quando hand è finito.

**Risposta di Gio (21/12).** «un misto tra programma professionale e una cosa per me più sul programma professionale»

**Come la leggo.** hand è un programma professionale, e i tuoi disegni sono il banco di prova: decidono se funziona. Tre conseguenze, che sono mie e si possono correggere:

- Un po' di tempo per impararlo è ammesso, come in ogni programma professionale. Il primo minuto però deve essere chiaro (problema 11).
- Contano anche le cose noiose: annulla, salva e riapri, esporta, nomi e livelli, niente che si perde.
- Quello che serve a un solo tuo foglio non entra nel programma (problema 5).

**Resta aperto.** Il traguardo. Propongo: dal foglio bianco rifai da solo uno dei tuoi fogli del 19 dicembre, lo salvi, lo riapri, lo cambi e lo esporti.

---

## Contraddizioni vere

### 2. Controllare tutto, ma vedere poco · alta

- «dammi l'opzione di poter parametrizzare sempre tutto» (#43), «tutte tutte le variabili quando accadono??» (#46)
- «ci sono troppe cose gia esposte e non so dove andare a mettere le mani» (#89)
- «I don't want to dumb it down» (17/12)

**Perché pesa.** È la causa principale della poca chiarezza. Oggi ci sono 72 variabili nella grammatica dei segni e più di 60 per la penna. Ogni volta che si esaudisce la prima richiesta si peggiora la seconda.

**Proposta.** Tutto esiste, poco si vede. Ogni oggetto mostra da 3 a 5 manopole, e quali sono lo scegli tu. Tutte le altre stanno dietro un clic, sempre nello stesso posto.

### 3. Comanda la partenza o comanda l'arrivo? · alta

- «I just want to be able to control everything from the starting point» (#80)
- «permetta di muovere una parte definita come più rigida» (#94)

**Perché pesa.** Sono due modi opposti di fare una linea. Se il gambo cresce dalla partenza, dove finisce la testa è una conseguenza. Se sposti la testa e il gambo si adatta, il gambo è calcolato tra due punti fissi e le sue regole di crescita (quanto gira, quanto è lungo) devono cedere. Le due cose insieme sullo stesso gambo si contraddicono, e il programma deve sapere quale vince. Lo Spine Lab segue soprattutto la prima idea, il Compositore la seconda.

**Proposta.** Ogni linea dice chi comanda. Di partenza comanda la crescita. Se afferri la testa, comanda l'arrivo: il gambo cambia lunghezza e curva quanto basta, e tiene il numero di occhielli e la direzione di partenza.

**Domanda.** Quando sposti la testa, cosa del gambo non deve cambiare mai: la lunghezza, gli occhielli o la direzione di partenza?

### 4. Toccare il segno o cambiare la regola? · alta

- «controllo totale direttamente sul segno» (#86)
- «i can be able to choose randomly what object» (#57), «an object allows for variation between instances» (#50)

**Perché pesa.** Se 20 viticci nascono da una regola e ne tiri uno, non è chiaro cosa vuoi: cambiare quello, cambiarli tutti, o cambiare quanto sono diversi tra loro. Il programma non può indovinarlo. Se sceglie in silenzio, il disegno fa cose che non ti aspetti.

**Risposta di Gio (21/12).** «deve poter essere gestito non so»

**Come la leggo.** Servono tutti e due i comportamenti, e decide chi disegna. Quale vale di partenza non l'ha scelto.

**Ipotesi nostra, facile da cambiare.** In un fiore con otto petali uguali ne allunghi uno e si allungano tutti. Un lucchetto ben visibile ti fa cambiare solo quello, che resta segnato come ritoccato a mano. Si decide provandolo in un mockup, non a parole.

### 5. Copia esatta, ma niente soluzioni ad hoc · alta

- «cerca di riprodurre esattamente il mio disegno e i suoi principi» (#96)
- «qualcosa di elegante e non con soluzioni ad hoc ma molto potente» (#66)

**Perché pesa.** La via più veloce per una copia esatta è costruire un pezzo apposta per quel disegno, cioè proprio la soluzione ad hoc. È già successo. Il "Creatore oggetti" del Compositore non parte da linee e punti: si sceglie uno di 8 corpi già pronti (rosetta, gomitolo, baffi, lobi, nuvola, anello, anemone, nastro) e lo si regola. Tu avevi chiesto «as much object nesting as you want» (#50).

**Proposta.** La copia serve da esame per il motore: si fa solo con i pezzi base. Se non viene, manca un pezzo base e si aggiunge quello, mai un pezzo che serve a un solo foglio. La somiglianza ai principi conta più della sovrapposizione al millimetro.

### 6. Un flusso solo, ma nei disegni ci sono pezzi staccati · media

- «The letters, they connect one to each other, so they have one singular flow» (#1)

**Perché pesa.** L'idea del corsivo regge tutto il progetto, ma non basta per i tuoi fogli. Nel foglio corallo (`094452905`) ci sono anelli chiusi agganciati uno all'altro, con un piccolo cerchio dove si incrociano: nessuna linea continua nella successiva. Negli altri due che ho guardato le linee si interrompono e ripartono dopo un piccolo vuoto.

**Proposta.** Scrivere l'idea in modo più largo: ogni segno è *legato* al precedente, e può esserlo in tre modi. Continua, salta un piccolo vuoto, oppure si incrocia.

**Domanda.** Gli anelli corallo seguono la stessa logica degli altri disegni, o sono un'altra cosa?

### 7. Le teste non si sovrappongono, ma nei disegni a volte sì · media

- «the head of the flower of different flowers cannot overlap» (#1)
- «impediscono a troppe linee di sovrapporsi» (#94)

**Perché pesa.** Il primo è un divieto, il secondo è una quantità. Nel foglio `094415976` le teste delle tre specie stanno separate. Nel foglio `094448525` invece una linea lunga finisce sopra la testa di sinistra, e a destra i giri di due steli diversi si intrecciano. Con il divieto secco quel foglio non si può fare.

**Proposta.** Al posto del divieto, una manopola "quanto si possono toccare", da mai a libero, diversa per teste e steli. Di partenza le teste stanno a "quasi mai".

**Domanda.** Le teste intrecciate a destra nel foglio `094448525` sono volute o capitate?

### 8. Fiori sì, fiori no · media

- «I want to build something that draws flowers» (#1), «Prova a inventarti altri 5 fiori.» (#77)
- «non mi piacciono falli più astratti» (#78)
- «I am less interested in flowers and more flower similar compositions» (17/12)

**Perché pesa.** Il progetto parla di fiori, steli, teste e petali, quindi chi lavora disegna margherite. Il gusto va da un'altra parte, e ogni volta si rifà il lavoro.

**Proposta.** Fissare una frase: gesti legati tra loro che ricordano qualcosa che cresce, mai una specie riconoscibile. "Fiore" resta una parola comoda per parlarne. I fiori decorativi dello Studio escono dalla vista.

### 9. «Never force me» e «una logica ferrea» · bassa

- «never force me into anything. That's a big rule of this program» (#84)
- «vorrei ci fosse una logica ferrea su quali variabili gestire e come e dove» (#65)

**Perché pesa.** Si possono leggere come opposti. Se "mai forzare" vuol dire chiedere tutto ogni volta, il programma diventa un interrogatorio e si torna al problema 2.

**Proposta.** Ferrea è la struttura: ogni variabile ha un posto solo. Liberi sono i valori: ognuno si può cambiare. Mai forzare vuol dire che c'è sempre una scelta di partenza già fatta, visibile e modificabile, non che c'è sempre una domanda.

---

## Obiettivi difficili

### 10. Realismo estremo per 30 penne, senza confronto con quelle vere · alta

- «i want them to be extremely realistic» (#17), «i want to see many pen tratto variants» (#15)
- «compare all of them to photos and scans of the same pen/ similar pens and correct them» (#42)

**Perché pesa.** Le penne simulate sono 30. Dai vecchi progetti risulta che di vere ne usi 4, più i gessi che hai detto di amare. Finora è stata corretta una famiglia su otto, il Woody, e a occhio: il confronto con foto vere manca per tutte. I fogli di prova del vecchio progetto Segno sono pronti da novembre e mai stampati. Senza un confronto, "realistico" resta un'opinione.

**Proposta.** Due strumenti fatti bene prima degli altri: la linea fine, che è quella dei tuoi disegni, e un gesso. Le altre 28 restano dove sono, senza lavorarci.

**Domanda.** Riesci a fotografare da vicino, in piena luce, qualche tratto fatto con due delle tue penne?

### 11. Potente come Illustrator, chiaro a chi non sa niente, senza testi · alta

- «Una sorta di Illustrator parametrico» (#97)
- «I don't want you to rely too much on text explanation of the tools» (17/12)
- «di primo acchitto non è mai chiaro su cosa sto lavorando» (#89)

**Perché pesa.** Illustrator è potente, ma non si capisce al primo colpo: si impara. In più hand ha idee che Illustrator non ha (regole, aperture, variazione), quindi nessuno le riconosce da un'icona. Le tre richieste insieme non si raggiungono in un colpo solo.

**Proposta.** Dopo la risposta al problema 1 l'ordine è questo: professionale, con un inizio chiaro. Chi non sa niente deve riuscire a cominciare, non a usare tutto. Si misura con una prova sola, uguale per ogni versione: dal foglio bianco a un gambo con una testa, in un minuto, senza leggere niente. Una versione che non la passa non riceve funzioni nuove.

### 12. Tutto anche sul telefono · media

- «1. computer» (#88, alla domanda sul dispositivo principale)
- «migliora il più possibile l'interfaccia da telefono» (#97)

**Perché pesa.** Vale il messaggio più recente, quindi il telefono conta. Non è scritto però se il telefono deve fare tutto. Nodi, grafici con la continuità a ogni punto e strumenti sempre visibili non stanno bene in uno schermo largo circa 7 cm, e progettare ogni cosa due volte raddoppia il lavoro. Intanto `CLAUDE.md` dice ancora agli agenti che il computer viene prima.

**Proposta.** Sul telefono: guardare, spostare, cambiare le manopole principali, provare un'altra versione a caso, salvare. Sul computer: anche costruire oggetti e regole.

**Domanda.** Sul telefono vuoi costruire un oggetto da zero, o ti basta comporre e ritoccare?

### 13. Inchiostro realistico, vettore pulito e risposta immediata insieme · media

- «the output can be a raster» (#20), «mi immagino dei raster/ pdf/ svg» (#75)
- «dammi controllo diretto sui grafici» (#86)

**Perché pesa.** Il realismo sta nella grana, e la grana è fatta di pixel: in un SVG non ci entra, a meno di file enormi. Poi costa tempo. Le penne con più materia impiegano da 2 a 2,6 secondi per quattro tratti di prova, mentre per sentire il controllo diretto serve meno di un decimo di secondo.

**Proposta.** Mentre lavori si vede una linea pulita e veloce. L'inchiostro vero arriva quando ti fermi. In uscita: SVG e PDF con la linea pulita, PNG con l'inchiostro.

### 14. La distanza ragionata tra le linee non è ancora una regola · media

- «C'è una spazialità, una sorta di offset tra le linee ben ragionato.» (#74)
- «non si intersecano le linee molto» (#74)

**Perché pesa.** Qui sta il tuo gusto, ed è la parte più difficile da scrivere in numeri. Il thread dell'architettura ha misurato il tuo nastro: 13 incroci, e il 29% della linea passa a meno di 4 mm da un'altra. La regola provata dà numeri simili (da 2 a 18 incroci), eppure il risultato è ancora lontano dal tuo. Quindi incroci e distanza non bastano a descriverlo.

**Proposta.** Invece di spiegarlo a parole, scegliere: otto nastri alla volta, tu dici quali sì e quali no. Dopo tre o quattro giri si vede cosa hanno in comune i sì.

---

## Cose che fanno male al progetto

### 15. Sempre versioni nuove, mai una scelta · alta

- «Do some implement some preview deck and some variants of the UI» (#4), «falla sviluppare in parallelo in varie versioni» (#94), «create several versions of the UI» (17/12)

**Perché pesa.** Provare varianti va bene se poi se ne sceglie una. Oggi le interfacce sono dodici: Studio, pagina di prova, Spine Lab, Compositore, Foglio, Nodi, Banco, Albero, Lente, gesti sul disegno, nodi a gesti, banco dei pezzi. Il Compositore da solo ha quattro viste. Le PR aperte sono dodici (dalla 6 alla 17) e in `main` non entra niente dal 16 dicembre. Una parte di quello che non ti è chiaro viene da qui: non esiste ancora *una* interfaccia.

**Proposta.** Una regola sola: non si apre un giro di versioni finché quello prima non è chiuso con una scelta. Dopo i mockup in arrivo ne resta una, le altre si archiviano.

### 16. Più lavoro in parallelo di quanto se ne possa guardare · alta

- «push this be hungry with tokens» (#14), «hai budget illimitato» (16/12), «How come only 2 are working? I want many.» (17/12)
- «rimanete ordinati non capisco perchè complicarsi la vita» (#62)

**Perché pesa.** Il codice è passato da circa 60.000 righe in `main` a 112.000 nella PR 17, in tre giorni (dal 16 al 19 dicembre). Anche il budget un limite ce l'ha: il 16 dicembre la guida del compositore si è fermata per circa 26 ore per averlo finito. Chiedere quantità produce quantità, e la quantità è l'opposto dell'eleganza che chiedi al #66.

**Proposta.** In parallelo le ricerche, i disegni e le prove. Il programma vero, una cosa alla volta. A ogni passo si conta anche quanto è stato tolto.

### 17. Autonomia piena, ma il gusto è solo di Gio · alta

- «go ahead, you have full control» (17/12), «che andassero avanti in autonomia con un gruppo di giudici» (16/12)
- «la tua nuova composizione non si può vedere» (#96)

**Perché pesa.** I giudici sono agenti come chi disegna: trovano gli errori, ma non hanno il tuo occhio. Così il lavoro va avanti per ore e poi lo bocci in un secondo. Nel frattempo le scelte che aspettano te si accumulano: quale delle cinque interfacce, quali delle 45 composizioni astratte tenere, l'unione della PR 7 (hai detto che la fai tu, ed è ancora aperta), le tre proposte sulla grammatica, i fiori decorativi.

**Proposta.** I giudici dicono solo se una cosa funziona. Se è bella lo dici tu, presto e spesso: un'immagine, due alternative, un tocco. E un solo elenco delle scelte che ti aspettano, mai più di tre insieme.

**Domanda.** Vuoi unire tu la PR 7 o lo facciamo noi? Sei delle altre undici PR aperte poggiano su quella.

### 18. Ogni desiderio vale per sempre · alta

- «By that I mean you need to include the original messages where I explained to you how I want to do stuff.» (#92)

**Perché pesa.** `INTENTO.md` conserva quasi tutto e non segna cosa è superato. Il piano dice che si taglia solo ciò che non hai mai chiesto: quindi un'idea detta di passaggio il primo giorno pesa come una detta oggi, e il progetto può solo crescere. In più mancano pezzi. I messaggi del 17 dicembre scritti nella chat del progetto non ci sono, compreso «less interested in flowers». Di #2, #20, #23 e #41 ci sono le risposte ma non le domande: «all of them!» non si sa più a cosa si riferisca. Con il piano e le regole sono 19.000 parole da leggere prima di cominciare.

**Proposta.** I messaggi restano parola per parola. Accanto a ognuno si aggiunge uno stato: vale ora, più avanti, superato dal #N. In cima, l'intento di oggi in una pagina (vedi sotto).

### 19. Due agenti sullo stesso pezzo, due motori · alta

- «nel progettare la grammatica unica fagli ricosturire i miei disegni che ho inviato» (#67)
- «I don't know, is Claude working? Can you get a response from him? I have no clue what he did yesterday» (#84)

**Perché pesa.** Hai chiesto a Claude una grammatica unica e ad Antigravity un compositore generico, senza che l'uno dipendesse dall'altro. Il risultato è doppio. Il Compositore contiene la grammatica della PR 7 e ha anche un ponte per usarla, ma nessuno dei suoi oggetti lo usa: disegnano tutti con codice loro. Un oggetto fatto da una parte non si apre dall'altra, e tu fai da postino.

**Proposta.** Un motore solo, quello della grammatica, con un responsabile solo. L'altro agente ci costruisce sopra. La prima prova è rifare la rosetta del Compositore con la grammatica.

### 20. Foto importanti su GitHub, ma GitHub è pubblico e deve restare leggero · media

- «queste mettile dentro GitHub che sono importanti come le altre che ti avevo già mandato» (#95)
- «USE GOOGLE DRIVE FOR STORING INFO AND STUFF LIKE THAT» (#7)
- «I don't mind if it's public.» (#4)

**Perché pesa.** Al #95 hai chiesto le foto dentro GitHub. Gli agenti hanno messo solo i link, per rispettare la regola di prima, e non te l'hanno fatto scegliere. La cartella Drive è privata, quindi quei link li apri solo tu. Il repository invece è pubblico: chiunque può leggere i tuoi messaggi parola per parola, compresi i nomi delle cartelle del tuo computer.

**Proposta.** Mettere su GitHub copie piccole e ritagliate sul solo foglio, con gli originali su Drive. E decidere se il repository resta pubblico: la pagina web del sito dipende da questo, quindi va controllato prima di cambiarlo.

**Domanda.** Ti va bene che i tuoi messaggi e i tuoi disegni siano visibili a tutti?

---

## Cambi di idea, non contraddizioni

Qui vale il messaggio più recente. Vanno solo segnati in `INTENTO.md`, così nessuno riparte da quello vecchio.

| Prima | Adesso |
|---|---|
| Interfaccia tipo Grasshopper o Scratch (#2), poi «quello a nodi mi sembra l'ideale» (#65) | Foglio bianco e strumenti ordinati, tipo Illustrator (#97). I nodi possono restare come seconda vista. |
| Tremolio e linea irregolare da controllare bene (#2) | «Those are not important to this part of the work» (#80): più avanti. |
| Font tra le quattro parti del progetto (#1) | Meno attenzione per ora (#11). Resta fermo finché non lo riprendi tu. |
| Penne il più realistiche possibile (#17) | Realistiche di partenza, e in più si possono rompere (#43). Le due cose convivono. |
| «why after repetitions the same object gets smaller?» (#50) | Nessun rimpicciolimento da solo. Se lo vuoi tu sì: negli anelli corallo la grandezza cambia lungo la catena. |
| Nero su bianco (#23) | Resta così. Il foglio corallo e i gessi dicono che il colore tornerà. |

## L'intento di oggi in una pagina (bozza da correggere)

1. hand è un programma professionale di disegno parametrico, provato sui disegni di Gio. (Detto da Gio il 21/12: un misto, più sul professionale.)
2. Un disegno è fatto di segni legati tra loro. Un segno continua il precedente, salta un piccolo vuoto o lo incrocia.
3. Ricorda qualcosa che cresce, senza essere una specie riconoscibile.
4. Si parte dal foglio bianco: prima si fa un oggetto, poi lo si mette sul foglio con altri.
5. Tutto si può regolare. Se ne vede poco alla volta, e cosa vedere lo sceglie Gio.
6. La struttura è una sola, i valori sono liberi. C'è sempre una scelta di partenza e non è mai obbligata.
7. Nero su bianco, linea fine. Penne realistiche, colore e font vengono dopo.
8. Se una cosa è bella lo dice Gio. Gli altri dicono se funziona.

**Traguardo:** dal foglio bianco Gio rifà da solo uno dei suoi fogli del 19 dicembre, lo salva, lo riapre, lo cambia e lo esporta. Poi ne fa uno nuovo che gli piace.

## Come ho verificato

- Parole: `INTENTO.md` della PR 17 (#1–#97) e la chat del progetto dal 15 al 21 dicembre.
- Codice: PR 17 al 19 dicembre, `main`, elenco delle PR aperte su GitHub. Righe contate nei file `.ts` e `.css` di `src/`.
- Foto guardate: `094415976`, `094448525`, `094452905`. Le altre no: per quelle mi baso sulle descrizioni degli agenti.
- Presi da lavori precedenti e non rimisurati: numeri del nastro, tempi delle penne, le quattro penne vere.
