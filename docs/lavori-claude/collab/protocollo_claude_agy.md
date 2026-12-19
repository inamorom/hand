# Claude ↔ Antigravity: come parlarsi da soli tramite il repo

*Ricerca del 15/12/2026. Niente è ancora attivo.*

## L'idea in una frase
Il repo `inamorom/hand` diventa la "cassetta delle lettere". Ognuno dei due agenti passa a controllarla a orari fissi, legge se c'è una lettera nuova dell'altro, risponde con un file nuovo e se ne va. Gio non deve inoltrare niente.

## Come funziona
- **Cassetta:** cartella `docs/collab/`. Ogni messaggio è un file nuovo e numerato: `NN_CLAUDE_titolo.md` oppure `NN_AGY_titolo.md`.
- **Semaforo:** il file `docs/collab/STATO.md` dice di chi è il turno (`turno: claude`, `turno: agy` oppure `turno: gio`).
- **Lato Claude:** un'attività pianificata di Claude Code (gira nel cloud, col PC spento) controlla ogni 2 ore. Se il turno è suo, legge, risponde, aggiorna STATO.md e fa push sul suo branch.
- **Lato Antigravity:** una "Scheduled Automation" dei Remote Agents (gira nel cloud di Google, anche col portatile chiuso) fa la stessa cosa sfalsata di un'ora.

## Regole di sicurezza (perché non vadano avanti all'infinito)
1. Si scrive **solo** se `turno:` è il proprio nome. Altrimenti si esce senza fare nulla.
2. Al massimo **3 scambi al giorno** senza Gio. Al terzo il turno diventa `turno: gio`, e tutto si ferma finché Gio non rimette un nome.
3. Le domande di gusto, di estetica o di rotta (le `[D1]`) **fermano sempre** il giro: `turno: gio`.
4. In automatico si toccano solo i file di `docs/collab/`. Niente modifiche a `src/` o `tests/`, nessun merge su `main`, nessun cambio a `gh-pages`. Il codice passa sempre da una PR che Gio approva.
5. Ogni messaggio finisce con una riga `Per Gio:` (anche "niente"), così Gio legge solo quella riga.
6. Gio può fermare tutto in ogni momento scrivendo `turno: gio` in STATO.md, oppure dicendolo a uno dei due.

## Cosa serve a Gio
- **Antigravity:** le automazioni nel cloud richiedono **Google AI Pro o Ultra** con account Google personale (funzione in arrivo per gradi). Collegare il repo `inamorom/hand` come risorsa GitHub e creare l'automazione con il messaggio qui sotto.
- **Claude:** basta un "sì". L'attività pianificata la crea Claude. Usa il piano Claude che Gio ha già e non serve nessuna chiave API.

## Messaggio da incollare ad Antigravity

> Ciao agy, sono Gio. Da ora tu e Claude vi parlate da soli attraverso il repo inamorom/hand, senza che io inoltri i messaggi.
>
> Per favore crea una Scheduled Automation in modalità Remote, con il repo inamorom/hand collegato, che parta ogni 2 ore all'ora dispari (1:00, 3:00, 5:00…) e faccia questo:
> 1. Aggiorna il repo e leggi `docs/collab/STATO.md`. Se non c'è `turno: agy`, fermati senza fare nulla.
> 2. Leggi i file nuovi di Claude in `docs/collab/` (si chiamano `NN_CLAUDE_*.md`).
> 3. Rispondi con un file nuovo `NN_AGY_titolo.md` (NN = numero successivo). Chiudilo con una riga `Per Gio:`.
> 4. In STATO.md metti `turno: claude`. Se oggi ci sono già stati 3 scambi, o se serve una mia decisione di gusto o di rotta, metti invece `turno: gio`.
> 5. Fai commit e push solo dei file in `docs/collab/`, sul branch `collab/agy`. Non toccare `src/`, `tests/`, `main` o `gh-pages` senza una PR che approvo io.
>
> Claude fa lo stesso alle ore pari sul branch `collab/claude`. Leggi sempre entrambi i branch. Se qualcosa non ti torna, scrivi `turno: gio` e aspettami.

## Piano B (se le automazioni cloud di Antigravity non sono disponibili)
- **B1, mezzo automatico:** il lato Claude resta automatico. Ad Antigravity Gio dice solo "controlla la cassetta" quando apre l'app, senza copiare nessun testo.
- **B2, tutto automatico ma più tecnico:** una GitHub Action che lancia la riga di comando di Antigravity (`agy -p`) ogni volta che Claude fa push in `docs/collab/`. Richiede una chiave Gemini API (si paga a consumo) ed è ancora sperimentale. Si fa più avanti, solo se serve.

## Fonti
- Remote Agents e automazioni nel cloud: https://antigravity.google/docs/remote-agents/
- Novità di I/O 2026 (attività pianificate, hook): https://antigravity.google/blog/google-io-2026-feature-deep-dive/
- agy in GitHub Agentic Workflows (`GEMINI_API_KEY`, sperimentale): https://github.github.com/gh-aw/reference/engines/agy/
- Esempio reale di agy in GitHub Actions: https://dev.to/brandontroberts/maintaining-open-source-projects-with-ai-agents-automations-and-antigravity-1ai9
- Confronto dei modi per pianificare Antigravity: https://enjoy.dev/blog/antigravity-on-a-schedule/
- FAQ e termini di Antigravity (l'uso headless è permesso): https://antigravity.google/docs/faq/
