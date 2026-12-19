# Inventario delle variabili: cosa c'è oggi nel modello degli oggetti

*Scritto il 16/12/2026 dalla guida del compositore per il thread "Progettare l'architettura dei parametri di hand". Fotografa `main` a `99fa02a`. Sono fatti letti dal codice; le proposte sono in fondo e sono marcate come proposte. File di lavoro tra thread, non va nel repo.*

Gio, 16/12: "non riesco a capire che valori hai deciso di valorizzare in che modo si collegano le cose vorrei ci fosse una logica ferrea su quali variabili gestire e come e dove".

## 1. I tipi che il motore conosce davvero (`src/core/objects.ts`)

Il motore ha **due** tipi di oggetto e basta. Tutto il resto (puntino, corona, viticcio, giunto) oggi è un modo di riempire questi due.

| Nel motore | Che cos'è | Chi lo chiede |
|---|---|---|
| `PrimitiveObjectDef` | una linea (spina di Bézier) con le sue aperture | #2, #4 |
| `CompositeObjectDef` | un oggetto con nome fatto di altri oggetti: `nodes` (messi a mano) e `rules` (attacca a tutte le aperture che...) | #50 |
| `OpeningMetadata` | un'apertura: non è un oggetto a sé, è generata dalla linea | #2, #50 |
| `CompositeAttachmentRule` | la regola di collegamento; **contiene anche il giunto** | #50, #57 |
| `EvaluatedConnection` | il giunto, esiste solo dopo il calcolo, non si può modificare | #2 "per la linea e per il giunto" |
| `InstanceVariationParams` | come cambia ogni copia | #50 |
| `ConnectionObjectChoice` | cosa attaccare a ogni apertura | #57 |

## 2. Variabili per tipo: motore, pagina, buchi

Legenda: **P** = la pagina di prova lo mostra · **—** = c'è nel motore ma la pagina non lo mostra.

