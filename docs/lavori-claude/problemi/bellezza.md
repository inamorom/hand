# Problemi di bellezza

21 dicembre 2026. **55 problemi**: 19 di gravità alta, 30 media, 6 bassa. Nessun codice è stato cambiato.

Li ho cercati rendendo le pagine e i segni, e mettendoli accanto alle 10 foto dei disegni di Gio. Ha la precedenza il compositore nuovo di agy (PR 17, commit f40c362). Le Versioni sono quelle della PR 11 (commit 84dede0). Le immagini di prova sono in `/mnt/project-files/problemi/bellezza/`; i numeri di riga valgono per quei commit.

## Da guardare per primi

- **B19** La copia del nastro non è un nastro
- **B20** Il corallo è sciolto: gli anelli non si tengono
- **B18** Dove il gambo incontra il fiore la linea fa uno spigolo
- **B21** Nei petali mancano la punta e il piccolo stacco
- **B22** Gli occhielli del gambo sono palloni tondi e troppo grandi
- **B1** Lo spessore della linea non è vero
- **B2** Il compositore non usa nessuna penna: la linea è un filo di ferro
- **B3** La grafite è nera come inchiostro e si sbriciola
- **B41** Le pagine sembrano quattro prodotti diversi
- **B42** Sul telefono, in Regole e Flusso, il disegno è un francobollo

**Correzioni piccole che si vedono subito**

- **B4** I file esportati escono con le guide sopra il disegno
- **B43** In Nodi tre strisce alte 816 punti coprono il disegno
- **B8** Foglio e Albero si aprono con la linea peggiore
- **B15** Dopo la carta scura il Woody resta blu sul bianco
- **B55** Miniature con la codina verde

## Scelte che spettano a Gio

- Quale segno di serie nel compositore: grafite come nelle tavole del 19/12, o fineliner nero (B2). Consiglio la grafite per le copie e il fineliner per i fogli nuovi.
- Quale stile per tutte le pagine (B41). Consiglio quello del compositore.
- Quanti gomiti nei nastri (B32). Consiglio pochi, circa uno ogni otto pieghe.

## Il segno e l'inchiostro

### B1. Lo spessore della linea non è vero
- **Dove si vede:** Compositore, qualunque esempio: ingrandisci, oppure apri Regole sul telefono.
- **Prova:** `pagina/01_spessore_che_cambia.png`. La linea è sempre 1,35 punti di schermo. Sul foglio vuol dire 0,51 mm su PC, 0,16 mm ingrandendo 3,2 volte, 3,0 mm in Regole sul telefono. Il file esportato ha 0,45 mm.
- **Perché conta per Gio:** Quando ingrandisce per guardare il segno, il segno diventa un capello. Sul telefono diventa un pennarello.
- **Correzione proposta:** Spessore in millimetri, che cresce con lo zoom, uguale a schermo e nel file. `src/compositore/canvasView.ts` riga 1458 (e 1174, 561).
- **Gravità:** alta · **Scelta di gusto:** no

### B2. Il compositore non usa nessuna penna: la linea è un filo di ferro
- **Dove si vede:** Compositore, ovunque.
- **Prova:** `pagina/02_gio_e_pagina.png`, `penne/02_compositore_linea.png`. Stesso nero e stessa larghezza dall'inizio alla fine. In `src/compositore`, `src/spine` e `src/core` non c'è nessun richiamo a `src/pen`.
- **Perché conta per Gio:** Le 30 penne esistono, ma nella pagina che guarda adesso non si vedono. Manca la pressione, manca il grigio.
- **Correzione proposta:** Una scelta "Penna" che passi le curve al motore delle penne, con una variazione di pressione leggera e regolabile. Da misurare quanto rallenta.
- **Gravità:** alta · **Scelta di gusto:** sì, quale penna di serie

### B3. La grafite è nera come inchiostro e si sbriciola
- **Dove si vede:** Studio, Tratto Lab, "Graphite 4B/6B".
- **Prova:** `penne/01_grafite.png`. Quanto è chiaro il tratto rispetto alla carta (0 nero, 1 carta): nelle foto di Gio 0,64–0,77, nello Studio 0,10, e 0,21 anche col grigio proprio della penna. Sulla coda la linea diventa una fila di puntini.
- **Perché conta per Gio:** È lo strumento di cinque delle sei tavole del 19/12. Con questa penna non possono tornare.
- **Correzione proposta:** La pressione deve cambiare il grigio; "nero su bianco" non deve forzare la grafite a nero pieno; meno buchi. `src/pen/strategies/graphitePencil.ts`, `src/pen/renderer.ts` righe 342–349.
- **Gravità:** alta · **Scelta di gusto:** solo quanto scura di serie

