# HANDOFF TOTALE PER CLAUDE — Collaborazione, Audit Critico & Organizzazione del Lavoro (`inamorom/hand`)

> [!IMPORTANT]
> **SEZIONE 0 — SCOPO IMMEDIATO & REGOLA DI INGAGGIO (LEGGI PER PRIMO)**
>
> 1. **Obiettivo di questo turno:** Gio vuole avviare una **collaborazione strutturata e continuativa tra te (Claude) e Antigravity** su `inamorom/hand`.
> 2. **COSA FARE ADESSO (SOLO REVISIONE & ORGANIZZAZIONE):** in questo primo giro Gio ti chiede **ESCLUSIVAMENTE un'opinione critica completa su tutto il progetto e una proposta concreta di organizzazione del lavoro**.
> 3. **COSA NON FARE ADESSO:** **NON modificare `src/` o `tests/`** prima che tu, Gio e Antigravity abbiate condiviso la strategia.
> 4. **Stile richiesto — ONESTÀ BRUTALE (zero compiacenza):** non limitarti a dire "ottimo lavoro". Metti il dito su **over-engineering**, **file monolitici**, **duplicazioni**, **rischi UX per un artista non sviluppatore**, **derive rispetto ai vecchi progetti originali** (`raccolta progetti personali` / Google Drive) e **priorità sbagliate**.
> 5. **Wave 2 in pausa:** Antigravity ha fermato intenzionalmente la Wave 2 (motivi dalle foto reali + nuova UI nodi/oggetti + re-deploy pubblico) proprio per aspettare la tua diagnosi.
> 6. **Dove rispondere:** se lavori con Claude Code sul repository locale, scrivi la tua revisione in [`docs/collab/01_CLAUDE_REVIEW.md`](01_CLAUDE_REVIEW.md) (oppure rispondendo direttamente in chat così Gio possa condividerla con Antigravity).

---

## 1. Profilo di Gio, Visione Unificata & Le 4 Parti del Sistema

**Chi è Gio:** artista e designer visivo basato in Italia, **non** uno sviluppatore software. Quando Gio propone soluzioni tecniche (es. *"usa questa UI stile Grasshopper"*, *"salva in questo modo"*, *"metti questi metadati negli oggetti"*), vanno sempre lette come **intenzioni creative e bozze di lavoro**, non come specifiche ingegneristiche definitive: occorre tradurre il suo intento in linguaggio semplice, mostrargli opzioni visive concrete e segnalargli apertamente se esiste una strada più pulita o sostenibile.

**Idea fondante (perché ha fuso 3 progetti in uno solo):**
Che si tratti di uno schizzo astratto, di un fiore, di un prato o di una parola in corsivo che fluisce da una lettera all'altra, Gio disegna secondo una **logica di flusso continuo**: ogni tratto è collegato geometricamente e fisicamente al precedente e al successivo. Tutte le 4 parti condividono quindi un'unica spina dorsale matematica:

**`Spine (CubicBezier[])` → `Continuità & SocketFrame (G0/G1/C1/G2)` → `1D Parameter Envelopes (step/C0/C1/C2 in s)` → `Plamondon Kinematics` → `Motori di Tratto`**

| Parte | Dominio | Stato attuale & Priorità per Gio |
| :--- | :--- | :--- |
| **Parte 1 · Tratto** | Da percorso vettoriale a segno fisico realistico (o intenzionalmente "rotto" / innaturale), su carta parametrica | **Priorità ALTA (già avanzata):** 30 motori, 5 carte, 5 proposte `A–E`, controlli Break al 100%, ma da validare visivamente dopo la calibrazione Wave 1 e soprattutto da tarare su scan reali (Fase 0). |
| **Parte 2 · Oggetti, Aperture & Curve Parametriche** | Primitive componibili, **annidamento arbitrario** (`A → B → D`), aperture numerate `#1..#N`, continuità per giunto, **scelta parametrica/casuale pesata**, 8 famiglie di generatori di curve, comportamenti nodi estensibili | **Priorità MASSIMA ORA:** `ui_preview_deck.html` era caotico e aveva un bug di rimpicciolimento `0.72`. Il nuovo motore core (`objects.ts`, `curveGenerators.ts`, `nodeBehaviors.ts`) è appena atterrato in Wave 1; **la UI (`objectsView.ts`) e i motivi dalle 4 foto (`gioMotifs.ts`) sono IN PAUSA per il tuo parere**. |
| **Parte 3 · Compositore di Scena** | Regole di scena tra oggetti interi (es. crescita da un punto, nessuna sovrapposizione tra teste floreali `headBounds`) | **Esplorativo:** `botanical.ts` / `compositor.ts` / 10 preset esistono, ma il compositore definitivo verrà riallineato dopo aver consolidato Parte 2 e lo studio **astratto bianco/nero**. |
| **Parte 4 · Calligrafia & Font OpenType** | Ricreare la grafia corsiva continua di Gio come font `.otf` con legature contestuali (`calt`, `.alta`) | **Priorità SECONDARIA al momento**, ma **fondamenta pronte:** moduli `calligraphy/`, kit A4 stampabile (`Fase 0` + `Fase 1`, corpus Segno `869` combinazioni) e compilatore test `.otf` (`build_test_font.py`) già testati. |