### Linea (primitivo)
| Variabile | Motore | Pagina |
|---|---|---|
| forma: punti a mano | `spine` | P "Forma" (punti blu) |
| forma: da famiglia di curve o equazione (#52) | `spineSource {generatorId, params}`, registro di 8 famiglie | P "Nasce da", nomi dei parametri in inglese |
| comportamenti in fila (#52) | `behaviors[]`, registro di 8 (3 cambiano la linea) | P "Comportamenti" |
| spessore lungo la linea (#26) | `envelopes.width` (nodi con continuità per nodo e per tratto), anche `widthProfile` (vecchio, doppione) | P grafico, asse senza numeri |
| altri canali lungo la linea (#26: pressione, inclinazione...) | `envelopes.*` | — |
| penna, colore, verso | `penId`, `inkColor`, `direction`, `penOverrides`, `wobble` | — (la pagina usa una penna di prova sua, fuori dal modello) |
| tratti in più sullo stesso oggetto | `extraStrokes[]` | — |
| raggio "testa" per non sovrapporsi | `headBoundRadiusMm` | — |

### Aperture di una linea (generate, tre sorgenti diverse)
| Sorgente | Variabili nel motore | Pagina |
|---|---|---|
| inizio e fine | `includeEntryOpening/ExitOpening`, `entry/exitContinuity`, `...AllowedContinuities`, `...ChannelContinuity`, `...PenUp`, `...Tags`, `endpointMaxConnections` | — (sempre accese) |
| punti lungo la linea (#4) | `divisionCount`, `divisionMarginStart/End`, `stationSidePattern` (centro, sx, dx, alternati), `stationAngleOffsetDeg`, `stationContinuity`, `stationPenUp`, `stationTags`, `stationMaxConnections` | P solo "Punti lungo la linea" (quanti) |
| aperture libere | `customOpenings[]`: ognuna con `u` oppure `pos`+`tangent`, etichette, lato, angolo, continuità, penUp, maxConnections, exposed | P solo come "corona" del puntino (`ringOpenings` in `pieces.ts`: quante, ventaglio, direzione della prima, distanza dal centro) |
| ritocchi per singola apertura | `openingOverrides[id]` | — |

Numerazione: `index` 1..N, prima i punti lungo la linea, poi inizio e fine. La spaziatura dei punti è solo uniforme tra due margini.

### Regola di collegamento (dentro un composto)
| Variabile | Motore | Pagina |
|---|---|---|
| su quale nodo guarda | `targetNodeId` (o `'*'` = tutti) | P implicito (la base) |
| quali aperture | `selector`: `parity`, `indexList`, `positionFilter` (prima, ultima, interne), `requiredTags`, `roleFilter`, `sideFilter`, `requiredContinuity`, `onlyUnoccupied` | P "Aperture" (etichetta) e "Quali" (tutte, pari, dispari). Manca "una ogni N" (c'è solo nel comportamento `opening-filter`) |
| cosa attaccare (#57) | `choice {mode: single / weighted-random / cycle / by-progress, candidates[{objectId o null, weight, minU, maxU}]}` | P "Cosa attaccare" e "peso"; `minU/maxU` — |
| per quale estremo | `sourceOpeningRole` entry/exit, `sourceOpeningId` | P "Attacca per" |
| **giunto**: continuità della forma | `continuity` G0/G1/C1/G2 | P "Giunto" |
| **giunto**: continuità dei valori (#26) | `channelContinuity` per canale | — |
| **giunto**: stacco, spazio, angolo | `penUp`, `gapMm`, `angleOffsetDeg`, `useFairBridge` | P (tranne fair bridge) |
| variazione delle copie attaccate | `variation` (parziale) | P "ogni copia attaccata cambia" |
| penna e colore delle copie | `penIdOverride`, `inkColorOverride` | — |

### Nodo messo a mano (dentro un composto)
`CompositeNodeDef`: `objectId`, `attachTo` (stesse variabili di una regola, ma verso una sola apertura), `offsetMm`, `rotationDeg`, `variation`, `enabled`. La pagina lo usa solo per la "base" di un composto e non ne mostra le variabili.

### Variazione per copia (#50)
Sette voci, uguali ovunque: `scale` (fissa a 1, regola 7), `lengthScale`, `bendDeg`, `sideScale`, `controlPointWobbleMm`, `wobbleNormalMm`, `widthScale`. Ogni voce è un `VariationSpec {base, mode: fixed / random / progression, range, step, min, max}`.
**Precedenza (un fatto, oggi scritto solo in una nota della pagina):** la variazione dell'oggetto vale per ogni sua copia; se la regola (o il nodo) che lo attacca ne dà una, **sostituisce** quella voce, non si somma. La scala invece si moltiplica lungo l'annidamento (`cumulativeScale`).
La variazione è solo uniforme (±range) o a passo: non c'è una distribuzione (più corti che lunghi) né una variazione che dipende dalla posizione dell'apertura.

### Oggetto composto
`name`, `tags`, `nodes`, `rules`, `openingPromotion` (auto: le aperture libere dei figli diventano le sue; manuale: `promotedOpenings`), `openingOverrides`, `variation`. La pagina mostra nome, base, regole, variazione; la promozione delle aperture è — (sempre auto).

### Penna e foglio (fuori dal modello degli oggetti)
La pagina ha una penna di prova sua (`src/prove/penna.ts`: spessore mm, attacco mm, stacco mm, punta 0–1) e il `seme`. Le penne vere sono del filone Tratto; il contratto è il tipo `Stroke`.

## 3. Cose che nel motore esistono due volte
- Scegliere aperture: `selector` della regola **e** comportamento `opening-filter` (che in più ha modulo e inverti).
- Variazione: `variation` **e** comportamento `instance-variation`.
- Continuità al giunto: `continuity` della regola **e** comportamento `continuity-enforcer`.
- Ventaglio: `ringOpenings` di `pieces.ts` **e** comportamento `radial-fan`.
- Teste che non si toccano: `headBoundRadiusMm` nel motore **e** `head-collision-tag`; in più il vecchio risolutore di `composition/`.
- Catene: `evaluateObject` **e** `composeModuleChain` di `graph.ts` (usato ancora dallo Studio).
- Spessore: `envelopes.width`, `widthProfile`, `variation.widthScale`, più la penna.

## 4. Fatti del motore utili a chi progetta
- Ordine di calcolo di una linea: variazione, posa sull'apertura, tremolio, comportamenti, blocco degli estremi (il giunto tiene sempre), tratti, aperture.
- Le aperture si calcolano **dopo** che la linea ha preso forma: spostare un punto lungo la linea non cambia la geometria (#4). Costa poco aggiungere un modo nuovo di distribuire le aperture.
- I comportamenti del registro agiscono oggi solo sulla linea. Non c'è un posto per un comportamento sulle aperture o sul giunto (#52 "nei nodi"): è il pezzo S2b, fermo in attesa del progetto.
- Una regola non può chiedere "una ogni N", né "le aperture tra u=0,2 e u=0,6", né legare un valore della copia alla posizione dell'apertura (per esempio lunghezza che cresce lungo la linea): `by-progress` sceglie solo l'oggetto.
- Annidamento: A in A in A funziona in 1:1; un giro senza fine è rifiutato con il motivo.
- Costo: 17 ms a ridisegno per l'anemone, circa 50–80 con tre comportamenti.
- Cambiare `Stroke` (`src/core/types.ts`) richiede una PR a parte rivista da tutti e due i filoni. Tutto il resto di `objects.ts` è del filone compositore e si può riordinare, purché le impronte delle scene restino uguali o cambino con spiegazione.

## 5. Cosa serve per gli altri disegni e oggi manca (letto da PIANO.md §5, non ancora provato)
- `23.14_#2` nastro che alterna loop lisci e gomiti: la continuità al giunto deve poter **alternare** secondo una regola (oggi è un valore fisso per regola).
- `23.15` steli a quote sfalsate e teste che non si toccano: un valore della copia che dipende dalla posizione; l'anti-sovrapposizione come regola dell'oggetto.
- `23.15_#2` cascata di loop e tre baffi a ventaglio: il ventaglio come distribuzione di aperture valida per qualunque oggetto, non solo per il puntino.
- `23.14` secondo anemone: anse che tornano al centro, cioè una linea attaccata a **due** aperture (inizio e fine). Oggi una copia ha un solo attacco.

## 6. Proposte della guida (non chieste da Gio, da prendere o lasciare)
1. Fare dell'**apertura** e del **giunto** due cose con un posto loro, uguali per ogni oggetto: "dove nascono le aperture" come una sola variabile con più modi (estremi, lungo la linea, a ventaglio attorno a un punto, a mano), al posto di stazioni, corona e custom.
2. Un solo tipo di valore per tutto ciò che può cambiare: fisso, a caso (con distribuzione), per posizione (lungo la linea o per numero dell'apertura), con grafico. Oggi `VariationSpec`, `choice`, `parity` e gli `envelopes` sono quattro risposte diverse alla stessa domanda "come cambia questo valore da una copia all'altra o lungo la linea".
3. Una sola regola di precedenza scritta e visibile: il valore più vicino alla copia vince (regola sopra oggetto).
4. Ogni variabile del motore o si mostra nella pagina o si toglie dal motore: niente variabili nascoste.
