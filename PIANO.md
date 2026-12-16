# PIANO.md — Stato, Decisioni & Domande Aperte (`inamorom/hand`)

> **Contratto di collaborazione (Gio · Claude · Antigravity):**
> - **La voce e l'intento originale di Gio:** leggi [`INTENTO.md`](INTENTO.md) *(mappa Intento vs Specifica + tutti i messaggi letterali di Gio organizzati per tema, aggiornabile sul posto)*.
> - **Un solo file operativo vivo nel repo:** questo [`PIANO.md`](PIANO.md), sempre aggiornato sul posto (chi finisce un lavoro lo aggiorna; chi comincia lo legge per primo). **Mai creare nuovi file di handoff o file numerati in `docs/`.**
> - **Il codice passa sempre da una PR:** ogni modifica a `src/` o `tests/` apre una Pull Request che spiega cosa è cambiato, come è stato verificato e cosa resta da fare; l'altro agente la legge e la rivede **prima** del merge su `main`.
> - **Foto, scansioni e render vanno su Google Drive (`HAND`), mai in git:** [`Il mio Drive / HAND`](https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U) (`1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U`).

---

## 1. Dove siamo (Roadmap)

### Stato esatto del repository (`main` @ `8eaa9c3`)
- **Build e test verdi al 100% su Wave 1:** `npm run typecheck` (`0` errori), `npm test` (**9 suite / 164 test passati** in `73.87s`), `npm run build` (**76 moduli compilati, exit `0`**, zero file binari in git).
- **Dimensione attuale:** **`67,611` righe** totali (`.ts/.css/.py`), di cui **`55,135` in `src/`**, `9,997` in `tests/` e `2,479` Python in `tools/`. File più estesi da tenere d'occhio:
  - `src/core/objects.ts` (`4,447` righe) · `src/studio/views/trattoLab.ts` (`3,467`) · `src/composition/presets.ts` (`3,172`) · `src/core/curveGenerators.ts` (`2,626`) · `src/studio/views/envelopeEditor.ts` (`2,515`) · `src/pen/renderer.ts` (`2,417`) · `src/core/nodeBehaviors.ts` (`1,961`).

### Avanzamento delle 4 Parti & Wave in corso
| Parte / Fase | Stato reale | Note oneste e cosa resta |
| :--- | :--- | :--- |
| **Parte 1 · Tratto (Penne, Carta, Break Mode)** | **Wave 1 atterrata (`8eaa9c3`)** | 30 motori, 5 carte, Proposte `A–E`, 100% dei `57 PenParams + 7 WobbleConfig` + `"Break the Pen (Unnatural)"` in `trattoLab.ts`, strategie F1–F6 calibrate. **⚠️ Verifica visiva PNG via Playwright post-calibrazione NON ancora eseguita**; mancano le scansioni reali 600 DPI (Fase 0). |
| **Parte 2 · Oggetti, Aperture, Curve & Comportamenti** | **Core testato (`19+25` test); UI IN PAUSA** | `objects.ts` (scala `1:1` default, annidamento arbitrario, aperture `#1..#N`, `PortSelectorRule`, `ConnectionObjectChoice` pesata/casuale/`null`), `curveGenerators.ts` (8 famiglie + `compileMathExpr`) e `nodeBehaviors.ts` (8 plugin). **Ancora da esportare in `src/core/index.ts`, collegare insieme e dotare di UI (`objectsView.ts`).** |
| **Parte 3 · Compositore di Scena** | **Esplorativo** | `botanical.ts` (`Gambo_S`, `Fiore`, `Foglia`), `compositor.ts` (`composeMeadow` non-sovrapposto) e 10 preset (`abstract-bw-study` default). Da riallineare dopo aver consolidato Parte 2. |
| **Parte 4 · Calligrafia & Font OpenType** | **Fondamenta pronte (priorità secondaria)** | Metriche Segno B1 (`UPM 1000`), kit PDF A4 Fase 0/1 (`tools/capture/generate_handwriting_pdfs.py`, corpus `combinazioni_proposte.csv`) e compilatore test `.otf` B1 §5 (`tools/font/build_test_font.py`) già funzionanti. |
| **Wave 2** (`gioMotifs.ts`, `objectsView.ts`, audit visivo Playwright, re-deploy `gh-pages`) | **⏸️ IN PAUSA** | Ferma intenzionalmente prima di iniziare, in attesa della review critica e riorganizzazione del lavoro con Claude tramite questo `PIANO.md` (e successive PR). |

