# Parere: architettura di tutta la catena (linea → oggetto → scena → penna/carta → uscita)

*17/12/2026, revisore Architettura. Base letta e misurata: `/home/user/wt/ui` (ramo `claude/project-thread-ttyhgu` @ `9f5a9c9` = PR 7 + pagina-mappa `ca752a3` non spinta + PR 8 `96622e9`, merge `203f527`). Il codice di PR 7 e PR 8 si unisce senza conflitti; l'unico conflitto è testuale, in `INTENTO.md`. Gli script sono in `/tmp/claude-0/-home-user/81173431-5231-58f4-a712-27b4306d5cf6/scratchpad/arch/`: `bench-node.ts`, `bench-web.mjs` + `web/bench.ts`, `api-snippets.ts`, `ponte-catena.ts`, `check/motore.ts` (adattatore pronto, passa `tsc` strict). Non ho toccato i checkout.*

## 1. Flusso dei dati

```
 FORMA DELLA LINEA
   a mano: Forma.punti ──────────────┐
   registro: generateCurve(id, params) → GeneratedCurveResult {spine: CubicBezier[], samples, entry/exit: SocketFrame, arcLengthMm}
     16 famiglie = 8 di core/curveGenerators.ts + 8 spine pure di PR 8 (spineRules.ts, spineChains.ts;
     si registrano solo se il file viene IMPORTATO: core/index.ts non li esporta)
                                     ▼  Forma.famiglia {famiglia, parametri}
 GRAMMATICA (PR 7, core/grammatica)  Libreria = JSON puro {nome → Linea | Oggetto}
   valuta(lib, radice, {seme, penna, colore, spiega}) → Risultato
     {strokes: Stroke[], tratti, aperture, giunti, ingombri, problemi, valori (chi l'ha scritto), copie}
                                     ▼
 CONTRATTO S↔T: Stroke (core/types.ts:290) = spine CubicBezier[] + envelopes (6 canali, EnvelopeKnot[])
   + solvedEnvelopeSplines (continuità dei valori tra tratti, #26) + penId + penOverrides + wobble + seed + inkColor + penUpBefore
                                     ▼
 SCENA: CompositionScene {boundsMm, strokes, sockets?, headBounds?, metadata}   (core/types.ts:400)
   oggi la producono: buildPresetScene (10 preset), objectToCompositionScene (objects.ts), synthesizeCalligraphy.
   Dalla grammatica NON esiste un ponte: servono 6 righe (scenaDa, sez. 4), provate.
                                     ▼
 PENNA + CARTA: evaluateScene(scene, penId?, Partial<PenParams>?, {rasterPxPerMm, paperConfig, monochromeBlack})
   → EvaluatedStroke[] {samples, kinematics, contours: VectorContour[], rasterLayers: RGBA Uint8ClampedArray, left/rightEdge, stats}
   SENZA DOM: gira in Node e può girare in un Web Worker.
                                     ▼
 USCITA: renderSceneToCanvas(ctx, scene, ev, view{sheetTone, paperConfig, camera, overlays}) → tela → PNG (toBlob)
         [serve un CanvasRenderingContext2D e OffscreenCanvas o document]
         sceneToSvg(scene, ev) → SVG (i raster sono incorporati come PNG base64: cascata con Bic = 7,9 MB)
         evaluatedGlyphsToFontJson(glyphs, mmToUnits) → JSON → tools/font/build_test_font.py → .otf (Python, fuori dal browser)
```

Isole che oggi non entrano nella catena: Spine Lab (PR 8) ha una tela sua, nessuna penna e un'uscita sola ("copia JSON"). La pagina-mappa (PR 7) disegna con `simplePenPathD` (`src/prove/penna.ts`), che non è una delle 30 penne. Lo Studio non usa né la grammatica né `objects.ts`: usa 5 spine fatte a mano più i preset. **Nessuna pagina porta oggi un disegno di Gio fino a una penna vera.** Il ponte l'ho provato: anemone della grammatica → 308 → `renderSceneToCanvas` → PNG, corretto (`arch/ultimo.png`).

## 2. Le cose che l'utente tocca, per livello