---

## 2. Le 8 Regole Permanenti Non Negoziabili di Gio

1. **Parametrizzazione Totale di Materiali & Estetica:** mai fissare un unico stile "migliore". Carta (`cold-press`, `laid`, `sketch`, `smooth`, `raw-rice`), tono foglio (`white`, `cotton`, `bristol`, `kraft`, `slate`), carattere del gesso (`Dry/Powdery ↔ Creamy/Smudged`), inclinazione, sbavatura, acqua e wobble devono restare parametrizzabili.
2. **Default Studio Astratto: Bianco Puro `#FFFFFF` + Nero `#111214`:** focus visivo corrente in bianco e nero (`sheetTone: 'white'`, `monochromeBlack: true`, scena default `'abstract-bw-study'`), mantenendo colori strumento e lavagna `#1F242E` (`slate`) a un clic.
3. **Invariante di Continuità su OGNI Graph Editor (`src/core/envelopes.ts`):** ogni grafico 1D deve permettere di scegliere la continuità **per singolo nodo** (`step ■`, `C0 ◆`, `C1 ● + maniglie`, `C2 ◎`), **per segmento** (`auto`, `linear`, `smooth`, `step`) e **tra segmenti multipli (`Free / C0 / C1 / C2`)** risolvendo rispetto alla lunghezza d'arco fisica `s` in mm (zero kinks su segmenti di lunghezza diversa).
4. **UI Pulita + Provenance X-Ray 7 Colori Toggleabile (`src/studio/provenance.ts`):** niente badge colorati fissi nell'uso normale. Un toggle in header (`[data-testid="toggle-provenance-xray"]`) accende i 7 colori di provenienza senza spostare il layout (`U1` Chiesto da te, `U2` Progetti/Drive, `A1` Ricerca SOTA, `A2` Motore Matematico, `A3` Esperimento Bonus, `H1` Ipotesi Parametrica, `D1` Tua Opinione).
5. **Mai Fidarsi Solo dei Test Numerici per il Tratto Visivo:** ogni modifica a strategie di rendering va verificata aprendo PNG/screenshot ad alta risoluzione (Chrome/Playwright headless) per scovare aloni artificiali, bordi vuoti, sfocature Gaussiane piatte, blob o sovrapposizioni.
6. **Desktop-First + iPad Passive Pencil + GitHub Leggero:** browser desktop come target primario; supporto passivo `PointerEvent` (`pressure`, `tiltX`, `tiltY`) per iPad Air + Apple Pencil magnetica senza app da installare; **ZERO file binari** (`*.png`, `*.otf`, `*.ttf`, `*.pdf`, `dist/`, `node_modules/`) committati su GitHub.
7. **Scala `1:1` di Default + Scelta Parametrica/Casuale alle Connessioni:** ripetere o annidare oggetti (`A → A → A`) **non deve mai rimpicciolire** (`scale = 1.0` fisso finché non si imposta una regola esplicita). Le connessioni su aperture filtrate (`even`/`odd`/tag/ruolo/`entry|exit`) supportano selezione parametrica/casuale pesata dell'oggetto (`single | weighted-random | cycle | by-progress`, incluso `null`/salta apertura).
8. **"Rompi la Penna" + Registri Aperti Estensibili:** ogni parametro fisico ed envelope deve poter superare intenzionalmente i limiti fisici realistici ("Break the Pen" in `trattoLab.ts` per segni innaturali). Generatori di curve (`CurveGeneratorRegistry`, 8 famiglie) e comportamenti sui nodi (`NodeBehaviorRegistry`) devono restare registri aperti estensibili.

---

## 3. Le 4 Foto dei Disegni Reali di Gio (15/12/2026) & Grammatica Visiva Estratta

Prima del compaction Gio ha caricato **4 foto di disegni fatti a mano su carta bianca con penna nera fine** (nominate con timestamp locale `Foto_del_15-12-26_alle_23.14*` e `23.15*`). Ecco cosa contengono esattamente e la grammatica strutturale che richiedono:

