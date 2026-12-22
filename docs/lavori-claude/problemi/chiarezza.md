# Chiarezza dell'interfaccia: 50 problemi

21 dicembre 2026. Pagine aperte e provate con mouse e tocco veri a 1440×900 (e 412×915 per il telefono, emulato). Nessun codice cambiato.

**Pagine guardate**
- **Hand Studio** (Antigravity, PR 17, `compositore.html`): la più recente, identica a quella pubblicata su GitHub Pages.
- **Spine Lab** (Antigravity, PR 8/17), **Studio in main**, **pagina d'ingresso** su GitHub Pages.
- **Cinque versioni** (PR 11): Foglio, Nodi, Banco, Albero, Lente.
- **Bozze**: Gesti (PR 9), Nodi a gesti (PR 13), Banco dei pezzi (PR 14).

**Come leggere.** Le immagini sono in `immagini-chiarezza/`. "Rifatto due volte" vuol dire che chi ha scritto l'elenco ha ripetuto la prova da capo; gli altri vengono da una prova sola, con immagine o misura. "Guasto" = si comporta in modo sbagliato e si può riparare senza decisioni di Gio. "Gusto" = c'è una scelta di Gio dentro.

## In breve: quattro cause dietro quasi tutto

1. **Quello che tocco, quello che si accende e quello che cambia sono tre cose diverse** (C1, C5, C13, C20, C21, C23, C29).
2. **Il segno non risponde alla mano**: la linea si guarda ma non si prende (C2, C3, C25, C36, C41).
3. **Comandi accesi che lì non fanno niente** (C7, C28, C33, C39, C40, C46).
4. **Troppe cose prima di cominciare, con nomi da programma** (C6, C9, C18, C24, C47, C50).

## Con la direzione scelta da Gio

Gio ha scelto "A con la partitura di B": mani sul disegno, e sotto la partitura quando serve precisione.

- **35 problemi restano veri**, come guasti di Hand Studio o come errori da non ripetere: C1-C14, C16-C21, C23, C24, C25, C27, C31, C33, C36, C37, C39, C40, C41, C45, C48, C49, C50.
- **15 contano solo se quella pagina resta in uso**: C15, C22, C26, C28, C29, C30, C32, C34, C35, C38, C42, C43, C44, C46, C47.
- **I cinque che pesano di più sulla nuova interfaccia:**
  - C2: ogni linea si deve poter prendere.
  - C23: ciò che tocco, ciò che si accende e ciò che cambia devono essere la stessa cosa.
  - C20: maniglia sul segno e partitura devono cambiare lo stesso valore.
  - C10: sul telefono il disegno resta visibile mentre la partitura è aperta.
  - C24: al primo tocco poche maniglie, e nessuna sopra la linea.

**Da riparare per primi in Hand Studio** (guasti che restano veri, senza scelte di gusto): C1, C5, C10, C11, C13, C17.

---

## A. Hand Studio, computer

Codice in `src/compositore/`, ramo `feat/scene-population-lab`.

### C1. Sposto un fiore dal piede: sparisce o diventano 14
- **Dove:** foglio, dopo "+ Oggetto"; clic sul vuoto, poi trascino la base dello stelo.
- **Prova:** in basso e a sinistra il fiore sparisce (0 elementi), in alto a destra diventano 14 con "18 conflitti". Rifatto due volte. Le maniglie dell'area stanno ammucchiate in circa 25×30 px e vince quella della quantità. `46-base-altodx.png`, `10-dopo-trascino.png`
- **Perché conta:** è il gesto più naturale e rovina il disegno senza spiegare.
- **Correzione:** il piede di un oggetto singolo sposta sempre l'oggetto. La quantità si cambia nel pannello o con una maniglia staccata, col numero accanto.
- **Gravità:** alta · **Guasto** · `canvasView.ts` 1340-1366, 3101-3106. Annulla lo riporta. · **Direzione scelta: resta vero**

### C2. Quasi un terzo dell'inchiostro non si può toccare
- **Dove:** steli, esempio "Copia: 3 Specie".
- **Prova:** 22 clic su 76 fatti sulle linee nere (29%) non scelgono niente. Trascinando uno stelo si muove il foglio. Il cursore è la stessa manina su fiore, stelo e carta vuota. `65-trascina-colonna.png`, `41-hover-testa.png`
- **Perché conta:** Gio vuole "controllo totale direttamente sul segno".
- **Correzione:** passando su qualunque linea si accende tutto il fiore, stelo compreso. Il clic lo sceglie, trascinare lo stelo ne cambia la curva.
- **Gravità:** alta · Guasto · `canvasView.ts` 2559-2760. Percentuale misurata su un solo esempio. · **Direzione scelta: resta vero**

