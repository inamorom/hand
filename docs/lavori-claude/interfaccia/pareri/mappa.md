# Parere: la pagina di prova "la mappa del disegno" (PR 7 + commit `ca752a3`, non pushato)

*17/12/2026. Ho aperto la pagina a 1440×900, gli 8 disegni, le 4 schede, e ho fatto un compito da zero; per confronto la pagina vecchia su `main`. Screenshot (non in git): `scratchpad/shots/mappa/`.*

## Cosa c'è (la mappa letta dalla pagina)

- **Mappa a nodi**: scatola = linea (banda nera) o oggetto (blu) con "×N copie"; porta verde = gruppo di aperture ("corona · 25 qui"); filo arancio = regola, a ventaglio coi pesi e "∅ niente"; rombo rosa = giunto; tratteggio blu = parte.
- **Disegno**: pallini numerati = aperture, rombi = giunti, tratteggio = costruzione. Clic su una linea: "hai toccato una copia di X, attaccata dalla regola R all'apertura n", con tre strade.
- **Scheda**, sezioni fisse per tipo: *Linea* (28 righe: Nome e misura · Forma · Passaggi · Lungo la linea · Aperture · Penna); *Gruppo* (17: quante, da, a, direzione… · Giunto primo gradino · Una sola apertura); *Regola* (21: Dove · Cosa · Come = giunto secondo gradino · Ritocchi · Una sola apertura = terzo gradino · Quante volte); *Oggetto* (13: Parti con ritocchi · Regole · Valori con un nome · Verso fuori). Il giunto non ha scheda sua.
- Ogni numero ha lo stesso controllo (fisso / a turno / per ordine / a passi, ± a caso, tendenza); ogni riga dice chi l'ha voluto, l'indirizzo e "alla partenza / scritto qui / ritoccato qui".

**Si legge dalla sola pagina?** In gran parte sì: per la prima volta tipi, variabili e collegamenti si vedono senza codice. Cede dove un valore è scritto in un posto e vale in un altro (problemi 2–4).

## Cosa funziona

- Cinque cose, un colore ciascuna, uguale ovunque; la mappa dice il vero (×14 copie, "25 qui", pesi 52/32/8/8 %).
- Il clic sulla copia ("chi ti ha messo qui, con quale regola, a quale apertura") è la risposta migliore a "in che modo si collegano le cose".
- Un solo controllo per ogni numero; grafici con continuità a ogni nodo e tratto (regola 3); nessuna riga sparisce.

## Problemi (dal più grave)

1. **Il disegno è la cosa più piccola.** Foglio 340×340 px su 1440×900 (≈9 %); testa 150 px; scheda della linea 4.288 px (6 schermate), regola 3.551. Pallini e rombi accesi di partenza coprono il soffione (`10_soffione.png`). È #89 alla lettera. Su `main` il disegno era grande e pulito (`40_main_prima.png`).
2. **Il valore che cambi non è quello che vale.** Scheda "corona di Puntino" (aperta dalla mappa): quante = 12; nel disegno sono 25 (ritocco nella parte di Anemone). Ho scritto 20: il disegno non cambia e la riga non lo dice (`08_quante_20_niente_cambia.png`). La precedenza si vede solo dopo aver toccato una copia.
3. **Il giunto non si raggiunge dal disegno.** Nell'anemone 0 rombi su 22 sono cliccabili: li coprono i pallini dei capi (misurato con `elementFromPoint`). E il giunto è sparso in tre schede come "primo/secondo/terzo gradino".
4. **"A attaccato a se stesso" è una trappola.** Nella scheda di Fiore A, "+ regola" offre "attacca Fiore A": con "fine" dà "troppi oggetti, mi fermo"; con un gruppo di 6 aperture il disegno sparisce e compare "Maximum call stack size exceeded". La strada che funziona (B contiene A e attacca A) non è detta.
5. **Effetti nascosti.** "+ oggetto" prende come parte la cosa scelta; se è scelto un gruppo, prende la prima della libreria (Puntino; `nodi.ts`). L'oggetto nuovo "non compare" finché non cambi "guardo"; intanto la testa dice ancora "Anemone" e "I numeri di «Anemone»" (`32_task_B_pari.png`).
6. **Il primo risultato non si vede.** Linea nuova dritta, giunto liscio, angolo 0: le copie attaccate stanno sopra la linea, il disegno resta una retta "60 × 0 mm". "A caso" parte con due voci uguali (A 50 % / A 50 %).
7. **Rumore da sviluppatore sempre acceso.** Indirizzo in monospace su ogni riga (su una linea dice "oggetto/nome"), badge "Gio #50 / agente / foto" visibili anche con "chi l'ha voluto" spento (contro la regola 4), parole come gradino, capo, ingombro, tendenza, Verso fuori.
8. "tutta" sulla cascata rende la mappa illeggibile (`11_cascata_tutta.png`).