> [!NOTE]
> **Nota per Claude e Gio:** per rispettare la regola di mantenere GitHub privo di binari, le `.jpg` originali **non** sono committate nel repo (vivono nella sandbox locale della sessione Antigravity e sul dispositivo di Gio con data `15-12-26 alle 23.14–23.15`). Se lavori in chat con Gio o in locale, chiedigli di allegartele così puoi giudicarle direttamente a vista!

| Foto | Cosa ha disegnato Gio | Grammatica parametrica / Regole estratte |
| :--- | :--- | :--- |
| **`23.14.jpg`** | Due fasci organici indipendenti (uno superiore più piccolo, uno inferiore più ampio) formati da **15–22 viticci sinuosi ondulati** che irradiano verso l'esterno da un **puntino centrale**, separati dal puntino da un **anello bianco di "respiro" (~2–3 mm)**; alcuni viticci mostrano piccoli riccioli o incroci morbidi esterni. | **Centro-seme** (`dot`) → **stacco `penUp` radiale (gap 2–3 mm)** → **`auto-populate` su corone di aperture** con viticci sinuosi generati con wobble controllato / variazione di fase per istanza + probabilità parametrica di ricciolo terminale. |
| **`23.14_#2.jpg`** | Due studi sullo stesso foglio. **In alto a sinistra:** uno stelo verticale leggermente obliquo che sale verso un puntino centrale + anello di respiro + raggiera quasi dritta a spilli (~28–32 raggi tipo tarassaco/`sunburst`). **Sotto:** un unico **nastro corsivo continuo** che scorre da sinistra a destra alternando **grandi loop circolari morbidi (`G2`)** e **svolte secche quasi squadrate (`G0`)** sullo stesso filo continuo. | **1)** `sunburst`: stelo → `penUp` al puntino → ventaglio `radial-fan` di raggi rettilinei/micro-wobble con lunghezza variabile. **2)** `mixed-continuity`: dimostrazione visiva diretta di una catena a **continuità mista intenzionale per singolo nodo** (`G2` sui loop ↔ `G0` sui gomiti spigolosi) dentro la stessa curva! |
| **`23.15.jpg`** | Una base orizzontale di **archi catenari appesi a festone** che si toccano formando **cuspidi acute rivolte verso l'alto (`G0`)** (con 2–3 archi eco concentrici annidati sotto ogni campata). Da sopra le cuspidi nascono, dopo un micro-stacco `penUp`, **steli flessuosi a quote diverse**; ogni stelo entra **senza stacco** in una **testa-nuvola a 3–4 lobi con loop a "8" interno**. Le teste stanno a quote sfalsate e **non si sovrappongono mai**. | Il ponte diretto tra Parte 2 e Parte 3! Base a catena (`catenary-arch` multi-eco uniti `G0` a cuspide) → steli solo sulle cuspidi superiori (`penUp: true`, altezza variabile) → testa fiore annidata (`G1/G2` continuo nello stesso tratto con lobi multipli + loop interno) + vincolo spaziale **`headBounds` anti-sovrapposizione**. |
| **`23.15_#3.jpg`** *(e `23.15_#2.jpg`, inquadratura più ravvicinata dello stesso foglio)* | Dal basso salgono **3 steli quasi paralleli** che convergono dentro una grande cascata di **loop corsivi intrecciati** in salita, risolvendosi in cima in un **loop orizzontale stretto a "`e`"** prolungato in un collo orizzontale → **puntino + anello di respiro (`penUp`) → 3 baffi sinuosi a ventaglio** che puntano verso destra-alto. | Composizione narrativa multi-fase in un solo oggetto gerarchico: fascio di 3 steli paralleli di ingresso → corpo di loop `Hobby / Euler` intrecciati → occhiello terminale a `e` + collo (`exit` orizzontale) → puntino + gap `penUp` → **`radial-fan`** a 3 raggi sinuosi (`scale: 1.0`, zero decadenza). |

---

## 4. Fotografia Esatta ed Onesta dello Stato del Codice (`main` @ `8eaa9c3`)

Tutti i numeri che seguono sono stati misurati direttamente sul repository dopo la chiusura della Wave 1:

