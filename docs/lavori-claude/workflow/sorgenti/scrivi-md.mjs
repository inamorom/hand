// node scrivi-md.mjs  →  ../mappa-decisioni.md
import {writeFileSync} from 'node:fs'; import {FASI,MAPPA,SEMPRE} from './mappa.mjs';
const chi=c=>c.map(x=>typeof x==='number'?'#'+x:x==='proposta'?'**proposta dell\'agente**':x==='foto'?'dalle foto di Gio':x).join(', ');
const conta=f=>MAPPA.filter(m=>m.id[0]===f).length, mot=k=>MAPPA.filter(m=>m.motore===k).length;
let o=`# Tutte le decisioni, dal foglio bianco al file

21/12/2026. ${MAPPA.length} momenti in cui Gio può decidere qualcosa, dentro le cinque macrofasi che per adesso gli vanno bene. La versione breve e disegnata per lui è una pagina a parte. Questo file serve a chi costruisce \`segno.html\`. Nasce da \`sorgenti/mappa.mjs\`: si corregge lì e si rilancia \`node scrivi-md.mjs\`.

I numeri con # sono messaggi di Gio in \`INTENTO.md\`. "Proposta dell'agente" vuol dire che Gio non l'ha mai detto. W, G e C sono i problemi in \`/mnt/project-files/problemi/\` (workflow, generalizzazione, chiarezza). "Motore" dice se la cosa esiste nella PR 17.

| Fase | Momenti | La domanda |
|---|---|---|
${FASI.map(f=>`| ${f.nome} | ${conta(f.id)} | ${f.domanda} |`).join('\n')}

Nel motore: ${mot("c'è")} ci sono, ${mot('in parte')} in parte, ${mot('manca')} mancano.

## Il passaggio che non era chiaro: dal segno all'oggetto

**Non c'è un momento in cui il segno "diventa" oggetto.** Un segno è già un oggetto fatto di un pezzo solo. Quando ci cresce sopra qualcosa, i pezzi sono due e resta la stessa cosa. Nessun bottone "crea oggetto", nessun modulo, nessun cambio di pagina.

**Segno, oggetto e foglio sono tre distanze della stessa cosa** (proposta). Da vicino vedi una linea e le sue mosse. Un passo indietro vedi i pezzi e come si attaccano. Un altro passo indietro vedi il foglio. Doppio tocco per entrare, "indietro" per uscire. Un oggetto dentro un oggetto è solo un passo in più, senza un limite (#50).

**Ci si arriva da due strade, e finiscono nello stesso posto:**
- **Prima tutto, poi i pezzi.** Disegni il fiore di seguito, come lo faresti a penna, poi metti un pallino dove finisce un pezzo. È quello che Gio ha fatto sulle tavole (#69–#73).
- **Un pezzo alla volta.** Disegni la linea, tocchi il "+" in punta, disegni il pezzo dopo. È come lo racconta al #2 ("then from this dot we have a radiation of lines") e al #80 (non dover pensare già dall'inizio alla fine).

Quale delle due si vede per prima lo decide Gio (domanda aperta). La pagina deve reggere tutte e due.

**Cinque domande bastano per attaccare qualunque cosa**, sempre in quest'ordine: dove (O3, O5), cosa (O4, O6), come (O7, O8), quante volte (O9), quanto diversi (O10). Sono le parti della Regola nella grammatica.

## Vale in ogni momento

${SEMPRE.map(s=>`- **${s[0]}.** ${s[1]}`).join('\n')}

`;
for(const f of FASI){o+=`## ${f.nome}: ${f.domanda}\n\n*Nel caso vero (fiore lungo della cascata, foto 23.15_#2): ${f.storia}*\n\n`;
 for(const m of MAPPA.filter(m=>m.id[0]===f.id))o+=`### ${m.id} · ${m.nome}
- **Ha davanti:** ${m.davanti}
- **Può decidere:** ${m.decidi.join('; ')}.
- **Se non decide niente:** ${m.niente}
- **Agisce su:** ${m.su}
- **Torna indietro:** ${m.indietro}
- **Chi l'ha chiesto:** ${chi(m.chi)} · **Motore:** ${m.motore}${m.nota?'. '+m.nota:''}

`;}
writeFileSync(new URL('../mappa-decisioni.md',import.meta.url),o);console.log(MAPPA.length,FASI.map(f=>f.id+conta(f.id)).join(' '),mot("c'è"),mot('in parte'),mot('manca'),o.length);
