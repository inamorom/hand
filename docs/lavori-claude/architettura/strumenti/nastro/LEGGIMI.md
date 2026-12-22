# Strumenti del nastro (foto 23.14_#2)

Ordine dei passi, dalla foto al file `src/prove/grammatica/disegni/nastro.ts`:

1. `traccia.py`: punti messi a occhio lungo il nastro; ogni punto scivola sul centro del tratto scuro. Esce `traccia.json` (pixel della foto).
2. `profilo.py`: direzione e curvatura lungo la linea, in mm (scala stimata 4,5 px per mm). Esce `profilo.json`.
3. `pezzi.py <fasce> <tagli> <nomi>`: taglia ai nodi e misura ogni pezzo (lunghezza, gradi, grafico a fasce). Una "s" dopo il numero dice che il nodo è uno spigolo. Tagli usati: `0,50,135,245,392,476,528,614,692.4s,752,850,889`, 24 fasce.
4. `scrivi.py [agg] [angolo dello spigolo]`: scrive `nastro.ts` da `modello.ts` (la regola è scritta lì) e dalle misure.
5. `../aggiusta-nastro.ts`: ritocca lunghezza e gradi di ogni pezzo con il prototipo stesso; esce `aggiustati.json`, poi si rilancia `scrivi.py agg 143`.
6. `../tavola7.ts` e `../scatta.mjs`: la tavola.

I percorsi dentro gli script puntano a una cartella di lavoro che può sparire: vanno aggiornati prima di rilanciarli.