### 4.1 Verifiche Eseguite Subito Prima di Questo Handoff
- **Branch corrente:** `main` (commit codice Wave 1: `8eaa9c3`, preceduto da `91cdfe7` e `696fe67`; + commit docs di questo handoff subito dopo).
- **Working tree:** **zero file binari** (`*.png`, `*.pdf`, `*.otf`, `*.ttf` ignorati e non tracciati).
- **`npm run typecheck` (`tsc --noEmit`):** **0 errori** (exit `0`).
- **`npm test` (`vitest run`):** **9 suite / 9 passate — 164 test / 164 passati** in `73.87s`:
  - [`tests/core.test.ts`](../../tests/core.test.ts): `22` test
  - [`tests/envelopes.test.ts`](../../tests/envelopes.test.ts): `21` test
  - [`tests/curve-generators.test.ts`](../../tests/curve-generators.test.ts): `25` test
  - [`tests/object-nesting.test.ts`](../../tests/object-nesting.test.ts): `19` test
  - [`tests/pen-vector.test.ts`](../../tests/pen-vector.test.ts): `16` test
  - [`tests/pen-texture.test.ts`](../../tests/pen-texture.test.ts): `18` test
  - [`tests/pen-hyperreal.test.ts`](../../tests/pen-hyperreal.test.ts): `17` test
  - [`tests/pen-explorations.test.ts`](../../tests/pen-explorations.test.ts): `10` test
  - [`tests/calligraphy-composition.test.ts`](../../tests/calligraphy-composition.test.ts): `16` test
- **`npm run build` (`vite build`):** **exit `0`** (`76` moduli, `dist/assets/index-*.js` ~646 kB — avviso Vite di chunk >500 kB; zero external CDNs).

### 4.2 Mappa Volumetrica Reale del Codebase (`67,611` righe totali `.ts/.css/.py`)

| Cartella | Righe (LOC) | Cosa contiene oggi |
| :--- | ---: | :--- |
| `src/core/` | `13,986` | `types.ts`, `geometry.ts` (Hobby 1986, Catmull-Rom, LUT arc-length), `continuity.ts`, `socket.ts` (`connectSocketsFair`), `wobble.ts`, `envelopes.ts` (`2,165` righe), `graph.ts`, `prng.ts`, `stroke.ts` + **Wave 1:** `objects.ts` (`4,447`), `curveGenerators.ts` (`2,626`), `nodeBehaviors.ts` (`1,961`) |
| `src/pen/` | `6,381` | `presets.ts` (`1,139` righe, 30 strumenti), `dynamics.ts` (Plamondon + envelope + Break clamps), `paper.ts` (5 carte 512×512), `pigment.ts` (Kubelka-Munk `K/S`), `engineProposals.ts` (A–E), `metrology.ts`, `exportSvg.ts`, `renderer.ts` (`2,417` righe) |
| `src/pen/strategies/` | `14,462` | **27 file strategia** per tutti i 30 `PenStrategyId` (vettore, particelle, RTF/wax, K-M wash, quilting DP, hatching, burin, gessi, bic, pennini). **Tutti e 27 toccati in Wave 1** per calibrazione e Break Mode |
| `src/studio/views/` | `9,013` | 6 viste Studio attive: `trattoLab.ts` (`3,467` righe, aggiornata Wave 1 con Break Mode & 100% parametri), `envelopeEditor.ts` (`2,515`), `compositionView.ts` (`932`), `calligraphyView.ts`, `experimentMatrix.ts`, `proposalsView.ts`, `notesView.ts` |
| `src/studio/` | `4,071` | `app.ts` (`1,153`), `styles.css` (`1,973`), `camera.ts` (Macro Zoom 0.75×–12× / fino a 48 px/mm), `provenance.ts` (7 colori), `main.ts` |
| `src/composition/` | `5,219` | `presets.ts` (`3,172` righe, 10 scene preset), `botanical.ts` (`1,530`), `compositor.ts` (meadow solver non-sovrapposto) |
| `src/calligraphy/` | `2,003` | `metrics.ts` (UPM 1000 Segno B1), `glyphs.ts` (`1,421`), `synthesizer.ts` |
| `tests/` | `9,997` | 9 suite Vitest (`164` test verdi) |
| `tools/` | `2,479` Python (+ `872` righe CSV) | `tools/capture/generate_handwriting_pdfs.py` (`2,215` righe) + `data/combinazioni_proposte.csv` + `tools/font/build_test_font.py` (`264` righe) |