| Livello | Variabili (motore vero) | Dove si regola oggi | Doppioni / modelli paralleli |
|---|---|---|---|
| **Linea / spina** | `Linea.forma` (punti con continuità per punto, oppure famiglia + parametri come Valore), `passaggi` (allunga, piega con i grafici `lungo` e `spigoli`, di lato, tremolio, + 3 comportamenti), grandezza, specchiato, seme | mappa PR 7 (scheda "Forma", "Passaggi"); Spine Lab PR 8 (paradigma, parametri, catena di grafici θ/κ/κ′/κ″, maniglie sul segno); Studio Tratto Lab (5 spine preset, Hobby/Catmull) | 3 modelli: `objects.ts` (`spine`, `spineSource`), grammatica, PR 8. "Piega" (gradi totali, grafico in % della lunghezza) e start-jet/catena (deg/cm, deg/cm²) sono la stessa idea con due motori e due unità |
| **Lungo la linea** | `Linea.lungo[canale] = {grafico, scala}`, 6 canali: width, pressure, tilt, azimuth, speed, wetness | Studio `envelopeEditor.ts` (anche a catena); mappa PR 7 (solo spessore) | spessore in 4 posti: `Stroke.widthProfile`, `envelopes.width`, `variation.widthScale` (objects), `PenParams.baseWidthMm` |
| **Aperture** | `Gruppo`: etichetta, quante (V), da…a %, irregolarità, direzione (V), attacchi, visibile, giunto di partenza, continuità permesse, passaggi, `singole[k]` | mappa PR 7 | `objects.ts` (stazioni, customOpenings, `ringOpenings` di `pieces.ts`) + comportamento `radial-fan` |
| **Giunti** | `Giunto`: continuità (4), stacco, distanza, angolo, rispettoA, capo, morbidezza, `valori[canale]` (#26), passaggi; tre gradini apertura/regola/copia | mappa PR 7 (regola → "Come"); Spine Lab: giunti *dentro* una linea (G0–G3, `anchorGraphToJoin`, `cornerTurnDeg`); Studio: raccordo dei valori Free/C0/C1/C2 | **5 vocabolari di continuità**: `Continuity` G0/G1/C1/G2 (types), `KnotContinuity` step/C0/C1/C2 + `EnvelopeContinuity` none/C0/C1/C2 (envelopes), spigolo/liscio/… (grammatica), G0–G3 (spineChains) |
| **Oggetto** | nome, etichette, `parti` (x, y, angolo, ritocchi), regole, grandezza, specchiato, seme, fuori, ingombro, passaggi, `valori` con nome | mappa PR 7 (nodi + scheda) | `objects.ts` CompositeObjectDef, `graph.ts` composeModuleChain (catena annidata dello Studio), `botanical.ts` |
| **Regole** | `dove` (parte, etichetta, quali: tutte/prima/ultima/interne/pari/dispari/ogni N/lista, tranne, lato, soloLibere), `cosa` (Scelta: fisso, turno, caso con pesi, ordine; `null` = niente), `come`, ritocchi, singoli, volte | mappa PR 7 | `objects.ts` selector + `choice`; comportamento `opening-filter` |
| **Variazione** | il Valore su ogni numero: fisso, turno, ordine (+anello), passi, ±caso, tendenza, intero; seme | mappa PR 7 (`valoreUi.ts`) | `VariationSpec` di objects; comportamento `instance-variation`; `wobble.ts` |
| **Scena** | oggi: un Oggetto radice con parti posate + passaggio `non-si-toccano`, oppure i 10 preset | Studio, scheda Compositions (preset + `composeMeadow`) | anti-sovrapposizione scritta 4 volte: `composeMeadow`, `head-collision-tag`, `headBoundRadiusMm`, `non-si-toccano` |
| **Penna** | 30 `PenStrategyId`; `PenParams` ha **78 campi** (types.ts:177, CLAUDE.md dice ancora 57); `WobbleConfig` 7; limiti "Rompi la penna" | Studio Tratto Lab, Atlante; mappa PR 7 sezione "Penna" (penna, colore, verso, ritocchi, tremolio) e la penna di prova con 4 numeri | **lo schema dei cursori (label, min, max, breakMin, breakMax) esiste solo come costanti NON esportate dentro `studio/views/trattoLab.ts`** (75 definizioni) |
| **Carta** | `PaperConfig` {kind ×5, scaleMm, roughness, absorbency, sheetTone ×5} + monochromeBlack | solo nella barra globale dello Studio (`app.ts`) | assente nella mappa e nello Spine Lab |
| **Uscita** | PNG (tela), SVG (`sceneToSvg`), JSON del font → .otf (Python), PDF solo dagli script di cattura | Studio: 4 schede con PNG e SVG, Calligraphy con il font | mappa: nessuna uscita; Spine Lab: JSON negli appunti |

**Editor di grafici: tre widget, un dato solo.** `studio/views/envelopeEditor.ts` (2515 righe), `prove/graficoUi.ts` (PR 7, 407 righe, prende il posto di `grafici.ts` di main), `spine/graphEditor.ts` (PR 8, 4361 righe: schizzo a mano libera, spilli, forme rapide, linguette della catena). Tutti e tre salvano `EnvelopeKnot[]`. Sotto ci sono **due valutatori senza limiti**: `evaluateKnotGraph` (PR 7, in `envelopes.ts`) e `compileSpineGraph`/`evalSpineGraph` (PR 8, `spineRules.ts:298`, risolutore C2 riscritto). Vanno tenuti identici con un test, oppure ridotti a uno.

## 3. Cosa regge un'interfaccia dal vivo (misurato)

Node 22 e Chromium headless (Playwright), mediana. "1×" = `rasterPxPerMm` 14, come `tools/render`. "Tratto" = start-jet di 75 mm.

| Motore | Tempo |
|---|---|
| `generateCurve`, 8 spine di PR 8 | 0,5–1,7 ms |
| `G.valuta`, 8 disegni di Gio | 1,8–20 ms (anemone: 14 ms nel browser, 23 tratti); con `spiega:true` uguale |
| `G.valuta`, puntino + 12 × start-jet (ponte PR 7→PR 8) | 4,4 ms |
| `scheda(lib, sel)` / `mappa(lib, radice)` | 0,6 ms / <0,1 ms |
| vecchio `evaluateObject` (anemone di main) | 2,2 ms |
| `evaluateScene` 1 tratto, 1× / 4× (browser) | 308: 6 / 3 ms · Bic: 16 / 58 · Pocket Brush: 40 / 32 · Woody secco: 108 / 485 · Woody bagnato: 396 / 1485 · Gesso morbido: 327 / 1562 |
| anemone intero, 23 tratti, 1× | 308: 31 ms (browser) · Woody secco: 815 ms (browser) · Pocket Brush 362, Woody bagnato 4,9 s, Gesso 4,3 s (Node) |
| `renderSceneToCanvas` (tela forzata) | 1–13 ms |
| `getPaperField` la prima volta | 122 ms, poi in cache |
| `sceneToSvg` anemone 308 / `synthesizeCalligraphy('ciao mondo')` | 1,8 ms / 2 ms |

Conclusione: spina, grammatica, scheda, penne vettoriali e disegno su tela stanno sotto i 50 ms, quindi vanno bene **dal vivo mentre si trascina**. Le penne fisiche (Woody, gessi, pennelli, Bic a 4×) no. Soluzione proposta: durante il trascinamento un'anteprima con la 308, o con la penna vettoriale della stessa famiglia; al rilascio la penna vera in un Web Worker. `evaluateScene` non usa il DOM e i `rasterLayers` sono `Uint8ClampedArray` trasferibili. I risultati vanno in cache per `stroke.id` + hash di spina, penna e carta, così si ricalcolano solo i tratti cambiati. `renderSceneToCanvas` vuole una tela: usa `OffscreenCanvas` se c'è, altrimenti `document`.

## 4. L'API minima (percorsi da `src/versioni/<nome>/`, provati)

Copiate `arch/check/motore.ts`, sostituendo `/home/user/wt/ui/src/` con `../../`: è già il punto unico. Le singole chiamate:

```ts
// A · SPINA — registro aperto (16 famiglie solo con i due import qui sotto)
import { generateCurve, listCurveGenerators, getCurveGenerator } from '../../core';
import '../../core/spineRules';   // registra start-jet, aesthetic-law, heavy-elastica, homing-steering, two-end-bridge, shape-traits, corridor-glide
import '../../core/spineChains';  // registra derivative-graph-chain
const g = generateCurve('start-jet', { lengthMm: 60, kappa0DegPerCm: 15 }); // {spine, samples, entry, exit, arcLengthMm, metadata}
getCurveGenerator('start-jet')!.paramSchema;  // [{key,label,type,default,min,max,step,unit,options,showWhen}] → controlli
// diagnostica per le maniglie e i grafici θ/κ:
import { generateStartJetSpine } from '../../core/spineRules';       // PureSpineResult: telemetry {u,sMm,x,y,thetaRad,kappa,dkappaDs}, inflections, guides
import { generateDerivativeChainSpine, DERIVATIVE_CHAIN_PRESETS } from '../../core/spineChains';
generateDerivativeChainSpine(DERIVATIVE_CHAIN_PRESETS['chain-g2-g0-g3'].params); // linkBoundaries (3), cornerIndices

// B · GRAMMATICA — il documento è la Libreria (JSON, immutabile)
import { grammatica as G } from '../../core';
import { DISEGNI } from '../../composition/disegni';        // {id, nome, radice, libreria, foto, numeri}
const d = DISEGNI.find((x) => x.id === 'anemone')!;
const ris = G.valuta(d.libreria, d.radice, { seme: 'a', spiega: true, penna: 's1-fineliner-308' });
// ris.strokes (23), ris.tratti (punti densi, per i clic), ris.aperture (pos, dir, numero), ris.giunti, ris.problemi (in rosso), ris.valori (745, "chi l'ha scritto")
const lib2 = { ...d.libreria, Viticcio: { ...d.libreria.Viticcio, penna: { penna: 's3-woody-dry' } } }; // modifica = nuova libreria, poi rivaluta
// Forma da una spina pura, con un Valore per copia:
//   forma: { famiglia: 'start-jet', parametri: { lengthMm: { fisso: 30, caso: 10 }, kappa0DegPerCm: 20 } }

// C · SCHEDA SENZA SCHERMO (fonte unica dei controlli, come dice il brief)
import { scheda, mappa, tutteLeRighe, type Selezione } from '../../prove/modello';
const sc = scheda(d.libreria, { tipo: 'cosa', id: 'Viticcio' })!; // sezioni → blocchi → righe {nome, indirizzo, unita, controllo, partenza, chi, leggi(lib), scrivi(lib, v)}
const riga = sc.sezioni.flatMap((s) => s.blocchi.flatMap((b) => b.righe)).find((r) => r.controllo.t === 'valore')!;
const nuova = riga.scrivi(d.libreria, 3);                          // undefined = torna alla partenza
mappa(d.libreria, d.radice);                                       // {nodi, fili} per la vista a nodi

// D · PENNA + E · CARTA
import { evaluateScene, evaluateStrokeGeometry, renderSceneToCanvas, PEN_STRATEGY_ORDER, PEN_PRESETS,
         getPenParams, getPaperPhysicalProps, PAPER_SHEET_TONES, analyzeEvaluatedStroke } from '../../pen';
const scene = scenaDa(ris.strokes);   // le 6 righe di motore.ts: boundsMm dai punti di controllo
const ev = evaluateScene(scene, undefined /* o una penId per tutti */, undefined /* Partial<PenParams> */,
  { rasterPxPerMm: 14, paperConfig: { kind: 'cold-press' }, monochromeBlack: true });
renderSceneToCanvas(canvas.getContext('2d')!, scene, ev, { widthPx: 800, heightPx: 800, dpr: devicePixelRatio,
  sheetTone: 'white', paperConfig: { kind: 'cold-press' }, camera: { zoom: 2, panXMm: 0, panYMm: 0 } });
evaluateStrokeGeometry({ ...ris.strokes[1], penId: 's3-woody-dry' }, { baseWidthMm: 1.2 }, { rasterPxPerMm: 14 }); // un tratto
// PEN_STRATEGY_ORDER (30 id), PEN_PRESETS[id].label, getPenParams(id, ritocchi), getPaperPhysicalProps('laid'), PAPER_SHEET_TONES

// F · USCITA
import { sceneToSvg } from '../../pen';
const svg = sceneToSvg(scene, ev, { background: '#FFFFFF', paddingMm: 6 });  // PNG: canvas.toBlob(cb, 'image/png')
import { synthesizeCalligraphy } from '../../calligraphy';                   // testo → CompositionScene (font, dopo)

// G · GRAFICI (regola 3)
import { evaluateKnotGraph, type EnvelopeKnot } from '../../core';   // v(u) con step/C0/C1/C2 per nodo e auto/linear/smooth/step per tratto
```

Tutte e sette le parti girano in `arch/api-snippets.ts` (17 controlli OK) e, per la tela, in `arch/web/bench.ts`.

## 5. Conflitti e rischi: su cosa poggiare ora e cosa dopo

**Ora.** Libreria della grammatica come documento unico, con Annulla/Ripeti che copiano lo `Store` di `src/prove/stato.ts`. `scheda`/`mappa` per i controlli. `generateCurve` più i due import di PR 8 per la forma. `evaluateScene` + `renderSceneToCanvas` per la penna. `PaperConfig` per la carta. `sceneToSvg` e PNG per l'uscita. `objects.ts`, `pieces.ts`, `graph.ts`, `botanical.ts` e la vista Compositions vanno trattati come vecchi: si mostrano al massimo come "esempi" via `buildPresetScene`.

**Rischi concreti.**
1. **Niente è in main.** PR 7 su GitHub è ferma a `f026d5b`; la pagina-mappa (`ca752a3`) non è spinta. PR 8 è aperta; PR 6 è una bozza superata da PR 7 (la sua specifica, `architettura/logica.md`, è ciò che PR 7 realizza). Le versioni poggiano su un ramo locale.
2. **I grafici della catena di PR 8 non passano per la grammatica, e il motore non lo dice.** `forma: {famiglia: 'derivative-graph-chain', parametri: {links}}` ignora `links`, disegna la catena di partenza (106 mm invece di 82) e `problemi` resta vuoto (`arch/ponte-catena.ts`). Funzionano i preset (stringa) e i numeri. È contro la regola dei Tralicci. Servono un tipo `grafico` in `CurveParamType` o una `Forma {catena}`, cioè una PR di motore. Finché manca, i grafici θ/κ di una linea della grammatica non si possono regolare.
3. **Se manca l'import di `spineRules`/`spineChains`** le 8 famiglie spariscono e la linea va in `problemi` ("La famiglia … non ha dato una linea").
4. **Unità e parole diverse:** 5 vocabolari di continuità; Piega in gradi totali contro deg/cm; nomi dei parametri del registro in inglese, della grammatica in italiano. L'interfaccia unica deve tradurre in un posto solo.
5. **Schema dei parametri penna chiuso in `trattoLab.ts`.** Prima di una sezione "Penna" completa (regola 8, "Rompi la penna") va estratto in `src/pen/` come dato, altrimenti ogni versione lo ricopia.
6. **`modello.ts` sta in `src/prove/`**, una cartella di prova, ma è già la fonte unica dei controlli: va spostato (per esempio `src/core/grammatica/scheda.ts`) prima che cinque versioni ci si appoggino.
7. **`renderSceneToCanvas` disegna sempre cornice e griglia di 10 mm** (renderer.ts:1335) e non c'è un'opzione per toglierle: per un foglio pulito serve un'opzione (filone T).
8. **`Stroke` non si cambia dall'interfaccia.** Aprire i canali "lungo la linea" a qualsiasi parametro della penna (#26) è una PR di contratto dei due filoni.
9. **Costi:** penne fisiche da 0,1 a 1,5 s per tratto (sezione 3); i comportamenti del registro crescono più che in proporzione (240 ms con 6, PIANO S2a). Worker e cache sono obbligatori, non un abbellimento.
10. **Tre widget di grafico:** sceglierne uno (proposta: le funzioni di `graphEditor.ts` di PR 8 sopra il dato `EnvelopeKnot[]` e il valutatore di `envelopes.ts`), con la regola 3 completa ovunque, compreso il raccordo tra tratti in mm.
