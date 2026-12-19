# Giudizio OCCHIO · liberi.png (giro 1)

**Costellazione · 3/5 · migliore: b**
- Tieni: in b la catena si biforca e va in diagonale, con stelle grandi e piccole alternate. È l'unica cella che usa tutto il riquadro.
- Correzione 1: in a, in basso a destra, le stelle 3, 4 e 5 si ammucchiano (5 incroci, raggi infilati nei fili) e la coda verticale pende senza testa. Porta `nonSiToccano` a `margineMm 5, tentativi 40` e chiudi la catena con una `Stella grande`, non con un filo nudo.
- Correzione 2: c e d sono una fascia orizzontale piatta (43 e 82 mm di altezza su 113 e 149) con metà cella vuota. Dai più peso a `biforca`: `[['Filo',2],[null,2]]`, e porta `angolo caso 40` → 60.

**Ramo · 3/5 · migliore: d**
- Tieni: d ha tre biforcazioni leggibili, teste diverse e un tronco forte. La gerarchia tronco → rami → teste è chiara.
- Correzione 1: le teste `Testa morse` e `Testa scatto` sono puntini e zig-zag di 2–3 mm. Su un'asta di 60–80 mm si perdono: in b, in alto, il ramo destro finisce in uno scatto illeggibile; in c, in alto, ci sono puntini isolati. Allunga i loro pezzi (`Scatto` `allunga` 0.45 → 0.8; trattini della morse 0.7 → 1.2) invece di ingrandirli.
- Correzione 2: in c la `Testa nodo` a sinistra è una greca grande e pesante, sproporzionata rispetto alle altre teste. Nel Ramo togli 'Testa nodo' da `TESTE` oppure porta la sua `grandezza` a 0.18.

**Prato astratto · 3/5 · migliore: a**
- Tieni: in a le altezze sono ritmate e le teste respirano fra loro, con 0 incroci.
- Correzione 1: in c e d la `Testa nodo` diventa scarabocchi a ricciolo intrecciati agli steli (c: 4 incroci, d: 6 incroci nel centro). Peso della `Testa nodo` 1 → 0.3 nel Prato, `tentativi` 30 → 60.
- Correzione 2: in c ci sono due steli altissimi a sinistra e tutto il resto basso e affollato a destra. È uno squilibrio a caso, non voluto: con `irregolarita` 55 → 30 i piedi vanno meno a grumi, e dai agli steli un'altezza per posizione (non solo `caso 2.2`).

**Vortice · 4/5 · migliore: b**
- Tieni: in b pochi viticci lunghi girano con forza. È il gesto più vivo della riga.
- Correzione 1: a e d sono quasi la stessa immagine (girandola fitta e girandola a trattini, a colpo d'occhio uguali): c'è monotonia tra i semi. Rendi diversa la `Girandola a trattini` anche nella forma (`direzione` 560 → 300, raggi più radi).
- Correzione 2: il centro di a, c e d è polvere di puntini e trattini da meno di 1 mm, e i `semi` sparsi sembrano sporco. Porta il primo valore di `allunga` dei raggi da 0.15 a 0.3 e i semi a `[['Puntino',1],[null,3]]`.

**Vento · 2/5 · migliore: d**
- Tieni: d ha un ritmo pulito di fili, con 0 incroci e una curva d'altezza leggibile.
- Correzione 1: è una fascia bassa (29–34 mm di altezza su 83–98 mm di larghezza), quindi due terzi della cella sono vuoti e le quattro celle hanno la stessa sagoma. Alza la zolla (`allunga` posizione [0.45, 3.2] → [0.45, 5]) e variane il colmo da un seme all'altro.
- Correzione 2: la `Erba a trattini` sembra una linea rotta, quasi un difetto di rendering (archi tratteggiati in a e c). Peso 2 → 1. In b, al centro, il seme è un groviglio con 3 incroci: `distanza` 7 → 10.

**Fuochi · 3/5 · migliore: d**
- Tieni: in d gli scoppi stanno ad altezze diverse e uno domina in alto. C'è gerarchia e c'è aria.
- Correzione 1: in b e c tutti gli scoppi sono alla stessa quota e fanno una riga piatta di "pelosità": gli scoppietti sono insetti di 1–2 mm che si sommano in rumore (b ha 9 incroci). Porta `scoppietti` a `[['Scoppietto',1],['Puntino',1],[null,4]]` e `scia volte caso` 2 → 4, così le quote cambiano.
- Correzione 2: in a due soli fuochi ai lati lasciano un buco al centro, e le scie sono brevi rispetto agli scoppi. `quante` della terra con `fisso 3, caso 1` (minimo 3).

**Nastro fiorito · 1/5 · migliore: c**
- Tieni: in c, a destra, il nastro si apre in due anse ampie e leggibili.
- Correzione 1: gli incroci sono 15–28 per cella e il nastro diventa un groviglio, contro la regola #74 (a: 21, b: 28, d: 28). Le teste sono inghiottite dentro le anse: in a e b i ricci sono chiusi nei cappi; in d gli scatti stanno dentro il nodo di sinistra e la scintilla pende sotto, sola. Il `nonSiToccano` della composizione non riesce a fare il suo lavoro: prima rendi pulito il `Nastro` da solo, poi aggiungi le teste.
- Correzione 2: le teste vanno fuori dal nastro. Usa `angolo turno [90,-90]` con `caso` 50 → 15 e `Stelo corto` `allunga` 2.4 → 4, così lo stelo esce dall'ansa.

**Le 3 celle migliori del foglio:** 1. Costellazione b · 2. Fuochi d · 3. Ramo d.

**Cosa manca al foglio intero:** un rapporto chiaro fra una massa dominante e un vuoto voluto. Quasi ogni cella è una fascia orizzontale o un grumo centrale con teste di 1–3 mm tutte della stessa misura. Manca un gesto grande che regga la cella e faccia da scala ai gesti piccoli.
