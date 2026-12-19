// Tavola 10 (fase 2): ogni disegno detto in poche righe, e che cosa usano davvero i disegni.
import { writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi } from '/home/user/hand/src/prove/grammatica/rendi';
import { INVENTATI } from '/home/user/hand/src/prove/grammatica/disegni/inventati';
import { PRATO } from '/home/user/hand/src/prove/grammatica/disegni/prato';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/';
// I fiori ricalcati nascono coricati (direzione 0): qui li metto in piedi.
const inPiedi = (nome: string, angolo: number) => ({ tipo: 'oggetto' as const, nome: nome + ' in piedi', parti: [{ id: 'f', oggetto: nome, angolo }], regole: [] });
const LIB = { ...INVENTATI, ...PRATO, 'Occhielli in piedi': inPiedi('Fiore a occhielli', 80), 'Puntino in piedi': inPiedi('Fiore a puntino', 75) };
const cose: Array<{ nome: string; radice: string; seme: string; righe: string[] }> = [
  { nome: 'Fiore a occhielli', radice: 'Occhielli in piedi', seme: 'c', righe: ['<b>Stelo</b>: 32 mm, più o meno 14', '<b>Occhiello</b> in cima: 64 mm, gira 460°', '<b>Giro</b> dopo il nodo a spigolo: 74 mm, gira 345°'] },
  { nome: 'Fiore a puntino', radice: 'Puntino in piedi', seme: 'a', righe: ['<b>Linea lunga</b>: una sola, 188 mm', '<b>Stacco</b>, poi il puntino', '<b>Baffi</b>: tre, a ventaglio'] },
  { nome: 'Anemone', radice: 'Anemone', seme: 'a', righe: ['<b>Aperture</b>: 25, tutto attorno al puntino', '<b>Che cosa</b>: viticcio; ogni tanto un ricciolo o niente', '<b>Stacco</b>: 3,6 mm', '<b>Viticcio</b>: 33 mm ± 15, gira 100° ± 45'] },
  { nome: 'Soffione', radice: 'Soffione', seme: 'a', righe: ['<b>Aperture</b>: 36, tutto attorno', '<b>Raggi</b> dritti su due file: stacco 4 mm, uno su tre a 11', '<b>Stelo</b>: all\'apertura che guarda in giù'] },
  { nome: 'Nastro', radice: 'Nastro', seme: 'h', righe: ['<b>Pieghe</b>: le tue nove, a caso, da una parte o dall\'altra', '<b>Tiene le distanze</b>: 4 mm tra le linee', '<b>Strada</b>: dice da che parte va'] },
  { nome: 'Prato', radice: 'Prato', seme: 'e', righe: ['<b>Festone</b>: sette archi doppi, sempre più larghi', '<b>Fiori</b>: uno per cuspide, quasi sempre', '<b>Steli</b>: in su, quasi paralleli, 70 mm ± 36', '<b>Tiene le distanze</b>: le teste cercano posto (non sempre lo trovano)'] },
  { nome: 'Nodo (inventato)', radice: 'Nodo', seme: 'd', righe: ['<b>Stelo</b>: 80 mm ± 20', '<b>Pieghe</b>: circa quattro del nastro, a metà grandezza, a caso', '<b>Tiene le distanze</b>: 2,5 mm'] },
  { nome: 'Morse (inventato)', radice: 'Morse', seme: 'e', righe: ['<b>Aperture</b>: 8 ± 2, tutto attorno', '<b>Trattini</b>: file di cinque, staccati di 3 mm, sempre più corti', '<b>Gira</b>: ogni trattino 30° dalla stessa parte'] },
];
const PW = 330, PH = 250;
const carta = (c: (typeof cose)[number]) => {
  const r = valuta(LIB, c.radice, c.seme);
  if (r.avvisi.length) console.log(c.nome, r.avvisi);
  const q = riquadroDi(r, 5);
  const k = Math.min(PW / q.larghezza, PH / q.altezza);
  // lo spessore della penna resta leggibile anche nei disegni grandi
  const svg = svgDi(r, { penna: { spessoreMm: Math.max(0.45, 1.5 / k), attaccoMm: 0.3, staccoMm: 3, punta: 0.45 }, riquadro: q, pxPerMm: k });
  return `<div class="carta"><div class="dis">${svg}</div><div class="nome">${c.nome}</div><ul>${c.righe.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
};
const uso: Array<[string, number]> = [
  ['quanto è lunga la linea', 5], ['quanto gira', 5], ['dove gira (il grafico)', 5], ['che cosa attacca la regola, e dove', 5], ['specchiato (il verso)', 5],
  ['stacco e distanza', 4], ['giunto liscio o a spigolo, angolo', 4], ['quali aperture', 4], ['quante volte (catena)', 4],
  ['aperture lungo la linea', 3], ['corona: quante e ventaglio', 3], ['grandezza', 3],
  ['rispetto a (foglio)', 2], ['tiene le distanze', 2], ['linea senza inchiostro', 2],
  ['spessore lungo la linea', 1], ['arriva a', 1], ['ritocco di una sola apertura', 1],
  ['tremolio', 0],
];
const barre = uso.map(([n, v]) => `<div class="b"><span class="bn">${n}</span><span class="bb">${'<i class="on"></i>'.repeat(v)}${'<i></i>'.repeat(5 - v)}</span></div>`).join('');
const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;background:#F3F1EC;font-family:"Helvetica Neue",Helvetica,Arial,"Liberation Sans","DejaVu Sans",sans-serif;color:#1c1c1e}
.tavola{padding:28px;width:${(PW + 28) * 4 + 28 + 56 + 470}px;display:flex;gap:28px;align-items:flex-start}
.griglia{display:grid;grid-template-columns:repeat(4,${PW + 28}px);gap:22px 0}
.carta{width:${PW}px}
.dis{background:#fff;border-radius:10px;box-shadow:0 1px 3px rgba(0,0,0,.18);height:${PH}px;display:flex;align-items:center;justify-content:center;line-height:0;overflow:hidden}
.nome{font-size:18px;font-weight:700;margin:10px 0 4px}
ul{margin:0;padding:0;list-style:none} li{font-size:14.5px;line-height:1.36;padding:4px 0;border-bottom:1px solid #dcd8cd}
.testo{width:470px;flex:none}
h1{font-size:34px;margin:0 0 2px;letter-spacing:-.3px} .sotto{color:#6b6b70;font-size:15px;margin-bottom:10px}
.bozza{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:12px}
h3{font-size:13.5px;letter-spacing:1.3px;text-transform:uppercase;margin:18px 0 8px}
p{margin:0 0 8px;font-size:15.5px;line-height:1.4}
.b{display:flex;justify-content:space-between;align-items:center;font-size:14px;padding:2.5px 0}
.bb i{display:inline-block;width:15px;height:9px;border-radius:2px;background:#dcd8cd;margin-left:3px} .bb i.on{background:#1c1c1e}
ol{margin:0;padding-left:20px} ol li{border:0;font-size:15.5px;line-height:1.4;padding:3px 0}
</style><div class="tavola"><div class="griglia">${cose.map(carta).join('')}</div>
<div class="testo"><div class="bozza">BOZZA · FASE 2, PRIMO PASSO · CORRETTA</div><h1>Le regole in poche righe</h1><div class="sotto">regole più semplici: tre proposte e una scelta tua</div>
<p>Ogni disegno detto con tre o quattro <b>manopole</b>: le cose che propongo di mettere davanti. Tutte le altre variabili restano in vista nella scheda.</p>
<h3>Come ho scritto io i disegni</h3>
<p style="font-size:13.5px;color:#6b6b70">È un conteggio mio, non il tuo uso. Cinque gruppi: quattro sono tuoi disegni ricostruiti da me (fiori, corone, nastro, prato), uno sono i fiori inventati da me.</p>
${barre}
<p style="font-size:13.5px;color:#6b6b70;margin-top:6px">Il tremolio non l'ho ancora usato, ma l'hai chiesto tu: resta al suo posto.</p>
<h3>Tre cose che ti propongo</h3>
<ol><li><b>Una riga che non ha effetto resta al suo posto, in grigio, e dice perché.</b> La distanza: "vale con lo stacco", e un clic lo accende. Niente sparisce.</li>
<li><b>Ogni numero parte come "numero, più o meno a caso".</b> Io l'ho scritto così 62 volte su 88. Il modo è sempre scritto accanto al numero; "a turno" e "per ordine" a un clic.</li>
<li><b>Gesti da cui partire.</b> Occhiello, giro, ansa, viticcio, spirale, le tue nove pieghe: ne scegli uno e lo ritocchi. La linea dice da quale gesto viene.</li></ol>
<h3>Una scelta tua</h3>
<p><b>Un giunto liscio può avere un angolo?</b> Oggi sì: "liscio con 5°" è un piccolo gomito. Propongo di no: l'angolo vale solo a spigolo o con lo stacco. L'ho provato: i tuoi fiori ricalcati si spostano al più di mezzo millimetro.</p>
</div></div>`;
writeFileSync(S + 'fase2/tavola10.html', html);
console.log('ok');
