// Tavola 7: il nastro. Foto con i pezzi, ridisegno dalla catena, nastri nuovi dalla regola.
import { readFileSync, writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, PENNA_FINE } from '/home/user/hand/src/prove/grammatica/rendi';
import { lunghezze } from '/home/user/hand/src/prove/grammatica/forma';
import { NASTRO } from '/home/user/hand/src/prove/grammatica/disegni/nastro';
import type { Linea } from '/home/user/hand/src/prove/grammatica/tipi';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/';
const pr = JSON.parse(readFileSync(S + 'nastro/profilo.json', 'utf8')) as { P: number[][] };
const pz = JSON.parse(readFileSync(S + 'nastro/pezzi.json', 'utf8')) as { tagli: number[]; pezzi: Array<{ nome: string }> };
const PX = 4.5;
const px = pr.P.map(([x, y]) => [x * PX, -y * PX]);
const sT = lunghezze(pr.P.map(([x, y]) => ({ x, y })));
const b64 = (f: string) => 'data:image/jpeg;base64,' + readFileSync(f).toString('base64');
const COL = { capo: '#0F766E', occhiello: '#1D4ED8', gomito: '#E8590C', nodo: '#DB2777' };
const colDi = (n: string) => (n.startsWith('Occhiello') ? COL.occhiello : n.startsWith('Gomito') ? COL.gomito : COL.capo);

// Riquadro in pixel della foto 23.14_#2, tagliato sul solo disegno.
const R = { x0: 52, y0: 236, x1: 822, y1: 668 };
const rw = R.x1 - R.x0, rh = R.y1 - R.y0;
const PW = 700, PH = Math.round((PW * rh) / rw), k = PW / rw;
let sopra = '';
const meta: Array<[number, number]> = [];
pz.pezzi.forEach((p, i) => {
  const pts = px.filter((_, j) => sT[j] >= pz.tagli[i] - 0.3 && sT[j] <= pz.tagli[i + 1] + 0.3);
  sopra += `<polyline points="${pts.map((q) => q.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${colDi(p.nome)}" stroke-width="${5.5 / k}" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/>`;
  const m = pts[Math.floor(pts.length * (i === 0 ? 0.75 : 0.5))];
  meta.push([m[0], m[1]]);
});
const at = (mm: number) => { let j = 0; while (j < sT.length - 1 && sT[j] < mm) j++; return px[j]; };
const nodi = pz.tagli.slice(1, -1).map((t, i) => { const [x, y] = at(t); return i === 7 ? `<rect x="${x - 6 / k}" y="${y - 6 / k}" width="${12 / k}" height="${12 / k}" transform="rotate(45 ${x} ${y})" fill="#fff" stroke="${COL.nodo}" stroke-width="${3 / k}"/>` : `<circle cx="${x}" cy="${y}" r="${5.5 / k}" fill="#fff" stroke="${COL.nodo}" stroke-width="${2.8 / k}"/>`; }).join('');
// i numeri stanno un po' fuori dal tratto, sempre dalla stessa parte
const sposta: Array<[number, number]> = [[-6, -16], [22, 0], [16, -14], [22, 6], [0, 18], [14, -14], [-22, 16], [-18, 8], [-18, -10], [20, -12], [18, 0]];
const bolli = meta.map(([x, y], i) => `<circle cx="${x + sposta[i][0] / k}" cy="${y + sposta[i][1] / k}" r="${10.5 / k}" fill="${colDi(pz.pezzi[i].nome)}" stroke="#fff" stroke-width="${2 / k}"/><text x="${x + sposta[i][0] / k}" y="${y + (sposta[i][1] + 4.3) / k}" text-anchor="middle" font-size="${12.5 / k}" font-weight="700" fill="#fff">${i + 1}</text>`).join('');

// Ridisegno dalla catena, stessa inquadratura. L'oggetto parte dal primo punto della traccia.
const o = pr.P[0];
const ric = valuta(NASTRO, 'Nastro ricalcato', 'a');
const svgR = svgDi(ric, { penna: { ...PENNA_FINE, spessoreMm: 0.45 }, riquadro: { x: R.x0 / PX - o[0], y: -R.y1 / PX - o[1], larghezza: rw / PX, altezza: rh / PX }, pxPerMm: PW / (rw / PX) });

// Nastri nuovi dalla regola.
const semi = (process.argv[2] ?? 'a,d,g,h').split(',');
const nuovi = semi.map((s) => { const r = valuta(NASTRO, 'Nastro', s); if (r.avvisi.length) console.log(s, r.avvisi); return svgDi(r, { penna: { ...PENNA_FINE, spessoreMm: 0.45 }, pxPerMm: 2.6 }); });