### C3. "Spina Nastro" sembra una matita, ma se disegno non succede niente
- **Dove:** icona dell'onda a sinistra.
- **Prova:** una linea a mano larga 360 px non lascia traccia né messaggio; funziona solo a clic separati. "Area" è l'opposto: vuole il trascinamento e ignora il clic. Cambiando strumento a metà, i punti messi si perdono e Annulla resta grigio. `31-nastro-a-mano.png`, `32-nastro-a-mano-dopo.png`
- **Perché conta:** davanti a un'onda un artista prova a disegnarla.
- **Correzione:** accettare sia il disegno a mano libera sia i clic. Cambiando strumento il nastro si conclude, non si perde.
- **Gravità:** alta · Guasto · `canvasView.ts` 2543-2557, 2878-2882, 3278-3290. · **Direzione scelta: resta vero**

### C4. "0 conflitti" in verde mentre i disegni si accavallano
- **Dove:** etichetta in alto al centro (presente anche a foglio vuoto).
- **Prova:** 8 fiori con petali e steli incrociati, e scrive "0 conflitti": conta solo gli ingombri rigidi oltre il limite. È anche un pulsante, ma non si capisce: accende dei cerchi blu. `23-area-dopo.png`
- **Perché conta:** contraddice quello che Gio vede.
- **Correzione:** dire che cosa misura ("teste separate · 4 steli incrociati") e, al passaggio, accendere quei punti. A foglio vuoto non mostrarla.
- **Gravità:** alta · Gusto solo nelle parole · `main.ts` 600-608, 1312-1333. · **Direzione scelta: resta vero**

### C5. Scelgo un fiore e "Livelli" accende altre due righe
- **Dove:** scheda Livelli, "Copia: 3 Specie".
- **Prova:** con "Colonna" scelta si accendono "Nastro terreno corsivo" e "Ceppo convergente". I tre fiori non sono nell'elenco. Causa letta nel codice: se la riga non è un oggetto singolo, il comando inverte l'evidenza invece di spegnerla. `70-livelli-solo-fiore.png`
- **Perché conta:** è la risposta a "su cosa sto lavorando?", ed è sbagliata.
- **Correzione:** si accende solo la riga giusta; l'area si apre e mostra i suoi fiori con miniatura; riga e disegno si accendono a vicenda.
- **Gravità:** alta · **Guasto** · `vDirect.ts` 2434-2443. · **Direzione scelta: resta vero**

### C6. Foglio vuoto, 45 comandi già fuori
- **Dove:** apertura.
- **Prova:** 45 comandi prima di fare qualsiasi cosa. A destra "Budget sovrapposizioni rigide", "Elasticità steli" e "Seme" parlano di cose che non esistono ancora. Tre ingressi diversi per mettere un oggetto. L'invito a cominciare è in fondo e copre il bordo del foglio. `compositore.png`
- **Perché conta:** "troppe cose già esposte e non so dove andare a mettere le mani".
- **Correzione:** a foglio vuoto l'invito sta al centro, con tre figure grandi (un oggetto, un campo, un nastro). Il resto compare col primo oggetto. Nulla viene tolto.
- **Gravità:** alta · **Gusto** · `vDirect.ts` 2551-2561. · **Direzione scelta: resta vero**

### C7. Nel creatore di oggetti l'anteprima non mostra lo stelo che regolo
- **Dove:** Oggetti, "+ Crea nuovo oggetto".
- **Prova:** "Anse" da 1 a 6: anteprime uguali, sul foglio steli molto diversi. Con 8 forme provate, l'anteprima reagisce solo con "Anello". 12 regolazioni in fila, testa e stelo mescolati. `55-anse-confronto.png`, `50-creatore.png`
- **Perché conta:** muove un cursore, non vede niente e pensa che sia rotto.
- **Correzione:** anteprima dell'oggetto intero, stelo vero compreso. Due gruppi, "testa" e "stelo"; ciò che non vale per quella forma si vede spento.
- **Gravità:** alta · Guasto · `vDirect.ts` 432-520. · **Direzione scelta: resta vero**

### C8. "+ Oggetto": non vedo che cosa sto per posare
- **Dove:** strumento Oggetto.
- **Prova:** nessuna sagoma sotto il mouse. Il clic posa il piede e la testa nasce 53-182 px più in alto. Dopo il primo oggetto lo strumento si spegne: il secondo clic toglie la selezione. `04-ghost.png`, `05-primo-oggetto.png`, `06-secondo-oggetto.png`
- **Perché conta:** bisogna sbagliare per capire dove cadrà.
- **Correzione:** sagoma leggera dell'oggetto intero attaccata al mouse, col piede segnato.
- **Gravità:** media · **Gusto** (se lo strumento resta acceso) · `canvasView.ts` 3236-3260, `main.ts` 1834. · **Direzione scelta: resta vero**

### C9. Nomi da programma, e la stessa cosa con tre nomi
- **Dove:** pannello destro, icona in basso a sinistra, menu Esempi.
- **Prova:** gli stessi interruttori si chiamano "Campi & Box", "Livelli & Guide" e "Guide sul foglio". Parole come "Poisson", "OBB", "Jitter", "Campi 1D", "scribble-soil". `67-menu-F.png`, `62-livelli.png`
- **Perché conta:** Gio vuole capire vedendo, non leggendo.
- **Correzione:** accanto a ogni scelta una piccola figura (puntini sparsi, in fila, a grappolo; cerchio, capsula, rettangolo). Un solo nome. Il termine tecnico resta nel suggerimento.
- **Gravità:** media · **Gusto** (le parole) · `vDirect.ts` 85-190. · **Direzione scelta: resta vero**

