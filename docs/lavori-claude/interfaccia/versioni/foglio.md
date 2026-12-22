# Foglio

**L'idea.** Il disegno riempie tutta la finestra, come un foglio di carta. All'inizio si vedono solo il disegno, il suo nome e una barra sottile di icone sul bordo.
Tocchi una cosa sul disegno (una linea, un pallino di apertura, un rombo di giunto, un fiore intero): si illumina e accanto si apre una piccola schedina con le sue righe (le stesse di `modello.ts`). "tutto" la allarga alla scheda intera, senza nascondere nessuna riga.
Le maniglie stanno sul segno: tiri la lunghezza, quanto gira, di lato, i punti, le aperture, il giunto, la grandezza. Lo spessore è una banda chiara sulla linea che tiri con le dita. La lente "inchiostro vero" mostra la penna vera sullo stesso disegno; la mappa a nodi si apre come un velo (tasto N).

Commit `6963372` sul ramo `v/foglio` (cartella `src/versioni/foglio/` e `tests/versioni-foglio.test.ts`).

## I compiti, fatti con Playwright a 1440×900 e contati
Un passo è un clic, un trascinamento, una scelta da un menu, una scrittura o un tasto.

| # | Compito | Passi | Come si fa |
|---|---|---|---|
| 1 | Aprire un disegno di Gio | 2 | Icona "disegni", poi la miniatura (es. Cascata). Il disegno arriva grande e centrato. |
| 2 | Linea | 2 | Clic sulla linea, poi si tira la maniglia ↻ "quanto gira". Sull'occhiello del fiore 1 è passato da 445 a 496°. Scrive nel ritocco di quel fiore e lo dice sul cartellino ("scrive in Cascata › fiori › n. 1"). |
| 2 | Gruppo di aperture | 3 | Clic su un pallino, poi "+" (un'apertura in più) e si tira "da" lungo la linea. |
| 2 | Giunto e regola | 3 | Clic sul rombo, si tira la maniglia ∠ "angolo" e si sceglie "liscio". Il giunto è il "come" della regola, quindi sono nella stessa schedina. |
| 2 | Oggetto | 3 | Clic sulla linea; un secondo clic sale al fiore che la contiene; poi si tira ⤡ "grandezza". |
| 3 | Forma della linea | 8 | Su un foglio nuovo: si sceglie la famiglia dalle miniature (passandoci sopra si vede il fantasma). Ci sono le 8 del registro e gli 8 paradigmi della spina. Poi si cambia un parametro. "A punti": si sceglie "punti messi a mano" e si tirano i "+" tra due punti; ogni "+" fa nascere un punto nuovo. |
| 4 | Spessore lungo la linea | 6 | Doppio clic sulla banda aggiunge un nodo. Lo trascini. Col tasto destro cambia la continuità (● → ◎ → ■ → ◆). Nel grafico della schedina scegli "nel punto" (step/C0/C1/C2) e "fino al prossimo" (automatico/dritto/morbido/a gradino). |
| 5 | Attaccare un oggetto a se stesso | 9 | Sull'Anemone: clic su un pallino della corona, "+ attacca qui…" → Anemone. Nasce B = Anemone + Anemone, 1:1. Poi "pari", "a caso" con Anemone / Anemone rado, e il nome "Anemone doppio" dalla briciola. |
| 6 | Seme e variazione | 4 | Icona "scena": "⟳ altro seme" e il cursore "variazione tra le copie" (allarga o stringe tutti i ± a caso). |
| 7 | Penna vera e carta | 5 | Icona "penna e carta": interruttore inchiostro vero, carta ruvida, penna STABILO Woody. Il raster arriva in circa 1 s; mentre trascini si vede il vettore. |
| 8 | Esportare | 4 | Icona "esporta": SVG e PNG (anche il PNG con l'inchiostro vero). C'è anche "dati" (JSON). |
| 9 | Annulla/ripeti e zoom | 8 | Ctrl+Z, Ctrl+Shift+Z, +, rotella (zoom sotto il mouse), "adatta". |
| 10 | **Rifare il fiore della regola A** | 16 | Foglio nuovo → nome alla linea "Stelo mio" → pallino «fine» → attacca Occhiello (liscio) → clic sull'occhiello → pallino «fine» → attacca Giro → spigolo, angolo −145, ± 50 → nome "Fiore rifatto". |
| 10 | **Inventare un fiore astratto** | 20 | Foglio nuovo → linea da spirale di Cesàro → "+ gruppo di aperture" e 3 volte "+" → attacca Ansa → "pari", "a caso" Ansa/Viticcio → pallino «fine» della linea → attacca il disegno a se stesso (B = A + A) → angolo 120 → nome "Girandola". |

I due fiori sono salvati come dati in `src/versioni/foglio/inventati.ts` e si aprono dal pannello "disegni" (miniature "Fiore rifatto (regola A)" e "Girandola (inventato)").

Verifiche:
- `tsc` è pulito.
- `vitest` passa: 569 prove, comprese le 9 nuove del Foglio.
- La build `versioni.html` in un file solo si apre anche offline.
- Durante le prove non ci sono stati errori nella pagina.

## Cose che ho seguito dai consigli
- **I 4 segni accanto a ogni valore:** ○ partenza, ● scritto qui, ◐ ritocco, ≈ guidato. Clic o tasto destro rimette il valore di partenza.
- **"Qui vale X, scritto in …"** sotto la riga, con il link alla fonte.
- **I rombi dei giunti stanno sopra i pallini.** Se un pallino è sotto un rombo, si sposta un poco indietro con un filo, così si toccano tutti e due.
- **Una linea nuova si vede già piegata.** Non nasce dritta e liscia a 0°.
- **Il disegno è grande.** Se dopo un cambio esce dal foglio, si ri-inquadra da solo, ma solo se non hai spostato la vista tu.
- **"Chi l'ha voluto" parte spento.** Gli indirizzi non si vedono.

## Cose ancora deboli
- **Il clic sulla linea in mano.** Ripetere il clic sale al contenitore. Sulla banda dello spessore lo stesso clic aspetta un attimo, per lasciare spazio al doppio clic: funziona, ma si sente.
- **Le maniglie sulle linee piccole.** Su un oggetto con tante linee corte si affollano. Il cartellino sotto il mouse a volte copre la maniglia vicina.
- **I nomi delle famiglie di curve e dei parametri** arrivano dal registro in inglese ("Intrinsic Law κ(s)", "Param b").
- **Il Woody sulla carta ruvida** esce blu scuro invece che nero: viene dal motore della penna (pista T), non dal Foglio.
- **I parametri della penna** (ad esempio secco/cremoso, acqua) non si regolano qui: si sceglie la penna, non la si regola. Restano nel trattoLab.
- **La "variazione tra le copie"** scala tutti i ± a caso insieme. Non sceglie quali.

## Cosa farei dopo
1. **I nomi italiani** per famiglie e parametri, con una miniatura viva per ogni parametro (come per le famiglie).
2. **Maniglie che si fanno da parte:** quelle vicine si aprono a ventaglio quando si toccano; un tasto per nasconderle tutte e guardare il disegno.
3. **Le regolazioni della penna nella lente:** una seconda schedina con le righe della penna e una striscia che confronta vettore e raster.
4. **Un "+ attacca" sempre a portata:** trascinare una miniatura della libreria direttamente su un pallino del disegno.