### B4. I file esportati escono con le guide sopra il disegno
- **Dove si vede:** Compositore, Esporta SVG. Studio, Export PNG 2x.
- **Prova:** `pagina/03_cornice_nel_file.png`, `penne/09_cornice_esportata.png`. L'SVG del compositore contiene il tratteggio dei margini, spesso 0,35 mm contro 0,45 del segno; esce pulito solo se prima si spengono i margini. Il PNG dello Studio ha sempre cornice e griglia da 10 mm.
- **Perché conta per Gio:** Il disegno finito non è mai pulito, e in stampa si vede.
- **Correzione proposta:** Guide solo a schermo. `src/compositore/main.ts` riga 1689; `src/pen/renderer.ts` righe 1335–1402. Correzione piccola.
- **Gravità:** alta · **Scelta di gusto:** no

### B5. Pentel: sulle punte compare una palla o un becco squadrato
- **Dove si vede:** Studio, forma "Sharp Cusp V", Pentel Pocket Brush e Pentel 36-Hair (anche Sailor).
- **Prova:** `penne/05_cuspidi.png`, accanto alle punte vere di Gio. Si vede già senza ingrandire.
- **Perché conta per Gio:** La punta secca dei petali è uno dei suoi gesti tipici, e il pennello si gonfia proprio lì.
- **Correzione proposta:** Chiudere il primo gesto a punta e ripartire col secondo. `src/pen/strategies/bristle.ts`, `pentelHyperreal.ts` riga 387, `sailorFude.ts`.
- **Gravità:** alta · **Scelta di gusto:** no

