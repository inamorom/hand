# Brief comune: cinque versioni dell'interfaccia unica di hand (17/12/2026)

## Cosa ha chiesto Gio (parole sue, oggi)
- "Get an opinion on everything and create several versions of the UI with the objective to make it more intuitive for the full developing full stack everything ... you have full control."
- "I want people that know nothing about what they're doing to be able to understand it, but I don't want to dumb it down. And I don't want you to rely too much on text explanation of the tools. I want them to be intuitive in how they are applied."
- "Then we can use the new tools to rebuild flowers as I described them to you before, and create new ones to test how it works and if it works well."
- A agy, oggi (#89): "di primo acchitto non è mai chiaro su cosa sto lavorando ci sono troppe cose gia esposte e non so dove andare a mettere le mani".
- #86: "dammi controllo diretto sui grafici ... controllo totale direttamente sul segno".
- #84: "never force me into anything" (scelte sempre esplicite). #88: computer, Annulla/Ripeti sì.
- 16/12 (pagina dell'anemone): "quello a nodi mi sembra l'ideale ma anche il click sul disegno non mi dispiace ... non riesco a capire che valori hai deciso di valorizzare in che modo si collegano le cose vorrei ci fosse una logica ferrea su quali variabili gestire e come e dove".
- Sempre: parametrizzare tutto fino a "rompere" (#43); continuità per nodo e per tratto in OGNI editor di grafici (#30, CLAUDE.md regola 3); zoom (#29); 1:1 nelle ripetizioni (#50); scelta a caso dell'oggetto alla connessione (#57); bianco e nero astratto ora (#23); vista "chi l'ha voluto" a colori attivabile, spenta di base (regola 4). Fiori inventati: "non mi piacciono falli più astratti", "divertiti di più" (gesti astratti e gioco, non botanica letterale).

## Principi (uguali per tutte le versioni)
1. **Sai sempre su cosa lavori.** Una cosa sola è "in mano": è evidenziata sul disegno e ha il suo nome ben visibile; il resto si fa da parte (più chiaro, non nascosto).
2. **Le mani vanno sul segno.** Ogni variabile che ha un posto sul disegno ha una maniglia sul disegno (lunghezza, angolo, quanto gira, aperture, direzione, spessore lungo la linea). I grafici lungo la linea si vedono anche SULLA linea.
3. **Mostrare invece di spiegare.** Passando sopra un comando si accende sul disegno la parte che cambia (e viceversa). Anteprime fantasma delle alternative (passo sopra "spigolo" e vedo il risultato prima di cliccare). Icone e miniature vive invece di frasi. Testo solo per i nomi; niente paragrafi di istruzioni.
4. **Una logica ferrea.** Le cinque cose della grammatica (linea, gruppo di aperture, giunto, regola, oggetto) hanno sempre lo stesso colore, la stessa forma e le stesse sezioni nello stesso ordine. Lo stesso tipo di variabile si cambia sempre con lo stesso controllo (il Valore: fisso, a turno, per ordine, a passi, ± a caso). La fonte unica è `src/prove/modello.ts`: le versioni cambiano COME ci si arriva, non CHE COSA si regola.
5. **Niente di tolto.** Chiaro non vuol dire meno controlli: tutto ciò che Gio ha chiesto resta raggiungibile, un livello più in là se serve (si apre dal disegno o dalla cosa, mai cancellato). Ciò che è valore di partenza scelto dall'agente si riconosce.
6. **Tutta la catena in un posto solo:** Linea → Oggetto → Scena → Tratto (penna, carta) → Uscita (SVG/PNG). La penna è un modo di guardare lo stesso disegno, non un'altra app.
7. **Mai forzare.** Ogni automatismo si può spegnere o sostituire con una scelta a mano. Annulla/Ripeti sempre (Ctrl+Z / Ctrl+Maiusc+Z). Zoom e pan sempre.
8. Computer prima di tutto, 1440×900. Carta bianca, inchiostro nero `#111214`. Testo ≥ 12 px, in italiano semplice. Nessun URL esterno (tutto offline).

## Le cinque versioni
- **Foglio**: il disegno occupa tutto. Tocchi una cosa e i suoi comandi compaiono accanto, come una schedina che galleggia vicino al segno; le maniglie sono sul segno. Barra minima di strumenti (penna, scena, uscita) ai bordi. Modello: Figma/Procreate.
- **Nodi**: la mappa a nodi è il centro (l'ideale di Gio). Ogni nodo è una delle cinque cose, con la sua miniatura viva del pezzo di disegno che produce; i fili sono i giunti. Il disegno grande accanto, collegato nei due sensi. Si legge come Scratch, potente come Grasshopper.
- **Banco**: cinque banchi in fila in alto (Linea, Oggetto, Scena, Tratto, Uscita), ognuno con la miniatura del suo risultato, così si vede il flusso dal vettore al raster (#44). Sei su un banco alla volta: solo i suoi attrezzi sono fuori.
- **Albero**: a sinistra le cose con un nome, una dentro l'altra (A dentro B dentro C, i fiori fatti di pezzi), al centro il disegno, a destra la scheda della cosa scelta in sezioni fisse. Modello: Blender/Glyphs/Houdini.
- **Lente**: un solo foglio infinito; lo zoom è il modo di scendere di livello: da lontano la scena, avvicinandoti a un fiore compaiono le sue regole e i nodi disegnati sopra il fiore stesso, avvicinandoti a una linea compaiono il suo grafico e le maniglie, ancora più vicino l'inchiostro vero della penna. Unisce nodi e clic sul disegno.

## Il compito che ogni versione deve far fare (si prova con Playwright e si conta)
1. Aprire uno dei disegni di Gio (`DISEGNI` in `src/composition/disegni/`) e capire subito su cosa si lavora.
2. Scegliere sul disegno una linea, un gruppo di aperture, un giunto, una regola, un oggetto; cambiarne i valori e vederlo subito.
3. Forma di una linea: a punti, oppure da una regola dal punto di partenza (le famiglie del registro delle curve, compresi gli 8 paradigmi della spina di PR 8: `Forma = { famiglia, parametri }`).
4. Un valore lungo la linea (spessore) con un grafico, continuità a ogni nodo e tra i nodi (step/C0/C1/C2; per tratto auto/linear/smooth/step).
5. Attaccare un oggetto a se stesso in 1:1, solo alle aperture pari, con scelta a caso dell'oggetto alla connessione; dare un nome.
6. Cambiare seme e variazione tra le copie.
7. Scegliere una penna vera fra le 30 e una carta, e vedere il tratto raster sullo stesso disegno.
8. Esportare SVG (e PNG se possibile).
9. Annulla/Ripeti, zoom.
10. **Ricostruire un fiore di Gio come lui lo descrive** (regola A: stelo → nodo → occhiello → nodo → giro; regola B: linea lunga → stacco → puntino → tre baffi; vedi `src/composition/disegni/fiori.ts`) e **inventarne uno nuovo astratto** usando la versione; salvarlo come dati nella cartella della versione.
