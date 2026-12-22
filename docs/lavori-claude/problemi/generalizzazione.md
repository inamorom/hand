# Generalizzazione: 45 problemi

*21/12/2026. Cercati su `main`, PR 7 (grammatica), PR 8 (spina di agy), PR 11 (cinque versioni) e soprattutto PR 17 (`feat/scene-population-lab`, commit f40c362: il lavoro più recente di agy, che contiene già PR 7 e PR 8). Nessuna modifica al codice.*

*Dove non è scritto altro, file e righe sono della PR 17 e ogni numero viene da una prova eseguita. "Solo lettura" vuol dire: visto nel codice, non provato. Le prove stanno in `prove-generalizzazione/`, una cartella per gruppo (A, B, C, D, E, main); gli script hanno dentro i percorsi del contenitore in cui sono nati, quindi per rilanciarli vanno corretti quelli.*

## In breve

La causa più grossa è una sola: **la stessa idea di "oggetto" è scritta cinque volte** (Studio, pagina di prova, compositore, Spine Lab, grammatica) e le cinque versioni non si parlano (G1–G8). I disegni rifatti dalle foto di Gio stanno nella grammatica, che nella PR 17 nessuna pagina usa.

Gravità: 22 alte, 22 medie, 1 bassa.

**Ordine che consiglio**
1. I difetti piccoli e molto visibili del compositore: G9, G10, G11, G13, G18.
2. I difetti del motore della grammatica, prima di metterlo sotto a tutto: G31, G32, G34, G26, tenendo le correzioni della PR 11 (G40).
3. Il passo grande: il compositore semina oggetti della grammatica, e della PR 17 restano le aree, il risolutore delle distanze e i campi (G1, G2, G4, G5). Da soli risolvono anche G14, G16 e G21.
4. Un solo file che si salva e si riapre (G7).

**Tre domande per Gio**
1. La penna in una composizione: una per tutto il foglio, o ogni oggetto può avere la sua? (G5. Consiglio: una per il foglio, con la possibilità di cambiarla sul singolo oggetto.)
2. Uno stelo che si piega per il peso, attaccato di lato o a testa in giù: deve pendere verso il basso del foglio, o piegarsi sempre allo stesso modo rispetto all'oggetto? (G30. Consiglio: una scelta sul pezzo, con "verso il basso del foglio" come partenza.)
3. Piegare o colorare un fiore intero: agisce sul fiore come un pezzo solo, o su ogni sua linea? (G33. Consiglio: colore e penna passano a tutte le linee, la piega muove il fiore intero.)

---

## 1. Cinque modelli invece di uno

### G1 · I disegni di Gio non si possono mettere nel compositore
- **Dove:** `src/composition/disegni/index.ts` (lo importano solo due test); il ponte esiste ma non è collegato: `src/core/sceneArchetypes.ts:119-143`, `src/core/scenePopulation.ts:191-197` e `:3889`.
- **Prova:** (E/bridge.ts, A/t1–t3) gli 8 disegni passati a forza dal ponte perdono i grafici di spessore (anemone da 22 a 0) e tutte le aperture (69 a 0). La penna si alza dove non deve (nastro da 1 stacco a 10, fila di fiori da 7 a 20). I ritocchi non vengono letti.
- **Perché conta:** Gio non può seminare il suo anemone; trova un altro anemone, scritto a mano da un agente.
- **Correzione:** un oggetto del compositore è un oggetto della grammatica (libreria, radice, ritocchi), con tratti interi, penna e aperture. Le 8 forme di oggi diventano voci della libreria.
- **Gravità:** alta · **Gusto:** no. PIANO dichiara il modello unico come ancora da fare, non dichiara le perdite del ponte.

### G2 · Un oggetto creato non può contenere un altro oggetto
- **Dove:** `src/core/sceneArchetypes.ts:1479-1487` (elenco chiuso di 8 corpi), `:1607`.
- **Prova:** (A/t3) un oggetto B con A come corpo disegna una rosetta normale, senza errore.
- **Perché conta:** l'annidamento è una regola fissa (CLAUDE.md, regola 7) e qui non esiste.
- **Correzione:** il corpo è un riferimento a qualunque oggetto: pronto, creato, nastro o disegno.
- **Gravità:** alta · **Gusto:** no.

