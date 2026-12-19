# Ricerca: come altri programmi rendono semplice un potere parametrico profondo

*17/12/2026. Fonti verificate sul web. Serve alle cinque versioni (Foglio, Nodi, Banco, Albero, Lente) del `brief.md`.*

## 1) Idee da copiare (13)

1. **Due viste della stessa cosa.** *Graphite.* Livelli e nodi sono "due viste equivalenti" dello stesso documento; gli strumenti sul disegno cambiano i nodi dietro le quinte. *In hand:* clic sul segno → si accende il suo nodo; cambi il nodo → il segno si muove. https://graphite.art/features/

2. **Un parametro diventa una maniglia sul disegno.** *Grasshopper (Curve/Angular Widget), Blender (gizmo dei Geometry Nodes), Houdini (HUD handles).* In Houdini trascini un parametro nella vista e diventa un cursore lì. *In hand:* trascini "quanto gira" dalla scheda alla linea e ottieni una maniglia ad arco. https://www.rhino3d.com/features/grasshopper/viewport-widgets/ · https://www.sidefx.com/docs/houdini/basics/hud_handles.html

3. **Scegliere quali parametri stanno in prima fila.** *Houdini (promuovere i parametri di un asset), TouchDesigner (Parameter COMP), Krita (colonne "usati / non usati").* *In hand:* ogni oggetto ha un cruscotto di 3–6 valori scelti da Gio. Il resto è un clic più in là, mai cancellato. https://www.sidefx.com/docs/houdini/assets/asset_ui.html · https://docs.krita.org/en/user_manual/oncanvas_brush_editor.html

4. **Officina con foglio di prova.** *Procreate Brush Studio:* 14 gruppi fissi a sinistra, controlli al centro, foglio di prova dal vivo, "punto di ripristino". *In hand:* il banco del Tratto: gruppi in ordine fisso (punta, carta, acqua, dinamica, rompi), stesso segno di prova. https://help.procreate.com/procreate/handbook/brushes/brush-studio

5. **Attaccare un comportamento a un valore.** *Cavalry:* tasto destro su un attributo → "Add Behaviour" (rumore, a turno, sfalsa…). Fuori livelli, sotto nodi. *In hand:* tasto destro su "lunghezza" → fisso / a turno / per ordine / a passi / ± a caso: il Valore unico del brief. https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/control-rows/control-rows-interaction/

6. **Interpolazione scelta per ogni punto del grafico.** *Houdini Ramp:* interpolazione per punto (costante, lineare, Catmull-Rom, monotona, Bézier…). *Rive:* maniglie speculari, Alt le spezza. *In hand:* un solo grafico per tutti i valori lungo la linea; Alt sul nodo = da C1 a C0; menu sul tratto auto/lineare/morbido/gradino. https://www.sidefx.com/docs/houdini/network/ramps.html · https://rive.app/docs/editor/animate-mode/graph-editor.md

7. **Il pettine di curvatura.** *Rhino CurvatureGraph, Speed Punk per Glyphs.* "Peli" perpendicolari: più lunghi = più curva; un salto al giunto = curvatura spezzata. *In hand:* interruttore "pettine": C1 e C2 si vedono invece di leggerli. https://docs.mcneel.com/rhino/8/help/en-us/commands/curvature.htm · https://github.com/yanone/speedpunk

8. **Disegnare la curvatura, non solo i punti.** *κ-curves (strumento Curvatura di Illustrator), clotoidi a tratti col profilo di curvatura modificabile, spline di Levien* (doppio clic cambia un punto da spigolo a morbido). *In hand:* la "regola dal punto di partenza" si vede come un grafico curvatura-lungo-la-linea, sotto la linea, e si modifica lì. https://people.engr.tamu.edu/schaefer/research/kcurves.pdf · https://www.sciencedirect.com/science/article/abs/pii/S0097849313000915 · https://spline.technology/demo

9. **Componenti con proprietà proprie.** *Glyphs, Smart Components:* proprietà con minimo/massimo e cursore; un numero oltre il limite estrapola; ancore omonime diventano maniglie. *In hand:* occhiello o baffo con 2–3 proprietà; ogni copia ha i suoi valori; "rompi" = oltre il limite. https://handbook.glyphsapp.com/components/smart/

10. **Il nodo mostra il risultato, non solo il nome.** *TouchDesigner (anteprima dentro il nodo), Grasshopper Content Viewer.* *In hand:* ogni nodo ha una miniatura viva; "guarda qui" porta quel passaggio nella vista grande. https://derivative.ca/UserGuide/Viewer_Active · https://www.rhino3d.com/features/grasshopper/content-viewer/

11. **La scheda segue la selezione; se non c'è selezione, mostra la scena.** *Vectary, Figma:* Esc o clic nel vuoto = scena. *In hand:* il nome di chi possiede la scheda sta sempre in alto. https://help.vectary.com/documentation/getting-started/user-interface

12. **"Mostra solo ciò che ho cambiato" + cerca.** *TouchDesigner (nascondi i valori di default), Cavalry (ricerca su più oggetti insieme).* *In hand:* in ogni scheda un interruttore "solo modificati" e un campo di ricerca. https://docs.derivative.ca/Parameter_Dialog · https://cavalry.studio/docs/user-interface/menus/window-menu/attribute-editor/

