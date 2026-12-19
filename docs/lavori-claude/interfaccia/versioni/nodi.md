# Nodi

**L'idea in 3 righe.** La mappa a nodi è il centro; il disegno grande sta accanto, e sono legati nei due sensi: clic su un nodo e la sua parte si accende sul disegno (il resto diventa grigio, non sparisce); clic sul disegno e il nodo che l'ha fatto viene scelto e portato al centro. Ogni nodo è una delle cinque cose (linea nera, aperture verde, giunto rosa, regola arancio, oggetto blu), sempre con la stessa forma e una miniatura viva; i fili sono i giunti, con il segno della continuità (spigolo / liscio / curvatura) e della scelta (● fisso, ↻ a turno, ⚄ a caso coi pesi, ↗ per ordine). In fondo alla mappa c'è la catena Oggetto → Scena → Penna e carta → Uscita.

Ramo `v/nodi`, commit `d5849f3`. Cartella `src/versioni/nodi/`. Pagina: `versioni.html#nodi`.

## Come si lavora
- **Nodo scelto = si allarga sul posto** (come Scratch) e mostra tutti i suoi valori; gli altri ne mostrano due. ☰ apre la scheda intera (quella di `modello.ts`), ⤵ entra in un oggetto (briciole in alto, come le sottoreti di Houdini).
- **Numeri**: si trascinano col mouse (Maiusc = fine) o si cliccano e si apre il Valore intero (fisso, a turno, per ordine, a passi, ± a caso). Accanto c'è il segno a 4 stati (○ partenza, ● scritto da te, ▍ ritocco qui, ⚄↻↗ guidato): clic = dove vale, tasto destro = torna alla partenza. Se un ritocco più in alto vince, compare ⤴ con il valore vero.
- **Trascinare da una porta** (inizio, fine, aperture) su un nodo = lo attacca; sullo stesso nodo = su se stesso 1:1 (catena A → A → A); nel vuoto = un menu con anteprima fantasma: linea nuova (già piegata, così non finisce sopra sé), «X su se stesso 1:1», «tutto l'oggetto su se stesso: B = A + A», e ogni cosa della libreria.
- **Giunto**: clic sul rombo → spigolo / liscio / pari velocità / curvatura con anteprima, stacco, distanza, angolo.
- **Spessore lungo la linea**: clic sulla striscia grigia sotto la miniatura → il grafico con continuità a ogni nodo (step/C0/C1/C2) e tra i nodi (auto/linear/smooth/step).
- **Disegno**: maniglie sul segno (lunghezza, piega), numeri delle aperture ad anello, vettore mentre si trascina e penna vera quando ci si ferma; copie affiancate in griglia, clic su una copia = tieni quel seme.

## I compiti, con i passi contati
Fatto con Playwright a 1440×900. Un passo = un clic, un trascinamento, un tasto o un numero scritto.

| # | Compito | Passi |
|---|---|---|
| 1 | Aprire un disegno di Gio (menu «Apri») | 1 |
| 2 | Scegliere linea, aperture, giunto, regola, oggetto (sulla mappa o sul disegno) e cambiare un valore | 2–3 per cosa (clic, numero/trascina) |
| 3 | Forma: dal menu «forma» del nodo linea, una delle 16 famiglie (8 curve + 8 paradigmi della spina); i parametri compaiono come righe | 2 |
| 4 | Grafico dello spessore con continuità per nodo e per tratto | 1 per aprirlo, 1 per ogni scelta |
| 5 | Su se stesso 1:1, aperture pari, a caso con «niente», nome | 6 (trascina, menu, pari, ⚄, doppio clic + nome) |
| 6 | Seme (⚄) e copie affiancate (1–4) | 1 + 1 |
| 7 | Penna vera fra le 30 e carta (fineliner ~90 ms, Woody ~750 ms) | 2 |
| 8 | Scaricare SVG e PNG (anche i dati JSON) | 1 + 1 |
| 9 | Annulla / Ripeti (Ctrl+Z, Ctrl+Maiusc+Z, ↶ ↷), zoom (rotella, − ⊡ +, F = tutta la mappa) | 1 per azione |
| 10a | Rifare la regola A di Gio da un foglio nuovo: stelo → nodo liscio → occhiello (460° ± 22) → nodo a spigolo −145° → giro | 42 |
| 10b | Inventare «Girandola»: raggio da curvatura (Cesàro), aperture lungo il raggio, raggio su se stesso 1:1 a caso con «niente», giunto a spigolo 55°, ricciolo in punta, penna vera, 3 copie | 34 |

I due fiori sono dati in `src/versioni/nodi/inventati.ts` e si aprono da «Apri», gruppo «Fatti con i nodi». Test: `tests/versioni-nodi.test.ts` (5 test).

## Cosa è debole
- **La mappa diventa larga**: con 5–6 colonne non entra tutta a 1440 px senza scendere sotto i 12 px; F la adatta ma si scorre. Il disegno ha già ~40% dello schermo.
- La Girandola con 5 aperture e 3 volte diventava un groviglio: l'ho salvata con 3 aperture, 2 volte, pesi 3:2. Il caso cambia molto da seme a seme (da 6 a 22 tratti).
- Il Fiore A rifatto ha la struttura giusta ma non ha le fasce di spessore e il «± a caso» sull'angolo del secondo nodo che ha il fiore di Gio.
- La penna vera disegna sempre la griglia da 10 mm e la cornice (limite di `renderSceneToCanvas`).
- I nomi delle famiglie di curve nel menu sono ancora in inglese (vengono dal registro).
- Il gruppo di aperture nuovo («•••+») diventa un nodo solo quando qualcosa ci è attaccato; prima è una porta.

## Prossimi passi
- Una mappa che si piega su due righe (o una minimappa) per i fiori lunghi.
- Le maniglie sul disegno anche per angolo del giunto, direzione delle aperture e spessore.
- Gruppi di nodi richiudibili (un oggetto dentro un nodo solo, già c'è ⤵; manca «racchiudi questi nodi in un oggetto»).
