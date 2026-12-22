# Parere · Spine Lab (spine.html, PR 8, ramo feat/parametric-spine-lab)

Provato il 17/12 a 1440×900 con Playwright. I nomi `*.png` sono le schermate di prova.

## Cosa c'è (la mappa)

- **Sinistra**: elenco degli 8 paradigmi in due gruppi ("Dal punto di partenza" 1–4, "Oltre la partenza" 5–8).
- **Centro in alto**: il foglio bianco con una sola linea e 3–5 maniglie con nome (Angolo, Lunghezza, Ampiezza, Peso fiore, Meta…). Sopra ci sono i preset del paradigma (4–6 bottoni).
- **Centro in basso**: un grafico. Nel paradigma 1 si modifica (nodi, Nodi/Disegna, Step/C0/C1/C2, θ/κ/κ′/κ″); nei 2–8 è una lettura con 2–3 punti blu e "Sblocca nel Grafico Libero".
- **In alto a destra**: Annulla/Ripeti, Parametri (un cassetto con gli slider), Origine, Esporta, Confronta 8.
- **Al primo avvio ci sono 40 comandi visibili**, nessuno scroll. Con Parametri aperto diventano 45; con la catena e Parametri 71; con tutto aperto 85.

## Cosa funziona

- La pulizia dopo #89 è vera: un foglio, una linea, un grafico. Si capisce subito dove si disegna.
- I nodi del grafico si trascinano bene e la linea cambia dal vivo, con il valore in un'etichetta.
- "Disegna" sul grafico funziona: un gesto diventa 3 nodi puliti.
- Il badge di giunzione sul segno ("G2 ⚓") si clicca e apre una scelta chiara: G0–G3, *Aggancia* o *Indipendente*. È la decisione esplicita chiesta in #84.
- Annulla e Ripeti funzionano (bottone e Ctrl+Z), un passo per azione, e lo spostamento della vista non entra nella storia.
- "Confronta 8" è ottimo. "Sblocca nel Grafico Libero" conserva la forma e offre "Torna a Getto iniziale": è un bel ponte tra i paradigmi.

## Problemi (dal più grave)

