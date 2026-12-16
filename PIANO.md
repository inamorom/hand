# PIANO.md — hand

Questo è l'unico file operativo del progetto: dove siamo, cosa facciamo dopo, cosa abbiamo deciso, cosa chiediamo a Gio. La voce di Gio, con i suoi messaggi parola per parola e la mappa tra intento e specifica, sta in [`INTENTO.md`](INTENTO.md): leggilo prima di questo. Chi comincia un lavoro lo legge, chi lo finisce lo aggiorna sul posto. Niente altri file di handoff, niente file numerati. Il codice passa sempre da un ramo e da una PR rivista dall'altro agente. Foto, scansioni e render vanno su Drive [`HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U), mai in git.

*Ultimo aggiornamento: 16/12/2026, Claude (piano a wave dopo la review del Round 1).*

---

## 1. Dove siamo

`main` @ `f448a05`. Typecheck pulito, build verde, 163 test su 164 passano (verificato il 16/12). Quello che fallisce è il test del font, perché il pacchetto Python `ufo2ft` non è dichiarato da nessuna parte. Circa 55.000 righe in `src/`, cresciute in un giorno solo.

La review del Round 1 (15/12, in chat) ha concluso: il nucleo matematico è buono e riproducibile al pixel, ma il progetto è cresciuto più in fretta di quanto si possa controllare. Circa 9.000 righe di oggetti, curve e comportamenti non sono collegate a niente, la stessa idea di "catena di oggetti" è scritta tre volte, 9 valori delle penne sono marcati "measured" senza scansioni, il Woody bagnato è artificiale e lo Studio ha 6 schede e oltre 100 controlli. Il consiglio: smettere di aggiungere, consolidare, ripartire dalle penne vere e dai disegni di Gio.

Gio (16/12) ha chiesto di lavorare su **due filoni separati: l'editor dei segni e il tratto**, ognuno con una guida che lo porta avanti in autonomia, e un gruppo di giudici che guarda il lavoro (uso, potenza, realismo, intento, ordine). Il piano qui sotto è costruito così.

**Correzione di rotta (16/12).** Dopo aver letto le parole di Gio in `INTENTO.md`, alcune proposte della review del Round 1 risultano contrarie a ciò che Gio ha chiesto: scartare l'interfaccia a nodi (contro `#2` e `#4`), ridurre i suoi disegni a ricette con pochi cursori e nascondere annidamento e formule (contro `#50` e `#52`), togliere la continuità dei valori tra tratti diversi (contro `#26`). Nel filone S sono state tolte. Regola: si taglia solo ciò che Gio non ha mai chiesto, e "chiaro" non vuol dire "con meno controlli".

---

## 2. Il piano: due filoni, un contratto

**Filone S · Editor dei segni.** Decide *dove passa* la linea: spine, continuità nodo per nodo, aperture, ventagli di figli, motivi, poi scene. Oggi vive in `src/core/` (geometry, continuity, socket, envelopes, graph, objects, curveGenerators, nodeBehaviors) e `src/composition/`.

**Filone T · Tratto.** Decide *come appare* la linea: penna, inchiostro, carta, acqua, grana. Oggi vive in `src/pen/` (30 motori, carte, pigmenti, dinamiche).

**Il contratto tra i due è il tipo `Stroke`** (`src/core/types.ts`): una spina di curve di Bézier più gli envelope lungo la lunghezza in mm (pressione, velocità, inclinazione) e un seed. L'editor produce `Stroke[]`, il tratto li disegna. Finché il contratto non cambia, i due filoni vanno avanti in parallelo senza aspettarsi. Ogni modifica al contratto è una PR a sé, rivista da entrambi gli agenti.

Ogni wave ha un obiettivo, un "fatto quando" verificabile e un responsabile. Le wave segnate **⏸ in attesa** dipendono da una risposta di Gio (sezione 4) e non partono prima.

### Wave 0 · Rete di sicurezza (comune ai due filoni) · Claude
Prima di toccare qualsiasi cosa serve poter dire "non ho rotto niente".
- **Impronte delle scene (fatto, PR 2).** Per ognuna delle 10 scene preset un'impronta della geometria che il compositore consegna alle penne (`tests/scene-fingerprints.test.ts`). L'impronta è calcolata sui dati, non su un'immagine: in Node non c'è una tela, e i dati sono il contratto `Stroke`. Ogni refactor deve lasciarle identiche oppure spiegare nella PR perché cambiano (`npm run test:update`).
- **Helper comune (fatto, PR 2).** `tests/helpers/fingerprint.ts`, usato da entrambi i filoni.
- **Ambiente dei test (fatto, PR 2).** `tools/requirements.txt` con `ufo2ft`; il test del font si salta con un avviso chiaro se Python manca, in CI è obbligatorio.
- **Controlli automatici (fatto, PR 2).** Una GitHub Action che a ogni PR lancia typecheck, test e build.
- **Impronte dei 30 motori e valori "measured" → "hypothesis":** filone T, sul suo ramo.

*Fatto quando:* la CI è verde in un ambiente pulito e 30 motori + 10 scene hanno la loro impronta. Le impronte non sostituiscono la verifica a vista: ogni modifica che tocca un disegno porta anche le immagini (regola 5).

### Filone S · Editor dei segni e compositore

**Cosa vuole Gio, con le sue parole.** Un disegno è "a succession of strokes that build together into a final shape", fatto di "lines and junctions, and there are rules that appear for the line and for the junction" (`#1`, `#2`). Si mettono punti lungo una linea "without changing the geometry", e a ogni punto ci sono regole per i rami e il controllo della continuità "between what's happening behind and after" (`#4`). Gli oggetti si annidano quanto si vuole e hanno i nomi che sceglie lui: "an instance of A can be connected to another A and they can be called B"; le aperture hanno metadati ("object A has 5 openings, object C ... must connect only to even numbered openings"); le istanze variano; ripetere un oggetto non lo rimpicciolisce (`#50`). Alla connessione la scelta dell'oggetto è parametrica o casuale (`#57`). Le curve nascono in più modi, anche da "equazioni matematiche con vettori", e ai nodi si aggiungono comportamenti nuovi durante lo sviluppo (`#52`). L'interfaccia: "direct on canvas clicking, but also a Grasshopper style", con varianti da provare (`#2`, `#4`), chiara e comoda da personalizzare, al contrario di `ui_preview_deck` (`#50`). Poi il compositore mette gli oggetti in scena con regole tra loro: da dove cresce, le teste che non si sovrappongono (`#1`). Per ora tutto astratto, nero su bianco (`#23`).

Quindi hand non offre disegni pronti da regolare. Offre pochi pezzi base con cui Gio costruisce i suoi. Un fiore, uno schizzo astratto e una parola in corsivo sono lo stesso sistema.

**I pezzi base.** Linea (una spina, generata da una delle famiglie di curve del registro) · punto lungo la linea (non cambia la geometria) · apertura (un punto dove si può attaccare qualcosa, con numero, nome e metadati) · giunto (come si attacca: continuità G0, G1, G2 oppure stacco di penna con la sua distanza) · regola (a quali aperture attaccare e quale oggetto, fisso, casuale pesato, a turno o niente) · variazione tra istanze (wobble dei punti e parametri che cambiano, con seed) · oggetto (un insieme di questi pezzi con un nome, riusabile dentro altri oggetti, sempre in scala 1:1).

**S1 · Una prima cosa da vedere e toccare: l'anemone · Claude**
- L'anemone della foto `23.14` costruito solo con i pezzi base: puntino, stacco di penna, corona di aperture, viticci tutti diversi, ricciolo ogni tanto. Usa il motore che c'è già (`objects.ts`, `curveGenerators.ts`, `nodeBehaviors.ts`), finalmente collegato ed esportato. Se manca un pezzo (per esempio "puntino più stacco") si aggiunge come pezzo base, non come caso speciale dell'anemone.
- Lo stesso oggetto si prova in tre interfacce di prova: clic diretto sul disegno, blocchi tipo Scratch, nodi tipo Grasshopper (`#4`). Sono pagine di prova separate, non ancora lo Studio. In tutte e tre si arriva agli stessi controlli: numero e posizione delle aperture, continuità e stacco a ogni giunto, regola di scelta, variazione, nome dell'oggetto, attaccare l'oggetto a se stesso.
- Un elenco breve di programmi che fanno già cose simili, da mostrare a Gio (`#4`, richiesta rimasta senza risposta).
- Il segno si vede con una penna vettoriale semplice, nero su bianco: questa wave non aspetta il filone T.

*Fatto quando:* Gio apre un link, vede l'anemone accanto alla sua foto, lo modifica nelle tre interfacce e dice quale è chiara. Immagini di confronto su Drive `HAND`.

**S2 · Un solo modello per gli oggetti · Claude**
- Oggi la stessa idea è scritta tre volte (`graph.ts` con `composition/`, `objects.ts`, `nodeBehaviors.ts`) e l'anti-sovrapposizione delle teste esiste in tre versioni. Diventa un modello solo, quello dichiarativo di `objects.ts`: i generatori di curve sono le sorgenti della linea, i comportamenti sono passaggi che riusano gli stessi tipi.
- Resta tutto ciò che Gio ha chiesto: annidamento libero con nomi, metadati e regole sulle aperture, scelta parametrica o casuale, variazione tra istanze, continuità ai giunti e agli estremi, continuità dei valori lungo la linea anche tra tratti diversi (`#26`), registri aperti di curve e comportamenti, formule.
- Si toglie solo ciò che nessuno ha chiesto e che la prima prova non usa. Ogni taglio è elencato nella PR con il suo motivo, e resta nella storia git.
- Regola dei Tralicci: una scelta non valida resta rossa col suo motivo, non si corregge da sola.
- La scala 1:1 sugli oggetti ripetuti (regola 7) è protetta da un test.

*Fatto quando:* un solo modello esportato da `src/core/index.ts`; le impronte delle scene invariate, oppure cambiate con spiegazione e immagini; l'anemone di S1 identico prima e dopo.

**S3 · Gli altri disegni di Gio, con gli stessi pezzi · Claude**
- La raggiera dopo il puntino e il nastro che alterna curve lisce e spigoli (`23.14_#2`), gli archi a cuspide con steli e teste-nuvola che non si toccano (`23.15`), la cascata di loop con i tre baffi (`23.15_#2`, `#3`).
- Servono a provare che i pezzi bastano. Ogni volta che un disegno chiede qualcosa che manca, quel qualcosa diventa un pezzo base o un comportamento nel registro.
- Ogni disegno si verifica a vista: immagine accanto alla foto su Drive `HAND`. Se il gesto è suo lo dice Gio.

*Fatto quando:* i cinque disegni esistono come oggetti costruiti dai pezzi, con i confronti su Drive, e Gio ha detto sì o cosa cambiare.

**S4 · L'editor dei segni nello Studio · Antigravity (UI), Claude (motore e revisione)**
- L'interfaccia che Gio ha scelto in S1 diventa la vista dello Studio. Se ne sceglie più di una, convivono sullo stesso oggetto.
- Dall'app, senza leggere codice, Gio crea un oggetto da zero, gli dà un nome, mette punti e aperture, sceglie la continuità a ogni giunto, scrive le regole, annida, sceglie la famiglia di curve (formule comprese) e aggiunge comportamenti ai nodi.
- Chiaro vuol dire ordinato e leggibile, non nascosto: i controlli si organizzano per sezioni, non si tolgono.
- Ogni grafico lungo la linea rispetta la regola 3 sulla continuità.

*Fatto quando:* Gio ricostruisce uno dei suoi disegni da zero nello Studio, e la verifica a vista è allegata alla PR.

**S5 · Compositore di scene · Claude**
- Regole tra oggetti interi (`#1`): da dove cresce ogni oggetto, quali parti non si possono sovrapporre (le "teste"). Il resto delle regole di piantumazione arriva quando Gio le porta, "a seconda di cosa mi viene in mente" (`#23`).
- Le scene diventano dati (oggetti più regole) invece di 3.000 righe di coordinate scritte a mano.
- I fiori decorativi di `botanical.ts` non li ha chiesti Gio: si ricostruiscono come esempi fatti con i pezzi base oppure si archiviano. Un fiore in hand è un oggetto che Gio costruisce, non una specie botanica.

*Fatto quando:* una scena astratta in nero su bianco composta da oggetti di Gio, con le due regole di `#1` attive e visibili, e le scene preset rimaste passano da dati.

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
| 16/12/2026 | Due guide persistenti, una per filone, che vanno avanti in autonomia; cinque giudici valutano il lavoro | Gio | decisa | richiesta diretta |
| 16/12/2026 | Uscite: raster, PDF, SVG. Niente Rhino/Grasshopper per ora | Gio | decisa | "niente di troppo complicato per ora"; `#20` |
| 16/12/2026 | Filone S riscritto sulle parole di `INTENTO.md`: pezzi base invece di ricette, interfaccia diretta e anche a blocchi/nodi con varianti da provare, nessun taglio a ciò che Gio ha chiesto | Claude | in corso | la review del Round 1 contraddiceva `#2`, `#4`, `#26`, `#50`, `#52` |
| 16/12/2026 | Prima una cosa da vedere (l'anemone dai pezzi base), poi il riordino del motore | Claude | in corso | il riordino segue l'uso vero; Gio chiede spesso "dove posso vedere" (`#28`, `#40`) |
| 16/12/2026 | Le impronte dei test sono sui dati (`Stroke`), le immagini restano la verifica a vista | Claude | in corso | in Node non c'è una tela; regola 5 |
| 16/12/2026 | Contratto tra i filoni = tipo `Stroke`; piano a wave della sezione 2 | Claude | proposta | i due filoni avanzano senza aspettarsi |
| 16/12/2026 | Nessuna nuova taratura delle penne prima delle scansioni di Fase 0 | Claude | proposta | senza confronto con la scansione ogni ritocco è un'opinione |

---

## 4. Domande per Gio

Dalla review del Round 1. Ognuna sblocca una wave. Alle domande 3 e 4 rispondono già le parole di Gio.

Il filone S non ha domande che lo bloccano. Ne arriverà una sola alla fine di S1: quale delle tre interfacce di prova è chiara.

1. **Penne (sblocca T1 livelli e T4).** Metto al centro le 5 vere (308, Lumocolor, Pocket Brush, Woody secco, Woody bagnato) più i gessi, e le altre in "Esperimenti"? In un messaggio precedente hai scritto "bic yea idk i like gessi a lot" (`INTENTO.md` #20): quindi i gessi restano nel nucleo, e la Bic? I gessi però non sono nel kit di stampa per scansionarli, va deciso come catturarli.
2. **Font (sblocca Scrittura).** Dal contorno vero scansionato, oppure dalla linea d'asse più una penna simulata?
3. **Fiori: risolta.** Un fiore in hand è un oggetto che Gio costruisce con i pezzi base (`#1`, `#2`); non serve scegliere tra "gesto" e "botanica". La geometria botanica esatta resta nel vecchio progetto Alberi.
4. **Rhino/Grasshopper: risolta, non ora.** Gio: "for now work bounded only by custom code ignore other program boundaries" (`#20`), e il 16/12: per l'uscita bastano raster, PDF e SVG, "niente di troppo complicato per ora".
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
