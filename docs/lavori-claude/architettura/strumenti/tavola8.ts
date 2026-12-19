// Tavola 8: il prato intero. Foto (senza le dita), prati nati dalla regola, come è fatto.
import { readFileSync, writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, PENNA_FINE } from '/home/user/hand/src/prove/grammatica/rendi';
import { PRATO } from '/home/user/hand/src/prove/grammatica/disegni/prato';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/';
const b64 = (f: string) => 'data:image/png;base64,' + readFileSync(f).toString('base64');
const COL = { festone: '#7C3AED', cuspide: '#D97706', stelo: '#E8590C', occhiello: '#1D4ED8', giro: '#7C3AED', nodo: '#DB2777', regola: '#047857' };
// La foto pulita è il ritaglio (195,60)-(665,595) della 23.15, ingrandito due volte.
const FW = 940, FH = 1070, PH = 640, PW = Math.round((PH * FW) / FH), k = PW / FW;
const f = (x: number, y: number) => [(x - 195) * 2, (y - 60) * 2];
const bollo = (x: number, y: number, t: string, col: string) => { const [X, Y] = f(x, y); return `<circle cx="${X}" cy="${Y}" r="${11.5 / k}" fill="${col}" stroke="#fff" stroke-width="${2 / k}"/><text x="${X}" y="${Y + 4.6 / k}" text-anchor="middle" font-size="${13.5 / k}" font-weight="700" fill="#fff">${t}</text>`; };
const pallino = (x: number, y: number) => { const [X, Y] = f(x, y); return `<circle cx="${X}" cy="${Y}" r="${5.5 / k}" fill="${COL.cuspide}" stroke="#fff" stroke-width="${1.6 / k}"/>`; };
const cuspidi = [[252, 441], [287, 441], [298, 441], [318, 441], [360, 443], [437, 440], [556, 491]];
const segni = cuspidi.map(([x, y]) => pallino(x, y)).join('') + bollo(398, 528, '1', COL.festone) + bollo(452, 425, '2', COL.cuspide) + bollo(478, 300, '3', COL.stelo) + bollo(470, 112, '4', COL.occhiello) + bollo(560, 135, '5', COL.giro);

const semi = (process.argv[2] ?? 'b,e,f,d').split(',');
const prati = semi.map((s) => { const r = valuta(PRATO, 'Prato', s); if (r.avvisi.length) console.log(s, r.avvisi); return svgDi(r, { penna: { ...PENNA_FINE, spessoreMm: 0.55 }, pxPerMm: 4 }); });
const num = (t: string, c: string) => `<span class="num" style="background:${c}">${t}</span>`;
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;background:#F3F1EC;font-family:"Helvetica Neue",Helvetica,Arial,"Liberation Sans","DejaVu Sans",sans-serif;color:#1c1c1e}
.tavola{padding:28px;width:${PW + 760 + 560 + 28 * 4}px}
.riga{display:flex;gap:28px;align-items:flex-start}
.pan{flex:none;border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0}
.eti{font-size:12.5px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#6b6b70;margin:0 0 8px}
.testo{width:560px;flex:none}
h1{font-size:34px;margin:0 0 2px;letter-spacing:-.3px} .sotto{color:#6b6b70;font-size:15px;margin-bottom:10px}
.bozza{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:12px}
p{margin:0 0 9px;font-size:16px;line-height:1.4}
.voce{display:flex;gap:4px;margin:0 0 9px;font-size:16px;line-height:1.4} .voce .num{flex:none;margin-top:1px}
.num{display:inline-flex;width:23px;height:23px;border-radius:12px;color:#fff;font-weight:700;font-size:13px;align-items:center;justify-content:center;vertical-align:middle;margin-right:6px}
.dubbi{margin-top:12px;border-left:3px solid #b9b5aa;padding:2px 0 2px 12px;font-size:15px;line-height:1.38;color:#4a4a4f} .dubbi b{color:#1c1c1e}
.grande{width:760px;height:${PH}px;display:flex;align-items:center;justify-content:center;padding:16px}
.sotto2{margin-top:26px} .fila{display:grid;grid-template-columns:repeat(3,1fr);gap:22px}
.fila .pan{height:430px;display:flex;align-items:center;justify-content:center;padding:14px}
</style><div class="tavola">
<div class="riga">
 <div><div class="eti">La tua foto</div><div class="pan"><svg width="${PW}" height="${PH}" viewBox="0 0 ${FW} ${FH}"><image href="${b64(S + 'prato/foto_pulita.png')}" x="0" y="0" width="${FW}" height="${FH}"/>${segni}</svg></div></div>
 <div><div class="eti">Un prato nato dalle regole (non ricalcato)</div><div class="pan grande">${prati[0].replace('<svg ', '<svg style="max-width:100%;max-height:100%" ')}</div></div>
 <div class="testo"><div class="bozza">BOZZA · SECONDO GIRO</div><h1>Il prato intero</h1><div class="sotto">foto 23.15</div>
 <div class="voce">${num('1', COL.festone)}<div><b>Festone.</b> Archi appesi in catena, sempre più larghi verso destra. Sotto ogni arco ce n'è un altro: la stessa linea, più fonda.</div></div>
 <div class="voce">${num('2', COL.cuspide)}<div><b>Cuspide.</b> Dove due archi si incontrano la linea fa la punta. Lì c'è un'apertura: regge il prossimo arco e uno stelo.</div></div>
 <div class="voce">${num('3', COL.stelo)}<div><b>Stelo.</b> Parte con un piccolo stacco e va in su. Fa una S, corta o lunga: così le teste finiscono a quote diverse.</div></div>
 <div class="voce">${num('4', COL.occhiello)}<div><b>Occhiello</b>, poi il nodo dove la linea torna indietro.</div></div>
 <div class="voce">${num('5', COL.giro)}<div><b>Giro.</b> Dopo il nodo i giri sono da uno a tre: teste a due, tre o quattro lobi. Occhiello e giro sono gli stessi gesti dei fiori della cascata.</div></div>
 <p><b>La regola del prato:</b> a ogni cuspide uno stelo, oppure niente. L'ultima cuspide ne regge due. <b>Le teste non si toccano:</b> se una finisce sopra un'altra, quel fiore riprova con altri numeri.</p>
 <p>Metà dei fiori nasce specchiata. Poi restano più spesso quelli che pendono a destra, dove c'è posto: lo fa "non si toccano", non una regola in più.</p>
 <div class="dubbi"><b>Limiti di oggi:</b> non è ricalcato, è un disegno della stessa famiglia. Manca la foglia chiusa a destra del tuo festone, e mancano le due righe d'ingresso a sinistra. In questo secondo giro gli steli salgono quasi paralleli (86° più o meno 5) e sono più lunghi.</div>
 </div>
</div>
<div class="sotto2"><div class="eti">Altri prati dalle stesse regole: cambia solo il seme, nessun numero messo a mano</div>
 <div class="fila">${prati.slice(1).map((s) => `<div class="pan">${s.replace('<svg ', '<svg style="max-width:100%;max-height:100%" ')}</div>`).join('')}</div>
</div></div>`;
writeFileSync(S + 'prato/tavola8.html', html);
console.log('ok', PW);