1. **La linea non si tocca.** Se trascino la linea, si sposta tutto il foglio (`t7-after-body-drag.png`). Sul segno ci sono solo 3 maniglie astratte; "Ampiezza" è un moltiplicatore del grafico. I nodi del grafico non hanno un corrispettivo sul segno: non posso dire "qui piega di più". È il cuore di #86 e manca.
2. **Grafico e segno non si parlano in tutte e due le direzioni.** Se passo sul grafico, sul segno non compare nessun punto (`hover-graph.png`). Compare solo accendendo "Cerchio osculatore" in Vista. L'asse è in % del tratto selezionato, non in mm. In una catena vedo un tratto alla volta (schede "1", "2·G2", "3·G0"…) e mai la curvatura di tutta la linea.
3. **Tre lingue nello stesso pannello.** Le schede si chiamano θ/κ/κ′/κ″, le giunzioni G0–G3, i nodi Step/C0/C1/C2. Nell'elenco a sinistra ci sono "EI·r⁴", "MVC G2 · Hobby · Biarco", "LAC". La regola 3 di CLAUDE.md chiede giunzioni Free/C0/C1/C2: qui sono G0–G3.
4. **Troppo sensibile e fuori quadro.** Nel paradigma 2, 38 px sulla leva κ′₀ portano subito al massimo (+80). La linea collassa in una spirale minuscola, la curva del grafico esce dal riquadro e la vista non si riadatta (`t11-p2-drag-graph-pin.png`).
5. **Sorprese che decidono per me (#84).**
   - "+ Aggiungi tratto" crea un occhiello che passa sopra il primo tratto (`t3-added-segment.png`).
   - Passare da κ a κ′ cambia la forma in silenzio (`t9-switch-kprime.png`).
   - Un clic singolo sul grafico vuoto crea un nodo.
   - In "Disegna", se parto vicino a un nodo, trascino il nodo invece di disegnare (`t13-sketch-after.png`).
6. **Lo stesso pannello vuol dire due cose.** Nel paradigma 1 il grafico si modifica liberamente; nei paradigmi 2–8 ha pochi punti con etichette come "EI · Rastr." e "Curv. nat.". Niente lo dice chiaramente.
7. **"Origine" sposta tutta la pagina** di 63 px verso il basso (`origine.png`). La regola 4 chiede "senza spostare il layout".

## Cosa deve restare

Il foglio grande con un solo grafico sotto. Le maniglie con il nome. Il badge di giunzione cliccabile con Aggancia/Indipendente. Disegna sul grafico. Annulla/Ripeti. Confronta 8. Sblocca → Torna. Step/C0/C1/C2 su ogni nodo. Tutti gli 8 paradigmi (#86: "mi piacciono tutti").

## Gli 8 paradigmi in parole semplici

1. **Grafici derivate → "Disegno quanto curva"**: un grafico dice, passo dopo passo, quanto gira la linea; i pezzi si possono incatenare.
2. **Getto iniziale → "Il lancio"**: decido solo come parte (direzione, quanto curva, quanto accelera) e poi la linea va da sola.
3. **Legge estetica → "Spirale con una manopola"**: un solo cursore passa da una curva che si stringe piano a una spirale regolare.
4. **Elastica → "Stelo vero"**: rigidezza, peso del fiore e vento; si piega come in natura.
5. **Sterzata → "Va verso un punto"**: parte libera e gira verso un bersaglio che trascino, anche girandoci intorno.
6. **Ponte → "Da qui a là"**: scelgo inizio e fine con le loro direzioni, e la linea più morbida li unisce.
7. **Tratti di forma → "La descrivo a occhio"**: altezza dell'arco, dove sta il picco, quanto è piena, ricciolo in punta.
8. **Corridoio → "Dentro un canale"**: la linea serpeggia dentro una fascia che curvo io.

Per un artista l'idea "8 modi di far nascere una linea" si capisce, se è presentata per *intenzione* e non per matematica. Propongo tre gruppi: "Parto e vado" (1–4), "Vado verso / tra punti" (5–6), "La descrivo" (7–8). Ogni voce avrebbe una miniatura della curva, come in Confronta 8, e il gergo starebbe solo nel tooltip.

## 5 idee concrete

1. **I nodi del grafico vivono anche sul segno.** Ogni nodo diventa un pallino sulla linea, nello stesso punto. Trascinarlo *lungo* la linea cambia dove piega; trascinarlo *di lato* cambia quanto piega. Grafico e segno diventano la stessa cosa. Al passaggio del mouse c'è sempre un cursore condiviso, in entrambe le direzioni.
2. **Un solo grafico per tutta la catena, in mm.** I tratti sono fasce colorate e le giunzioni righe verticali con il loro badge. Un clic sulla fascia la modifica, senza schede.
3. **Una lingua sola, a parole.** Le schede diventano "Direzione / Quanto curva / Come cambia la curva", con la lettera greca piccola accanto. Le giunzioni diventano "Spigolo / Senza spigolo / Morbido / Morbidissimo" e usano gli stessi nomi dello Studio (regola 3).
4. **Protezioni che non obbligano.** La sensibilità cresce con l'ampiezza del gesto e la vista si adatta da sola quando la linea esce o collassa. Prima di convertire κ↔κ′ chiede "Converti / Tieni il grafico". Il nodo si crea con il doppio clic, non con il clic singolo. Il nuovo tratto prosegue dolce, senza curvatura aggiunta, invece di fare un occhiello.
5. **Elenco con miniature e "Origine" sovrapposto**: l'elenco usa i tre gruppi per intenzione e "Origine" si apre come un velo sopra la pagina, senza spostarla.

## Codice e innesto

Sono 22.954 righe nuove (main.ts da sola 6.442); 33 test verdi.

- `graphEditor.ts` è un **terzo editor di grafici**, oltre a `envelopeEditor.ts` dello Studio (2.515 righe) e a quello della pagina prove.
- `compileSpineGraph` rifà il calcolo dei nodi già presente in `envelopes.ts`.
- Per l'innesto, la buona notizia è che gli 8 paradigmi si registrano da soli in `CurveGeneratorRegistry`. Quindi `objects.ts` (`spineSource`) e la grammatica della PR 7 (`forma: {famiglia, parametri}`) possono già usare i 7 paradigmi a parametri semplici.
- **Unico attrito con la PR 7**: la catena (paradigma 1) passa `links`, una lista di grafici, che `parametri: Record<string, Num|string|boolean>` non accetta. Va allargato il tipo oppure la catena va trattata come oggetto.

Non ci sono conflitti veri, ma ci sono doppioni da unificare: un editor di grafici solo e una valutazione dei nodi sola.