13. **Programmare disegnando.** *Bret Victor (lista di passi legata ai gesti di disegno), Sketch-n-Sketch (si modifica il risultato e cambia il programma), Apparatus (geometria ↔ numeri).* *In hand:* costruisci la regola A (stelo → nodo → occhiello) disegnandola, e accanto compare la lista dei passi, che è la regola. https://worrydream.com/DrawingDynamicVisualizationsTalkAddendum · https://arxiv.org/abs/1907.10699v1

## 2) Cinque impianti generali

- **Disegno al centro + scheda che segue la selezione** (Figma, Procreate, Vectary) = *Foglio*. Pro: mani sul segno, sai su cosa lavori. Contro: i collegamenti (cosa è attaccato a cosa, quale regola) non si vedono: manca la "logica ferrea".
- **Nodi al centro + vista dal vivo** (Grasshopper, TouchDesigner, cables.gl) = *Nodi*. Pro: collegamenti espliciti, "l'ideale" di Gio. Contro: groviglio di fili (con molte variabili il problema diventa l'ordine); controlli lontani dal segno.
- **Albero + scheda** (Blender, Houdini, Glyphs, Unity) = *Albero*. Pro: "A dentro B dentro C" è chiaro e le sezioni sono fisse. Contro: tanti pannelli aperti, cioè proprio il "troppe cose già esposte".
- **Stazioni in fila** (Brush Studio, procedure guidate) = *Banco*. Pro: sai dove sei, vedi vettore → raster. Contro: per NN/g le stazioni falliscono se si va avanti e indietro, e Gio salta di continuo fra linea e penna.
- **Doppia vista collegata / zoom che scende di livello** (Graphite, Cavalry; focus+context) = *Lente*. Pro: unisce nodi e clic in un posto solo. Contro: il più difficile da costruire; ci si perde nello zoom; pochi precedenti maturi.

*Lettura:* la base più promettente sembra **la doppia vista equivalente (Graphite) con la scheda contestuale (Figma)**.

## 3) Cosa NON fare

- **Più di due livelli nascosti** (NN/g: oltre due ci si perde). https://nngroup.com/articles/progressive-disclosure/
- **Un pannello di controlli staccato dal disegno.** Remote Control Panel di Grasshopper: pochi controlli, fermo da anni; cursori che, presi male, spostano il componente. https://discourse.mcneel.com/t/the-future-of-grasshopper-user-interfaces/204466
- **Modifiche invisibili e "ripristina tutto o niente"** (Figma: gli utenti chiedono di vedere e annullare ogni singola modifica). https://forum.figma.com/suggest-a-feature-11/show-me-the-overrides-per-component-instance-and-give-me-the-option-to-reset-them-individually-32767
- **Niente anteprima dal vivo.** L-system di Weitz: premi "parse" prima di vedere. https://weitz.de/lindenmayer/
- **Nodi che mostrano struttura e non dati** ("visualizza i dati, non il codice"). https://github.com/eliemichel/visual-programming-codex/blob/master/reflections.md
- **Indovinare l'intenzione.** Bret Victor vuole un editor "intenzionalmente non magico"; per Gio questo coincide con "mai forzare".
- **Rinominare tutto da una versione all'altra** (Grasshopper 2: la memoria delle mani si rompe). https://provingground.io/2025/05/28/weekly-workflow-first-impressions-of-g2-alpha-from-a-long-time-grasshopper-user/

## 4) "Da dove viene questo valore?"

- **Houdini:** grassetto = diverso dal default; lo sfondo dice l'origine (verde chiave, blu animato, viola Python, arancio guidato da fuori); "View Dependencies" elenca chi dipende da chi; Ctrl+clic centrale = default. https://www.sidefx.com/docs/houdini/network/parms.html
- **TouchDesigner:** quattro modi per ogni valore: fisso (grigio), espressione (blu), da un altro nodo (verde), legato (viola). https://docs.derivative.ca/Parameter_Dialog
- **Cavalry:** un'icona gialla ← indica "guidato da", un'icona viola → indica "guida altri". Clic → elenco collegamenti e salto all'altro capo. https://cavalry.studio/docs/getting-started/key-concepts/connections/
- **Unity (copie di un modello):** valore cambiato nella copia = grassetto + barra blu; tasto destro → Applica al modello / Ripristina, per singolo valore. https://docs.unity.com/en-us/engine/6000.7/manual/working-with-gameobjects/prefabs/override/prefab-instance-overrides
- **Blender:** un rombo pieno o vuoto accanto al campo (chiave qui o altrove) e un'icona quando il valore è guidato. https://docs.blender.org/manual/en/4.1/interface/controls/buttons/decorators.html
- **Chrome DevTools:** sezioni "ereditato da…" e regole scavalcate barrate, con un link alla fonte. https://developer.chrome.com/docs/devtools/css/reference

**Proposta per hand:** accanto a ogni valore un segno piccolo e muto con quattro stati:
- *partenza dell'agente*
- *scelto da Gio* (grassetto)
- *ereditato dall'oggetto madre* (barra laterale)
- *guidato da una regola* (icona Valore: a caso, a turno…)

Clic sul segno → salti alla fonte. Tasto destro → ripristina questo valore. La Vista Provenienza a 7 colori resta spenta di base (regola 4).
