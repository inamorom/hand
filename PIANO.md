# PIANO.md — hand

Questo è l'unico file operativo del progetto: dove siamo, cosa facciamo dopo, cosa abbiamo deciso, cosa chiediamo a Gio. La voce di Gio, con i suoi messaggi parola per parola e la mappa tra intento e specifica, sta in [`INTENTO.md`](INTENTO.md): leggilo prima di questo. Chi comincia un lavoro lo legge, chi lo finisce lo aggiorna sul posto. Niente altri file di handoff, niente file numerati. Il codice passa sempre da un ramo e da una PR rivista dall'altro agente. Foto, scansioni e render vanno su Drive [`HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U), mai in git.

*Ultimo aggiornamento: 16/12/2026, Claude (piano a wave dopo la review del Round 1).*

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

**T1 · Un motore comune per le penne · Claude**
- Un'interfaccia comune per tutti i motori e un registro al posto dello `switch` di 335 righe nel renderer.
- Funzioni matematiche e di rasterizzazione condivise: una sola `clamp` invece di 38 copie che si comportano in due modi diversi. Si risparmiano 1.500–2.500 righe.
- Ogni motore ha un campo "livello" (`nucleo` / `esperimenti`). Quali penne sono nel nucleo lo decide Gio (domanda 1): finché non risponde restano tutte visibili.

*Fatto quando:* le impronte dei 30 motori sono identiche al pixel prima e dopo.

**T2 · Disegnare in modo fluido · Claude (motore), Antigravity (Studio)**
- Mentre trascini vedi subito l'inchiostro con un'anteprima vettoriale veloce. La grana fisica si calcola quando rilasci o all'export.
- Obiettivo: nessuno slider sopra i 100 ms durante il trascinamento (oggi il Woody di lato a 4× ci mette 2,4–2,9 secondi).
- "Rompi la penna" diventa un solo cursore da 0 a 100% che rompe la penna e non la geometria. I parametri singoli restano tutti nel cassetto "Avanzate" (regola 8).

*Fatto quando:* tempi misurati e scritti nella PR, prova a mano di Antigravity nel browser.

**T3 · Le penne che non convincono, rifatte nel modello fisico · Claude**
Questo non è taratura (quella aspetta le scansioni): è correggere difetti di fisica visibili a occhio.
- Woody bagnato: il bordo che asciuga deve essere più scuro del centro, come nell'acquerello vero, e non il contrario.
- Woody secco e di lato: la grana deve seguire la carta, senza macchie tonde "a mucca" e senza bande da timbro.
- Bic: i grumi lungo la linea, non perline attaccate fuori.
- Pocket Brush: niente sfaccettature dei poligoni a 4×.
- Ogni correzione si verifica con PNG a 1× e 4× (regola 5), caricati su Drive `HAND`.

*Fatto quando:* nessuno dei difetti elencati nella review è visibile a 4×.

**T4 · Fase 0 reale e taratura sulle scansioni · ⏸ in attesa delle domande 1 e 5 (penne, kit)**
- Un solo kit di stampa, unendo il vecchio su Drive (A3 per il Woody, scala L, QR, 1200 dpi per le prove penna) e quello del repo. Lo prepara Antigravity, Claude lo rivede.
- Gio stampa, disegna, scansiona. Le scansioni vanno su Drive `HAND`.
- Claude scrive lo script di lettura (`tools/capture/`): raddrizza, toglie il magenta, misura spessori, bordi e profili di pressione.
- Ogni penna del nucleo si tara con confronti fianco a fianco con la scansione allo stesso zoom. I valori passano da "hypothesis" a "measured" solo così.

*Fatto quando:* per ogni penna del nucleo c'è un confronto scansione/render che Gio approva.

### Dopo i due filoni
- **Scrittura e font · ⏸ in attesa della domanda 2.** Usa l'editor dei segni (S1–S3) e le penne tarate (T4). Il metodo, contorno scansionato o asse più penna simulata, lo sceglie Gio.
- **Ponte verso Rhino/Grasshopper · ⏸ in attesa della domanda 4.** Esportazione delle spine e delle aperture. Se Gio dice che hand vive solo nel browser, si toglie dal piano.
- **GPU (Proposta E):** solo se una scena reale misurata va sotto i tempi di T2. Per ora no.

### Come si lavora in ogni wave
Una wave si spezza in PR piccole, una per argomento, ognuna con cosa cambia, come è stata verificata (test, impronte, PNG) e cosa resta. Claude usa subagenti in parallelo dentro una wave quando i pezzi sono indipendenti, per esempio un gruppo di motori per subagente in T1, e prima di aprire la PR fa rileggere il diff a un revisore con occhi nuovi. Antigravity rivede le PR di Claude, Claude rivede quelle di Antigravity: nessuno approva il proprio codice. Alla fine di ogni wave si aggiorna questo file e, solo dopo la verifica a vista, `gh-pages`.

Ordine consigliato: Wave 0, poi S1 e T1 in parallelo, poi S2 e T2–T3 in parallelo, poi S3. T4 parte appena Gio risponde sulle penne e sul kit, perché stampare e scansionare richiede tempo suo.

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
| 16/12/2026 | Nessuna nuova taratura delle penne prima delle scansioni di Fase 0 | Claude | proposta | senza confronto con la scansione ogni ritocco è un'opinione |

---

## 4. Domande per Gio

Dalla review del Round 1, ancora aperte. Ognuna sblocca una wave.

1. **Penne (sblocca T1 livelli e T4).** Metto al centro le 5 vere (308, Lumocolor, Pocket Brush, Woody secco, Woody bagnato) più i gessi, e le altre in "Esperimenti"? In un messaggio precedente hai scritto "bic yea idk i like gessi a lot" (`INTENTO.md` #20): quindi i gessi restano nel nucleo, e la Bic? I gessi però non sono nel kit di stampa per scansionarli, va deciso come catturarli.
2. **Font (sblocca Scrittura).** Dal contorno vero scansionato, oppure dalla linea d'asse più una penna simulata?
3. **Fiori (sblocca S4).** Nel tuo gesto, come nelle foto, oppure geometria botanica esatta per specie come nel progetto Alberi? Claude consiglia la prima e di lasciare la seconda a Grasshopper.
4. **Rhino/Grasshopper (sblocca il ponte).** Resta un obiettivo, oppure hand vive solo nel browser?
5. **Fase 0 (sblocca T4).** Quando riesci a stampare e scansionare, e con quale kit: il vecchio su Drive o quello del repo?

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
