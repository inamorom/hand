# Brief comune degli artisti (composizioni astratte, 17/12)

Gio (artista visivo, non programmatore) ha chiesto: "do some random compositions ... I am less interested in flowers and more flower similar compositions ... have fun". Prima ancora, a cinque fiori riconoscibili (margherita, mughetto, rosa) ha risposto "non mi piacciono, falli più astratti" e "divertiti di più perlomeno". Quindi: GESTI ASTRATTI che ricordano i fiori (steli, corone, occhielli, viticci, scoppi, ventagli, catene) composti in prati, cascate, mazzi, campi. Niente soggetti botanici letterali. Nero su bianco, linea sola.

## Il motore (non modificarlo)
Repo in /home/user/hand, ramo già pronto (commit f026d5b). Motore: `src/core/grammatica/` (leggi `tipi.ts` per i cinque tipi: Linea, Gruppo di aperture, Giunto, Regola, Oggetto; `valore.ts` per i Valori: fisso, turno, ordine con grafico, passi, caso, tendenza; `passaggi.ts` per i passaggi registrati: allunga, piega (con grafico `lungo` e `spigoli`), di-lato, tremolio, tira-verso-un-lato, non-si-toccano). Esempi veri da copiare: `src/composition/disegni/pezzi.ts` (lineaPiegata, Puntino con corona), `corone.ts` (Anemone, Soffione, ritocchi con indirizzi tipo 'passaggi/allunga/di', 'aperture/corona/quante', 'regole/corona/cosa/...'), `fiori.ts` (Fiore a occhielli, Cascata, Fila di fiori: catene, giunti a spigolo, stacco), `nastro.ts` (pieghe del nastro, non-si-toccano). Importa con `import { fasce, grafico, type Libreria } from '../../../core/grammatica';` e `import { PEZZI, lineaPiegata } from '../pezzi';` (oppure riusa CORONE/FIORI/NASTRO da '../index' per pezzi già fatti). Il motore segnala ciò che non riesce in `problemi`: leggili, non nasconderli.

Regole fisse di Gio: unità mm, y verso l'alto; tutto 1:1 (la grandezza resta 1 a meno che tu non la scriva apposta come Valore, e allora dillo); scelta degli oggetti alle aperture anche a caso pesato o a turno (`cosa: {caso: [[...,peso]]}`, `{turno: [...]}`, `null` = salta).

## Il tuo lavoro
Scrivi SOLO il tuo file `src/composition/disegni/astratti/<tema>.ts` (crea la cartella se serve). Non toccare altri file del repo, non fare commit, non fare push. Esporta una `Libreria` col nome indicato nel tuo compito, con almeno 3 composizioni (oggetti radice) diverse, ognuna con un nome italiano breve e evocativo e un commento di una riga su com'è fatta. Ogni composizione deve essere una REGOLA (numeri più o meno a caso), non un disegno fisso: semi diversi = composizioni diverse della stessa famiglia. Inventa gesti nuovi (puoi fare linee nuove a mano con `forma: {punti: [...]}` o con `lineaPiegata`, nuove regole, annidamenti, catene con `volte`, ventagli con `ordine`).

Per vedere: dalla cartella /home/user/hand
  npx vite-node /mnt/project-files/composizioni-astratte/strumenti/foglio.ts -- /home/user/hand/src/composition/disegni/astratti/<tema>.ts <EXPORT> <Radice1,Radice2,...> a,b,c,d /mnt/project-files/composizioni-astratte/giro1/<tema>.png 420 "<titolo>"
Poi APRI il png con lo strumento Read e guardalo davvero: cerca grovigli illeggibili, parti che si accavallano male, linee tutte uguali, composizioni noiose o troppo piccole/sparse, errori. Correggi e rifai finché ti piace (almeno 2–3 giri tuoi). Tieni ogni composizione sotto ~1 s di calcolo.

/mnt/project-files è una cartella di rete: usa percorsi completi; scrivi solo i tuoi file lì dentro.

## Cosa riportare (corto, in italiano)
Per ogni composizione: nome, una riga su com'è fatta (che gesto, che regola), i semi più belli, cosa non funziona ancora. Il percorso del png finale e del tuo file .ts. Hai circa 15 minuti: consegna comunque qualcosa che gira.