### 4.3 Cosa È Appena Atterrato in Wave 1 (`8eaa9c3`) e Cosa È Ancora In Pausa (Wave 2)
- **Atterrato in Wave 1 (su `main`, testato numericamente ma NON ancora integrato in `src/core/index.ts` né in UI):**
  1. **`src/core/objects.ts` (`4,447` righe, `19/19` test):** motore di oggetti annidati a profondità arbitraria, **scala `1:1` di default (`base: 1.0`, `mode: 'fixed'`)**, guardie ciclo `wouldCreateCycle` / `maxDepth: 8` / `maxStrokes: 600`, aperture numerate `#1..#N` (`auto-unoccupied` e `manual`), `PortSelectorRule` (`even`/`odd`/tag/ruolo/occupazione/continuità/lato/`entry|exit`), `ConnectionObjectChoice` (`single | weighted-random | cycle | by-progress` + `null` skip), variazione deterministica su istanza con **socket bloccati** ai giunti salvo `penUp`, integrazione `enforceEnvelopeChainContinuity`.
  2. **`src/core/curveGenerators.ts` (`2,626` righe) & `src/core/nodeBehaviors.ts` (`1,961` righe, `25/25` test):** `CurveGeneratorRegistry` aperto con **8 generatori built-in** (`bezier-control`, `hobby-spline`, `catmull-rom`, `bspline-nurbs`, `cesaro-curvature`, `parametric-equation`, `vector-field-streamline`, `pythagorean-hodograph`), compilatore matematico sandboxed `compileMathExpr()` (**zero `eval` / zero `new Function`**) e `NodeBehaviorRegistry` con **8 comportamenti componibili** (`opening-filter`, `continuity-enforcer`, `instance-variation`, `radial-fan`, `tropism-vector`, `vector-field-warp`, `curve-transform`, `head-collision-tag`).
  3. **`docs/references/curve-generation-research.md` (`538` righe):** ricerca completa in italiano sulle **8 famiglie matematiche/generative** (con confronto, trade-off e bibliografia pratica).
  4. **`src/studio/views/trattoLab.ts` + calibrazione F1–F6 (`src/pen/*`):** esposti tutti i **57 parametri `PenParams` + 7 `WobbleConfig`**, aggiunti toggle `Show All Params`, `Break the Pen (Unnatural)`, input numerici diretti, `Mutate / Break`, `Reset to Real-Pen Default`. Nei preset: `s3-woody-wet` (`edgeDarkening: 0.65 → 0.22`), `s-kakimori-brass` (`inkReservoirMm: 52 → 145`), allargati i clamp di sicurezza in `renderer.ts`/`dynamics.ts` e calibrate le 27 strategie in `src/pen/strategies/`.
     - **⚠️ ONESTÀ OBBLIGATORIA:** i test unitari sulle penne passano, **ma la nuova ispezione visiva con screenshot Playwright dopo la calibrazione Wave 1 (F2–F6) NON è ancora stata eseguita**, e il bundle pubblico su `gh-pages` è fermo alla versione pre-Wave 1!
- **Intenzionalmente IN PAUSA (Wave 2, fermata in attesa della tua opinione):**
  - Esportare `objects.ts`, `curveGenerators.ts`, `nodeBehaviors.ts` da `src/core/index.ts` e collegare davvero `CurveGeneratorRegistry` + `NodeBehaviorRegistry` dentro la valutazione di `objects.ts` (oggi sono moduli fratelli testati ma ancora scollegati!).
  - Creare `src/core/gioMotifs.ts` con i 5 studi reali estratti dalle 4 foto di Gio (`gio-sunburst`, `gio-anemone`, `gio-scallop-meadow`, `gio-ribbon-tuft`, `gio-mixed-continuity`).
  - Creare la vista Studio UI `src/studio/views/objectsView.ts` (che rimpiazzerà lo scomodo prototipo statico `ui_preview_deck.html`) + audit visivo Playwright completo + aggiornamento `gh-pages`.

### 4.4 Auto-Critica Trasparente di Antigravity — Le 6 Tensioni / Debiti da Auditare