const num = (i: number, n: string) => `<span class="num" style="background:${colDi(n)}">${i + 1}</span>`;
const righe = pz.pezzi.map((p, i) => { const l = NASTRO[`${p.nome} (ricalco)`] as Linea; const pa = l.passaggi as Array<{ di?: number; gradi?: number }>; const g = pa[1].gradi as number; return `<tr><td>${num(i, p.nome)}${p.nome.replace(/ \d+$/, '')}</td><td>${Math.round((pa[0].di as number) * 10)} mm</td><td>${Math.abs(g)}° ${i === 0 || i === 10 ? '' : g > 0 ? 'a sinistra' : 'a destra'}</td></tr>`; });
const meta2 = Math.ceil(righe.length / 2);
const tab = (r: string[]) => `<table><tr><th>Pezzo</th><th>Lungo</th><th>Gira</th></tr>${r.join('')}</table>`;
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;background:#F3F1EC;font-family:"Helvetica Neue",Helvetica,Arial,"Liberation Sans","DejaVu Sans",sans-serif;color:#1c1c1e}
.tavola{padding:28px;width:${PW * 2 + 580 + 28 * 4}px}
.riga{display:flex;gap:28px;align-items:flex-start}
.pan{flex:none;border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0}
.eti{font-size:12.5px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#6b6b70;margin:0 0 8px}
.testo{width:580px;flex:none}
h1{font-size:34px;margin:0 0 2px;letter-spacing:-.3px} .sotto{color:#6b6b70;font-size:15px;margin-bottom:10px}
.bozza{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:12px}
h3{font-size:13.5px;letter-spacing:1.3px;text-transform:uppercase;margin:16px 0 7px}
p{margin:0 0 8px;font-size:16px;line-height:1.4}
.num{display:inline-flex;width:22px;height:22px;border-radius:11px;color:#fff;font-weight:700;font-size:12.5px;align-items:center;justify-content:center;vertical-align:middle;margin-right:6px}
.nd{display:inline-block;width:13px;height:13px;border-radius:7px;border:3px solid ${COL.nodo};background:#fff;vertical-align:middle;margin:0 3px}
.sp{display:inline-block;width:11px;height:11px;border:3px solid ${COL.nodo};background:#fff;vertical-align:middle;margin:0 5px;transform:rotate(45deg)}
.due{display:flex;gap:18px} .due table{flex:1}
table{border-collapse:collapse;font-size:14.5px;margin:2px 0 6px} td,th{padding:4px 6px;text-align:left;border-bottom:1px solid #dcd8cd;white-space:nowrap} th{font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:#6b6b70;font-weight:700}
.dubbi{margin-top:12px;border-left:3px solid #b9b5aa;padding:2px 0 2px 12px;font-size:15px;line-height:1.38;color:#4a4a4f} .dubbi b{color:#1c1c1e}
.sotto2{margin-top:26px} .fila{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
.fila .pan{height:300px;display:flex;align-items:center;justify-content:center;padding:14px}
.nota{font-size:15px;color:#4a4a4f;margin-top:10px;line-height:1.38}
</style><div class="tavola">
<div class="riga">
 <div><div class="eti">La tua foto, con i pezzi come li ho tagliati io</div><div class="pan"><svg width="${PW}" height="${PH}" viewBox="${R.x0} ${R.y0} ${rw} ${rh}"><image href="${b64(S + 'bozza/foto_b.jpg')}" x="0" y="0" width="1024" height="682" preserveAspectRatio="none"/>${sopra}${nodi}${bolli}</svg></div></div>
 <div><div class="eti">Ridisegnato: gli stessi 11 pezzi, in catena</div><div class="pan"><div style="width:${PW}px;height:${PH}px;overflow:hidden">${svgR.replace('<svg ', `<svg style="width:${PW}px;height:${PH}px" `)}</div></div></div>
 <div class="testo"><div class="bozza">BOZZA · SECONDO GIRO</div><h1>Il nastro</h1><div class="sotto">foto 23.14_#2</div>
 <p><b>Una linea sola.</b> La penna non si stacca mai: sono 11 pezzi, ognuno attaccato alla fine di quello prima.</p>
 <p>Ogni pezzo è la solita linea con tre valori: <b>quanto è lunga</b>, <b>quanto gira</b>, <b>dove gira</b>. Un occhiello gira tondo. Un gomito gira a scatti: dritto, angolo, dritto.</p>
 <div class="due">${tab(righe.slice(0, meta2))}${tab(righe.slice(meta2))}</div>
 <p><span class="nd"></span><b>Nodi lisci</b>: la linea passa senza fermarsi. <span class="sp"></span><b>Uno spigolo</b>: la punta del triangolo, dove la linea torna indietro.</p>
 <p><b>Il verso del giro</b> cambia tre volte. È "specchiato", che ogni oggetto ha già: nessuna variabile nuova.</p>
 <p>Il ridisegno sta a 0,6 mm in media dal tuo tratto (2,5 mm nel punto peggiore).</p>
 <div class="dubbi"><b>Da correggere se sbaglio:</b> i nodi li ho messi io, dove la linea va più dritta tra un giro e l'altro. Dimmi se tu la tagli in altri punti. I millimetri vengono da una scala stimata della foto.</div>
 </div>
</div>
<div class="sotto2"><div class="eti">Altri nastri nati dalla regola come l'hai detta tu (nessuno messo a mano)</div>
 <div class="fila">${nuovi.map((s) => `<div class="pan">${s.replace('<svg ', '<svg style="max-width:100%;max-height:100%" ')}</div>`).join('')}</div>
 <div class="nota"><b>La regola:</b> le pieghe sono le tue nove, prese in ordine casuale e girate a caso da una parte o dall'altra. Ogni piega nuova prova 30 volte: resta quella che passa meno vicino alle linee già fatte (distanza da tenere: 4 mm). Una linea guida senza inchiostro dice da che parte va il nastro. <b>Controllo:</b> il tuo nastro si incrocia 13 volte, questi da 4 a 14. <b>Limite di oggi:</b> manca la punta a spigolo del triangolo, e i tuoi giri stanno un po' più stretti tra loro.</div>
</div></div>`;
writeFileSync(S + 'nastro/tavola7.html', html);
console.log('ok', PH, ric.avvisi);
