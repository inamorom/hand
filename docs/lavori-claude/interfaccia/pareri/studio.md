# Parere sullo Studio (index.html, `main` @ 99fa02a, 17/12/2026)

Provato a 1440×900 nel browser. Le immagini sono in `scratchpad/shots/studio/` (nomi tra parentesi).

## Cosa c'è (la mappa)

In alto ci sono due barre che restano sempre visibili: le 6 schede e la barra della **carta** (tipo, tono, Black on White, Tooth, Roughness, Absorbency). Sono 19 controlli fissi, presenti anche nelle pagine dove si legge soltanto.

| Scheda | Che cosa è | Controlli visibili all'apertura |
|---|---|---|
| Tratto Lab | si lavora: penna + una linea + grafici | 114 nella pagina, 58 nel primo schermo (`01`) |
| 30-Engine Atlas | catalogo da guardare: 30 penne affiancate | 66 (`02`) |
| Proposals (A–E) | testo da leggere | 55 (`03`) |
| Calligraphy | si lavora: scrittura corsiva | 57 (`04`) |
| Compositions | si lavora: scena | 51 (`05`) |
| Notes & Calibration | documento e tabelle | 55 (`06`) |

Le cose che esistono sono queste: **carta**, **penna** (30, ognuna con fino a 60 parametri), **linea** (gesto preimpostato oppure a mano libera, Hobby o Catmull-Rom), **grafico lungo la linea** (Width, Tilt, Pressure, Azimuth, Speed, Wetness, con nodi, continuità e catena J1/J2), **vista** (zoom, sovrapposizioni), **esporta**. Non c'è un posto che mostri come queste cose sono collegate tra loro.

## Cosa funziona

- Il **grafico** fa quello che hai chiesto in `#26`/`#30`. Ogni nodo ha Step/C0/C1/C2, ogni tratto ha Auto/Linear/Smooth/Step, e c'è "All Points". Trascinare un nodo cambia davvero lo spessore (`12`). Passare a C0 dà subito l'angolo vivo (`13`).
- La **catena di 3 tratti** ha i giunti J1/J2 con la continuità e mostra i salti in numeri (`15b`).
- **"Overlay on Line"** disegna il grafico sopra la linea (`14`).
- Lo **zoom** 1–8× ha un righello in mm (`16`).
- **Break the Pen** sblocca i limiti e lo dice in rosso (`18`). **Show All Params** arriva a 60 parametri su 60 (`17`).
- La **mano libera** funziona al primo colpo. Con l'Apple Pencil si attiva da sola (`21`).
- Dall'Atlas, **"Inspect in Lab →"** porta la penna nel laboratorio. Il **confronto A/B** e il **bianco e nero** di serie funzionano.
- La **vista Provenance** colora i blocchi e spiega il motivo in italiano (`22`).

## Problemi (dal più grave)

1. **Non si capisce su cosa stai lavorando** (`#89`). Tre schede servono a lavorare e tre a leggere, ma sembrano tutte uguali. Nessun punto della pagina dice "stai lavorando su: Woody Dry, questa linea, questa carta". Nel primo schermo del Tratto Lab ci sono 58 controlli, tutti con lo stesso peso (`01`).
2. **La stessa variabile vive in più posti** (manca la "logica ferrea").
   - Carta: "Tooth" in alto e "Paper Grain Scale" nel pannello della penna. "Paper" in alto e "Paper Substrate (Pen Override)".
   - Spessore: Base/Min/Max Width a sinistra e "Width ×" nel grafico.
   - Inclinazione: "Tilt" nel grafico e "Woody Tilt" tra i parametri. Lo stesso per l'acqua ("Wetness" e "Wet Water") e per la pressione ("Pressure" e "Pressure Sensitivity").
   - Due bottoni quasi uguali: "Break the Pen (Unnatural)" e "Mutate / Break".
   - La penna si sceglie tre volte in tre schede, e le tre scelte non si parlano.
3. **Il grafico e il segno sono separati** (`#86`, "controllo totale direttamente sul segno").
   - Su uno schermo da 900 px il grafico parte da circa 1000 px. Quando lo vedi, la linea è tagliata in alto (`11`).
   - Sulla tela non si può prendere né un punto della linea né un nodo del grafico: il disegno sopra la linea si può solo guardare.
   - "3-Segment Chain" sostituisce la tua linea con una linea dimostrativa fissa (`15`).
