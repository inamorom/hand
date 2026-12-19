# Composizioni casuali: brief comune per artisti e giudici (17/12/2026)

Gio (artista visivo, non sviluppatore) ha chiesto: "Also do some random compositions. ... have a cycle of judge and artist.
I am less interested in flowers and more flower similar compositions, and the ribbon one, I really want you to try it out
and then compose the flowers themselves, have fun."
Prima (16/12) su fiori inventati riconoscibili (margherita, mughetto, rosa): "non mi piacciono falli più astratti",
"divertiti di più perlomeno". Vuole GESTI ASTRATTI e gioco, non botanica letterale.

La regola del nastro detta da Gio (#74 in INTENTO.md): "La regola del nastro è che non si intersecano le linee molto.
C'è una spazialità, una sorta di offset tra le linee ben ragionato. Meno l'ordine specifico delle piegature, che in
realtà è randomico." Nel motore: le 9 pieghe misurate sulla sua foto ('Occhiello 1 (ricalco)' … 'Occhiello 9 (ricalco)'),
scelte a caso, specchiate a caso, `nonSiToccano` (le linee tengono 4 mm), `arrivaA` verso le tappe di una "Strada"
senza inchiostro, giunto a spigolo 1 volta su 9.

## Il motore (prototipo, ramo claude/project-thread-e6ze4g, repo /home/user/hand)
- Tipi: src/prove/grammatica/tipi.ts (Linea, Oggetto, Regola, Giunto, Valore: fisso/turno/ordine/caso…,
  `nonSiToccano`, `arrivaA`). Valutatore: valuta.ts (`valuta(lib, radice, seme)`). NON modificare il motore.
- Esempi da imitare: disegni/nastro.ts (la regola del nastro, in fondo), disegni/inventati.ts (Nodo, Saetta, Scoppio,
  Morse, Due ricci: gesti astratti), disegni/corone.ts (puntino con corona, anemone, soffione), disegni/prato.ts,
  disegni/fiori.ts, disegni/pezzi.ts (`lineaPiegata(nome, allunga, gradi, fasce([...]))`, `fasce`).
- Indirizzi dei ritocchi: 'passaggi/allunga/di', 'passaggi/piega/gradi', 'oggetto/grandezza', 'oggetto/specchiato',
  'parte/<id>/<indirizzo>'. Unità mm e gradi, y verso l'alto. Scala 1:1 di partenza (regola 7 di CLAUDE.md).
- Solo pezzi della grammatica: linea, aperture, giunto, regola, oggetto. Niente geometria scritta a mano fuori dal motore.

## Come rendere
cd /home/user/hand && npx vite-node /mnt/project-files/composizioni/strumenti/foglio.ts -- giochi/<file>.ts <EXPORT> "<Radice1>,<Radice2>" a,b,c,d <uscita.png> "<titolo>"
Righe = oggetti, colonne = semi. Sotto ogni cella: misure, linee, incroci, avvisi. Guarda il PNG con lo strumento Read.

## Regole
- Inchiostro nero #111214 su bianco, penna fine (il renderer è già così). Monocromo.
- Ognuno scrive SOLO il suo file in src/prove/grammatica/disegni/giochi/ e le sue immagini in /mnt/project-files/composizioni/giroN/.
- /mnt/project-files è una cartella di rete: rileggi un file condiviso prima di cambiarlo; niente ricerche su tutta la cartella.
- Niente git commit/push (lo fa la guida). Niente modifiche a UI (src/studio, src/prove/*.ts fuori da grammatica/disegni/giochi).
- Ogni composizione ha un nome corto italiano e un commento di 1–2 righe: che gesto è, quale pezzo di Gio usa.
