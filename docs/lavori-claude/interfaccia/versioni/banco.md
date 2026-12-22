# Banco

**L'idea in 3 righe.** In alto ci sono cinque banchi in fila: Linea → Oggetto → Scena → Tratto → Uscita. Ogni banco ha come etichetta la miniatura viva del suo risultato, così la striscia mostra il passaggio dal vettore al raster (#44). Si lavora su un banco alla volta: a sinistra ci sono solo i suoi attrezzi, al centro c'è il disegno grande con le maniglie sopra il segno, e la cosa scelta passa da un banco all'altro (tasti 1–5).

Ramo `v/banco`, commit `f58b5c7`. Cartella `src/versioni/banco/`. Pagina: `versioni.html#banco`.

## I compiti, con i passi contati
Ho fatto ogni compito con i clic su Playwright, a 1440×900. Un passo è un clic, un trascinamento, un tasto o un numero scritto.

| # | Compito | Passi |
|---|---|---|
| 1 | Aprire un disegno (menu «apri») | 1 |
| 2 | Scegliere regola, giunto, gruppo e linea sul disegno e cambiare un valore per ciascuno | 8 |
| 3 | Forma della linea: trascinare un punto, poi passare alla famiglia «legge estetica» | 4 |
| 4 | Grafico dello spessore: trascinare un nodo sulla linea, poi scegliere spigolo e «dritto» | 6 |
| 5 | Attaccare a se stesso, 1:1, sulle aperture pari, a caso (se stesso 2 / niente 1), con un nome | 4 (più 3 per preparare la linea con le aperture) |
| 6 | Seme e variazione (⟳, un altro seme) | 1 |
| 7 | Penna vera e carta (Woody, carta da schizzi) | 3 |
| 8 | Scaricare SVG e PNG | 3 |
| 9 | Annulla, ripeti, zoom | 8 |
| 10a | Rifare la regola A di Gio da zero: stelo → nodo liscio → occhiello → nodo a spigolo → giro (con i numeri di `fiori.ts`) | 32 |
| 10b | Inventare un fiore astratto, «Germogli in croce»: un petalo a uncino con 5 aperture, attaccato a se stesso sulle pari, 2 volte, 4 germogli da un punto | 24 |

I due fiori sono salvati come dati in `src/versioni/banco/inventati.ts`. Si aprono dal menu «apri», nel gruppo «fatti col Banco». Ci sono anche 7 test in `tests/versioni-banco.test.ts`.

## Cosa è debole
- La regola A rifatta ha la struttura giusta, ma non ha il «più o meno a caso» dei fiori di Gio, e il giro viene più grande dell'occhiello.
- Il fiore inventato con la Woody o col Sumi diventa una macchia: la penna è grossa rispetto a un disegno di 30 mm. Con la Bic si legge bene.
- Le linee nuove prendono un id «Linea nuova 2»: il nome si cambia, l'id interno no.
- «Chi l'ha voluto» si vede sulle righe dei valori, non ancora sui bottoni grandi (giunto, aperture, penne).
- Sul banco Scena, «crescita da un punto» mette tutte le copie nello stesso punto. Il risolutore del prato in `src/composition` non è collegato (lo dico sul banco).
- I grafici dei «links» della catena di grafici non passano dalla grammatica: lo segno in rosso.
- Sul banco Linea, quando ci sono molti nodi, i due grafici sulla linea («dove gira» e «spessore») si accavallano.

## Cosa viene dopo
- Mettere il «± a caso» direttamente sulle maniglie, così una regola come la A si fa variare dal disegno.
- Togliere una parte e rinominare l'id insieme al nome.
- «Chi l'ha voluto» anche sui bottoni e sulle tessere.
- Crescita da un punto con gli angoli e le distanze trascinabili sul foglio.
- Un banco Tratto che mostri, per ogni linea, la penna sua (oggi è nella scheda completa).