### G3 · Ogni pagina ha il suo modello
- **Dove:** Studio: `src/composition/*` più `core/graph.ts`. `prove.html`: `core/objects.ts` (4.651 righe) più `pieces.ts`. Compositore: `scenePopulation.ts` (5.560) più `sceneArchetypes.ts`. Spine Lab: `spineRules.ts` più `spineChains.ts`. Grammatica: nessuna pagina nella PR 17, la usano la pagina di prova e le cinque versioni nella PR 11.
- **Prova:** (E) una scena del compositore, letta come tratti o dalla grammatica, dà errore. L'anemone è scritto tre volte: `prove/oggetti/anemone.ts`, `disegni/corone.ts:57`, `sceneArchetypes.ts:933` (solo lettura).
- **Perché conta:** quello che si fa in una pagina non serve nelle altre, e ogni correzione va rifatta più volte.
- **Correzione:** la grammatica sotto a tutte le pagine; poi si tolgono `objects.ts` e `pieces.ts`, dopo aver provato i 25 casi vecchi.
- **Gravità:** alta · **Gusto:** no. Già in PIANO per `objects.ts` e `pieces.ts`; il compositore è arrivato dopo.

### G4 · Il nastro è due cose diverse
- **Dove:** nastro di un'area: `scenePopulation.ts:3574-3756`. Nastro come oggetto: `:4746`, riconosciuto dal nome. Comandi doppi in `compositore/main.ts` e `vDirect.ts:2857`.
- **Prova:** (A/t2, B/t5) il nastro disegnato ha ampiezza, densità, spessore e smorzamento; il nastro-oggetto solo spessore e stile, ma ha scala e rotazione. 9 steli seminati su un nastro piegato nascono fino a 119 mm lontano da lui, sulla retta tra i due capi. Una testa sopra il nastro dell'area non viene spinta, vicino al nastro-oggetto si sposta di 21 mm.
- **Perché conta:** #97 chiede "I nastri a loro volta devono avere una spina su cui poi il nastro si può piegare". Oggi non si può piegare un terreno e farci crescere gli steli.
- **Correzione:** un nastro è un oggetto con una spina; un'area può usare qualunque spina come linea di partenza.
- **Gravità:** alta · **Gusto:** no.

### G5 · Nel compositore non esiste nessuna delle 30 penne
- **Dove:** `scenePopulation.ts:420` (`penId` si salva e nessuno lo legge), `:5204`; linea fissa di 0,45 mm in `compositore/canvasView.ts:561`.
- **Prova:** (B/pen.ts, A/t3) fineliner, gesso e pennello danno lo stesso file, identico.
- **Perché conta:** i due filoni, segno e Tratto, non si incontrano proprio nella composizione.
- **Correzione:** passare dal contratto comune `Stroke` e dal disegnatore che c'è già.
- **Gravità:** alta · **Gusto:** sì, a che livello si sceglie la penna (domanda 1).