### Foto reali dei disegni di Gio & Archivi esterni (Drive + Web)
- **Cartella Drive attiva per media (`HAND`):** <https://drive.google.com/drive/folders/1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U> (`1SBKg4uzT5HRe70u5vvcs0P9hP7ElUr2U`)
  - **Sottocartella `HAND / foto_disegni`:** <https://drive.google.com/drive/folders/1mH-0BpOD9pajOfcgMp_FpifEFlIRy_pb> (`1mH-0BpOD9pajOfcgMp_FpifEFlIRy_pb`) — contiene le 5 foto `.jpg` reali caricate da Gio (15/12/2026):

| File su Drive (`HAND / foto_disegni`) | Drive ID & Link | Grammatica visiva chiave per Parte 2 |
| :--- | :--- | :--- |
| `Foto_del_15-12-26_alle_23.14.jpg` | [`1uHAOfLjLORMakJn2VqrrL3Y6hW4biNKo`](https://drive.google.com/file/d/1uHAOfLjLORMakJn2VqrrL3Y6hW4biNKo/view) | 2 anemoni a fasci di 15–22 viticci sinuosi da puntino centrale + anello vuoto di respiro ~2–3 mm (`penUp`) + riccioli occasionali. |
| `Foto_del_15-12-26_alle_23.14_#2.jpg` | [`1V-xTgTjpuxRcPKn23i3KWu1uiRSHoR3_`](https://drive.google.com/file/d/1V-xTgTjpuxRcPKn23i3KWu1uiRSHoR3_/view) | In alto: stelo → puntino + gap `penUp` → raggiera dritta a spilli (`sunburst`). Sotto: nastro corsivo unico con alternanza intenzionale di loop `G2` e gomiti spigolosi `G0`. |
| `Foto_del_15-12-26_alle_23.15.jpg` | [`1uZ8GaFYcd3GfN0GsD-7jbjV24HrPhuS1`](https://drive.google.com/file/d/1uZ8GaFYcd3GfN0GsD-7jbjV24HrPhuS1/view) | Base di archi catenari eco uniti a cuspidi `G0` → steli a quote sfalsate dopo micro-gap `penUp` → teste-nuvola continue (3–4 lobi + loop a `8`) mai sovrapposte (`headBounds`). |
| `Foto_del_15-12-26_alle_23.15_#2.jpg` | [`1VkcmTvKx6MEa8Qd47mlFOTXUt_k9wGc-`](https://drive.google.com/file/d/1VkcmTvKx6MEa8Qd47mlFOTXUt_k9wGc-/view) | Dettaglio ravvicinato dello stesso foglio di `#3`: cascata di loop intrecciati da 3 steli → loop a `e` → puntino + `penUp` → 3 baffi sinuosi (`radial-fan`). |
| `Foto_del_15-12-26_alle_23.15_#3.jpg` | [`1y8nq65HJ9AfY5W4bLK1ATQMgxK7DShSy`](https://drive.google.com/file/d/1y8nq65HJ9AfY5W4bLK1ATQMgxK7DShSy/view) | Inquadratura completa del foglio 4: 3 steli paralleli → cascata corsiva → loop a `e` + collo → puntino + gap `penUp` → 3 baffi a ventaglio. |

- **Preview Web pubbliche su `gh-pages` (verificate `HTTP 200`, stato pre-Wave 1):**
  - Hub: <https://inamorom.github.io/hand/> · Studio (`trattoLab` 6 tab): <https://inamorom.github.io/hand/tratto_lab.html> · Pipeline `Stage 0..8` & Proposte `A–E`: <https://inamorom.github.io/hand/pipeline.html>
- **Riferimenti teorici nel repo:** [`CLAUDE.md`](CLAUDE.md), [`docs/references/curve-theory.md`](docs/references/curve-theory.md), [`docs/references/curve-generation-research.md`](docs/references/curve-generation-research.md) (538 righe, 8 famiglie matematiche), [`docs/references/tratto-experiments.md`](docs/references/tratto-experiments.md).
- **Archivi storici sola lettura (`Google Drive → Computer → Il mio laptop / Desktop` e PC locale):**
  - `1RF - 2611 - segno` (`16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt`): <https://drive.google.com/drive/folders/16CtBV_2wsVjBZQjdHu83bYTLDZ_1Qttt> *(CSV B3 specchiato in `tools/capture/data/combinazioni_proposte.csv`)*
  - `1AA - vegetali` (`1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW`): <https://drive.google.com/drive/folders/1gDGtRl-BeBxOtCPbSPTAxF_YCZewC1BW>
  - `1 / Fiori e visione animale` (`1acE5uichkmCBD08q5XVf-jQwSWShnj3L`): <https://drive.google.com/drive/folders/1acE5uichkmCBD08q5XVf-jQwSWShnj3L>
  - `1 / tralicci alta tensione` *(riferimento giunti/metodo)* (`1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y`): <https://drive.google.com/drive/folders/1Q8IlGClZiQ2NhL6KlDHUcgqOXqPqSZ8Y>
  - PC locale Windows di Gio: `C:\Users\giova\raccolta progetti personali` (`A - alberi e vegetali`, `B - tralicci alta tensione`, `C - segno penne e font`).

---

## 2. Cosa abbiamo deciso e perché

- **Metodo di lavoro ordinato (`PIANO.md` + PR + Drive `HAND`):**
  - *Perché:* evita proliferazione di file sparsi o cartelle di chat su GitHub e garantisce revisione incrociata Claude ↔ Antigravity sul codice reale prima che entri in `main`, mantenendo GitHub leggero e senza binari.
- **Profilo collaborativo con Gio:**
  - Gio è artista/designer visivo, **non** sviluppatore. Le sue indicazioni tecniche sono intenti creativi da tradurre in chiaro, spiegando trade-off e alternative migliori con onestà.
- **Un'unica spina dorsale matematica (`Proposal D + B`):**
  - `Spine CubicBezier[] + SocketFrame (G0/G1/C1/G2) + 1D ParamEnvelope (step/C0/C1/C2 in arco fisico s)` alimenta sia il rendering fisico raster sia vettore SVG / `.otf` / futuro ponte Rhino, evitando motori separati per fiori, tratti astratti e lettere.
- **Le 8 regole permanenti di Gio (`CLAUDE.md` Sezione 1):**
  1. Parametrizzare ogni scelta estetica/materiale (mai un solo look fisso; 5 carte × 5 toni × parametri gesso/acqua/tilt).
  2. Default **Bianco puro `#FFFFFF` + Nero `#111214`** (`abstract-bw-study`), con colori strumento e lavagna `#1F242E` a un clic.
  3. Ogni editor di grafici 1D controlla continuità per nodo (`step/C0/C1/C2`), per segmento (`auto/linear/smooth/step`) e tra segmenti in mm reali `s`.
  4. UI normale pulita + toggle X-Ray 7 colori (`[data-testid="toggle-provenance-xray"]`) per distinguere richieste di Gio (`U1/U2`), proposte SOTA/matematiche (`A1/A2/A3`), stime da calibrare (`H1`) e decisioni aperte (`D1`).
  5. Mai fidarsi solo dei test numerici sulle penne: verifica visiva su PNG/Playwright per scovare difetti ottici.
  6. Target desktop-first (+ `PointerEvent` passivo per iPad Air + Apple Pencil) + zero binari in git.
  7. **Scala `1:1` di default** sugli oggetti annidati (`A→A→A` non deve mai rimpicciolire come nel vecchio prototipo `ui_preview_deck.html` col bug `0.72`) + scelta parametrica/casuale pesata dell'oggetto alle connessioni (`ConnectionObjectChoice`).
  8. Modalità **"Break the Pen (Unnatural)"** su tutti i 57+7 parametri + registri aperti estensibili per famiglie di curve (`CurveGeneratorRegistry` + parser matematico sicuro `compileMathExpr` senza `eval`) e comportamenti sui nodi (`NodeBehaviorRegistry`).
- **Canale preview affidabile:** `gh-pages` orphan per testare l'app web da Mac/iPad/iPhone senza intaccare `main`.

---

## 3. Domande aperte per Gio (e nodi per la review prima di Wave 2)

### Nodi critici portati all'attenzione di Claude e Gio
1. **Esplosione di codice e file monolitici:** `55k` righe in `src/` in una sola giornata, con 7 file sopra le `1,900–4,400` righe e **tre meccanismi parzialmente sovrapposti** (`src/core/graph.ts`, `src/core/objects.ts`, `src/composition/botanical.ts`). Conviene sfoltire/consolidare *prima* di costruire la nuova UI di Wave 2?
2. **Sovraccarico UX:** 6 tab (più la 7ª in arrivo), 30 penne, 57 parametri per penna, grafici a 4 curve × 4 continuità, formule matematiche e selettori booleani rischiano di sopraffare un artista non programmatore. Che livello di *progressive disclosure* e interazione diretta su tela tenere subito visibile?
3. **30 motori vs 4–6 penne reali + Fase 0:** Ha senso mantenere attivi 30 motori basati su stime `[H1]` o conviene congelare i secondari e concentrare la calibrazione visiva (e gli scan reali A4 600 DPI di Fase 0) sulle 4–6 penne usate davvero da Gio?
4. **Fedeltà ai vecchi progetti (`raccolta progetti personali` / Drive):** Confrontando con i materiali originali (incluse le 32 fonti mai lette su `1AA - vegetali` e i doc `A1/A2/B1–B3` su Segno), cosa va riallineato o recuperato prima di procedere?
5. **Performance CPU Canvas 2D su scene dense:** Oggi la fisica gira single-thread su CPU (9 suite Vitest in ~74s). Fino a quanti tratti regge prima che serva un Worker o Proposta E (WebGPU)?

### Decisioni dirette richieste a Gio (`[D1]`)
- **[D1-1 · Priorità e tagli]:** Dopo il parere di Claude su `PIANO.md`, preferisci **snellire e riordinare** prima (consolidando `graph.ts`/`objects.ts`/`botanical.ts` e riducendo i file giganti), oppure **sbloccare subito una piccola UI focalizzata** per provare su schermo i tuoi 4 disegni?
- **[D1-2 · Focus penne]:** Per le prossime settimane vuoi tarare alla perfezione solo le tue penne reali (`Fineliner 308`, `Lumocolor`, `Pentel Brush`, `Woody Dry/Wet`, `Bic`, `Gessi`), lasciando gli altri 20 motori come archivio secondario?
- **[D1-3 · UI Oggetti (`Wave 2`)]:** Preferisci partire disegnando/cliccando le aperture direttamente sulla tela con pochissimi controlli base (e un cassetto "Avanzate" chiuso per formule matematiche e regole pesate), anziché avere subito tutte le manopole esposte?
- **[D1-4 · Tempistica Fase 0 (scan A4)]:** Quando pensi di poter stampare e scansionare le pagine Fase 0 (`hand_fase0_scoperta_e_penne_A4.pdf`) per calibrare le penne su dati reali anziché stime?