## B. Hand Studio: Regole, Flusso, Confronta e telefono

### C10. Telefono, Regole: cambio un valore e il disegno non si vede
- **Prova:** all'ingresso il foglio occupa il 3,3% dello schermo (in Studio il 50,8%). Scorrendo fino a "Ventaglio" diventa zero: da 18° a 149° senza vedere nulla. In Flusso di nuovo 3,3%. `u3-es-regole.png`, `u6-regole-slider.png`
- **Perché conta:** "A schermo devono essere sempre visibili le cose utili" (#97).
- **Correzione:** foglio fermo in alto, almeno il 45% dello schermo; regole in un pannello dal basso che scorre da solo.
- **Gravità:** alta · Guasto · `compositore.css`, blocco `max-width: 780px`. · **Direzione scelta: resta vero**

### C11. Telefono: scorrendo il pannello cambio i valori per sbaglio
- **Prova:** una strisciata verticale partita sopra un cursore ha portato "Slancio" da 100 a 110 mm e, un'altra volta, "Spaziatura" da 2 a 15 mm. Tre ripetizioni, in emulazione. `u5-regole-scroll.png`
- **Perché conta:** il disegno cambia di nascosto.
- **Correzione:** il cursore si muove solo prendendo il pallino o strisciando in orizzontale; il numero lampeggia quando cambia.
- **Gravità:** alta · Guasto · `createRangeRow` in `vRules.ts`. Da riprovare sul Pixel vero. · **Direzione scelta: resta vero**

### C12. Telefono: fuori da Studio non so dove sono
- **Prova:** in Regole, Flusso e Confronta spariscono la barra in basso e l'etichetta che dice che cosa fai. In Regole la parola "Regole" non c'è. Per cambiare vista si passa da "⋮", con pulsanti alti 23 px. `m-vuoto-rules.png`, `m-menu.png`
- **Perché conta:** "sempre chiaro cosa si fa" è la sua richiesta sul telefono.
- **Correzione:** nome della vista sempre in alto, da toccare per cambiarla. Barra ed etichetta in tutte le viste.
- **Gravità:** alta · Guasto · `compositore.css` (`.comp-hdr-center`), `vDirect.ts` 996. · **Direzione scelta: resta vero**

### C13. Scelgo un'area e sul foglio si accende l'altra
- **Dove:** Regole scheda 2, Flusso passo 1.
- **Prova:** scelto "Ceppo convergente", si riempie di verde il nastro del terreno, che non è scelto; il ceppo è un grumo di 20 px e le sue tre piante restano nere. `d-es-rules-chip-ceppo.png`
- **Perché conta:** è alla lettera "non è mai chiaro su cosa sto lavorando".
- **Correzione:** colore pieno solo su ciò che è scelto e sulle sue piante; contorno appena visibile sulle altre aree.
- **Gravità:** alta · **Guasto** · `canvasView.ts` 1268 (`|| stage === 'zones'` le accende tutte). · **Direzione scelta: resta vero**

### C14. In Flusso il disegno quasi scompare mentre lo modifico
- **Prova:** aprendo i passi da 1 a 6 l'inchiostro scende al 18% (nel passo 5 si colora). Torna nero solo al passo 7. `d2-flow-archetypes.png`
- **Perché conta:** il segno diventa la cosa meno visibile della pagina.
- **Correzione:** segno sempre nero, aiuti colorati sopra; interruttore "attenua il disegno".
- **Gravità:** alta · **Gusto** (quanto attenuare) · `vFlow.ts` 2012, `canvasView.ts` 1459. · **Direzione scelta: resta vero**

### C15. "Confronta" non confronta
- **Prova:** "Confronta Copia ↔ Variazione" sostituisce il disegno: tre volte la copia, poi tre volte la variazione, mai affiancate. Le schede hanno nomi diversi dai pulsanti in alto ("Tavolo Diretto" e "Studio") e scritte come "5 regole + Rule-3". `d-es-compare.png`, `d-es-compare-copiavar.png`
- **Perché conta:** un artista si aspetta di vedere due disegni insieme.
- **Correzione:** affiancare davvero copia e variazione. Il confronto fra pannelli va altrove, con gli stessi nomi.
- **Gravità:** alta · Gusto in parte · `vCompare.ts` 428-436, 507-600. · **Direzione scelta: solo se la pagina resta**

### C16. Telefono: trascino un oggetto e non segue il dito
- **Prova:** col "Gomitolo", dito 60 px a sinistra e 150 in giù: l'oggetto va 50 a sinistra e 0 in giù, mentre l'etichetta dichiara uno spostamento grande. Un cerchio blu muove il fiore, un punto verde tutta la pianta: niente lo dice. `t6-drag-mid.png`
- **Perché conta:** al primo gesto pensa di aver sbagliato lui.
- **Correzione:** l'oggetto resta sotto il dito; se qualcosa lo ferma, si accende ciò che lo ferma. Maniglie con forme diverse (fiore, radice).
- **Gravità:** alta · Guasto · `canvasView.ts`. La causa non è verificata (forse i margini). "Rosetta" segue quasi sempre bene. · **Direzione scelta: resta vero**

### C17. La stessa misura ha due valori in due viste
- **Prova:** stessa area: Regole dice 5% e 2%, Flusso 2% e 1%, il vero è 2,4% e 1,2%. In Regole il cursore parte da 5, quindi mostra il suo minimo come se fosse il valore. Nomi diversi: "Slancio / Reach" e "Lunghezza stelo". `d-es-rules.png`, `d2-flow-zones.png`
- **Perché conta:** nessuno dei due numeri è affidabile, ed è contro la "logica ferrea".
- **Correzione:** un solo elenco di nomi e limiti per tutte le viste.
- **Gravità:** media · **Guasto** · `vRules.ts` 1527-1552, `vFlow.ts` 1064-1078. · **Direzione scelta: resta vero**

### C18. Gli esempi occupano il posto migliore, ripetuti e solo a parole
- **Prova:** in Flusso, a foglio vuoto, i 7 esempi compaiono due volte: 14 pulsanti su 50. Una terza copia è nel menu. "Nastro" è un esempio, un oggetto e uno strumento. Nessuna miniatura, sigle come "2 z". `d-vuoto-flow.png`, `d-esempi-menu.png`, `60-menu-esempi.png`
- **Perché conta:** Gio non può riconoscere i suoi disegni dal nome.
- **Correzione:** un solo posto, il menu in alto, con la miniatura delle 7 tavole.
- **Gravità:** media · Gusto in parte · `main.ts` 85-96, `vRules.ts` 83, `vFlow.ts` 148. · **Direzione scelta: resta vero**

### C19. Telefono: bersagli troppo piccoli per il dito
- **Prova:** sotto 44 px in almeno un lato: Regole 45 su 45, Flusso 32 su 35, Studio vuoto 11 su 16. I peggiori: spunte 15×15, cursori alti 16. `u3-es-regole.png`
- **Perché conta:** si tocca la cosa accanto e non si capisce che cosa è successo.
- **Correzione:** zona sensibile di almeno 44 px anche se il disegno del comando resta piccolo.
- **Gravità:** media · Guasto · `compositore.css`. · **Direzione scelta: resta vero**

## C. Versioni Foglio, Nodi, Banco (PR 11)

Codice in `src/versioni/`, ramo `claude/project-thread-ttyhgu`.

### C20. Foglio: il cursore si muove, il disegno resta fermo
- **Dove:** "Cascata di fiori", occhiello, "lunghezza".
- **Prova:** da 6,6 a 0,76 cambiano 0 tratti su 13, e la scheda dice "cambia tutte le 2 copie". La maniglia sul segno, stesso nome, funziona ma cambia una copia sola. `f-cursore-scheda.png`, `f-tira-allunga.png`
- **Perché conta:** uno dei due sembra rotto.
- **Correzione:** cursore e maniglia cambiano lo stesso valore, quello che vale davvero lì. Accanto, "solo questa / tutte", con le linee interessate accese.
- **Gravità:** alta · Guasto (gusto: quale parte scelta) · `foglio/carta.ts` 442, 477. Provata solo la lunghezza. · **Direzione scelta: resta vero**

### C21. Banco: cambio la linea e gli altri banchi non cambiano
- **Prova:** Anemone, lunghezza da 2,8 a 0,64: cambia la miniatura 1, le 2-5 restano identiche, senza avviso. `b-linea-lunghezza.png`
- **Perché conta:** le frecce promettono Linea → Oggetto → Scena → Tratto → Uscita.
- **Correzione:** sulla riga, "nell'Anemone comanda la corona: 3,3 ± 1,5", con un clic che ci porta. Freccia spezzata dove il valore non passa.
- **Gravità:** alta · Guasto · `banco/banchi/linea.ts`, `banco/striscia.ts`. Causa dedotta dalla versione Nodi. · **Direzione scelta: resta vero**

### C22. Nodi: tre colonne vuote coprono il disegno
- **Prova:** i tasti −, ⊡, + sono alti 816 px (rifatto due volte) e coprono 94 px su 562. `nodi-0.png`
- **Perché conta:** è la prima cosa che si vede, e non ha senso.
- **Correzione:** tasti piccoli in basso a destra. Basta cambiare nome a una classe che si scontra con quella del Foglio.
- **Gravità:** alta · **Guasto, poche righe** · `nodi/main.ts` 212, `foglio/foglio.css` 2. · **Direzione scelta: solo se la pagina resta**

### C23. Nodi: tocco un braccio, le maniglie nascono su un altro
- **Prova:** quattro clic in punti diversi, maniglie sempre nello stesso posto. Si accendono 14 linee; tirando se ne allungano 22 su 23. `n-clic-braccio.png`, `n-tira-maniglia.png`
- **Perché conta:** toccato, acceso e cambiato sono tre cose diverse.
- **Correzione:** maniglie sulla linea toccata; accese tutte e sole le linee che cambieranno.
- **Gravità:** alta · Guasto · `nodi/main.ts` 415-430. · **Direzione scelta: resta vero**

### C24. Foglio: un clic su uno stelo, 33 segni sopra la linea
- **Prova:** 14 punti, 13 "+", 3 maniglie, 3 nodi di spessore. La maniglia "quanto gira" sta sotto un punto (centri a 6 px). I "+", il gesto meno usato, sono i più vistosi. `f-clic-linea.png`
- **Perché conta:** "troppe cose già esposte", spostato sul segno.
- **Correzione:** prima la linea e 3 maniglie fuori dal segno. I punti crescono vicino al mouse, il "+" nasce solo sotto il mouse.
- **Gravità:** alta · **Gusto** (che cosa si vede per primo) · `foglio/foglio.ts` 275, 307. · **Direzione scelta: resta vero**

### C25. Foglio, Nodi, Banco: trascinare una linea non fa niente
- **Prova:** linea non scelta trascinata di 70-150 px in tutte e tre: nessun cambiamento, nessuna selezione. In Foglio e Banco il puntatore è una manina. `f-drag-linea-durante.png`
- **Perché conta:** è il primo gesto di chi disegna.
- **Correzione:** premendo la linea si sceglie subito; tirandola si piega lì.
- **Gravità:** alta · **Gusto** (piegare, spostare o girare) · `foglio/foglio.ts` 731, `banco/vista.ts` 142. · **Direzione scelta: resta vero**

### C26. Nodi: un clic sul disegno fa saltare la mappa
- **Prova:** prima si vedono 11 riquadri, dopo 7 su 11 sono fuori; la mappa salta di circa 360×300 px e metà resta vuota. `nodi-0.png`, `n-clic-braccio.png`
- **Perché conta:** perde il posto proprio mentre chiede "dove sono?".
- **Correzione:** spostare solo dei pixel che mancano, con movimento morbido; piccola mappa d'insieme.
- **Gravità:** media · Guasto · `nodi/mappa.ts` 730-765. · **Direzione scelta: solo se la pagina resta**

### C27. Foglio: dopo Annulla dice "in mano" ma le maniglie sono sparite
- **Prova:** da 4 maniglie a 0, con la scritta "in mano: Occhiello" ancora lì. `f-dopo-annulla.png`
- **Perché conta:** chi disegna prova, annulla e riprova: ogni volta deve riprendere il pezzo.
- **Correzione:** Annulla e Ripeti tengono in mano la stessa cosa.
- **Gravità:** media · **Guasto** · `foglio/stato.ts` 141, 149. · **Direzione scelta: resta vero**

### C28. Banco: "aperture" è acceso ovunque ma vale su un banco solo
- **Prova:** nei banchi 1, 3, 4, 5 il disegno non cambia, ma è il tasto più nero della barra. Nel banco 2, 9 coppie di numeri si coprono. `b-banco3.png`, `b-centro.png`
- **Perché conta:** un tasto acceso che non fa niente insegna a non fidarsi dei tasti.
- **Correzione:** metterlo accanto al disegno nel banco Oggetto; numeri leggibili o solo passando vicino.
- **Gravità:** media · Gusto in parte · `banco/main.ts` 49-54. · **Direzione scelta: solo se la pagina resta**

## D. Lente, Albero (PR 11) e Gesti (PR 9)

### C29. Lente: punto un fiore e se ne accende un altro
- **Prova:** 10 disegni, 18 scatti di rotella ciascuno: 62 scatti su 124 dentro un disegno indicano quello sbagliato. Su "Fiore del prato" dice "Fila di fiori" dal 3° al 12° scatto. `lente-prato-z08-liv1.png`
- **Perché conta:** "avvicinarsi = entrare" è l'idea di tutta la versione.
- **Correzione:** scegliere ciò che è sotto il mouse, non al centro della finestra, e tenerlo finché non si esce.
- **Gravità:** alta · **Guasto** · `lente/main.ts` 146-190. · **Direzione scelta: solo se la pagina resta**

### C30. Albero: le parole da cliccare scappano sotto il mouse
- **Prova:** passando su una riga compare una ✕ e il testo va a capo diverso: 21 parole su 28 non sono più lì. Clic su "tutte": il suo menu non si apre. `albero-fuga-prima.png`, `albero-fuga-dopo.png`
- **Perché conta:** è il posto principale per cambiare una regola, e sembra casuale.
- **Correzione:** tenere sempre riservato lo spazio della ✕.
- **Gravità:** alta · **Guasto, due righe** · `albero/albero.css` 101-102. · **Direzione scelta: solo se la pagina resta**

### C31. Gesti: aprire un disegno con doppio clic lo cambia
- **Prova:** tutti e 4 i disegni interi cambiano. L'Anemone passa da 25 a 24 linee, nel Nastro un estremo si sposta di 21,9 mm. `gesti-anemone.png`, `gesti-anemone-aperto.png`
- **Perché conta:** entra per ritoccare un disegno che gli piace e lo trova diverso.
- **Correzione:** aprire conserva la forma.
- **Gravità:** alta · Guasto · `src/gesti/main.ts` 953-993. Causa probabile, non provata: il caso dipende dal nome dei pezzi. · **Direzione scelta: resta vero**

### C32. Lente: due dei quattro passi in alto non portano dove dicono
- **Prova:** "Inchiostro" apre un foglio tutto bianco, "Linea" non fa niente, "Fiore" ne sceglie uno da sola. `lente-bric-Inchiostro.png`
- **Perché conta:** è la mappa della versione e il primo posto dove si clicca.
- **Correzione:** ogni passo porta su qualcosa di visibile; se manca la scelta, si accendono le linee possibili.
- **Gravità:** alta · Guasto · `lente/main.ts` 490-500. · **Direzione scelta: solo se la pagina resta**

### C33. Gesti: cinque simboli senza nome, tre non rispondono al clic
- **Prova:** 5 maniglie e un giunto in 100×115 px, nessuna scritta al passaggio. Ventaglio, pila e dado al clic non cambiano il disegno; ventaglio e dado cambiano però un dato nascosto. `gesti-maniglie-zoom.png`
- **Perché conta:** senza parole va benissimo, ma allora il segno deve rispondere.
- **Correzione:** al passaggio si vede l'effetto in chiaro sul disegno, più un nome di una o due parole. Forme diverse per "si tira" e "si clicca".
- **Gravità:** alta · Gusto in parte (nomi sì o no) · `src/gesti/main.ts` 391-444. Trascinamento di dado e pila non provato. · **Direzione scelta: resta vero**

### C34. Albero: "+ linea" fa sparire il disegno, e la pagina si contraddice
- **Prova:** resta un arco enorme; insieme si leggono "non è sul foglio", "1 sul foglio" e "Foglio › Linea". `albero-piu-linea.png`
- **Perché conta:** chi preme "+" si aspetta di aggiungere, non di perdere.
- **Correzione:** disegno visibile in grigio, linea nuova attaccata al mouse pronta da posare. Una sola frase vera.
- **Gravità:** alta · Gusto (come presentarla) · `albero/albero.ts` 148, `scheda.ts` 150. · **Direzione scelta: solo se la pagina resta**

### C35. Lente: "Giro" e "giro" sono due cose diverse
- **Prova:** nel fiore ci sono 3 linee e 7 etichette, tra cui "Giro"/"giro" e "Occhiello"/"occhiello". Una apre la linea (cambia 15 copie), l'altra la regola (10 cose). `lente-fiore.png`
- **Perché conta:** sbagliare etichetta cambia cose diverse in più disegni.
- **Correzione:** nome solo sulle linee; la regola è la freccia arancione, che al passaggio dice "attacca Giro qui".
- **Gravità:** media · Gusto per l'aspetto · `lente/sopra.ts` 216-230, 300, 400. · **Direzione scelta: solo se la pagina resta**

### C36. Albero: i punti verdi sul disegno invitano a lasciare un pezzo, ma lo rifiutano
- **Prova:** "Baffo" lasciato su un'apertura libera: nessun segnale, niente cambia. Si può lasciare solo nella lista. `albero-trascina-apertura.png`
- **Perché conta:** il disegno invita al gesto e poi tace.
- **Correzione:** i punti si ingrandiscono, mostrano in chiaro il risultato e accettano il pezzo, come già in Gesti.
- **Gravità:** media · Guasto · `albero/albero.ts` 440-441. · **Direzione scelta: resta vero**

### C37. Gesti: trascinare fa cose diverse e niente lo annuncia
- **Prova:** un pezzo attaccato gira sul posto anche con il mouse 350 px più in là; sulla carta vuota nasce una linea quando volevo spostare il foglio. Sulle linee il cursore è sempre la stessa manina. `gesti-trascina-attaccato.png`, `gesti-vuoto-trascinato.png`
- **Perché conta:** è l'interfaccia che vive solo di gesti.
- **Correzione:** cursore curvo e arco quando gira, matita sul vuoto, barra spazio per spostare il foglio.
- **Gravità:** media · **Gusto** (disegnare o spostare, sul vuoto) · `src/gesti/main.ts` 638, 724, 758. · **Direzione scelta: resta vero**

## E. Studio in main, Spine Lab, bozze Nodi (PR 13) e Banco (PR 14)

### C38. Studio, Compositions: tocco un cursore e il disegno diventa un altro
- **Prova:** un clic su "Plant Count (Meadow)" sostituisce lo studio astratto con un prato di 8 fiori, senza avviso e senza Annulla. Altri 4 controlli lì cambiano zero pixel. `studio_Compositions.png`, `studio_comp_plant.png`
- **Perché conta:** non si può imparare provando se una prova butta via il disegno.
- **Correzione:** mai cambiare scena da un cursore; ciò che la scena non usa si vede spento, con "apri il prato per usarlo".
- **Gravità:** alta · **Guasto** · `src/studio/views/compositionView.ts` circa 769. · **Direzione scelta: solo se la pagina resta**

### C39. Studio: i cursori della carta spesso non fanno niente
- **Prova:** su 30 penne, "Absorbency" cambia il segno in 1, "Roughness" in 14, "Tooth" in 15. Con 15 penne, Fineliner compresa, nessuno dei tre fa nulla. `studio_carta_ferma.png`
- **Perché conta:** sono i primi cursori della pagina, presenti in tutte le schede.
- **Correzione:** tenerli tutti, spegnere quelli che la penna non sente. Collegare l'assorbenza alle altre penne bagnate (con il filone Tratto).
- **Gravità:** media · Guasto · `src/pen/renderer.ts` 122-132, `src/studio/app.ts` 527-541. · **Direzione scelta: resta vero**

### C40. Studio: il grafico e la linea non stanno nello stesso schermo
- **Prova:** la linea è tra 350 e 830 px, il grafico comincia a 1063 su uno schermo di 900. Già nel parere del 17/12, ancora vero. Sempre lì: 59 controlli nel primo schermo e lo spostamento di 85 px quando si accende Provenance. `studio_trascina_linea_dopo.png`
- **Perché conta:** cambia un nodo senza vedere il segno (#86).
- **Correzione:** linea e grafico insieme, come fa Spine Lab, e nodi trascinabili anche sulla linea.
- **Gravità:** alta · Gusto in parte · `trattoLab.ts`, `envelopeEditor.ts`. · **Direzione scelta: resta vero**

### C41. Spine Lab: tiro la punta in giù e la linea va in su
- **Prova:** maniglia "Lunghezza" portata in basso a sinistra: la punta sale e la linea esce dal foglio. Rifatto due volte. 16 maniglie su 34 finiscono ad almeno 60 px dalla mano. "Ampiezza" sta a 58 px dalla linea. `spine_d_lunghezza.png`
- **Perché conta:** è il contrario del controllo sul segno.
- **Correzione:** la punta segue la mano. Le maniglie di un solo valore stanno su un binario visibile da subito.
- **Gravità:** alta · Gusto in parte · `src/spine/canvasView.ts` circa 2550-2760. · **Direzione scelta: resta vero**

### C42. Nodi a gesti: il segno del giunto è nascosto sotto un altro pezzo
- **Prova:** nell'Anemone, il disegno d'apertura, 0 punti cliccabili su 81; spostando il nodo compare. Coperto in 3 esempi su 8. `nodi_es0.png`, `nodi_giunto_esce.png`
- **Perché conta:** la continuità a ogni giunto è una sua regola fissa: c'è, ma non si può scoprire.
- **Correzione:** giunto sopra gli altri pezzi, a metà del filo visibile, uno per ogni filo.
- **Gravità:** alta · **Guasto** · `src/nodi/main.ts` 365, 608, 655. · **Direzione scelta: solo se la pagina resta**

### C43. Nodi a gesti: mentre trascino non so dove posso lasciare
- **Prova:** il pezzo in mano diventa una macchia nera. Lasciato sul disegno non succede niente, anche se il petalo si contorna di blu. Lasciato su una porta nascono 3 fili invece di 1. `nodi_trascina_nodo.png`, `nodi_dopo_porta.png`
- **Perché conta:** il disegno è il primo posto dove viene da lasciarlo.
- **Correzione:** pezzo mostrato come linea; appena lo prendi si accendono tutti i posti validi, comprese le tre porte che cambieranno insieme.
- **Gravità:** media · Guasto · `src/nodi/main.ts` 461, 476; `nodi.css` 58. · **Direzione scelta: solo se la pagina resta**

### C44. Banco dei pezzi: il pezzo che trascino non si vede
- **Prova:** la mano è a 300 px, il pezzo a 1163, sotto lo schermo. Rifatto due volte. Vale per tutti e 6 i tipi. `banco_fantasma_onda.png`
- **Perché conta:** tutta la pagina è "prendi e incastra", e sembra di non aver preso niente.
- **Correzione:** una riga di stile annulla quella giusta: va invertita la precedenza.
- **Gravità:** alta · **Guasto, una riga** · `src/banco/banco.css` 51 e 114. · **Direzione scelta: solo se la pagina resta**

### C45. Banco dei pezzi: "tirare fuori" un pezzo montato lo deforma
- **Prova:** portato verso il cassetto, il ricciolo resta e passa da 35 mm e 430° a 3 mm e 720°. `banco_verso_cassetto.png`
- **Perché conta:** lo stesso gesto nel cassetto sposta e sul banco storce.
- **Correzione:** il corpo si prende e si porta via; lunghezza e piega si tirano da due maniglie sul bordo.
- **Gravità:** alta · **Gusto** (quale gesto resta al corpo) · `src/banco/main.ts` 288, 885. · **Direzione scelta: resta vero**

### C46. Banco dei pezzi: all'inizio 16 pezzi su 33 non servono
- **Prova:** 10 pezzi non accendono nessuna casella; i 6 adesivi accendono di blu il puntino ma lasciati lì non fanno nulla. `banco_adesivo_base.png`
- **Perché conta:** quasi metà dei primi tentativi va a vuoto.
- **Correzione:** restano tutti, ma più chiari finché non nasce il loro posto. Niente blu dove non funzionano.
- **Gravità:** media · Gusto (quanto schiarire) · `src/banco/main.ts` 462-466. · **Direzione scelta: solo se la pagina resta**

### C47. Spine Lab: le 8 voci sembrano passi, invece cambiano linea
- **Prova:** modificata la linea nella voce 1, nella 4 ce n'è un'altra. La mia è rimasta nella 1, ma niente lo dice. Nomi come "Legge estetica LAC". `spine_mia_linea.png`, `spine_passo_a_4.png`
- **Perché conta:** i numeri da 1 a 8 fanno pensare a un percorso.
- **Correzione:** al posto dei numeri la miniatura della linea di ogni voce; nomi che dicono che cosa si tira ("Stelo che pende"), nome tecnico piccolo.
- **Gravità:** media · **Gusto** (i nomi) · `src/spine/main.ts` 115-210. · **Direzione scelta: solo se la pagina resta**

### C48. Spine Lab: scelgo "◆ spigolo" e nella linea non c'è nessuno spigolo
- **Prova:** passando da C2 a C0 la linea si sposta al massimo di 1,3 px (misurato su un nodo). Il segno descrive il grafico, non la linea; nelle bozze Nodi e Banco lo stesso ◆ è uno spigolo vero. `spine_nodo_C0.png`
- **Perché conta:** stesso segno, due significati.
- **Correzione:** tenere i quattro modi; al clic accendere sulla linea il punto con prima e dopo; accanto, "spezza qui la linea".
- **Gravità:** media · Gusto (quale segno) · `src/spine/graphEditor.ts` 198-199. · **Direzione scelta: resta vero**

## F. Tra una pagina e l'altra

### C49. La continuità cambia nome a ogni pagina
- **Prova, dal codice:** Step/C0/C1/C2 nei grafici dello Studio e di Spine Lab; G0/G1/G2 nei nastri di Hand Studio; G0/G1/C1/G2 in Calligraphy; "spigolo, liscio, liscio in curvatura" nelle cinque versioni; solo disegnini nelle bozze.
- **Perché conta:** è la variabile a cui Gio tiene di più (regola 3), e deve reimpararla ogni volta.
- **Correzione:** la stessa famiglia di quattro segni ovunque (■ ◆ ● ◎), con la parola italiana accanto e la sigla piccola. Distinguere sempre "del grafico" e "della linea".
- **Gravità:** media · Gusto (le parole) · `vRules.ts` 138, `vFlow.ts` 184, `calligraphyView.ts` 136, `foglio/foglio.ts` 280. · **Direzione scelta: resta vero**

### C50. La porta d'ingresso offre quattro programmi, descritti a parole tecniche
- **Dove:** pagina iniziale su GitHub Pages.
- **Prova:** quattro schede senza un'immagine. "Hand Studio" e "Tratto & Composition Studio" sono due cose diverse con nomi quasi uguali. Testi come "grafici 1D delle derivate θ/κ/κ′/κ″ su catene G0–G3". Due pagine su quattro (Tratto, Pipeline) non hanno un collegamento per tornare indietro. `hub.png`
- **Perché conta:** la confusione comincia prima di aprire qualcosa.
- **Correzione:** una porta grande con l'immagine, "Disegna", e sotto le altre tre come laboratori, ognuna con la sua miniatura e una riga semplice. Ritorno presente ovunque.
- **Gravità:** media · **Gusto** · `index.html` su `gh-pages`. · **Direzione scelta: resta vero**

---

## Da tenere: funziona ed è chiaro

- **Hand Studio:** trascinare la testa del fiore, con lo stelo che si riadatta; il nastro finito con i suoi punti; sul telefono "scegli, tocca il foglio, fatto".
- **Foglio e Banco:** "in mano" col nome, e il resto in grigio senza sparire.
- **Foglio:** il cartellino della maniglia che accende la riga corrispondente nella scheda.
- **Albero e Nodi a gesti:** passo sopra una cosa e si accendono tutte le sue copie.
- **Gesti:** lasci un pezzo vicino a una punta e si attacca da solo.
- **Spine Lab:** linea e grafico nello stesso schermo.

## Domande per Gio, da fare una alla volta quando servono

1. **Se trascini una linea a metà, che cosa deve succedere?** Consiglio: si piega in quel punto; per spostare tutto si prende dal piede. (C2, C25, C37, C41)
2. **Con lo strumento "+ Oggetto", dopo il primo devo poterne posare altri senza riprenderlo?** Consiglio: sì, finché non scegli la freccia. (C8)

La scelta "questa copia o tutte" (C20, C23) è già nel mockup A.

## Non provato

Pixel 10a vero, zoom a due dita, telefono in orizzontale, Apple Pencil, pagina Pipeline, menu Esporta. Gli altri quattro temi (workflow, generalizzazione, esecuzione, bellezza) sono negli elenchi degli altri thread; alcuni guasti qui (C1, C31, C38) possono comparire anche lì.