4. **Gergo e codice nelle etichette.** Alcuni esempi: "Arc-Length PCHIP · C2 Tridiagonal", "Kinematics Heatmap", "Fold Clamps", "LER RMS", "Desktop Pointer · Plamondon", "Bake to Knots", "Decoupled Division Dots (dividePureSpine)", "calt 4-Slot Cycle", e la sigla "2S 3H" nelle Notes, che non viene spiegata. La descrizione del Woody parla di "Rudolf directional wax smearing … Kubelka-Munk cobalt compression" (`10`). La continuità si chiama Step/C0/C1/C2 nel grafico e G0/G1/C1/G2 in Calligraphy e Compositions. Inglese e italiano sono mescolati.
5. **"Show All Params" mostra tutte le famiglie insieme.** Ci sono 76 cursori e la pagina diventa alta 4804 px. Sul Woody compaiono anche "Ballpoint Turn Globs", i pennini e il tratteggio, che su quella penna non fanno nulla. Solo l'evidenziazione lo fa capire (`17`).
6. **Nessun Annulla/Ripeti** (in `src/studio` non c'è nessun undo), anche se l'hai chiesto in `#88`. Non si può nemmeno salvare. "Mutate" sul Woody ha prodotto una macchia nera e ci ha messo 7,9 s a disegnarla. Per tornare indietro c'è solo "Reset" (`19`).
7. **Compositions mostra controlli che non riguardano la scena.** Sullo studio astratto compaiono "Plant Count (Meadow)" e "Non-Overlap Flower Head Solver". Le penne "Primary/Accent" non sono quelle disegnate, a meno di attivare un'altra casella (`05_full`).
8. **I color-code sono tre.** Accendere Provenance sposta tutto in basso di circa 85 px, contro la regola 4 (`22`). Colora solo i blocchi, non i singoli cursori. Atlas, Proposals e Notes hanno inoltre etichette proprie sempre accese ("YOURS/PROPOSED/OPINION?", "manufacturer/hypothesis", "2S 3H").
9. **"Export SVG" su una penna raster** produce un file da 15 MB con dentro un'unica immagine, non vettori. L'etichetta non lo dice.
10. **Lentezza e risposte vuote.** Cambiare penna richiede circa 2,7 s, lo zoom 4× circa 1 s. Il confronto A/B si apre con la stessa penna da tutte e due le parti, quindi le due immagini sono identiche (`23`).

## Cosa deve restare

Tutti e 60 i parametri e il Break, le 30 penne, le 5 carte e i 5 toni. Il grafico con continuità per nodo, per tratto e per giunto. Overlay, zoom, mano libera e Apple Pencil, A/B, la vista Provenance spenta di serie, il bianco e nero di serie, l'Atlas con il passaggio al Lab, Calligraphy e Compositions. Si cambia il modo di mostrarli, non si toglie niente.

## 5 idee concrete

1. **Separare "lavorare" da "consultare".**
   - Tre spazi di lavoro: Segno e penna, Scrittura, Scena.
   - Una "Biblioteca" a cassetto per Atlas, Proposals e Notes.
   - In alto una riga fissa: *"Stai lavorando su: Woody Dry · linea S-Sweep · carta Cold-press bianca"*. Ogni parola si clicca e porta al posto dove si cambia.
2. **Ogni variabile ha una sola casa, e la casa è l'oggetto.**
   - Una piccola catena a nodi in alto (Carta → Penna → Linea → Grafici → Esporta) fa da mappa e da menu insieme. È lo stile a nodi che preferisci.
   - Clicchi un nodo e a destra compaiono solo le sue variabili.
   - Le copie si uniscono: Tooth = Grain, una sola carta, una sola larghezza.
   - Dove una variabile compare anche altrove resta un link "si cambia qui".
3. **Grafico e segno nello stesso schermo.**
   - La tela e il grafico si vedono insieme a 900 px.
   - I punti della linea e i nodi del grafico si trascinano anche direttamente sulla linea.
   - Selezionare un nodo nel grafico illumina lo stesso punto sulla linea, e viceversa.
   - La catena con J1/J2 si fa sui tratti che hai disegnato tu, non su una demo.
4. **Parametri a strati, mai nascosti.** Per ogni penna tre livelli, con una casella di ricerca:
   - "Essenziali" (5–8);
   - "Tutti di questa penna";
   - "Rompi": fuori dai limiti, più "prendi in prestito da altre penne".

   Le etichette sono in italiano semplice, con il nome tecnico piccolo sotto. La continuità ha un solo nome dappertutto.
5. **Sicurezza e onestà.**
   - Annulla/Ripeti (Ctrl+Z) e "salva versione".
   - "Mutate" mostra prima e dopo affiancati.
   - Un solo menu Esporta, con nomi veri ("SVG vettoriale" oppure "SVG con immagine").
   - Un solo color-code (Provenance) che non sposta la pagina e arriva fino al singolo cursore.
