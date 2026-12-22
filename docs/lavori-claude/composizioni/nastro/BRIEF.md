# Brief comune agli artisti (nastri)

Progetto: repo /home/user/hand, ramo già pronto (NON fare git commit/push, NON cambiare ramo). Gio è un artista: vuole composizioni astratte, divertenti, NON fiori botanici riconoscibili ("non mi piacciono, falli più astratti", "divertiti di più"). Oggi ha detto: "I am less interested in flowers and more flower similar compositions, and the ribbon one, I really want you to try it out and then compose the flowers themselves, have fun."

La regola del nastro detta da Gio (INTENTO.md #74): "La regola del nastro è che non si intersecano le linee molto. C'è una spazialità, una sorta di offset tra le linee ben ragionato. Meno l'ordine specifico delle piegature, che in realtà è randomico."

Il motore (prototipo): src/prove/grammatica/ — tipi in tipi.ts (Linea, Oggetto, Regola, Parte, Valore {fisso, turno, posizione, caso, ...}, Scelta, nonSiToccano, arrivaA), valutazione in valuta.ts. Disegni come dati in src/prove/grammatica/disegni/: LEGGI PRIMA nastro.ts (soprattutto la "Strada" e l'oggetto "Nastro" con arrivaA + nonSiToccano), pezzi.ts (lineaPiegata, fasce), inventati.ts (fiori astratti: Nodo, Saetta, Scoppio, Morse, Due ricci — esempi di come comporre), corone.ts (Puntino, corone). Spiegazione lunga: /mnt/project-files/architettura/logica.md (leggi solo se serve).

REGOLE:
- Scrivi SOLO il tuo file src/prove/grammatica/disegni/giochi/<tuo-file>.ts (export di una Libreria, puoi fare ...NASTRO, ...INVENTATI ecc.). NON toccare i file del motore né gli altri disegni (altri artisti lavorano in parallelo). Se il motore non sa fare una cosa, aggirala con i dati e scrivilo nel resoconto.
- Rendi con (dalla cartella /home/user/hand):
  npx vite-node /tmp/claude-0/nas/foglio.ts -- giochi/<tuo-file>.ts <EXPORT> <Radice1,Radice2,...> <semi es. a,b,c,d> <uscita.png> "<titolo>"
  (il modulo è relativo a src/prove/grammatica/disegni/). Stampa misure, numero di incroci e avvisi.
- GUARDA SEMPRE le tue immagini con lo strumento Read (regola 5 di Gio: mai fidarsi dei numeri da soli). Nero su bianco. Cerca: linee che si incrociano troppo (contro #74), grovigli, cose tagliate, tutto uguale tra i semi, troppo "fiore vero".
- Fai almeno 4-6 composizioni diverse (radici), ognuna su 4 semi. Varietà tra i semi ma riconoscibile la regola. Scarta quelle brutte da solo.
- Nomi delle radici in italiano semplice e corti (es. "Rosa di nastri"), commenti in italiano semplice che dicono il perché.
- Tempo: hai circa 15 minuti per il primo giro. Poi ti arriveranno i pareri dei giudici e farai un secondo giro.
- Resoconto finale (corto, in italiano): percorso del file .ts, percorsi dei PNG finali, per ogni radice una riga su cosa fa e cosa ti piace/non piace, limiti del motore incontrati.
