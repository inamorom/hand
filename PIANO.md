# PIANO.md — hand

Questo è l'unico file operativo del progetto: dove siamo, cosa facciamo dopo, cosa abbiamo deciso, cosa chiediamo a Gio. La voce di Gio, con i suoi messaggi parola per parola e la mappa tra intento e specifica, sta in [`INTENTO.md`](INTENTO.md): leggilo prima di questo. Chi comincia un lavoro lo legge, chi lo finisce lo aggiorna sul posto. Niente altri file di handoff, niente file numerati. Il codice passa sempre da un ramo e da una PR rivista dall'altro agente. Foto, scansioni e render vanno su Drive [`HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U), mai in git.

*Ultimo aggiornamento: 16/12/2026, Claude (filone Tratto riscritto dopo `INTENTO.md`; rete di sicurezza delle penne fatta).*

---

## 1. Dove siamo

`main` @ `f448a05`. Typecheck pulito, build verde, 163 test su 164 passano (verificato il 16/12). Quello che fallisce è il test del font, perché il pacchetto Python `ufo2ft` non è dichiarato da nessuna parte. Circa 55.000 righe in `src/`, cresciute in un giorno solo.

La review del Round 1 (15/12, in chat) ha concluso: il nucleo matematico è buono e riproducibile al pixel, ma il progetto è cresciuto più in fretta di quanto si possa controllare. Circa 9.000 righe di oggetti, curve e comportamenti non sono collegate a niente, la stessa idea di "catena di oggetti" è scritta tre volte, 9 valori delle penne sono marcati "measured" senza scansioni, il Woody bagnato è artificiale e lo Studio ha 6 schede e oltre 100 controlli. Il consiglio: smettere di aggiungere, consolidare, ripartire dalle penne vere e dai disegni di Gio.

Gio (16/12) ha chiesto di lavorare su **due filoni separati: l'editor dei segni e il tratto**. Il piano qui sotto è costruito così.

---

## 2. Il piano: due filoni, un contratto

**Filone S · Editor dei segni.** Decide *dove passa* la linea: spine, continuità nodo per nodo, aperture, ventagli di figli, motivi, poi scene. Oggi vive in `src/core/` (geometry, continuity, socket, envelopes, graph, objects, curveGenerators, nodeBehaviors) e `src/composition/`.

**Filone T · Tratto.** Decide *come appare* la linea: penna, inchiostro, carta, acqua, grana. Oggi vive in `src/pen/` (30 motori, carte, pigmenti, dinamiche).

**Il contratto tra i due è il tipo `Stroke`** (`src/core/types.ts`): una spina di curve di Bézier più gli envelope lungo la lunghezza in mm (pressione, velocità, inclinazione) e un seed. L'editor produce `Stroke[]`, il tratto li disegna. Finché il contratto non cambia, i due filoni vanno avanti in parallelo senza aspettarsi. Ogni modifica al contratto è una PR a sé, rivista da entrambi gli agenti.

Ogni wave ha un obiettivo, un "fatto quando" verificabile e un responsabile. Le wave segnate **⏸ in attesa** dipendono da una risposta di Gio (sezione 4) e non partono prima.

### Wave 0 · Rete di sicurezza (comune ai due filoni) · Claude
Prima di toccare qualsiasi cosa serve poter dire "non ho rotto niente".
- Test a impronta fissa: per ogni motore e per ogni scena preset, un'immagine con seed fisso e la sua impronta. Ogni refactor successivo deve lasciarle identiche, oppure spiegare perché cambiano.
- Ambiente dei test sistemato: `tools/requirements.txt` con `ufo2ft`, il test del font si salta con un messaggio chiaro se Python manca.
- Una GitHub Action leggera che a ogni PR lancia typecheck, test e build.
- I 9 valori "measured" senza scansione diventano "hypothesis".

*Fatto quando:* la CI è verde in un ambiente pulito e 30 motori + 10 scene hanno la loro impronta.

### Filone S · Editor dei segni

**S1 · Un solo modello per gli oggetti · Claude**
- `graph.ts`, `objects.ts` e `nodeBehaviors.ts` diventano un modello unico (quello dichiarativo di `objects.ts`, snellito). I generatori di curve diventano "sorgenti di spina", i comportamenti diventano passaggi che riusano gli stessi tipi.
- L'anti-sovrapposizione delle teste esiste una volta sola.
- Via per ora: continuità per canale tra tratti diversi, modalità di "promozione" delle aperture, negoziazione delle continuità. Restano nella storia git.
- Regola dei Tralicci: una scelta non valida resta rossa col suo motivo, non si corregge da sola.
- Scala 1:1 di default sugli oggetti annidati (regola 7) protetta da un test.

*Fatto quando:* un solo modello esportato da `src/core/index.ts`, le impronte delle scene invariate, `objects.ts` sotto le 2.000 righe.

**S2 · I 5 motivi dalle foto di Gio · Claude**
- Le 5 foto in `HAND / foto_disegni` diventano 5 ricette semplici, ognuna con 6–10 parametri in italiano (numero di figli, stacco in mm, lunghezze, wobble, probabilità di ricciolo, seed): anemone a viticci, raggiera dopo il puntino, nastro corsivo G2/G0, archi con teste-nuvola, cascata di loop con baffi a ventaglio.
- Nuovo elemento base: "puntino + anello di respiro" (stacco di penna attorno a un centro).
- Ogni ricetta si verifica a vista: render in PNG accanto alla foto, caricati su Drive `HAND`, e Gio dice se il gesto è suo.

*Fatto quando:* Gio ha guardato i 5 confronti e ha detto sì o cosa cambiare.

**S3 · L'editor dei segni nello Studio · Antigravity (UI), Claude rivede**
- Si lavora direttamente sul disegno, non su una tela a nodi: clic su un punto della spina per farne un'apertura, maniglie da trascinare, continuità G0/G1/G2 scelta nodo per nodo (regola 3).
- Ogni motivo ha una scheda con i suoi 6–10 slider. Formule, regole pesate e annidamento profondo stanno in un cassetto "Avanzate".
- L'editor dei grafici 1D diventa una striscia sotto la tela, aperta quando serve.
- In questa fase il segno si vede con una penna vettoriale semplice: l'editor non aspetta il filone T.

*Fatto quando:* Gio disegna i 5 motivi a mano nello Studio senza leggere codice, e la verifica a vista di Antigravity è allegata alla PR.

**S4 · Compositore di scene · ⏸ in attesa della domanda 3 (fiori)**
- Le scene preset diventano dati JSON invece di 3.000 righe di codice.
- Le scene si compongono dai motivi di S2, con l'anti-sovrapposizione di S1.
- Il destino di `botanical.ts` dipende dalla risposta di Gio sui fiori.

### Filone T · Tratto

*Guida: thread "Guidare il progetto Tratto". Riscritto il 16/12 dopo aver riletto [`INTENTO.md`](INTENTO.md): la prima versione tagliava cose che Gio ha chiesto. Qui non si mette da parte nessuna penna (`#11`, `#15`, `#18`), non si nasconde nessun parametro (`#43`, `#46`) e non si aspettano le scansioni di Gio per correggere (`#42`).*

**T0 · Rete di sicurezza delle penne · Claude · fatta nel ramo `claude/project-thread-pjqelk`**
- `tests/pen-fingerprints.test.ts`: 4 tratti di prova fissi (retta, esse, occhiello, gomiti) per ognuna delle 30 penne, con l'impronta di contorni e pixel. Se un motore cambia anche un solo pixel il test dice quale penna e quale tratto.
- `tools/render/`: `node tools/render/render.mjs --pens <id> --zoom 1,4` salva i PNG degli stessi tratti a 1× e 4× senza aprire lo Studio. Serve a guardare ogni modifica (regola 5).
- I 9 valori di larghezza marcati "measured" senza scansione sono tornati "hypothesis".

**T1 · Confronto con la penna vera e correzione, una famiglia alla volta · Claude** (`#17`, `#31`, `#42`)
- Per ogni famiglia: tavola con il tratto simulato a 1× e 4× accanto a foto o scansioni della stessa penna o di penne simili, elenco dei difetti visibili, correzione nel motore, tavola prima/dopo su Drive `HAND`.
- Ordine: Woody (bagnato, secco, di lato: i "wet" che a Gio sembrano strani), poi gessi, Pocket Brush, Bic, 308 e Lumocolor, poi pennini, grafite e carboncino, sumi, e i grafici sperimentali.
- Ogni correzione resta parametrica: nessun look fissato a mano, i nuovi comportamenti sono parametri in più (regola 1).
- Le foto di riferimento vere vanno su Drive `HAND / riferimenti_penne`. Finché non ci sono le scansioni di Gio valgono foto di penne uguali o simili, e la tavola lo dichiara.

*Fatto quando:* per ogni famiglia i giudici del Realismo non trovano più i difetti della regola 5 a 4×, e Gio ha visto la tavola.

**T2 · Vedere tutti i passaggi dal vettore al raster · Claude (motore), Antigravity (Studio)** (`#44`, `#46`, `#47`)
- Per ogni approccio (non per ogni penna) una vista che mostra tutti i passaggi in ordine: spina, campionamento, mano sintetica (pressione, velocità, inclinazione), forma della punta, deposito, carta, acqua, immagine finale. A ogni passaggio si vedono le variabili che agiscono lì, con il loro valore.
- Una spiegazione semplice della differenza tra le proposte B e D, con lo stesso tratto fatto nei due modi.

*Fatto quando:* Gio apre la vista, sceglie un approccio e vede ogni passaggio con le sue variabili senza leggere codice.

**T3 · Un motore comune, dietro le quinte · Claude**
- Un'interfaccia comune per i motori e un registro al posto dello `switch` di 335 righe nel renderer; funzioni matematiche e di rasterizzazione condivise (oggi `clamp` esiste in 38 copie che si comportano in due modi).
- Non toglie niente: tutte le 30 penne, tutti i 57 parametri e "Rompi la penna" restano dove sono (regola 8). Aggiungere una penna nuova diventa un file e una riga nel registro.

*Fatto quando:* le impronte di T0 sono identiche al pixel prima e dopo.

**T4 · Disegnare in modo fluido · Claude (motore), Antigravity (Studio)**
- Mentre trascini un cursore vedi subito un'anteprima veloce; la grana fisica completa si calcola al rilascio.
- Obiettivo: nessun cursore sopra i 100 ms durante il trascinamento. Oggi i 4 tratti di prova a 1× costano circa 2,0 s al Woody di lato, 2,2 s al gesso morbido e 2,6 s al Conté (misurato il 16/12 con `tools/render`).

*Fatto quando:* tempi misurati e scritti nella PR, prova a mano nel browser.

**T5 · Taratura sulle scansioni di Gio · parte quando Gio stampa e scansiona**
- Un foglio di tratti di prova per penna, scansionato a 1200 dpi sul vetro, in PNG o TIFF, più un foglio bianco della stessa carta (protocollo del vecchio progetto Segno). I gessi non sono nel kit di stampa: serve una pagina apposta.
- Script di lettura in `tools/capture/`: raddrizza, toglie il magenta, misura spessori, bordi e profili.
- I valori passano da "hypothesis" a "measured" solo con un confronto scansione/render affiancato.

*Fatto quando:* per ogni penna che Gio ha scansionato c'è un confronto che lui approva.

### Dopo i due filoni
- **Scrittura e font · ⏸ in attesa della domanda 2.** Usa l'editor dei segni (S1–S4) e le penne tarate (T5). Il metodo, contorno scansionato o asse più penna simulata, lo sceglie Gio.
- **Ponte verso Rhino/Grasshopper · non ora.** Gio (`#20`): "for now work bounded only by custom code ignore other program boundaries"; per l'uscita bastano raster, PDF e SVG. Si riprende quando lo chiede lui.
- **GPU (Proposta E):** solo se una scena reale misurata va sotto i tempi di T4. Per ora no.

### Come si lavora in ogni wave
Una wave si spezza in PR piccole, una per argomento, ognuna con cosa cambia, come è stata verificata (test, impronte, PNG) e cosa resta. Claude usa subagenti in parallelo dentro una wave quando i pezzi sono indipendenti, per esempio un gruppo di motori per subagente in T1, e prima di aprire la PR fa rileggere il diff a un revisore con occhi nuovi. Antigravity rivede le PR di Claude, Claude rivede quelle di Antigravity: nessuno approva il proprio codice. Alla fine di ogni wave si aggiorna questo file e, solo dopo la verifica a vista, `gh-pages`.

Ordine consigliato: Wave 0 (per il tratto è T0), poi S1 e T1 in parallelo, poi S2–S3 insieme a T2–T4, poi S4 e S5. T5 parte quando Gio stampa e scansiona, perché richiede tempo suo.

---

## 3. Decisioni

| Data | Decisione | Chi | Stato | Perché |
|---|---|---|---|---|
| 15/12/2026 | Un solo `PIANO.md`, codice via PR rivista dall'altro agente, media su Drive `HAND` | Gio | decisa | repo ordinato, revisione incrociata, git leggero |
| 15/12/2026 | Zone: Antigravity = Studio/UI, verifiche nel browser, `gh-pages`, kit PDF e font; Claude = nucleo e architettura, Drive, revisione | Gio | decisa | non pestarsi i piedi |
| 15/12/2026 | Wave 2 originale (`gioMotifs`, `objectsView`) in pausa fino alla review | Gio | decisa | consolidare prima di aggiungere |
| 15/12/2026 | Una spina comune per vettore e raster (Proposta D), fisica solo dove conta la texture (B) | Claude | proposta | è l'idea del vecchio A2 |
| 16/12/2026 | Lavorare su due filoni separati: editor dei segni e tratto | Gio | decisa | richiesta diretta |
| 16/12/2026 | Contratto tra i filoni = tipo `Stroke`; piano a wave della sezione 2 | Claude | proposta | i due filoni avanzano senza aspettarsi |
| 16/12/2026 | Il filone delle penne si chiama "Tratto" | Gio | decisa | scelta sua tra tre nomi |
| 16/12/2026 | Le guide dei due filoni vanno avanti in autonomia; cinque giudici (Uso, Potenza, Realismo, Intento, Ordine) valutano ogni pezzo | Gio | decisa | richiesta diretta |
| 16/12/2026 | Tratto: tutte le 30 penne restano visibili e tutti i parametri restano raggiungibili; i gessi contano quanto le 4 penne vere | Gio | decisa | `INTENTO.md` `#15`, `#18`, `#20`, `#43`, `#46` |
| 16/12/2026 | Tratto: le penne si correggono subito, per famiglia, contro foto di penne uguali o simili; le scansioni di Gio servono dopo per la taratura fine | Claude | proposta | è quello che chiede `#42`; sostituisce "nessuna taratura prima delle scansioni" |
| 16/12/2026 | Uscita del tratto: raster (più PDF/SVG semplici), senza vincoli di altri programmi per ora | Gio | decisa | `INTENTO.md` `#20` |

---

## 4. Domande per Gio

Dalla review del Round 1, ancora aperte. Ognuna sblocca una wave.

1. **Penne (per T1 e T5).** Risposto in parte: i gessi ti piacciono molto e restano tra le principali, nessuna penna viene messa da parte. Restano tre dettagli: la Bic la usi davvero? Quali larghezze del 308 hai? Il Lumocolor è il 318 o il 348? E i gessi li usi su carta bianca, carta colorata o lavagna?
2. **Font (sblocca Scrittura).** Dal contorno vero scansionato, oppure dalla linea d'asse più una penna simulata?
3. **Fiori (sblocca S4).** Nel tuo gesto, come nelle foto, oppure geometria botanica esatta per specie come nel progetto Alberi? Claude consiglia la prima e di lasciare la seconda a Grasshopper.
4. **Rhino/Grasshopper (sblocca il ponte).** Resta un obiettivo, oppure hand vive solo nel browser?
5. **Prova delle penne su carta (sblocca T5).** Quando riesci a stampare, disegnare e scansionare un foglio di tratti di prova per penna? Non blocca T1–T4.

---

## 5. Riferimenti

- **Foto dei disegni:** [`HAND / foto_disegni`](https://drive.google.com/drive/folders/1mH-0BpOD9pajOfcgMp_FpifEFlIRy_pb)

| Foto | Cosa c'è da imparare |
|---|---|
| [`23.14.jpg`](https://drive.google.com/file/d/1uHAOfLjLORMakJn2VqrrL3Y6hW4biNKo/view) | 2 anemoni: 15–22 viticci sinuosi da un puntino centrale, anello vuoto di 2–3 mm, riccioli occasionali |
| [`23.14_#2.jpg`](https://drive.google.com/file/d/1V-xTgTjpuxRcPKn23i3KWu1uiRSHoR3_/view) | stelo, puntino, stacco, raggiera dritta; sotto, un nastro corsivo che alterna loop G2 e gomiti G0 |
| [`23.15.jpg`](https://drive.google.com/file/d/1uZ8GaFYcd3GfN0GsD-7jbjV24HrPhuS1/view) | archi uniti a cuspidi G0, steli a quote sfalsate dopo un micro-stacco, teste-nuvola che non si toccano |
| [`23.15_#2.jpg`](https://drive.google.com/file/d/1VkcmTvKx6MEa8Qd47mlFOTXUt_k9wGc-/view) | dettaglio: cascata di loop da 3 steli, loop a "e", puntino, stacco, 3 baffi a ventaglio |
| [`23.15_#3.jpg`](https://drive.google.com/file/d/1y8nq65HJ9AfY5W4bLK1ATQMgxK7DShSy/view) | lo stesso foglio intero |

- **Preview pubbliche** (`gh-pages`, ancora pre-Wave 1): [hub](https://inamorom.github.io/hand/) · [Studio](https://inamorom.github.io/hand/tratto_lab.html) · [pipeline](https://inamorom.github.io/hand/pipeline.html)
- **Teoria nel repo:** [`curve-theory.md`](docs/references/curve-theory.md) · [`curve-generation-research.md`](docs/references/curve-generation-research.md) · [`tratto-experiments.md`](docs/references/tratto-experiments.md)
- **Archivi su Drive, sola lettura:** [`1RF - 2611 - segno`](https://drive.google.com/drive/folders/16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt) · [`1AA - vegetali`](https://drive.google.com/drive/folders/1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW) · [`Fiori e visione animale`](https://drive.google.com/drive/folders/1acE5uichkmCBD08q5XVf-jQwSWShnj3L) · [`tralicci alta tensione`](https://drive.google.com/drive/folders/1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y)
- **PC di Gio:** `C:\Users\giova\raccolta progetti personali`, leggibile solo quando il PC è acceso e Gio approva la cartella.
