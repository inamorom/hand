# Lente

Pagina: `versioni.html#lente` · cartella `src/versioni/lente/` · ramo `v/lente` · commit `2dd9e40`

## L'idea in tre righe

Un foglio solo, infinito, con tutti i disegni di Gio in fila. Avvicinarsi vuol dire scendere di livello:
**Scena** (i disegni, lo spazio tra loro, chi si tocca) → **Fiore** (la mappa dei nodi disegnata sul fiore) → **Linea** (maniglie e grafici sulla linea stessa) → **Inchiostro** (penna vera su carta vera).
Le briciole in alto dicono dove sei e riportano su; la scheda a destra compare solo quando hai qualcosa in mano.

## Come si fa ogni compito (passi contati con le prove automatiche)

| # | Compito | Come | Passi |
|---|---|---|---|
| 1 | Aprire un disegno e capirlo | Doppio clic sul nome sotto il disegno (o rotellina verso il fiore). Al livello Fiore: nodi blu = oggetti, fili arancio lungo l'inizio di ciò che una regola attacca, rombi = giunti col segno della continuità, pallini verdi numerati = aperture, "+" sulle aperture libere | 1 |
| 2 | Scegliere linea / gruppo di aperture / giunto / regola / oggetto | Un clic sulla cosa nel disegno (linea, pallino, rombo, filo arancio, nodo o etichetta). La scheda si apre; le maniglie cambiano il valore mentre trascini, e un avviso dice dove l'hanno scritto ("regola «fiori» di «Cascata», solo l'apertura 1") | 1 + trascina |
| 3 | Forma della linea | Al livello Linea c'è la fila delle forme raggruppate per intenzione ("parto e vado", "verso / tra punti", "la descrivo", curve classiche). Passandoci sopra si vede il fantasma tratteggiato; clic = scelta. Punti: doppio clic aggiunge, trascini sposta, clic destro toglie | 1 |
| 4 | Un valore lungo la linea (spessore) | La fascia attorno alla linea è il grafico dello spessore: tiri un punto in fuori o in dentro; clic sul punto = ■ ◆ ● ◎ (step/C0/C1/C2); clic sul segno tra due punti = ∼ ╱ ∿ ⌐ (auto/lineare/liscio/a gradino). Il "dove gira" sta sul pettine della curvatura, con gli stessi punti e gli stessi segni | 1 trascina + 1 clic |
| 5 | Attaccare un oggetto a se stesso 1:1, solo aperture pari, scelta a caso, nome | "+" su un'apertura → «A» attaccato a se stesso, 1:1 (nasce B = A + A) → nella scheda della regola: quali = le pari / la prima → che cosa = a caso (con "niente") → nome nella scheda | 6 |
| 6 | Cambiare seme e variazione | Passando sopra ⟳ si vede il fantasma della prossima variante; clic per tenerla. La variazione è il "±" di ogni valore nella scheda | 1 |
| 7 | Penna vera + carta sullo stesso disegno | Chip in basso a sinistra → 30 penne con il loro provino vero, 5 carte, 5 toni. Avvicinandoti (Inchiostro) il disegno passa al motore vero; c'è anche "inchiostro vero anche da lontano" | 3 |
| 8 | Esportare | SVG (vettoriale, mm) · PNG (penna vera) · { } (dati) nella barra | 1 |
| 9 | Annulla/ripeti, zoom | ↶ ↷ o Ctrl+Z / Ctrl+Maiusc+Z; rotellina o pizzico verso il cursore, + − ⤢, Esc risale | 1 |
| 10a | Rifare un fiore di Gio (regola A) | Scena → + fiore nuovo → "+" in cima allo stelo → Occhiello → "+" in cima all'occhiello → Giro → doppio clic sul Giro → clic sul rombo (spigolo) → leva ∠ a −145° → nome | 13 |
| 10b | Inventare un fiore astratto ("Girandola") | + fiore nuovo → Puntino in cima → Giro su una corona → le pari → a caso (Giro / Occhiello tondo) → la testa attaccata a se stessa 1:1 alla prima apertura → nome. Poi alcuni numeri ritoccati a mano nel file (10 aperture, lunghezze, "niente" tra le scelte) | 12 |

Tutti e due sono salvati come dati in `src/versioni/lente/inventati.ts` e sono gli ultimi due disegni della scena (si aprono come gli altri). Un test (`tests/versioni-lente.test.ts`) controlla che si calcolino senza problemi e che la testa attaccata a se stessa resti 1:1.

## Cosa è debole

- **Le soglie del livello** (quando passa da Fiore a Linea) a volte sorprendono; ho corretto il caso del fiore fatto di una linea sola, ma va provato a mano.
- **Il pannello "attacca"** è una griglia lunga (circa 45 cose) senza gruppi né ricerca; e il "+" di un'apertura crea una regola per tutte le aperture di quell'etichetta (il fantasma lo mostra, ma può sorprendere: serve "solo questa").
- **La scheda** è quella delle prove: completa ma lunga e piena di parole; al livello Linea ripete cose che le maniglie già mostrano.
- **Le penne fisiche sono lente** (Woody sull'anemone da vicino ~2 s): l'inchiostro vero arriva quando ti fermi. Da lontano le penne larghe sono larghe davvero (1:1), quindi i fiori piccoli diventano macchie.
- **Dove scrive una maniglia** si ricava leggendo le spiegazioni della grammatica: funziona, ma è fragile se cambiano le frasi.
- Al centro di un puntino con molte aperture le etichette e i numeri si affollano.
- Paradigma "quanto curva, a pezzi": i grafici `links` non passano dalla grammatica (limite noto).

## Cosa farei dopo

1. Nel pannello "attacca": scelta "solo questa apertura / tutte", gruppi (linee, oggetti di Gio, i tuoi) e anteprime più grandi.
2. Scheda più corta al livello Linea: solo le righe della cosa toccata, il resto piegato.
3. Inchiostro vero in un worker, con una prima passata veloce mentre lo calcola.
4. Scena: trascinare per cambiare l'ordine, altre regole della scena (allineare, distribuire).
5. Fare provare a Gio le soglie dello zoom e il gesto "doppio clic = entra".