### G6 · Una curva dello Spine Lab non va da nessuna parte
- **Dove:** `src/spine/main.ts:6274-6303` (esce solo SVG o JSON negli appunti). Gli steli del compositore sono un elenco chiuso di 6 stili, `scenePopulation.ts:123-129`.
- **Prova:** nessuna pagina legge un file o un JSON (ricerca nel codice).
- **Perché conta:** gli 8 metodi che a Gio "piacciono tutti molto" (#86) non si possono usare come stelo.
- **Correzione:** la curva si salva come Linea nella libreria comune, e uno stelo può essere una Linea qualunque.
- **Gravità:** alta · **Gusto:** no.

### G7 · Si salva ma non si riapre, e i formati sono tre
- **Dove:** `compositore/main.ts:1697` e `:1526`; PR 11: `foglio/main.ts:418`, `banco/banchi/uscita.ts:124`, `lente/main.ts:757`, `albero/main.ts:130`, `nodi/main.ts:151`.
- **Prova:** (B/t1, E/firme.ts) nel compositore zero modi di aprire un file e zero memoria nel browser. "Nuovo foglio" cancella gli oggetti creati (da 9 schede a 8). Nella PR 11 il file di Lente letto con la forma degli altri dà 0 tratti invece di 37, e solo Lente salva il seme.
- **Perché conta:** ricaricando la pagina si perde tutto, e un oggetto creato non si riusa in un'altra composizione.
- **Correzione:** un formato solo (radici, seme, penna, carta, libreria), un solo "apri e salva", e una libreria personale separata dal foglio.
- **Gravità:** alta · **Gusto:** no.

### G8 · Lo stesso disegno cambia penna da una versione all'altra (PR 11)
- **Dove:** PR 11, `src/versioni/`: `foglio/inchiostro.ts:162`, `albero/penne.ts:101`, `banco/penne.ts:45`, `lente/main.ts:748`.
- **Prova:** (E/versioni.ts) una linea con il suo gesso rosso, foglio a pennello: Foglio e Albero la disegnano col pennello, Banco col gesso. In Banco una linea portata a 3,05 mm torna a 0,51 appena si tocca il banco "Tratto".
- **Perché conta:** vince il foglio sulla linea, il contrario della regola "vince il valore più vicino".
- **Correzione:** una sola funzione che mette l'inchiostro, con l'ordine foglio, linea, regola, copia.
- **Gravità:** alta · **Gusto:** solo se il colore di una linea si vede anche quando è acceso il nero.

---

## 2. Compositore: cose che valgono per un oggetto e non per un altro

### G9 · L'area ignora l'oggetto scelto e semina sempre rosette
- **Dove:** `scenePopulation.ts:3823` e `:870`; scritture senza effetto in `compositore/main.ts:408`, `vDirect.ts:1563`.
- **Prova:** (B/t1.js, immagine `B/t1.png`) foglio nuovo, scelgo Gomitolo, disegno un'area: 8 rosette su 8, mentre il pannello dice "Mix tipologie: Gomitolo". Cambiare il menu non cambia niente. Vale anche per gli oggetti creati da Gio.
- **Perché conta:** è il primo gesto che si fa partendo dal foglio bianco (#97), e sembra rotto.
- **Correzione:** se l'area ha un suo elenco vale quello, altrimenti vale il mix della scena.
- **Gravità:** alta · **Gusto:** no.

### G10 · "Elimina" toglie un altro oggetto
- **Dove:** `vDirect.ts:1385-1405` (per gli oggetti di un'area fa solo "numero meno uno").
- **Prova:** (B/t2.js, Variazione: 3 Specie) elimino la colonna: la colonna resta, sparisce il gomitolo di un'altra area e altri tre oggetti si scambiano di posto.
- **Perché conta:** Gio cancella un fiore e ne cambiano altri.
- **Correzione:** togliere quella copia precisa, allo stesso modo per ogni tipo.
- **Gravità:** alta · **Gusto:** no.

### G11 · I ritocchi seguono il numero di posto, non il fiore
- **Dove:** `scenePopulation.ts:4348-4350`, riordino da `:2815`.
- **Prova:** (A/t5) in un rettangolo con posizioni a caso, passare da 12 a 13 elementi sposta tutti e 12 gli indirizzi, da 52 a 241 mm.
- **Perché conta:** Gio ingrandisce o blocca un fiore, ne aggiunge uno, e il ritocco finisce su un altro dall'altra parte del foglio.
- **Correzione:** ogni elemento ha un'identità dalla nascita; aggiungerne uno non sposta gli altri.
- **Gravità:** alta · **Gusto:** no.

### G12 · Con una spina propria l'oggetto non si sposta più e si spezza
- **Dove:** `scenePopulation.ts:4863-4915` (solo corpo e corona seguono la spina).
- **Prova:** (A/t2, 8 oggetti pronti e 8 creati) ruotare di 90° o spostare di 40 mm lascia il corpo identico. Nel gomitolo ali e coda restano a 99 mm dalla spina. Scegliendo anche uno stile di piega, rosetta e anello diventano lo stesso disegno.
- **Perché conta:** "tutto ha una spina" vale solo a metà.
- **Correzione:** la spina trasforma l'oggetto intero, dopo posizione, rotazione e scala; la piega si applica all'oggetto e non lo sostituisce.
- **Gravità:** alta · **Gusto:** no.

### G13 · "Steli possono sovrapporsi" e "Steli sopra teste rigide" non fanno niente
- **Dove:** `scenePopulation.ts:4469` (cambia solo un'etichetta), `:4099-4127`; il motore non legge mai `allowSoftOverRigid`. Caselle in `vRules.ts:1993-2039` e `vFlow.ts:1647-1653`.
- **Prova:** (A/t1) su tutti e 7 gli esempi le quattro combinazioni danno la stessa geometria e gli stessi conteggi.
- **Perché conta:** è la regola di #94 (parti che si possono sovrapporre e parti che no): funziona per le teste, mai per gli steli.
- **Correzione:** una sola regola di sovrapposizione per ogni parte, steli compresi.
- **Gravità:** alta · **Gusto:** in parte, quanto si scansano gli steli.

### G14 · "Attaccato a" non attacca niente
- **Dove:** `scenePopulation.ts:154` (scritto in `sceneArchetypes.ts`, mai letto), `:4907-4914`.
- **Prova:** (A/t1) la parte B "attaccata alla fine di A" parte da y 210, mentre A finisce a y 240. Con qualunque attacco la posizione è la stessa.
- **Perché conta:** un oggetto nuovo fatto di parti in catena esce ammucchiato in un punto. Oggi non si vede, perché le coordinate degli 8 oggetti sono scritte a mano.
- **Correzione:** usare il giunto della grammatica, che lo fa già.
- **Gravità:** media · **Gusto:** no.

### G15 · Il campo "Densità" ignora la direzione scelta
- **Dove:** `scenePopulation.ts:2767-2790`.
- **Prova:** (A/t1) per tutte e 6 le forme d'area i cinque assi danno le stesse posizioni. Un gradiente sulla verticale finisce sull'orizzontale (47 a destra, 33 a sinistra).
- **Perché conta:** "più fitto in alto" diventa "più fitto a destra".
- **Correzione:** pesare ogni punto con il campo letto nella sua posizione vera, come fanno gli altri campi.
- **Gravità:** media · **Gusto:** no.

### G16 · Lo stesso cursore funziona su un oggetto ed è morto su un altro
- **Dove:** `scenePopulation.ts:2341-2415`, `:4407`, eccezioni per nome a `:4813-4816`; `sceneArchetypes.ts:1743`.
- **Prova:** (A/t1–t4) il numero di anelli non cambia niente in 4 stili di stelo su 6, l'abbondanza in altri 4 su 6. La lunghezza propria di un oggetto (20 o 200 mm) in un'area diventa sempre 78 mm. Una copia personale di "Stelo & Baffi" perde la base a lobi. Il campo Rigidezza uniforme non fa nulla su 6 oggetti su 8.
- **Perché conta:** Gio muove un cursore, non succede nulla e nessuno gli dice perché.
- **Correzione:** ogni oggetto dichiara le variabili che ha; una sola precedenza: oggetto, area, campo, ritocco. "Senza stelo" è una proprietà, non un nome.
- **Gravità:** media · **Gusto:** no.

### G17 · Sposti l'area e il suo terreno resta indietro
- **Dove:** `canvasView.ts:3056`, `vRules.ts:340`, `vDirect.ts:1885-1894`.
- **Prova:** (B/t4 e t6, immagine `B/t4-move.png`) trascinata l'area, i 4 punti della spina del terreno restano fermi. "Inverti spina" sposta l'area.
- **Perché conta:** area e nastro sembrano una cosa sola e si comportano come due.
- **Correzione:** la spina è misurata dentro l'area; una sola funzione che sposta.
- **Gravità:** media · **Gusto:** no.

### G18 · Duplicare non duplica
- **Dove:** `vDirect.ts:342`, `vFlow.ts:907` e `:946`, `vRules.ts` verso 1220.
- **Prova:** (B/t2, t4, pen.ts) un oggetto a scala 2 e ruotato di 90° si copia a scala 1 e rotazione 0. Un'area copiata perde i suoi campi. In Flusso, dopo aver eliminato un'area, la successiva eredita i vecchi ritocchi: il primo oggetto nasce a scala 2,5.
- **Perché conta:** le copie non sono copie.
- **Correzione:** "duplica" ed "elimina" una volta sola nel motore, con ritocchi e campi.
- **Gravità:** media · **Gusto:** no.

### G19 · Lo stesso comando dà risultati e limiti diversi nelle tre viste
- **Dove:** `vDirect.ts:383`, `vRules.ts:396` e `:960`, `vFlow.ts:991`.
- **Prova:** (B/t3, t6, t7) da Linea a Ellisse l'altezza diventa 0,34, 0,24 o 0,036. Un A4 orizzontale portato ad A3 resta orizzontale solo in Studio. Stelo massimo: 180 mm in Studio, 220 in Regole e Flusso, 450 trascinando. Elementi massimi: 80, 60, 60.
- **Perché conta:** il confronto tra le tre interfacce non è alla pari, e un valore fatto in una non si raggiunge nell'altra.
- **Correzione:** operazioni e limiti in un posto solo; le viste li richiamano.
- **Gravità:** media · **Gusto:** solo i valori dei limiti.

### G20 · Metà delle variabili si trova in una vista sola, alcune in nessuna
- **Dove:** `vDirect.ts`, `vRules.ts`, `vFlow.ts` (tabella completa rifacibile con `B/cov.sh`).
- **Prova:** (ricerca dei campi più cursori letti dalla pagina) scala e rotazione di un oggetto, creazione di oggetti, spessore del nastro: solo Studio. Angolo di crescita, ventaglio, mix di tipi, campi: non in Studio. Rotazione dell'area e grappolo: solo Flusso. In nessuna: penna, colore, a quali aree si applica un campo, asse in diagonale, margini per lato.
- **Perché conta:** per finire un disegno si salta tra le viste, e alcune regole degli esempi non si possono rifare da zero.
- **Correzione:** una tabella unica delle variabili da cui ogni vista prende i comandi, e una prova che fallisce se una resta fuori.
- **Gravità:** alta · **Gusto:** sì, che cosa si vede subito in ogni vista.

### G21 · Quello che manca diventa una rosetta
- **Dove:** `sceneArchetypes.ts:1881-1883`.
- **Prova:** (E/bridge.ts, E/spine.ts, B/t4-del.png) un oggetto eliminato ma ancora sul foglio diventa una rosetta. Un mix di "niente" e baffi su 20 posti dà 14 baffi e 6 rosette invece di 6 vuoti.
- **Perché conta:** compaiono fiori che Gio non ha scelto. "Niente" come scelta è nella regola 7.
- **Correzione:** "niente" ammesso nel mix; un oggetto sconosciuto si vede come problema.
- **Gravità:** media · **Gusto:** no.

### G22 · Limiti fissi che tagliano in silenzio
- **Dove:** `scenePopulation.ts` (massimo 80 elementi e stelo di 450 mm), `spineChains.ts:507` e `:513`, `spineRules.ts:805,1002,1363,1607,2288`.
- **Prova:** (A/t3, D/b e D/d) 200 elementi chiesti, 80 ottenuti. 9 tratti da 40 mm danno 240 mm invece di 360. Chiedendo 600 mm i metodi si fermano a 300, 400 o 450. "Distanza minima" 30 mm: a grappolo ne lascia 4,2.
- **Perché conta:** regola 8, "rompere la penna": i limiti vanno potuti superare, e mai di nascosto.
- **Correzione:** una tabella dei limiti con l'interruttore "innaturale", e un avviso quando un valore viene tagliato.
- **Gravità:** media · **Gusto:** solo i valori di partenza.

---

## 3. Spine e curve

### G23 · Solo uno degli 8 metodi si può mettere in catena
- **Dove:** `spineRules.ts:57-65`, `spineChains.ts:66-96`.
- **Prova:** (D/g_ui.cjs) "+ Aggiungi tratto" c'è solo in "Grafici derivate & Catene" e manca nei tre altri metodi provati (Getto, Elastica, Ponte). Nel codice gli altri sette fanno sempre una curva intera. La grammatica invece ne unisce 7 coppie diverse con salto zero (D/d_grammar.ts).
- **Perché conta:** non si può fare "stelo piegato dal peso, poi orbita, poi riccio".
- **Correzione:** un tratto della catena è un metodo, i suoi valori e un giunto; i grafici sono uno dei metodi.
- **Gravità:** alta · **Gusto:** no.

### G24 · "Sblocca nel Grafico Libero" cambia la curva
- **Dove:** `spine/main.ts:4245-4297`.
- **Prova:** (D/e_unlock.ts, immagini `D/traits_before.png` e `D/traits_after.png`) con Tratti di forma la punta si sposta di 34 mm; con un'orbita di 320 mm la linea si accorcia a 200. Una catena di 4 tratti già fatta viene sostituita da uno (si può annullare). Per 5 metodi su 7, coi valori di partenza, lo scarto è sotto 1 mm.
- **Perché conta:** il bottone promette la stessa curva, più libera.
- **Correzione:** aggiungere nodi finché lo scarto è piccolo, togliere il taglio a 200 mm, aggiungere alla catena invece di sostituirla.
- **Gravità:** alta · **Gusto:** no.

### G25 · Il giunto dice G3 ma non lo è sempre
- **Dove:** `spineChains.ts:603` e `:716-717`; promessa in `spine/main.ts:299`.
- **Prova:** (D/b_continuity.ts, rilanciata da me) secondo tratto guidato dall'angolo: chiesto G2 o G3, la curvatura salta di 54 °/cm e si ottiene G1. Guidato dalla curvatura: chiesto G3, ottenuto G2.
- **Perché conta:** è il controllo che Gio ha chiesto in #80, e la stessa scelta vale o no secondo il grafico usato.
- **Correzione:** una sola funzione di giunto per ogni grafico, oppure mostrare la continuità ottenuta davvero.
- **Gravità:** media · **Gusto:** no.

### G26 · Le curve disegnate coi grafici si perdono dentro un fiore
- **Dove:** `src/core/index.ts` (manca `spineChains`), `grammatica/valuta.ts:418-426` (accetta solo numeri, testo, sì/no).
- **Prova:** (D/a, D/d, E/fine.ts) la catena di derivate non è tra le 15 famiglie del nucleo. Anche registrandola, una catena di 33 mm esce di 106, cioè quella di partenza, con zero avvisi. Lo stesso per le famiglie fatte di punti: Hobby 188 mm, dentro la grammatica 68.
- **Perché conta:** il metodo chiesto per nome in #80 funziona solo nello Spine Lab.
- **Correzione:** grafici, punti ed elenchi di tratti ammessi come valori di una famiglia; avviso per quello che non si capisce.
- **Gravità:** alta · **Gusto:** no. Il limite è scritto negli appunti di due versioni della PR 11, non in PIANO.

### G27 · Lo stesso grafico ha due forme
- **Dove:** `core/envelopes.ts:719` (Studio, prova, grammatica) e `core/spineRules.ts:298-466` (Spine Lab, compositore).
- **Prova:** (D/c_graphs.ts) nodi 0-1-1-0 lisci: il primo motore resta a 1,00, il secondo sale a 1,11. Un nodo senza tipo è C1 nel primo, C2 nel secondo.
- **Perché conta:** la regola 3 vuole lo stesso editor dappertutto.
- **Correzione:** un solo motore, quello di `envelopes.ts`, che dia anche le derivate.
- **Gravità:** media · **Gusto:** quale dei due "liscio" tenere (consiglio quello che non supera i punti).

### G28 · La stessa grandezza ha quattro nomi
- **Dove:** `spine/main.ts:112`, `:1204-1218` e dal 5470 circa; schemi in `curveGenerators.ts`.
- **Prova:** (D/a_registry.ts) la lunghezza si chiama `lengthMm`, `maxLengthMm`, `scaleMm`, `spanMm`; l'angolo di partenza ha quattro nomi. Nessuna delle 16 famiglie si può specchiare. Lo Spine Lab ha un elenco scritto a mano e non legge il registro (solo lettura).
- **Perché conta:** cambiando metodo si perdono lunghezza e angolo, e una famiglia nuova non compare nello Spine Lab.
- **Correzione:** una parte comune a tutti (partenza, direzione, lunghezza, specchio, giunti) e il pannello costruito dal registro.
- **Gravità:** media · **Gusto:** no.

### G29 · Otto modi di dire quanto è liscio un giunto
- **Dove:** `core/types.ts:39`, `spineChains.ts:64`, `envelopes.ts:18,20,41`, `grammatica/tipi.ts:74,76,83`, copie in `vRules.ts:131` e `vFlow.ts:177`.
- **Prova:** solo lettura. G3 esiste solo nello Spine Lab, "pari velocità" manca proprio lì.
- **Perché conta:** un giunto non passa da una pagina all'altra senza perdere qualcosa. `logica.md` promette una lista sola.
- **Correzione:** una scala unica; ogni posto dice quali gradini accetta.
- **Gravità:** media · **Gusto:** i nomi, e se G3 serve dappertutto.

### G30 · Il peso piega lo stelo sempre dalla stessa parte dell'oggetto
- **Dove:** `grammatica/forma.ts:114`, `core/pieces.ts:135,148`.
- **Prova:** (D/d_grammar.ts) Elastica pesante attaccata a 0, 90, 180 e 270°: la piega è identica, solo ruotata.
- **Perché conta:** dieci steli attorno a una corona cadono ognuno per conto suo invece che tutti verso il basso.
- **Correzione:** una scelta "rispetto al foglio o all'oggetto", come c'è già nel giunto.
- **Gravità:** media · **Gusto:** sì (domanda 2).

---

## 4. Motore della grammatica (PR 7, identico nella PR 17)

### G31 · Il giunto più liscio crea un gomito poco dopo
- **Dove:** `grammatica/valuta.ts:370-376`.
- **Prova:** (C/a2_joints.ts, e rifatta da me in main/v.ts con 9,4°) "liscio in curvatura" crea un gomito nuovo oltre 3° dentro la linea attaccata in 141 coppie su 196 (349 su 441 con le famiglie della PR 17), metà oltre 12°, il massimo 50°. "Liscio" non ne crea mai. Sul Fiore a puntino di Gio: 10,5°.
- **Perché conta:** la scelta che dovrebbe essere la più morbida è quella che si spezza. La prova che c'era guardava solo il nodo.
- **Correzione:** un breve tratto di passaggio che tenga direzione e curvatura anche al nodo dopo; una prova sui gomiti interni.
- **Gravità:** alta · **Gusto:** no.

### G32 · Un disegno di più parti, attaccato, si smonta
- **Dove:** `grammatica/valuta.ts:634-656` e `:322-323`.
- **Prova:** (C/a3_objects.ts) due parti che si toccano finiscono a 23 mm l'una dall'altra: il giunto gira solo la prima. "Dalla fine" vuol dire la fine della prima parte, non dell'oggetto. Zero avvisi.
- **Perché conta:** è l'annidamento, "A dentro A dentro A".
- **Correzione:** l'oggetto si posa tutto intero e dichiara il suo inizio e la sua fine.
- **Gravità:** alta · **Gusto:** quale capo è "la fine" quando ce n'è più d'uno.

### G33 · Una linea ha 16 manopole, un fiore 3
- **Dove:** `grammatica/tipi.ts:195-213` e `:274-294`, `valuta.ts:598-618`.
- **Prova:** (C/a3_objects.ts) gli stessi 19 ritocchi: la linea risponde a 16; lo stesso segno, messo in un oggetto, a 3 (grandezza, specchiato, seme).
- **Perché conta:** non si può fare un fiore intero rosso, con un'altra penna o piegato.
- **Correzione:** penna, valori lungo la linea e passaggi anche sull'oggetto, ereditati da quello che ha dentro.
- **Gravità:** alta · **Gusto:** sì (domanda 3).

### G34 · "± a caso" non vale per ogni numero, e dove non vale la linea sparisce
- **Dove:** `grammatica/tipi.ts:137-155,212,225,268-270,286`; `valuta.ts:523-526,534,637-646`.
- **Prova:** (C/a4_vars.ts, e rifatta da me in main/v.ts) "20 ± 5" in "da" delle aperture rompe 3 tratti su 4, nella posizione di una parte 4 su 4. Problemi segnalati: zero.
- **Perché conta:** PIANO dice "vale per ogni numero", e qui l'errore è invisibile.
- **Correzione:** un solo tipo di numero dappertutto; un risultato impossibile diventa un problema con il motivo.
- **Gravità:** alta · **Gusto:** no.

### G35 · In una catena non si può toccare un anello solo
- **Dove:** `grammatica/valuta.ts:689-703`.
- **Prova:** (C/a5_rules.ts) in una catena di 5, ritoccare il numero 3 non fa niente e il numero 1 cambia tutti e 5. Una catena che si divide in due disegna i rami gemelli uno sull'altro: 15 tratti, 4 punte diverse.
- **Perché conta:** una piega del nastro non si corregge da sola, e un albero non si può fare con una catena.
- **Correzione:** indirizzo per giro e apertura ("volta 3"); il Valore dice se segue i giri o i rami.
- **Gravità:** alta · **Gusto:** solo il comportamento di partenza.

### G36 · Metà delle variabili non si raggiunge da fuori
- **Dove:** `grammatica/valuta.ts:419`, `:556`, `:714`.
- **Prova:** (C/a4_vars.ts, C/a7_more.ts) 33 indirizzi veri su 70 vengono rifiutati, tra cui posizione delle parti, "dove" di una regola e forma. Un errore di battitura in un giunto (`come/distnza`) passa senza avviso.
- **Perché conta:** per cambiare un dettaglio di un oggetto riusato bisogna copiarlo.
- **Correzione:** una tabella unica che guida sia il motore sia la mappa.
- **Gravità:** media · **Gusto:** no. PIANO dà la regola per fatta.

### G37 · Lo spessore passa il giunto in un caso solo
- **Dove:** `grammatica/valuta.ts:508`, `:768-801`, `:900`.
- **Prova:** (C/a5, C/a8) da fine a inizio attaccati: 0,4 e 0,4, giusto. Con 3 mm di distanza a penna giù: 0,4, poi il raccordo senza spessore, poi 1,6. Non passa nemmeno su un secondo ramo, a metà linea o attaccando dalla fine.
- **Perché conta:** la linea salta di spessore dove Gio ha chiesto continuità (#26).
- **Correzione:** il raccordo è una linea come le altre ed eredita tutto; avviso dove non si può unire.
- **Gravità:** media · **Gusto:** solo per i rami a metà linea.

### G38 · Due regole "non si toccano" si annullano
- **Dove:** `grammatica/valuta.ts:828-841`, `:634-657`.
- **Prova:** (C/a6_nest.ts, 40 semi) solo "testa": nessun foglio con teste che si toccano. "Testa" e poi "foglia": 35 su 40, senza avviso. Nell'ordine contrario: zero.
- **Perché conta:** conta l'ordine in cui si scrivono, e nessuno lo dice.
- **Correzione:** sommare le regole e contare anche le parti sciolte.
- **Gravità:** media · **Gusto:** no.

### G39 · Una regola che non trova niente tace
- **Dove:** `grammatica/valuta.ts:624`, `:675-683`, `:703`.
- **Prova:** (C/a5_rules.ts) parte scritta male, etichetta inesistente, apertura numero 7 che non c'è: zero attacchi e zero avvisi. Una parte interna ("pianta/foglia") non si può scegliere.
- **Perché conta:** "attacca solo alla punta della foglia" non si può dire, e l'errore non si vede.
- **Correzione:** "dove" accetta un percorso; una regola vuota si segnala.
- **Gravità:** media · **Gusto:** no.

### G40 · Il motore nuovo è già in due copie diverse
- **Dove:** `src/core/grammatica/` nella PR 11 e nella PR 17: differiscono `forma.ts`, `tipi.ts`, `valuta.ts`, `variabili.ts`.
- **Prova:** (confronto dei file, C/a4 e a5) la PR 11 ha già corretto i canali lungo la linea e l'elenco dei valori (220 voci invece di 3.433 con doppioni). La PR 17 no.
- **Perché conta:** unendo la PR 17 senza guardare, quelle correzioni si perdono.
- **Correzione:** nell'unione tenere la grammatica della PR 11.
- **Gravità:** media · **Gusto:** no.

### G41 · "Tira verso un lato" cancella gli spigoli
- **Dove:** `grammatica/passaggi.ts:97-141`, `core/nodeBehaviors.ts:1431`.
- **Prova:** (C/a8_last.ts, C/a9_chain.ts) con forza 0,01 uno spigolo di 91° disegnato a mano diventa 0°.
- **Perché conta:** un comportamento dovrebbe valere per ogni linea, anche con le punte.
- **Correzione:** applicarlo a ogni tratto tra uno spigolo e l'altro.
- **Gravità:** media · **Gusto:** no.

---

## 5. Tratto, uscite e scrittura

### G42 · "Verso: indietro" non fa niente con nessuna penna
- **Dove:** `core/types.ts:293`, scritto da `grammatica/valuta.ts:486`; nessun file di `src/pen` lo legge. Comando in PR 11 `src/prove/modello.ts:722`.
- **Prova:** (E/pens.ts, E/versioni.ts) avanti e indietro identici per 30 penne su 30.
- **Perché conta:** attacco, coda e inchiostro che finisce restano dov'erano.
- **Correzione:** girare la linea una volta sola, prima di tutte le penne.
- **Gravità:** media · **Gusto:** no.

### G43 · I grafici lungo la linea valgono solo per alcune penne
- **Dove:** `src/pen/strategies/*`, per esempio `sumiWick.ts:176`.
- **Prova:** (E/pens.ts, 30 penne) larghezza e velocità: tutte. Pressione: tutte meno Pilot Parallel. Inclinazione ignorata da 19, rotazione da 22, acqua da 24. Alcune assenze sono fisiche; altre no: il Sumi usa l'acqua come numero ma non come grafico, il carboncino ignora l'inclinazione mentre la matita la segue.
- **Perché conta:** Gio disegna un grafico, non cambia niente e non sa perché.
- **Correzione:** ogni penna dichiara che cosa ascolta e l'editor lo mostra; poi si collegano i casi non fisici.
- **Gravità:** media · **Gusto:** sì, quali penne devono rispondere.

### G44 · I file salvati non sono quello che si vede
- **Dove:** `core/stroke.ts:113-190`, `pen/exportSvg.ts:289-292`.
- **Prova:** (E/bridge.ts, E/versioni.ts, E/spine.ts) pressione e inclinazione registrate dalla Apple Pencil si perdono nel JSON. Uno spessore continuo al giunto (1,30 e 1,30) si riapre spezzato (2,20 e 0,40). 8 penne scuriscono negli incroci sullo schermo ma non nell'SVG.
- **Perché conta:** il segno esportato è diverso dal disegno.
- **Correzione:** salvare ogni campo del tratto, con una prova che li controlla tutti; nell'SVG usare la stessa fusione dello schermo.
- **Gravità:** media · **Gusto:** no.

### G45 · Una lettera non può essere un pezzo di un fiore
- **Dove:** `src/calligraphy/glyphs.ts`, `synthesizer.ts`; `grammatica/tipi.ts` (una linea nasce solo da punti o da una famiglia).
- **Prova:** (E/spine.ts) rifatta dai suoi punti, una "a" di 8,4 mm sbaglia fino a 1,65 mm e una "n" fino a 3,98.
- **Perché conta:** scrittura e disegno dovrebbero avere la stessa spina. PIANO dichiara la scrittura in pausa.
- **Correzione:** una terza forma di linea, "spina già fatta". Servirebbe anche per le curve dello Spine Lab e per i tratti a mano.
- **Gravità:** bassa · **Gusto:** sì, quando farlo.

---

## Provato e a posto
Specchiato dentro specchiato fino a 5 livelli (differenza zero), ritocchi fino a 15 livelli di profondità, giunto "liscio" esatto per ogni coppia di pezzi provata.

## Limiti già dichiarati, non contati
Una linea che arriva su un punto già esistente, le distanze del nastro (#74) da portare nel motore, il prato intero, gli steli a S.