**Il compito** (oggetto, attaccato a se stesso 1:1, nome, solo aperture pari, spessore col grafico e continuità, scelta a caso): riesce, ma servono **23 gesti** (con 5 scorrimenti della scheda) e **8 punti di confusione** (problemi 4–6, più: "su quale parte" parte da "tutte", l'etichetta da "fine", "+ punto" su un grafico piatto scrive solo i due capi). Le copie sono tutte 1:1 (30 mm) alle aperture 2, 4, 6: il modello regge; è la strada che manca.

## Cosa deve restare

Tutto "Cosa funziona", più: mappa e clic sul disegno che portano alla stessa scheda, chi l'ha voluto (a richiesta), annulla/ripeti, i problemi detti in rosso.

## Il modello in breve

1. **Linea**: l'unica con inchiostro. Forma (punti o famiglia/equazione) → Passaggi (Allunga, Piega col grafico "dove gira", Di lato, Tremolio) → Lungo la linea (spessore…) → Aperture → Penna.
2. **Gruppo di aperture**: punti con un'etichetta (inizio e fine ci sono sempre): quante, da–a %, direzione, irregolarità, attacchi. Non cambia la forma.
3. **Giunto**: come si attacca: continuità, stacco, distanza, angolo, morbidezza, continuità dei valori. Si scrive su gruppo < regola < singola apertura.
4. **Regola**: Dove (parte, etichetta, quali: tutte/pari/dispari/elenco) → Cosa (scelta, anche "niente") → Come (giunto) → Quante volte.
5. **Oggetto**: nome, parti (linee o oggetti, con posa e ritocchi), regole, grandezza 1 (mai più piccolo da solo), valori con un nome.
6. **Valore**: ogni numero è fisso / a turno / per ordine / a passi, più "± a caso"; ogni scelta fissa / a turno / per ordine / a caso coi pesi.
7. **Indirizzo e precedenza**: ogni variabile ha un indirizzo; vince il valore più vicino alla copia e sostituisce (penna → oggetto → regola → singola apertura).
8. **Copia**: ogni cosa sul foglio è copia di una voce della libreria e sa chi l'ha messa lì.

## 5 idee concrete

1. **Disegno al centro e grande**, mappa e scheda ai lati e richiudibili; pallini e rombi solo per la cosa scelta.
2. **"Vale qui" su ogni riga**, sempre: "nel disegno: 25, ritoccato da Anemone › parte puntino →", e prima di cambiare: "qui non cambierà niente".
3. **Il giunto ha la sua scheda**: clic sul rombo (sopra i pallini, area più grande) apre gruppo | regola | questa apertura affiancati, con il vincente segnato.
4. **Scheda con indice**: in cima una riga per sezione con i valori scritti, in parole come la frase della regola; clic per saltare. Le righe restano tutte; indirizzi e badge solo in "vista tecnica".
5. **Gesti guidati**: "attacca a se stesso" crea B = A + A già giusto (parte base, 1:1, ventaglio visibile), come su `main`; "+ oggetto" chiede cosa mettere dentro; "a caso" parte con l'oggetto + "niente"; la testa dice sempre "Stai guardando: B".
