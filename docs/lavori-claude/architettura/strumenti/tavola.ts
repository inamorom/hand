import { readFileSync, writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, PENNA_FINE } from '/home/user/hand/src/prove/grammatica/rendi';
import { FIORI } from '/home/user/hand/src/prove/grammatica/disegni/fiori';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/rico/';
const tr = JSON.parse(readFileSync(S + 'misure.json', 'utf8'));
const b64 = (f: string) => 'data:image/jpeg;base64,' + readFileSync(f).toString('base64');
const COL = { 1: '#E8590C', 2: '#1D4ED8', 3: '#7C3AED', B: '#0F766E', nodo: '#DB2777' } as const;

// --- Cascata: riquadro in pixel "doppi" della foto 23.15_#2 (gli stessi delle tracce)
const R = { x0: 90, y0: 50, x1: 900, y1: 1124 };
const rw = R.x1 - R.x0, rh = R.y1 - R.y0;
const PW = 640; // larghezza di ogni pannello, px CSS
const PH = Math.round((PW * rh) / rw);
const k = PW / rw;
const linea = (pts: number[][], col: string) => `<polyline points="${pts.map((q) => q.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${6.5 / k}" stroke-linecap="round" stroke-linejoin="round" opacity=".62"/>`;
const bollo = (x: number, y: number, t: string, col: string) => `<circle cx="${x}" cy="${y}" r="${11.5 / k}" fill="${col}" stroke="#fff" stroke-width="${2 / k}"/><text x="${x}" y="${y + 4.6 / k}" text-anchor="middle" font-size="${13.5 / k}" font-weight="700" fill="#fff">${t}</text>`;
const nodo = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="${6.5 / k}" fill="#fff" stroke="${COL.nodo}" stroke-width="${3 / k}"/>`;
const bolliC = [
  [232, 1030, '1', COL[1]], [176, 1085, '1', COL[1]], [512, 760, '2', COL[2]], [163, 910, '2', COL[2]], [245, 590, '3', COL[3]], [425, 935, '3', COL[3]],
  [588, 690, 'a', COL.B], [668, 122, 'b', COL.B], [838, 232, 'c', COL.B],
] as Array<[number, number, string, string]>;
const nodiC = [[358, 830], [392, 702], [240, 950], [262, 850]];
let sopraC = '';
for (const [n, c] of [['C_stelo', COL[1]], ['S_stelo', COL[1]], ['C_2', COL[2]], ['S_2', COL[2]], ['C_3', COL[3]], ['S_3', COL[3]], ['L_stelo', COL.B], ['L_anello', COL.B], ['L_coda', COL.B]] as const) sopraC += linea(tr[n].traccia, c);
// baffi tracciati a mano sulla foto
sopraC += linea([[705, 135], [716, 112], [730, 95], [762, 65]], COL.B) + linea([[708, 147], [735, 135], [760, 135]], COL.B) + linea([[712, 157], [745, 155], [790, 185], [830, 205], [885, 183]], COL.B);
const segniC = nodiC.map(([x, y]) => nodo(x, y)).join('') + `<circle cx="688" cy="153" r="${7 / k}" fill="none" stroke="${COL.nodo}" stroke-width="${3 / k}"/>` + bolliC.map((b) => bollo(...b)).join('');

// ridisegno con le regole, stessa inquadratura: mm = (px/2 − 86.5)/5 ; (560 − py/2)/5
const mmx = (px: number) => (px / 2 - 86.5) / 5, mmy = (py: number) => (560 - py / 2) / 5;
const casc = valuta(FIORI, 'Cascata', 'a');
const svgC = svgDi(casc, { penna: { ...PENNA_FINE, spessoreMm: 0.4 }, riquadro: { x: mmx(R.x0), y: mmy(R.y1), larghezza: mmx(R.x1) - mmx(R.x0), altezza: mmy(R.y0) - mmy(R.y1) }, pxPerMm: PW / (mmx(R.x1) - mmx(R.x0)) });

// --- Prato: riquadro in pixel doppi della foto 23.15
const Q = { x0: 430, y0: 105, x1: 800, y1: 880 };
const qw = Q.x1 - Q.x0, qh = Q.y1 - Q.y0;
const QH = 470, QW = Math.round((QH * qw) / qh), kq = QW / qw;
const lineaQ = (pts: number[][], col: string) => `<polyline points="${pts.map((q) => q.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="${6 / kq}" stroke-linecap="round" stroke-linejoin="round" opacity=".62"/>`;
let sopraP = lineaQ(tr.P_stelo.traccia, COL[1]) + lineaQ(tr.P_2.traccia, COL[2]) + lineaQ(tr.P_3.traccia, COL[3]);
const bq = (x: number, y: number, t: string, col: string) => `<circle cx="${x}" cy="${y}" r="${10.5 / kq}" fill="${col}" stroke="#fff" stroke-width="${2 / kq}"/><text x="${x}" y="${y + 4.2 / kq}" text-anchor="middle" font-size="${12.5 / kq}" font-weight="700" fill="#fff">${t}</text>`;
sopraP += [[680, 268], [692, 193]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${5.5 / kq}" fill="#fff" stroke="${COL.nodo}" stroke-width="${2.6 / kq}"/>`).join('');
sopraP += bq(590, 555, '1', COL[1]) + bq(752, 232, '2', COL[2]) + bq(620, 133, '3', COL[3]);
const pmx = (px: number) => (px - 498) / 7.2, pmy = (py: number) => (845 - py) / 7.2;
const prato = valuta(FIORI, 'Fiore del prato', 'a');
const svgP = svgDi(prato, { riquadro: { x: pmx(Q.x0), y: pmy(Q.y1), larghezza: pmx(Q.x1) - pmx(Q.x0), altezza: pmy(Q.y0) - pmy(Q.y1) }, pxPerMm: QW / (pmx(Q.x1) - pmx(Q.x0)) });

// --- Altri fiori dalla stessa regola
const fila = valuta(FIORI, 'Fila di fiori', process.argv[2] ?? 'd');
const svgF = svgDi(fila, { pxPerMm: 4.1 });

const dot = (t: string, c: string) => `<span class="num" style="background:${c}">${t}</span>`;
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;background:#F3F1EC;font-family:"Helvetica Neue",Helvetica,Arial,"Liberation Sans","DejaVu Sans",sans-serif;color:#1c1c1e}
.tavola{padding:28px;width:${PW * 2 + 600 + 28 * 4}px}
.riga{display:flex;gap:28px;align-items:flex-start}
.pan{flex:none;border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0}
.eti{font-size:12.5px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#6b6b70;margin:0 0 8px}
.testo{width:600px;flex:none}
h1{font-size:34px;margin:0 0 2px;letter-spacing:-.3px} .sotto{color:#6b6b70;font-size:15px;margin-bottom:10px}
.bozza{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:12px}
h3{font-size:13.5px;letter-spacing:1.3px;text-transform:uppercase;margin:18px 0 8px}
p{margin:0 0 8px;font-size:16px;line-height:1.4}
.catena{font-size:16px;line-height:2.05;margin:0 0 6px}
.num{display:inline-flex;width:23px;height:23px;border-radius:12px;color:#fff;font-weight:700;font-size:13px;align-items:center;justify-content:center;vertical-align:middle;margin-right:5px}
.nd{display:inline-block;width:13px;height:13px;border-radius:7px;border:3px solid ${COL.nodo};background:#fff;vertical-align:middle;margin:0 3px}
.fr{color:#8a8a8f;margin:0 5px}
table{border-collapse:collapse;font-size:15px;margin:4px 0 6px;width:100%} td,th{padding:5px 8px;text-align:left;border-bottom:1px solid #dcd8cd} th{font-size:12.5px;letter-spacing:.6px;text-transform:uppercase;color:#6b6b70;font-weight:700}
.dubbi{margin-top:14px;border-left:3px solid #b9b5aa;padding:2px 0 2px 12px;font-size:15px;line-height:1.38;color:#4a4a4f} .dubbi b{color:#1c1c1e}
.sotto2{display:flex;gap:28px;margin-top:26px;align-items:flex-start}
</style><div class="tavola">
<div class="riga">
 <div><div class="eti">La tua foto, con i pezzi come li segni tu</div><div class="pan"><svg width="${PW}" height="${PH}" viewBox="${R.x0} ${R.y0} ${rw} ${rh}"><image href="${b64(S + 'foto_cascata.jpg')}" x="${R.x0}" y="${R.y0}" width="${rw}" height="${rh}" preserveAspectRatio="none"/>${sopraC}${segniC}</svg></div></div>
 <div><div class="eti">Ridisegnato dalle due regole</div><div class="pan" style="position:relative"><div style="width:${PW}px;height:${PH}px;overflow:hidden">${svgC.replace('<svg ', `<svg style="width:${PW}px;height:${PH}px" `)}</div></div></div>
 <div class="testo"><div class="bozza">BOZZA · PRIMO RIDISEGNO</div><h1>Le due regole dei fiori</h1><div class="sotto">cascata (foto 23.15_#2) e prato (foto 23.15)</div>
 <h3 style="color:#1c1c1e">Regola A · Fiore a occhielli</h3>
 <div class="catena">${dot('1', COL[1])}Stelo<span class="fr">→</span><span class="nd"></span>nodo<span class="fr">→</span>${dot('2', COL[2])}Occhiello<span class="fr">→</span><span class="nd"></span>nodo<span class="fr">→</span>${dot('3', COL[3])}Giro</div>
 <p>L'occhiello gira stretto e poi largo. Al secondo nodo la linea torna indietro, e parte il giro, che finisce libero.</p>
 <p>I due fiori di sinistra della cascata sono <b>lo stesso fiore</b>: quello a sinistra è specchiato. Il fiore alto del prato segue la stessa regola.</p>
 <table><tr><th>Misurati sulla foto</th><th>${dot('2', COL[2])}Occhiello</th><th>${dot('3', COL[3])}Giro</th></tr>
 <tr><td>Cascata, al centro</td><td>68 mm, gira 489°</td><td>76 mm, gira 345°</td></tr>
 <tr><td>Cascata, a sinistra</td><td>60 mm, gira 445°</td><td>73 mm, gira 341°</td></tr>
 <tr><td>Prato, fiore alto</td><td>58 mm, gira 445°</td><td>37 mm, più piccolo</td></tr></table>
 <h3 style="color:${COL.B}">Regola B · Fiore a puntino</h3>
 <div class="catena">${dot('a', COL.B)}Linea lunga<span class="fr">→</span>stacco<span class="fr">→</span>${dot('b', COL.B)}Puntino<span class="fr">→</span>${dot('c', COL.B)}tre Baffi</div>
 <p>Regole sue. Una linea sola fa stelo a S, occhiello doppio e coda senza nodi dove torna indietro. Poi la penna si stacca, e c'è il puntino dell'anemone con tre aperture.</p>
 <h3 style="color:#1c1c1e">Un pezzo solo</h3>
 <p>Stelo, occhiello, giro e coda sono la stessa cosa: una linea con tre valori. <b>Quanto è lunga</b>, <b>quanto gira</b>, e <b>dove gira</b> stretto o largo (un grafico lungo la linea).</p>
 <div class="dubbi"><b>Da correggere se sbaglio:</b> nel fiore di sinistra ho messo il secondo nodo sulla punta a cuore. I millimetri vengono da una scala stimata della foto. Gli steli dei fiori a occhielli per ora sono archi semplici (nel prato il tuo fa una S). Lo stelo a S e i baffi sono ricalcati a mano.</div>
 </div>
</div>
<div class="sotto2">
 <div><div class="eti">Prato: la foto</div><div class="pan"><svg width="${QW}" height="${QH}" viewBox="${Q.x0} ${Q.y0} ${qw} ${qh}"><image href="${b64(S + 'foto_prato.jpg')}" x="${Q.x0}" y="${Q.y0}" width="${qw}" height="${qh}" preserveAspectRatio="none"/>${sopraP}</svg></div></div>
 <div><div class="eti">Stessa regola A</div><div class="pan"><div style="width:${QW}px;height:${QH}px;overflow:hidden">${svgP.replace('<svg ', `<svg style="width:${QW}px;height:${QH}px" `)}</div></div></div>
 <div style="flex:1"><div class="eti">Altri fiori nati dalla regola A, con i numeri più o meno a caso (nessuno messo a mano)</div><div class="pan" style="height:${QH}px;display:flex;align-items:center;justify-content:center;width:100%">${svgF.replace('<svg ', '<svg style="max-width:100%;max-height:100%" ')}</div></div>
</div></div>`;
writeFileSync(S + 'tavola5.html', html);
console.log('ok', PH, QW, casc.avvisi, prato.avvisi, fila.avvisi);