### B6. Gessi e carboncino hanno un anello di pallini attorno
- **Dove si vede:** Studio, "Gesso Soft Chalk Pastel" e "Vine Charcoal".
- **Prova:** `penne/03_aloni_polvere.png`. Una fascia quasi vuota e poi una polverina a distanza fissa, che segue il contorno come una seconda linea. Dentro, granelli tutti dello stesso nero.
- **Perché conta per Gio:** I gessi gli piacciono ("i like gessi a lot", #20) e le penne le vuole "extremely realistic" (#17).
- **Correzione proposta:** Polvere che si dirada allontanandosi, granelli irregolari, mezzi toni. `gessoPastel.ts` riga 285, `charcoalVine.ts` righe 125 e 417.
- **Gravità:** alta · **Scelta di gusto:** solo quanta polvere

### B7. Nelle Versioni la linea si strozza a ogni giunto
- **Dove si vede:** versioni.html, Foglio e Albero, "Cascata di fiori" e i nastri.
- **Prova:** `tavole/p1-giunti.png`, `altre/02_giunti.png`. Prima del giunto la linea scende a circa un quinto della larghezza, poi riparte piena di colpo.
- **Perché conta per Gio:** Il suo gesto è uno solo. Così si vede dove il programma ha incollato i pezzi.
- **Correzione proposta:** Assottigliare solo dove la linea finisce davvero. `src/prove/penna.ts` righe 34–39.
- **Gravità:** alta · **Scelta di gusto:** no

### B8. Foglio e Albero si aprono con la linea peggiore
- **Dove si vede:** versioni.html, Foglio e Albero.
- **Prova:** `altre/03_foglio_apertura.png`. Con "inchiostro vero" acceso la linea è fine e continua, molto più vicina a Gio. All'apertura è spento.
- **Perché conta per Gio:** Il primo sguardo giudica il disegno.
- **Correzione proposta:** Partire con "inchiostro vero". `src/versioni/foglio/stato.ts` riga 79, `src/versioni/albero/main.ts` riga 30. Prima va misurato se rallenta.
- **Gravità:** media · **Scelta di gusto:** no

### B9. Raggi ad ago dove Gio ha la punta tonda
- **Dove si vede:** Soffione: tavola 6 e versioni.html, Foglio.
- **Prova:** `tavole/p7-soffione.png`. La punta si assottiglia per 5 mm su raggi di 12–19 mm.
- **Perché conta per Gio:** Sembra un'illustrazione vettoriale, non un fineliner.
- **Correzione proposta:** Coda di 0,5–1 mm quasi piena; quella lunga solo per i viticci dell'anemone. `src/prove/penna.ts`.
- **Gravità:** media · **Scelta di gusto:** no

### B10. Woody bagnato: corpo ritagliato sopra una sfumatura
- **Dove si vede:** Studio, "STABILO woody Wet Watercolor".
- **Prova:** `penne/04_woody_bagnato.png`. Corpo grigio dal bordo netto, velo liscio attorno, isole nere dove l'acqua non arriva.
- **Perché conta per Gio:** "i dont like the wet markers" (#31). È migliorato, ma il corpo resta finto.
- **Correzione proposta:** Il colore deve sciogliersi per gradi dal corpo al velo. `woodyWet.ts` righe 284–321 e 389–416. Serve una foto di un Woody bagnato vero.
- **Gravità:** media · **Scelta di gusto:** in parte

### B11. La grana si ripete uguale ogni 2–4 cm
- **Dove si vede:** Tratti larghi con Woody di lato, gesso, Conté.
- **Prova:** `penne/07_grana_ripetuta.png`. Cinque pezzi della stessa riga hanno le stesse macchie. Somiglianza 0,63–0,71 su 1, contro circa 0 a distanze qualsiasi.
- **Perché conta per Gio:** Su un segno largo l'occhio vede la piastrella.
- **Correzione proposta:** Due strati di grana con passi diversi e un po' ruotati. `src/pen/paper.ts` riga 584, `woodyWax.ts` riga 41.
- **Gravità:** media · **Scelta di gusto:** no

### B12. Da vicino le curve sono fatte di segmenti dritti
- **Dove si vede:** Studio a 8 volte, 308 e Lumocolor; Pocket Brush già a 4 volte.
- **Prova:** `penne/06_spigoli.png`. L'SVG del 308 ha 799 segmenti e nessuna curva. A grandezza naturale non si vede.
- **Perché conta per Gio:** In Illustrator o in una stampa grande le curve si spezzano.
- **Correzione proposta:** Esportare curve vere e infittire i punti dove la linea gira stretta. `ribbon.ts`, `bristle.ts`, `src/pen/exportSvg.ts`.
- **Gravità:** media · **Scelta di gusto:** no

### B13. Bic: i grumi stanno accanto alla linea
- **Dove si vede:** Studio, "Bic Cristal", curve strette e angoli.
- **Prova:** `penne/08_bic_grumi.png`. Dischetti sfocati che sporgono dal bordo.
- **Perché conta per Gio:** Sembrano sporco, non inchiostro.
- **Correzione proposta:** Grumo dentro la linea, allungato nel verso del gesto, più raro. `bicBallpoint.ts`.
- **Gravità:** media · **Scelta di gusto:** no

### B14. La carta "Laid" sembra un muro di mattoncini
- **Dove si vede:** Studio, carta Laid con Conté o grafite.
- **Prova:** `penne/10_carta_vergata.png`. Righe ogni 0,37 mm e montanti ogni 3,8 mm, regolarissimi.
- **Perché conta per Gio:** La trama si vede più del segno.
- **Correzione proposta:** Rilievo più debole e irregolare, montanti più radi. `src/pen/paper.ts`.
- **Gravità:** media · **Scelta di gusto:** in parte

### B15. Dopo la carta scura il Woody resta blu sul bianco
- **Dove si vede:** Studio, Woody asciutto: clic su Slate, poi su White.
- **Prova:** `penne/11_woody_blu_dopo_slate.png`. Nel codice il nero si spegne passando a Slate e nessuna riga lo riaccende.
- **Perché conta per Gio:** La regola di serie è nero su bianco. Può essere questo il "Woody blu" già segnalato: su carta ruvida, col nero acceso, il blu non esce.
- **Correzione proposta:** Tornando al bianco rimettere il nero che c'era. `src/studio/app.ts`, `setPaperConfig` (righe 847–859).
- **Gravità:** media · **Scelta di gusto:** no

### B16. Quattro penne sembrano ritagli di carta
- **Dove si vede:** Studio: Sailor, tiralinee, pennino flessibile, "hybrid grain".
- **Prova:** `penne/12_pennini.png`. Gobbe brusche, bordo a sega, buchi a triangolini.
- **Perché conta per Gio:** Abbassano la fiducia nell'insieme, anche se non sono le sue penne.
- **Correzione proposta:** Passaggi di larghezza graduali, bordi e buchi ammorbiditi. `sailorFude.ts`, `rulingPen.ts`, `calligraphyNib.ts`, `hybridGrain.ts`.
- **Gravità:** bassa · **Scelta di gusto:** in parte

### B17. In nero alcune penne diverse sono quasi gemelle
- **Dove si vede:** Atlante delle 30 penne.
- **Prova:** `penne/13_penne_gemelle.png`. 308 e Bic si sovrappongono a 0,85 su 1.
- **Perché conta per Gio:** Trenta nomi promettono trenta segni.
- **Correzione proposta:** Non togliere penne: accentuarne il carattere (Bic più grigia e trasparente). `src/pen/presets.ts`.
- **Gravità:** bassa · **Scelta di gusto:** sì


## Le copie dei disegni di Gio, nel compositore

### B18. Dove il gambo incontra il fiore la linea fa uno spigolo
- **Dove si vede:** Esempi di Gio, 5 copie su 6, e diversi oggetti da soli.
- **Prova:** `copie/spigolo_gomitolo_vs_gio.png`, `copie/spigoli.png`. 23 spigoli sopra i 12 gradi, fino a 84. Nel punto affiancato, fra gomitolo e coda, Gio passa liscio.
- **Perché conta per Gio:** Lo spigolo dice "due pezzi incollati".
- **Correzione proposta:** Far arrivare il gambo nella direzione in cui la testa parte. `src/core/scenePopulation.ts`, `buildElasticConnector` (riga 4821). Prova automatica: nessun salto sopra 5 gradi dove non è voluta una punta.
- **Gravità:** alta · **Scelta di gusto:** no

### B19. La copia del nastro non è un nastro
- **Dove si vede:** Esempi di Gio, "Nastro" (foto 094444151).
- **Prova:** `copie/confronto_nastro-arioso-foglio.png`. Undici fili separati su un foglio quadrato. Quello di Gio è quasi un filo solo, su un foglio verticale, con anse larghe che seguono i bordi.
- **Perché conta per Gio:** È la copia più lontana dal suo disegno, e contro la sua regola: "una sorta di offset tra le linee ben ragionato" (#74).
- **Correzione proposta:** Rifarla come un solo nastro su una spina che gira sul foglio verticale. `src/core/scenePresets.ts` da riga 881.
- **Gravità:** alta · **Scelta di gusto:** no

### B20. Il corallo è sciolto: gli anelli non si tengono
- **Dove si vede:** Esempi di Gio, "Corallo" (foto 094452905).
- **Prova:** `copie/confronto_gradiente-anelli-corallo.png`. 27 anelli in 18 gruppi staccati, 12 del tutto soli. In Gio è una catena infilata, quasi sempre con un anellino nell'incrocio.
- **Perché conta per Gio:** Il soggetto del disegno è l'incastro.
- **Correzione proposta:** Costruire la catena anello dopo anello, poi i rami, poi l'anellino. `scenePresets.ts` da riga 598.
- **Gravità:** alta · **Scelta di gusto:** solo il colore (corallo o nero)

### B21. Nei petali mancano la punta e il piccolo stacco
- **Dove si vede:** Copia 3 Specie: rosetta e cuori.
- **Prova:** `copie/petali_vs_gio.png`. Nelle due teste zero punte e zero stacchi; il cuore ha una U al posto della V.
- **Perché conta per Gio:** La punta decisa è ciò che fa leggere "fiore".
- **Correzione proposta:** Ogni petalo un gesto suo, con partenza e arrivo a punta e 1–3 mm di stacco. `src/core/sceneArchetypes.ts` righe 147 e 605.
- **Gravità:** alta · **Scelta di gusto:** no

### B22. Gli occhielli del gambo sono palloni tondi e troppo grandi
- **Dove si vede:** Esempi "Gomitolo" e "Nube & Baffi".
- **Prova:** `copie/occhielli_stelo_vs_gio.png`. Lato corto diviso lato lungo (1 è un cerchio): Gio 0,48 e 0,55 nel gomitolo, compositore 0,88. Nella nube arrivano a 50 mm, da Gio al massimo 29.
- **Perché conta per Gio:** Sembrano fatti col compasso. Lui infila un occhiello nella curva di quello prima.
- **Correzione proposta:** Schiacciarli fra 0,45 e 0,8, inclinarli in modo diverso, ridurre le grandezze fisse. `scenePopulation.ts`, stile `looping-stem`.
- **Gravità:** alta · **Scelta di gusto:** solo quanto schiacciarli

### B23. Tre specie: le figure si pestano e il ceppo si annoda
- **Dove si vede:** Copia 3 Specie, metà destra e base.
- **Prova:** `copie/ceppo_vs_gio.png`, `copie/confronto_tre-specie-terreno.png`. Il gambo centrale sale in mezzo alla spirale. Da Gio i tre steli nascono da una punta sola e si aprono subito.
- **Perché conta per Gio:** Il vuoto fra le tre figure è la composizione. Ed è il primo esempio dell'elenco.
- **Correzione proposta:** Un solo punto di partenza, colonna spostata a destra, spire che cominciano dopo 25–30 mm lisci. `scenePresets.ts`, stile `helical-coil`.
- **Gravità:** alta · **Scelta di gusto:** no

### B24. Due fasce: sopra e sotto non si parlano
- **Dove si vede:** Esempi di Gio, "Due Fasce" (foto 094448525).
- **Prova:** `copie/confronto_due-fasce-radici.png`. In Gio ogni stelo si ferma e, dopo un piccolo stacco, da una punta partono due radici. Nella copia le cinque punte non ci sono.
- **Perché conta per Gio:** Il disegno vive su quella riga di cinque stacchi.
- **Correzione proposta:** Far nascere le radici dalla fine di ogni stelo. `scenePresets.ts` da riga 735.
- **Gravità:** alta · **Scelta di gusto:** no

### B25. Il gomitolo è una matassa di cerchi, col centro vuoto
- **Dove si vede:** Esempio "Gomitolo", oggetto "Gomitolo".
- **Prova:** `copie/gomitolo_vs_gio.png`, `pagina/08_dettagli_puntino_menu.png`. In Gio tre ovali inclinati si incrociano al centro; qui i giri sono quasi paralleli. Anche il puntino è un anellino vuoto invece di un tocco pieno.
- **Perché conta per Gio:** È il protagonista del foglio.
- **Correzione proposta:** Giri con inclinazioni diverse; puntino pieno. `sceneArchetypes.ts` righe 253 e 54.
- **Gravità:** media · **Scelta di gusto:** in parte

### B26. Le figure sono piccole e lontane dal bordo alto
- **Dove si vede:** Cinque copie su sei.
- **Prova:** I file `copie/confronto_*.png`. Vuoto in alto, copia contro Gio: nube 56 mm contro 17, gomitolo 48 contro 22, corallo 44 contro 14.
- **Perché conta per Gio:** Lui lascia i vuoti dentro il disegno, ma le figure arrivano vicino ai bordi.
- **Correzione proposta:** Allungare steli e scala fino ai margini delle foto. `scenePresets.ts`.
- **Gravità:** media · **Scelta di gusto:** no

### B27. Il nastro nuovo sembra un filo con le perline
- **Dove si vede:** Compositore, foglio bianco, strumento Nastro, 4 clic.
- **Prova:** `copie/nastro_vs_gio.png`. Nove occhielli piccoli, da soli, a distanza regolare. Provata una spina sola.
- **Perché conta per Gio:** È uno dei primi gesti che si provano da foglio bianco. In Gio le anse sono grandi e ognuna entra nella vicina.
- **Correzione proposta:** Meno anse, più grandi, passo irregolare, forme miste. `scenePopulation.ts` riga 3302.
- **Gravità:** media · **Scelta di gusto:** in parte

### B28. La Variazione libera non varia
- **Dove si vede:** Esempi di Gio, "Variazione: 3 Specie", poi "Nuovo seme".
- **Prova:** `copie/variazione_semi.png`. Con altri semi il centro delle figure si sposta al massimo di 6 mm su 340. Stesse cinque figure, stesso ordine, in fila.
- **Perché conta per Gio:** Chiedeva "composizione e linee diverse" (#96).
- **Correzione proposta:** Far cambiare anche quante figure, quali, dove e quanto grandi, con una protagonista. `scenePresets.ts` da riga 183.
- **Gravità:** media · **Scelta di gusto:** sì

### B29. L'anemone di serie è un ragnetto
- **Dove si vede:** Compositore, oggetto "Anemone".
- **Prova:** `copie/anemone_vs_gio.png`. 13 filamenti ondulati quasi uguali. In Gio sono di più, lunghi e corti insieme, fitti da un lato.
- **Perché conta per Gio:** È uno dei suoi soggetti.
- **Correzione proposta:** 20–25 filamenti, una sola curva larga ciascuno, lunghezze molto diverse. `sceneArchetypes.ts` riga 933.
- **Gravità:** media · **Scelta di gusto:** in parte


## Le composizioni e le tavole fatte da Claude

### B30. Le composizioni astratte sono francobolli
- **Dove si vede:** Le quattro tavole in `composizioni-astratte/finale`.
- **Prova:** `tavole/p2-foglio.png`, tutto alla stessa scala su A4. I disegni di Gio coprono il 59–83% del foglio, le astratte in mezzo il 21%. L'occhiello più grande: 30–50 mm contro 16.
- **Perché conta per Gio:** Nei suoi fogli c'è un gesto grande che comanda e i piccoli attorno. Qui è tutto della stessa misura.
- **Correzione proposta:** Partire da un foglio vero e chiedere un gesto da 30–50 mm e tre grandezze ben diverse, senza ingrandire tutto.
- **Gravità:** alta · **Scelta di gusto:** in parte

### B31. Il "Nastro dalla regola" è ancora quello aggrovigliato
- **Dove si vede:** versioni.html, Foglio e Lente.
- **Prova:** `tavole/p11-nastro-regola.png`. Occhielli tondi e un groviglio. La versione con la regola di Gio esiste dal 16/12, nella tavola 7b.
- **Perché conta per Gio:** È il contrario di "non si intersecano le linee molto" (#74).
- **Correzione proposta:** Portare la regola della 7b in `src/composition/disegni/nastro.ts`; fino ad allora toglierlo dall'elenco.
- **Gravità:** alta · **Scelta di gusto:** no

### B32. Il nastro diventa una greca
- **Dove si vede:** "Nastro in fiore", "Nastro largo accorto", "Due giri", "Ghirlanda".
- **Prova:** `tavole/p6-nastri.png`. Pieghe squadrate ripetute con passo regolare. Nei nastri del 19/12 Gio usa ovali larghi di misure diverse.
- **Perché conta per Gio:** Si legge un motivo decorativo, non una mano.
- **Correzione proposta:** Ricalcare 8–10 anse dai fogli del 19/12 e aggiungerle alle pieghe; gomiti rari, mai due di fila.
- **Gravità:** media · **Scelta di gusto:** sì, quanti gomiti

### B33. Nella Cascata c'è un gomito che Gio non ha fatto
- **Dove si vede:** versioni.html, "Cascata di fiori", fiore di mezzo.
- **Prova:** `tavole/p1-giunti.png`. Lo stelo entra nell'occhiello con 40 gradi; nella foto passa liscio.
- **Perché conta per Gio:** È un suo disegno, e il commento nel codice dice "Qui Gio fa un gomito vero".
- **Correzione proposta:** Rifare lo stelo e togliere lo spigolo e il commento. `src/composition/disegni/fiori.ts`.
- **Gravità:** media · **Scelta di gusto:** no

### B34. Ventagli che finiscono in un grumo nero
- **Dove si vede:** "Mazzo che si avvita", "Due che pendono", "Due vortici".
- **Prova:** `tavole/p5-nodi.png`. Sul nodo l'inchiostro copre il 59–77% di un cerchio di 5 mm. In Gio il punto più scuro di ogni foglio sta fra 39 e 59%.
- **Perché conta per Gio:** Lui lascia un anello bianco attorno al puntino, o affianca pochi steli.
- **Correzione proposta:** Partenze staccate di 2–4 mm, oppure steli che confluiscono a quote diverse.
- **Gravità:** media · **Scelta di gusto:** no

### B35. Cambia il seme, il disegno resta quello
- **Dove si vede:** "Due vortici" e "Corona di nastro".
- **Prova:** `tavole/p10-semi.png`. Somiglianza fra i sei semi 0,73 e 0,66 su 1. I due vortici sono quasi a specchio.
- **Perché conta per Gio:** I suoi pesi stanno sempre da una parte.
- **Correzione proposta:** Far variare numero di steli, altezze e inclinazione; un lato sempre più povero.
- **Gravità:** media · **Scelta di gusto:** in parte

### B36. Si torna ai fiori riconoscibili
- **Dove si vede:** "Vento", "Fuochi", "Corolla a cinque", "Prato rado".
- **Prova:** `tavole/p9-botanica.png`. Erba in fila, palme, un fiore a petali.
- **Perché conta per Gio:** "non mi piacciono falli più astratti" (#78).
- **Correzione proposta:** Togliere la riga d'erba e lo schema stelo più testa.
- **Gravità:** media · **Scelta di gusto:** sì

### B37. Il festone del prato è piatto
- **Dove si vede:** Tavole 8 e 8b.
- **Prova:** `tavole/p8-festone.png`. Due giri di archi fondi quasi uguali. Gio ne fa tre, sempre più fondi verso destra.
- **Perché conta per Gio:** Quel peso in basso a destra regge la pagina.
- **Correzione proposta:** Terzo giro, e profondità che cresce con la larghezza.
- **Gravità:** media · **Scelta di gusto:** no

### B38. "Alone e pioggia" esce dal foglio
- **Dove si vede:** `composizioni/giro5/alone-pioggia-3.png`.
- **Prova:** `tavole/p4-fuori-a4.png`. A grandezza vera 5 semi su 6 non entrano in un A4.
- **Perché conta per Gio:** Stampato 1:1 perde dei pezzi.
- **Correzione proposta:** Dare il foglio alla regola, con 10–15 mm di margine.
- **Gravità:** media · **Scelta di gusto:** no

### B39. Stessa penna, cinque spessori sulla stessa tavola
- **Dove si vede:** `composizioni/tavola/tavola.png`.
- **Prova:** `tavole/p3-scala.png`. Ogni disegno è ingrandito fino a riempire la cella: 40 mm sembrano grandi come 252, e il tratto va da 1,1 a 5,4 punti.
- **Perché conta per Gio:** La sua linea è sottile e costante; qui alcune sembrano a pennarello.
- **Correzione proposta:** Una scala sola per tavola, o un A4 disegnato in ogni cella.
- **Gravità:** media · **Scelta di gusto:** no

### B40. Tavole impaginate a buchi, senza Gio accanto
- **Dove si vede:** `composizioni-astratte/finale`, tavola 10.
- **Prova:** `tavole/p12-impaginazione.png`. Fondo vuoto 38–53%, 66% nella tavola 10. Su un telefono le scritte scendono sotto i 3 punti.
- **Perché conta per Gio:** Il vuoto della pagina si confonde con quello dei disegni.
- **Correzione proposta:** Celle uguali con un A4 dentro, prima cella la foto di Gio, una colonna sul telefono.
- **Gravità:** media · **Scelta di gusto:** no


## L'aspetto delle pagine

### B41. Le pagine sembrano quattro prodotti diversi
- **Dove si vede:** Le testate, una sotto l'altra.
- **Prova:** `altre/01_testate.png`. Cambiano nome, lingua, colore acceso, fondo, angoli. Compositore e Spine Lab sono quasi fratelli; lo Studio è inglese, avorio e blu; le Versioni hanno una barra nera; l'indice è un altro ancora.
- **Perché conta per Gio:** Vuole "un software professionale con gli strumenti organizzati" (#97).
- **Correzione proposta:** Un solo foglio di stile, partendo dal compositore: un nome, un blu, un grigio di fondo, due raggi d'angolo. Poi lo Studio in italiano.
- **Gravità:** alta · **Scelta di gusto:** sì, quale stile vince

### B42. Sul telefono, in Regole e Flusso, il disegno è un francobollo
- **Dove si vede:** Compositore a misura di Pixel 10a.
- **Prova:** `pagina/04_telefono_disegno_minuscolo.png`. Il foglio occupa il 3% dello schermo, in Studio il 50%.
- **Perché conta per Gio:** "A schermo devono essere sempre visibili le cose utili" (#97).
- **Correzione proposta:** Foglio almeno a metà schermo, comandi in un pannello che sale dal basso. `compositore.css`, `vRules.ts`, `vFlow.ts`.
- **Gravità:** alta · **Scelta di gusto:** no

### B43. In Nodi tre strisce alte 816 punti coprono il disegno
- **Dove si vede:** versioni.html, Nodi, a destra.
- **Prova:** `altre/04_nodi_anteprima.png`, `altre/04_nodi_scatole.png`. Sono i bottoni dello zoom, deformati. Nelle scatole i valori sono mozzati.
- **Perché conta per Gio:** La pagina sembra rotta.
- **Correzione proposta:** I bottoni usano per sbaglio lo stile `foglio` di un'altra versione: cambiare nome in `src/versioni/nodi/main.ts` riga 212 e `nodi.css` riga 62. Correzione piccola.
- **Gravità:** alta · **Scelta di gusto:** no

### B44. Quando selezioni, il segno cambia
- **Dove si vede:** Compositore, tocca il fiore o il nastro.
- **Prova:** `pagina/05_selezione_sopra_segno.png`. La testa ingrossa del 30%, lo stelo dell'11%. Il nastro finisce sotto un rettangolo verde con tratteggio e maniglie.
- **Perché conta per Gio:** Proprio mentre regola un pezzo non lo vede com'è.
- **Correzione proposta:** Segno mai alterato, angolini sottili, un solo colore guida. `canvasView.ts` righe 1458–1490.
- **Gravità:** media · **Scelta di gusto:** sì

### B45. Caratteri mescolati, nessuna gerarchia, mai Univers
- **Dove si vede:** Tutte le pagine; nel compositore soprattutto Regole.
- **Prova:** `pagina/09_due_caratteri.png`. In Studio 41 testi su 47 sono alla stessa misura. Il carattere da macchina per scrivere appare anche in frasi e nomi. Univers non è chiesto da nessuna pagina.
- **Perché conta per Gio:** Il suo carattere preferito è Univers Next. L'aria è da strumento tecnico.
- **Correzione proposta:** Una famiglia, tre misure, due pesi. Univers Next in testa all'elenco per chi lo ha, più un carattere libero simile incluso; per includere Univers serve la licenza. `src/spine/spine.css` riga 14.
- **Gravità:** media · **Scelta di gusto:** sì

### B46. La stessa scelta è vestita in modo diverso in ogni vista
- **Dove si vede:** Compositore: formato foglio ed elenco degli esempi, fra Studio, Regole e Flusso.
- **Prova:** `pagina/06_stessa_scelta_quattro_vestiti.png`. Caselle, pillole, righe o riquadri, con nomi diversi per gli stessi esempi.
- **Perché conta per Gio:** "troppe cose gia esposte" (#89).
- **Correzione proposta:** Un aspetto solo per ogni tipo di scelta; esempi solo nel menu in alto.
- **Gravità:** media · **Scelta di gusto:** in parte

### B47. All'apertura una barra copre il fondo del foglio
- **Dove si vede:** Compositore a 1440×900.
- **Prova:** `pagina/07_pannelli_sopra_foglio.png`. Nasconde circa un centimetro e tutto il bordo basso.
- **Perché conta per Gio:** La prima immagine del programma è un foglio tagliato.
- **Correzione proposta:** Contare la barra quando il foglio si adatta alla finestra. `compositore.css`, `canvasView.ts`.
- **Gravità:** media · **Scelta di gusto:** no

### B48. Nello Studio il segno ha un quinto dello schermo
- **Dove si vede:** Studio, Tratto Lab.
- **Prova:** `altre/05_studio_spazio.png`. Il foglio è il 19,4% della finestra, nel compositore il 34%. Sopra ci sono cinque righe di comandi, e la quadrettatura non si spegne.
- **Perché conta per Gio:** Per giudicare una penna bisogna vederla grande.
- **Correzione proposta:** Una riga per la carta, una per vista ed esporta, quadrettatura spegnibile. `src/studio/styles.css`, `trattoLab.ts`.
- **Gravità:** media · **Scelta di gusto:** solo la quadrettatura

### B49. Le etichette coprono lettere e fiori
- **Dove si vede:** Studio, Compositions e Calligraphy.
- **Prova:** `altre/08_etichette_calligrafia.png`, `altre/06_studio_fiori.png`. Già accese all'apertura in 5 tavole su 11.
- **Perché conta per Gio:** La tavola mostra i cartellini invece della scrittura.
- **Correzione proposta:** Spente di serie; nomi solo al passaggio del mouse. `compositionView.ts` righe 585–595.
- **Gravità:** media · **Scelta di gusto:** no

### B50. I fiori dello Studio sono di un altro disegnatore
- **Dove si vede:** Studio, Compositions: Erbario, Prato, Gessi.
- **Prova:** `altre/06_studio_fiori.png`, `altre/06_gessi_ombra.png`. Tulipani, stami, foglioline uguali; nei Gessi una strisciata nera resta come sporco dietro lo stelo.
- **Perché conta per Gio:** Lui fa occhielli aperti, punte e vuoti con una linea sola.
- **Correzione proposta:** Mettere al loro posto i disegni rifatti dai suoi. `src/composition/presets.ts`.
- **Gravità:** media · **Scelta di gusto:** sì

### B51. L'indice del sito non mostra neanche una linea
- **Dove si vede:** inamorom.github.io/hand a 1440×900.
- **Prova:** `altre/07_hub_carta.png`, `altre/07_hub_intero.png`. Zero immagini. Nella prima carta il testo arriva al bordo nero, la quarta carta resta sola, due sono mezze vuote.
- **Perché conta per Gio:** È la porta d'ingresso pubblica di un progetto di disegno.
- **Correzione proposta:** Un disegno in ogni carta, due carte per riga, frasi brevi senza formule.
- **Gravità:** media · **Scelta di gusto:** solo le immagini

### B52. Nella Lente i disegni sono una striscia minuscola
- **Dove si vede:** versioni.html, Lente.
- **Prova:** `altre/09_lente_intera.png`. Usano il 19% dell'altezza, con targhette sfalsate.
- **Perché conta per Gio:** I suoi vuoti sono scelti; questo è spazio avanzato.
- **Correzione proposta:** Due o tre righe, come fogli appesi. `src/versioni/lente/sopra.ts`.
- **Gravità:** bassa · **Scelta di gusto:** sì

### B53. Nel Banco i numeri affollano il centro del fiore
- **Dove si vede:** versioni.html, Banco.
- **Prova:** `altre/10_banco_numeri.png`. 25 cerchietti, alcuni accavallati, sul cuore dell'anemone.
- **Perché conta per Gio:** Il puntino col piccolo vuoto attorno è la parte più sua.
- **Correzione proposta:** Numeri solo passando vicino o ingrandendo. `src/versioni/banco/banchi/oggetto.ts`.
- **Gravità:** bassa · **Scelta di gusto:** no

### B54. Confronta 3: un quarto di schermo vuoto e pallini sopra il segno
- **Dove si vede:** Compositore a 1920×1080.
- **Prova:** `pagina/10_confronta_vuoto.png`. 285 punti vuoti su 1080; pallini viola sopra il disegno in B.
- **Perché conta per Gio:** L'occhio va ai pallini.
- **Correzione proposta:** Fogli alti quanto la finestra, pallini solo al passaggio del mouse. `vCompare.ts`.
- **Gravità:** bassa · **Scelta di gusto:** in parte

### B55. Miniature con la codina verde
- **Dove si vede:** Compositore, Libreria Oggetti.
- **Prova:** `pagina/11_miniature_codina_verde.png`. La coda verde sul foglio non c'è, e il tratto grosso impasta Gomitolo e Colonna.
- **Perché conta per Gio:** Promettono un segno diverso da quello che arriva.
- **Correzione proposta:** Stelo nero e tratto più fine. `vDirect.ts` righe 468, 536, 558.
- **Gravità:** bassa · **Scelta di gusto:** no

## Controllato e a posto

- Compositore a foglio intero su PC: spessore (0,51 mm) in linea con Gio, bianco puro e nero giusto, estremità tonde.
- La spirale in coda al gomitolo, i baffi della nube e gli stacchi attorno al puntino sono i pezzi più vicini a Gio.
- Dentro ogni singolo tratto le curve sono lisce: gli spigoli stanno solo dove si uniscono due pezzi.
- 308 e Lumocolor a grandezza naturale: puliti, con larghezze vicine a quelle nominali (0,35 e 0,59 mm).
- Woody su carta ruvida col nero acceso: non esce blu, provato su 5 carte.
- Spine Lab è la pagina più curata.
- Fra le composizioni, da tenere il respiro di "Fontana nel vento", "Attorno al vuoto" e "Sopra il nastro".

## Limiti

- I millimetri di Gio vengono da foto col telefono e suppongono fogli A4: errore di 1–3 mm. Una scansione darebbe misure migliori, soprattutto per il grigio della grafite.
- Non c'erano foto delle penne vere: per Pentel, gessi, Woody e Bic il realismo è giudicato a memoria.
- Il telefono è simulato. Non provati: Pixel vero, PC di Gio, stampa, Illustrator, modo scuro, `pipeline.html`.
- Le correzioni sono proposte, non provate.
