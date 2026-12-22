# Albero

Branch `v/albero`, commit `8a843ec`, cartella `src/versioni/albero/`.

## L'idea in tre righe

Tre colonne calme. A sinistra l'**albero** delle cose una dentro l'altra (Foglio › Fiore › Stelo, Occhiello, Giro; le regole sono rami, i gruppi di aperture sono i posti dove lasciar cadere una cosa).
Al centro il **disegno**: la copia scelta si accende, le altre restano dietro, e ci sono le maniglie. Sotto, la **striscia** dei grafici lungo la linea scelta.
A destra la **scheda**: sezioni sempre nello stesso ordine per ogni tipo, e accanto a ogni valore un segnetto: ○ di partenza, ● scritto da te (clic: torna alla partenza), ◐ viene da più su (clic: salta dove è scritto), ⚄ cambia a caso.

## Come si fa ogni compito (passi = clic, tasti o trascinamenti)

1. **Aprire un disegno di Gio** — 2 passi: clic su «Foglio» nell'albero, scegli il disegno dal menu. L'albero mostra subito di cosa è fatto (Anemone › Puntino › «corona» a caso fra tre viticci, con le percentuali).
2. **Scegliere sul disegno** — 1 passo per ognuno: clic su una linea → la sua scheda; clic su un'apertura (pallino verde) → il gruppo; clic sul rombo rosa → la regola con il suo giunto; doppio clic → l'oggetto che la contiene. Passando sopra una riga della scheda, sul disegno si accende la cosa che cambia.
3. **Forma della linea** — 2 passi: scheda della linea › «nasce da»: punti messi a mano, oppure una delle famiglie del registro (anche le 7 spine nuove e la catena di grafici). I parametri della famiglia compaiono sotto.
4. **Un valore lungo la linea (spessore)** — 8 passi: «+ grafico» › spessore, doppio clic sulla pista per aggiungere punti, trascinarli; scelto un punto compare la riga ■ ◆ ● ◎ (continuità nel punto) e auto / dritto / morbido / gradino (fino al prossimo), con l'anteprima fantasma passando sopra. Gli stessi punti si trascinano anche sul disegno (rombi gialli).
5. **Attaccare una cosa a se stessa, 1:1, solo pari, a caso, con un nome** — 18 passi: nuova linea, «+ gruppo di aperture», trascini la linea sul suo stesso gruppo nell'albero. Nasce un oggetto nuovo «X su se stesso» che la ripete in catena (B = A + A, mai A dentro A, sempre grandezza 1:1, a spigolo di 35° così le copie non si coprono). Poi i gettoni della regola: «tutte» → «le pari», «⇄» → «+ Baffo», «+ niente» (a caso fra tre); doppio clic sul titolo per il nome.
6. **Seme e varietà fra le copie** — 4 passi: nella scheda, «±» accanto a un numero (ogni copia si scosta a caso); nel Foglio «⚄ altro» per un altro seme. Anche il seme si annulla.
7. **Penna vera e carta** — 2 passi: nel Foglio, clic sul campione di una delle 30 penne (ogni penna ha la sua piccola onda disegnata davvero), carta e tono accanto. Mentre trascini vedi il segno veloce, quando lasci arriva l'inchiostro vero.
8. **Esportare** — 1 passo ciascuno: «↓ SVG» (vettore pulito) e «↓ PNG» (con la penna vera, circa 300 dpi).
9. **Annulla, rifai, zoom** — Ctrl+Z, Ctrl+Maiusc+Z, rotella, «⤢ tutto».
10. **Fiore di Gio rifatto e fiore inventato** — la **regola A** (stelo → nodo → occhiello → nodo → giro) in 21 passi: tre linee nuove, un oggetto, due trascinamenti sui gruppi «fine», giunto a spigolo −145°. Il fiore inventato **Girandola** in 39 passi: un cuore quasi chiuso con 12 aperture girate verso fuori; alle pari a caso un ricciolo, un baffo dritto o niente; ogni ricciolo riparte dalla sua fine due volte di fila a spigolo di 140°; il ricciolo piega 250° ± 60° e si gonfia a un terzo. Tutti e due sono salvati come dati (`inventati.ts`) e si riaprono dal menu «disegno» del Foglio, gruppo «fatti con Albero».

## Cosa è debole

- Le penne larghe (pennello, Woody) su un disegno piccolo diventano una macchia: lo spessore della penna non si regola ancora dal Foglio, solo linea per linea.
- Con 1 sola regola a caso e poche aperture, il risultato con il seme di partenza può essere povero (il Cespuglio della prova ha solo due rami): bisogna premere «⚄ altro» qualche volta.
- La scheda di una regola è lunga (Dove, Cosa, Come); le sezioni si chiudono e ricordano lo stato, ma per Cascata l'albero è alto e va fatto scorrere.
- L'inchiostro vero mostra sempre la griglia di 10 mm del motore delle penne (non si può spegnere da fuori).
- Le catene di grafici di derivata attaccate a una linea della grammatica vengono ignorate dal motore senza avviso (limite noto, non risolto qui).

## Cosa farei dopo

- Spessore della penna e scala del disegno nel Foglio, accanto alla penna.
- Una piccola fila di semi (4 miniature) da cui scegliere, invece di un solo «⚄ altro».
- Trascinare dal disegno all'albero (e viceversa), non solo dentro l'albero.
- Comprimere i rami ripetuti di Cascata («Fiore a occhielli ×2») in una riga sola apribile.
