import { readFileSync, writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi } from '/home/user/hand/src/prove/grammatica/rendi';
import { CORONE } from '/home/user/hand/src/prove/grammatica/disegni/corone';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/';
const b64 = (f: string) => 'data:image/jpeg;base64,' + readFileSync(f).toString('base64');
const semi = (process.argv[2] ?? 'a,b,a,c,b,d').split(',');
const W = 420;
const cose = [
  { nome: 'Anemone fitto', radice: 'Anemone', foto: 'bozza/foto_a.jpg', crop: [570, 300, 905, 625], punto: [700, 452], ppm: 3.9 },
  { nome: 'Anemone rado', radice: 'Anemone rado', foto: 'bozza/foto_a.jpg', crop: [130, 45, 665, 360], punto: [452, 177], ppm: 3.9 },
  { nome: 'Soffione', radice: 'Soffione', foto: 'bozza/foto_b.jpg', crop: [25, 0, 355, 335], punto: [155, 137], ppm: 4.5 },
];
let colonne = '';
cose.forEach((c, i) => {
  const [x0, y0, x1, y1] = c.crop; const cw = x1 - x0, ch = y1 - y0; const H = Math.round((W * ch) / cw);
  const wmm = cw / c.ppm, hmm = ch / c.ppm; const fx = (c.punto[0] - x0) / cw, fy = (c.punto[1] - y0) / ch;
  const riq = { x: -fx * wmm, y: -(1 - fy) * hmm, larghezza: wmm, altezza: hmm };
  const disegno = (seme: string) => svgDi(valuta(CORONE, c.radice, seme), { penna: { spessoreMm: 0.36, attaccoMm: 0.3, staccoMm: 3, punta: 0.45 }, riquadro: riq, pxPerMm: W / wmm }).replace('<svg ', `<svg style="width:${W}px;height:${H}px" `);
  colonne += `<div class="col"><div class="eti">${c.nome} · la foto</div><div class="pan"><svg width="${W}" height="${H}" viewBox="${x0} ${y0} ${cw} ${ch}"><image href="${b64(S + c.foto)}" x="0" y="0" width="1024" height="682" preserveAspectRatio="none"/></svg></div>
  <div class="eti" style="margin-top:18px">dalla regola</div><div class="pan">${disegno(semi[i * 2])}</div>
  <div class="eti" style="margin-top:18px">dalla stessa regola, altri numeri a caso</div><div class="pan">${disegno(semi[i * 2 + 1])}</div></div>`;
});
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;background:#F3F1EC;font-family:"Helvetica Neue",Helvetica,Arial,"Liberation Sans","DejaVu Sans",sans-serif;color:#1c1c1e}
.tavola{padding:28px;display:flex;gap:28px;align-items:flex-start;width:${W * 3 + 560 + 28 * 5}px}
.col{flex:none;width:${W}px}
.pan{border-radius:10px;overflow:hidden;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0}
.eti{font-size:12.5px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#6b6b70;margin:0 0 8px}
.testo{width:560px;flex:none}
h1{font-size:34px;margin:0 0 2px;letter-spacing:-.3px} .sotto{color:#6b6b70;font-size:15px;margin-bottom:10px}
.bozza{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:12px}
h3{font-size:13.5px;letter-spacing:1.3px;text-transform:uppercase;margin:18px 0 8px}
p{margin:0 0 8px;font-size:16px;line-height:1.4}
.fr{color:#8a8a8f;margin:0 5px}
table{border-collapse:collapse;font-size:14.5px;margin:4px 0 6px;width:100%} td,th{padding:6px 7px;text-align:left;border-bottom:1px solid #dcd8cd;vertical-align:top;line-height:1.3} th{font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:#6b6b70;font-weight:700}
td:first-child{color:#6b6b70;font-weight:700;font-size:12.5px;text-transform:uppercase;letter-spacing:.5px;width:104px}
.dubbi{margin-top:14px;border-left:3px solid #b9b5aa;padding:2px 0 2px 12px;font-size:15px;line-height:1.38;color:#4a4a4f} .dubbi b{color:#1c1c1e}
</style><div class="tavola">${colonne}
<div class="testo"><div class="bozza">BOZZA · PRIMO RIDISEGNO</div><h1>Il puntino con la corona</h1><div class="sotto">anemone fitto e rado (foto 23.14), soffione (foto 23.14_#2)</div>
<h3>Un oggetto solo</h3>
<p>Puntino<span class="fr">→</span>corona di aperture<span class="fr">→</span>stacco<span class="fr">→</span>a ogni apertura la regola attacca una linea.</p>
<p>I tre disegni cambiano solo nei valori. È lo stesso puntino che chiude il fiore lungo della cascata, lì con tre aperture.</p>
<table><tr><th></th><th>Fitto</th><th>Rado</th><th>Soffione</th></tr>
<tr><td>Aperture</td><td>25</td><td>12</td><td>36</td></tr>
<tr><td>Cosa attacca</td><td>viticcio; ogni tanto un ricciolo, ogni tanto niente</td><td>a caso: ansa o viticcio lungo</td><td>raggio dritto; all'apertura in giù, lo stelo</td></tr>
<tr><td>Stacco</td><td>3,6 mm</td><td>2,6 mm</td><td>4 mm; uno su tre a 11 mm (seconda fila)</td></tr>
<tr><td>Lunghezza</td><td>33 mm ± 15</td><td>anse 50 mm ± 16; viticci 42 mm ± 24</td><td>17–19 mm ± 7; seconda fila 12 mm</td></tr>
<tr><td>Quanto gira</td><td>100° ± 45, da una parte e poi dall'altra</td><td>anse 215° ± 22; viticci 80° ± 35</td><td>0° ± 9</td></tr></table>
<h3>Qui non ricalco</h3>
<p>Le linee prendono i numeri più o meno a caso. Quindi il ridisegno è della stessa famiglia del tuo, non uguale linea per linea. Sotto c'è un secondo disegno dalla stessa regola.</p>
<p>Viticcio, ansa e raggio sono di nuovo la linea con tre valori: quanto è lunga, quanto gira, dove gira.</p>
<div class="dubbi"><b>Da correggere se sbaglio:</b> le anse le leggo come linee attaccate da un capo solo, che tornano verso il centro. Nel fitto ho fatto girare quattro viticci su cinque dallo stesso verso, come mi sembra nel tuo. I millimetri vengono da una scala stimata.</div>
</div></div>`;
writeFileSync(S + 'rico/tavola6.html', html);
console.log('ok');