1. **Esplosione di volume & File monolitici (Debito Architetturale #1):**
   In un giorno sono nate **~55,135 righe di `src/`** (oltre `67k` col rest). Alcuni file sono diventati piccoli monoliti difficili da manutenere anche per l'AI: `src/core/objects.ts` (`4,447` righe!), `src/studio/views/trattoLab.ts` (`3,467`), `src/composition/presets.ts` (`3,172`), `src/core/curveGenerators.ts` (`2,626`), `src/studio/views/envelopeEditor.ts` (`2,515`), `src/pen/renderer.ts` (`2,417`), `src/core/nodeBehaviors.ts` (`1,961`). Inoltre esistono **3 strati parzialmente sovrapposti** per assemblare curve e scene (`src/core/graph.ts`, il nuovo `src/core/objects.ts` e `src/composition/botanical.ts`). Vale la pena consolidare prima di aggiungere altra UI?
2. **Rischio di sovraccarico UX per un artista non sviluppatore:**
   Gio ha già bocciato `ui_preview_deck.html` come *"a mess, unclear, doesn't allow easy parameter customization"*. Con **6 tab + una 7ª tab `Objects & Curves` in arrivo**, **30 penne**, **57 parametri per penna**, **4 canali grafico × 4 modalità continuità**, **8 generatori di curve**, **formule matematiche** e **selettori booleani su aperture**, il rischio è costruire una "cabina di pilotaggio di un Boeing" invece di un tavolo da disegno intuitivo. Qual è la migliore architettura di *progressive disclosure* e interazione diretta su tela + nodi per Gio?
3. **Realismo del tratto guidato ancora da stime `[H1]` e zero scansioni reali:**
   Gio aveva già notato che alcuni tratti umidi (`wet markers`) gli sembravano *"strani"*. Le 30 strategie in `src/pen/strategies/` sono modelli fisici ingegnerizzati su CPU in Canvas 2D con parametri ipotetici (`[H1]`): nessuna è stata ancora confrontata contro le scansioni 600 DPI delle penne reali di Gio (Fase 0). Inoltre 30 motori sono forse troppi da mantenere rispetto a 4–6 strumenti core perfetti?
4. **Possibili derive o dimenticanze rispetto ai vecchi progetti di Gio:**
   Antigravity in cloud **non ha accesso diretto al PC Windows di Gio** (`C:\Users\giova\raccolta progetti personali`) e ha ereditato solo una parte dei riferimenti dai riassunti di chat e da Drive. In particolare, nei vecchi progetti c'erano **32 fonti scaricate sugli alberi mai lette**, i **file GH mancanti sui fiori (componenti 19–24)**, le specifiche dettagliate di **Segno (`A1`, `A2`, `B1`, `B2`, `B3`)** e tutta la logica di **alberi / tralicci Grasshopper**. Tu (soprattutto se lanciato via Claude Code in locale!) puoi verificare subito se siamo fedeli alla traiettoria storica di Gio o se abbiamo reinventato concetti in modo diverso dal suo metodo.
5. **Scalabilità prestazionale della pipeline CPU Canvas 2D:**
   Oggi la simulazione fisica gira interamente in TypeScript single-thread (e alcuni test su scene da 10 preset impiegano `~21s` in Vitest!). Va benissimo per studi di 1–20 tratti o single-file HTML offline, ma quando Gio vorrà **comporre prati/disegni con 200–1,000 tratti annidati + scelta casuale in tempo reale**, basterà il cacheing + Web Workers o servirà davvero Proposta E (WebGPU / OffscreenCanvas / ponte esterno)?
6. **Canale di visualizzazione concreto per Gio:**
   Dal client di Gio gli `.html` creati come "artifact" interni non sempre risultano apribili direttamente; il canale risultato più affidabile da iPhone/iPad/Mac è stato pubblicare il sito statico su **GitHub Pages (`https://inamorom.github.io/hand/`)** tramite branch orphan `gh-pages`, tenendo `main` leggera e priva di binari.

---

## 5. Inventario Completo Risorse, Link Live e Archivi Esterni

### A. Repository & Pagine Web Pubbliche già Live
- **GitHub Repo:** <https://github.com/inamorom/hand> (branch principale `main` leggera; branch `gh-pages` orphan per il sito statico).
- **Hub Live (verificato `HTTP 200`, stato pre-Wave 1):** <https://inamorom.github.io/hand/>
  - **Studio Interactive (`trattoLab` 6 tab):** <https://inamorom.github.io/hand/tratto_lab.html>
  - **Pipeline Vettore → Raster (`Stage 0 → 8` & Proposte `A–E`):** <https://inamorom.github.io/hand/pipeline.html>
  - *(Nota: il sito live su `gh-pages` ospita ancora il build pre-Wave 1 finché non completiamo questa revisione e la verifica visiva su Break Mode / Oggetti.)*

### B. Documenti di Riferimento Dentro Questo Repository
- [`CLAUDE.md`](../../CLAUDE.md) — Regole permanenti di Gio, mappa repo, comandi, indirizzi archivi.
- [`CLAUDE_HANDOFF.md`](../../CLAUDE_HANDOFF.md) — Riepilogo rapido per sessioni successive.
- [`docs/references/curve-theory.md`](../references/curve-theory.md) — Freya Holmér (SoME1/SoME2), $C^n$ vs $G^n$, curvatura $\kappa$, Hobby 1986, wobble in spazio curvatura.
- [`docs/references/tratto-experiments.md`](../references/tratto-experiments.md) — Proposte architetturali A–E, 5 substrati fisici, tassonomia Provenance 7 colori, protocollo Fase 0.
- [`docs/references/curve-generation-research.md`](../references/curve-generation-research.md) — **Nuovo (538 righe):** ricerca completa in italiano sulle 8 famiglie matematiche/generative di curve.
- [`src/pen/engineProposals.ts`](../../src/pen/engineProposals.ts) — Definizione canonica delle 5 proposte A–E (`Analitica`, `Fisica B`, `Quilting C`, `Ibrida Nucleo+Uscite D`, `GPU/Ponte E`).

### C. Archivi Esterni di Gio (Sola Lettura, Fuori GitHub)
1. **PC Windows locale di Gio:** `C:\Users\giova\raccolta progetti personali` (~4.7 GB raccolti con i vecchi riassunti di chat):
   - `A - alberi e vegetali` (ex `Desktop\1AA - vegetali`, 7 chat + 2 extra, `32` fonti scaricate mai lette, fiori component 19–24)
   - `B - tralicci alta tensione` (ex `Desktop\1\tralicci alta tensione`, 14 chat, giunti parametrici e regole di posa sul terreno)
   - `C - segno penne e font` (ex `Desktop\1RF - 2611 - segno`, 6 chat, decisioni B1/B2/B3 e kit A4)
   - Inoltre citato nei riassunti: `Desktop\1\Fiori e visione animale` e i documenti online *Atlante della crescita*, *Fonti dei tralicci AT*, *Tralicci AT: istruzioni*.
2. **Google Drive collegato a Gio (`Computer → Il mio laptop / Desktop` — NON nella root di `Il mio Drive`):**
   - **Segno (penne e font):** `Il mio laptop / Desktop / 1RF - 2611 - segno`
     - **ID:** `16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt` · **URL:** <https://drive.google.com/drive/folders/16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt>
     - **Contenuto principale:** `00 - mappa.md`, `00 - condivisi/`, `00 - libri/`, `A1 - penne da tracciato/`, `A2 - penne in Rhino e Grasshopper/`, `B1 - teoria del font/`, `B2 - foglio A4 e scansione/`, `B3 - varianti e combinazioni/` *(il CSV B3 è già specchiato localmente in [`tools/capture/data/combinazioni_proposte.csv`](../../tools/capture/data/combinazioni_proposte.csv))*.
   - **Alberi e vegetali:** `Il mio laptop / Desktop / 1AA - vegetali`
     - **ID:** `1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW` · **URL:** <https://drive.google.com/drive/folders/1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW>
     - **Contenuto principale:** `1_ricerca/`, `2_fonti/`, `3_grasshopper/`, `riepilogo_20-11.png`.
   - **Fiori e visione animale:** `Il mio laptop / Desktop / 1 / Fiori e visione animale`
     - **ID:** `1acE5uichkmCBD08q5XVf-jQwSWShnj3L` · **URL:** <https://drive.google.com/drive/folders/1acE5uichkmCBD08q5XVf-jQwSWShnj3L>
     - **Contenuto principale:** `Indice.html`, `01 - Insetti a bassa quota/`, `02 - Angolo, luce e ottica dei petali/`, `03 - Visione animale e misure/`, `04 - Evoluzione e interazioni/`.
   - **Tralicci alta tensione *(riferimento metodo & giunti parametrici)*:** `Il mio laptop / Desktop / 1 / tralicci alta tensione`
     - **ID:** `1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y` · **URL:** <https://drive.google.com/drive/folders/1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y>
     - **Contenuto principale:** `CLAUDE.md`, `README.md`, `decisioni.md`, `sessioni.md`, `specifiche parametrizzazione.md`, `A - traliccio/`, `B - cavi/`, `C - normativa e linea/`, `D - prove di modellazione/`.

---

## 6. Le 8 Domande Specifiche per la Tua Opinione Completa (`01_CLAUDE_REVIEW.md`)

Struttura idealmente la tua risposta (e, se lavori sul repo locale, salvala anche in [`docs/collab/01_CLAUDE_REVIEW.md`](01_CLAUDE_REVIEW.md)) coprendo questi **8 punti espliciti**:

1. **Diagnosi Architetturale Brutale (Tagli, Unificazioni, Modularizzazione):**
   Che cosa nel repo è oro da proteggere, che cosa è sovradimensionato o duplicato (es. relazione tra `graph.ts`, `objects.ts`, `curveGenerators.ts`, `nodeBehaviors.ts`, `botanical.ts`, e taglia di `objects.ts` / `trattoLab.ts` / `composition/presets.ts`), e quale refactor minimo rende il codice pulito senza bloccare lo slancio creativo?
2. **Audit di Fedeltà ai Vecchi Progetti (`raccolta progetti personali` & Drive):**
   *(Se sei in locale sul PC di Gio, confronta direttamente con `C:\Users\giova\raccolta progetti personali`!)* Dove `inamorom/hand` sta rispettando benissimo le idee storiche di Gio (*Nucleo+Uscite*, *B1–B3*, crescita vegetale, logica di giunti da Alberi/Tralicci) e dove invece ha introdotto assunzioni arbitrarie o perso pezzi preziosi?
3. **Valutazione Critica del Modello Oggetti / Aperture / Scelta Casuale / Curve / Behaviors rispetto alle 4 Foto Reali:**
   Il modello in `src/core/objects.ts` + `curveGenerators.ts` + `nodeBehaviors.ts` modella con eleganza le 4 architetture dei disegni di Gio (anemoni con gap `penUp`, tarassaco `sunburst` + nastro `G2/G0`, prati a festoni catenari con cuspidi `G0` → steli → teste non-sovrapposte, cascata multi-stelo a loop `e` + 3 baffi)? Cosa manca o cosa è inutile complessità?
4. **Strategia Tratto & Realismo (30 vs Core, A–E, CPU vs WebGPU, Fase 0):**
   Ha senso continuare ad espandere 30 motori contemporaneamente o conviene congelare i secondari e concentrare la calibrazione visiva sulle 4–6 penne reali di Gio (`Fineliner 308`, `Lumocolor`, `Pentel Brush`, `STABILO Woody Dry/Wet`, `Bic`, `Gessi`) + pipeline scan Fase 0? Come valuti il bilanciamento attuale tra Proposta A (Vettore), B (Fisica CPU) e D (Dual Hybrid)?
5. **Strategia UX / UI per un Artista Non Programmatore:**
   Come organizzare le interfacce (`trattoLab` 57 parametri + Break Mode, `envelopeEditor`, e la futura vista `Objects & Curves`) affinché Gio lavori **in modo diretto sulla tela e per blocchi visivi tipo Scratch/Grasshopper**, senza venire travolto da decine di input tecnici? Quali schede dell'attuale Studio a 6 tab andrebbero fuse, semplificate o nascoste?
6. **Roadmap Prioritizzata in 4–6 Fasi Concrete:**
   In che ordine esatto faresti procedere i lavori **prima** di sbloccare Wave 2 (`gioMotifs.ts` + `objectsView.ts`), durante il consolidamento di Parte 2, verso il Compositore (Parte 3) e infine su Calligrafia/Font (Parte 4)?
7. **Divisione Operativa dei Ruoli (Gio ↔ Antigravity ↔ Claude Code):**
   Come suggerisci di ripartire stabilmente i compiti fra te e Antigravity tenendo conto dei vantaggi reali di ciascuno? (Es. Claude Code in locale ha accesso diretto ai 4.7 GB su `C:\Users\giova\raccolta progetti personali`, ai futuri scan A4 600 DPI e a sessioni di progettazione/refactor approfondite; Antigravity in cloud ha swarm parallelo multi-agente veloce, browser Playwright per verifiche visive e deploy `gh-pages` + generazione PDF/OTF.)
8. **Massimo 5 Domande Chirurgiche per Gio:**
   Le sole 3–5 decisioni `[D1]` ad altissimo impatto che Gio dovrebbe chiarire subito prima del prossimo ciclo di sviluppo.

---

## 7. Bozza di Protocollo Continuo Antigravity ↔ Claude Code (Da Perfezionare Insieme)

Proposta iniziale di flusso asincrono (da criticare e migliorare nella tua sezione 7):

- **Bacheca condivisa nel repo (`docs/collab/`):**
  - `HANDOFF_TOTALE_PER_CLAUDE.md` → stato reale e domande aperte da Antigravity;
  - `01_CLAUDE_REVIEW.md` → tua diagnosi e proposta di organizzazione;
  - `02_SHARED_WORKPLAN.md` → piano approvato da Gio con ownership esplicita di file/branch;
  - `DECISIONS_LOG.md` → log sintetico delle scelte creative `[D1]` prese da Gio così nessuno dei due agenti le re-inventa.
- **Regola di non-conflitto Git:** lavorare su **branch dedicati** o su **file con ownership disgiunta**, eseguire sempre `npm run typecheck && npm test` prima di portare modifiche su `main`, e non committare mai binari.
- **Doppio binario di qualità:** quando uno modifica matematica o UI, l'altro fa da **revisore critico** (sul codice + visivamente su PNG reali via Playwright prima di aggiornare `gh-pages`).
