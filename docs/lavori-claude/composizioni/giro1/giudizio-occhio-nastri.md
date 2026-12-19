# Giudizio OCCHIO · Nastri, giro 1 (17/12)

Riferimento: "Nastro ricalcato" (prova-nastro.png, riga sotto), 175×84 mm, 13 incroci. Lì gli incroci ci sono, ma
sono **a catena**: ogni occhiello ovale si sovrappone una volta al vicino, come in corsivo, tutti inclinati dalla
stessa parte, di grandezza simile; la coda scende netta. Nel giro 1 gli incroci sono **a nodo**: tre o quattro
linee nello stesso punto. Molte pieghe sono rettangoli arrotondati (i Gomiti) girati in ogni direzione, quindi
l'inclinazione comune della mano di Gio si perde.
Nota sul foglio: ogni cella è adattata alla sua misura, quindi Ricamo (68 mm) e Chiocciola (~100 mm) sembrano fatti
con una penna più grossa di In giro e Cascata (~220 mm). Le righe non si confrontano a occhio (è lo strumento foglio.ts, non l'artista).

## In giro · 3/5 · migliore: seme d
- Da tenere: in d gli occhielli sono distanziati e vari, il bianco tra le pieghe respira; si legge come una passeggiata.
- Prova: seme b, al centro (le pieghe 3–5) ci sono tre occhielli uno dentro l'altro, un nodo; seme a finisce con un'asta
  verticale secca in alto a destra; il nastro sale in diagonale e lascia vuota metà cella in basso a destra.
- Correzioni: `margineMm 5`, `tentativi 24`; `versoStrada 0` (invece di −12) perché la salita dell'ingresso basta.

## Chiocciola · 2/5 · migliore: seme d
- Da tenere: il contrasto tra le anse grandi in basso e quelle piccole verso il centro (seme b).
- Prova: la chiocciola non si legge in nessun seme. In a, a metà altezza a sinistra, ci sono tre rettangoli impilati
  (scarabocchio); in b c'è un grappolo di 6 occhielli in alto (20 incroci); in c un'estremità libera dentro la massa.
  Le pieghe sono troppo grandi per il passo della spirale, quindi un giro copre l'altro.
- Correzioni: `grandezza posizione [[0,0.45],[1,0.25]]` oppure `Strada a chiocciola` con `allunga 42`; `volte 12`.

## Attorno al vuoto · 3/5 · migliore: seme c
- Da tenere: in c il vuoto centrale c'è davvero e la corona ha un bel peso.
- Prova: in a e b il vuoto è invaso: l'ingresso sale dentro l'anello e ci sono capi liberi in mezzo (a: un capo al centro;
  b: due capi a metà altezza). A grandezza 0.72 le pieghe sono troppo grandi per un anello di 40 mm.
- Correzioni: `grandezza 0.5` oppure anello più largo (`Strada ad anello` `allunga 32`); `angoloIngresso` che arrivi da fuori.

## Due nastri · 3/5 · migliore: seme b
- Da tenere: in b ci sono due file di occhielli tondi e regolari, le più vicine al corsivo del ricalco.
- Prova: in a e d i due nastri si toccano a metà (in a un occhiello del nastro alto scende dentro quello basso);
  c è pulito ma è un meandro di U rettangolari, monotono. I due nastri hanno la stessa grandezza, quindi sembrano gemelli.
- Correzioni: le strade a 55 mm invece di 44; grandezze diverse (sopra `0.45`, sotto `0.6`).

## Respiro · 4/5 · migliore: seme d
- Da tenere: in d si vede bene il piccolo, poi il grande, poi il piccolo; è la cella con più gerarchia del foglio.
- Prova: in a l'inizio è un groviglio di 4–5 occhielli piccoli uno sull'altro; in b e c ci sono cerchietti di 1–2 mm
  (puntini, non pieghe); c al centro sovrappone un rettangolo grande e un cerchio.
- Correzioni: `grandezza posizione [[0,0.5],[0.5,1.15],[1,0.5]]`; tappe `quante 3` ai due capi.

## Cascata · 3/5 · migliore: seme b
- Da tenere: in b la caduta ha peso, con occhielli grandi in fondo; a è leggera (6 incroci).
- Prova: i quattro semi hanno la stessa sagoma (una banda diagonale identica); con spigoli 1 su 3 i Gomiti fanno una
  scaletta; in c in basso c'è un nodo di tre occhielli. Lo zig-zag della strada è troppo stretto e le pieghe si impilano in colonna.
- Correzioni: `Strada a cascata` più ampia (`allunga 32`), `versoStrada` con un po' di caso (±20°); `spigoli [4,1]`.

## Punte · 3/5 · migliore: seme b
- Da tenere: b è arioso, 5 incroci, e le punte a "<" in fondo si leggono.
- Prova: altrove le punte a 128° sembrano piccole pieghe, non il triangolo della foto; in c due occhielli grandi
  si sovrappongono al centro; in a la coda si avvolge sull'ultima piega.
- Correzioni: `punta 110`; coda `0.5`.

## Ricamo · 2/5 · migliore: seme c
- Da tenere: c ha un ritmo da punto di ricamo e i capi sono chiari.
- Prova: 15 incroci in 30 mm di altezza (a, b, d): è un nodo. In a al centro tre anse si accavallano; in d la massa
  a destra è un groviglio. Il margine di 2 mm a questa scala non si vede.
- Correzioni: `volte 9`, `margineMm 2.5`, `tentativi 32`.

## Le 3 celle migliori
1. Respiro d  2. Due nastri b  3. In giro d

**Cosa manca al foglio:** la mano di Gio. Nel ricalco gli occhielli sono ovali, inclinati dalla stessa parte e
sovrapposti a catena. Qui `oggetto/specchiato` 50/50 e `angolo caso 20` li fanno girare in ogni verso e i Gomiti
squadrati prevalgono. Proposta: specchiato con pesi `[[true,1],[false,4]]`, `angolo caso 8`, più peso agli Occhielli
che ai Gomiti in `PIEGHE_A_CASO`.
