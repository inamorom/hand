// Tavola 9: cinque fiori inventati. Uso: npx vite-node tavola9.ts [semi sopra] [semi sotto]
import { writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi } from '/home/user/hand/src/prove/grammatica/rendi';
import { INVENTATI } from '/home/user/hand/src/prove/grammatica/disegni/inventati';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/';
const sopra = (process.argv[2] ?? 'd,e,e,e,e').split(',');
const sotto = (process.argv[3] ?? 'e,d,d,f,b').split(',');
const W = 320, H = 470, K = 2.6;
const cose = [
  { nome: 'Nodo', come: 'Uno stelo che in cima si annoda. Le pieghe sono quelle del tuo nastro, più piccole e in ordine casuale. Le linee tengono le distanze.' },
  { nome: 'Saetta', come: 'Lo stelo sale a scatti: tutti giunti a spigolo, uno a sinistra e uno a destra, sempre più corti. In cima uno stacco, un puntino e tre raggi diversi.' },
  { nome: 'Scoppio', come: "Un oggetto dentro l'altro. Un puntino con i viticci attorno; in fondo a quasi ogni viticcio, staccata, una scintilla: di nuovo puntino e viticci." },
  { nome: 'Morse', come: 'Niente stelo. Da ogni apertura della corona parte una fila di trattini staccati, sempre più corti, che girano tutti dalla stessa parte.' },
  { nome: 'Due ricci', come: 'In cima allo stelo un nodo con due attacchi. Due spirali a spigolo, una per parte, mai grandi uguali.' },
];
const disegno = (nome: string, seme: string) => {
  const r = valuta(INVENTATI, nome, seme);
  if (r.avvisi.length) console.log(nome, seme, r.avvisi);
  const q = riquadroDi(r, 0);
  const wmm = W / K, hmm = H / K;
  const riq = { x: q.x + q.larghezza / 2 - wmm / 2, y: q.y + q.altezza / 2 - hmm / 2, larghezza: wmm, altezza: hmm };
  return svgDi(r, { penna: { spessoreMm: 0.5, attaccoMm: 0.3, staccoMm: 3, punta: 0.45 }, riquadro: riq, pxPerMm: K }).replace('<svg ', `<svg style="width:${W}px;height:${H}px" `);
};
let colonne = '';
cose.forEach((c, i) => {
  colonne += `<div class="col"><div class="nome">${i + 1} · ${c.nome}</div><div class="pan">${disegno(c.nome, sopra[i])}</div><p class="come">${c.come}</p><div class="eti">stessa regola, altri numeri a caso</div><div class="pan">${disegno(c.nome, sotto[i])}</div></div>`;
});
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;background:#F3F1EC;font-family:"Helvetica Neue",Helvetica,Arial,"Liberation Sans","DejaVu Sans",sans-serif;color:#1c1c1e}
.tavola{padding:28px;width:${W * 5 + 24 * 4 + 56}px}
.riga{display:flex;gap:24px;align-items:flex-start}
.col{flex:none;width:${W}px}
.pan{border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0}
.nome{font-size:19px;font-weight:700;margin:0 0 8px}
.eti{font-size:12px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#6b6b70;margin:0 0 8px}
.come{font-size:15px;line-height:1.38;margin:10px 0 16px;min-height:104px}
h1{font-size:34px;margin:0 0 2px;letter-spacing:-.3px} .sotto{color:#6b6b70;font-size:15px;margin-bottom:10px}
.bozza{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:12px}
.testa{display:flex;gap:40px;align-items:flex-end;margin-bottom:22px}
.nota{font-size:16px;line-height:1.4;max-width:760px;margin:0 0 4px}
</style><div class="tavola"><div class="testa"><div><div class="bozza">BOZZA · FIORI INVENTATI, SECONDO GIRO</div><h1>Cinque fiori nuovi, più astratti</h1><div class="sotto">secondo giro: gesti invece di fiori veri</div></div>
<p class="nota">Sono fatti con gli stessi pezzi dei tuoi disegni: la linea con tre valori, il puntino con la corona, la catena, lo stacco, il giunto a spigolo. Di nuovo c'è solo quello che hai detto tu per il nastro: le linee che tengono le distanze.</p></div>
<div class="riga">${colonne}</div></div>`;
writeFileSync(S + 'inventati/tavola9.html', html);
console.log('ok');
