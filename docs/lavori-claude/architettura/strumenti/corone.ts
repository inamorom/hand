import { writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi } from '/home/user/hand/src/prove/grammatica/rendi';
import { CORONE } from '/home/user/hand/src/prove/grammatica/disegni/corone';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/rico/';
let html = '<body style="margin:0;background:#fff;font:12px sans-serif"><table>';
for (const radice of ['Anemone', 'Anemone rado', 'Soffione']) {
  html += '<tr>';
  for (const seme of ['a', 'b', 'c', 'd']) {
    const r = valuta(CORONE, radice, seme);
    if (r.avvisi.length) console.log(radice, seme, r.avvisi);
    html += `<td style="vertical-align:middle;text-align:center">${radice} ${seme}<br>${svgDi(r, { pxPerMm: radice === 'Anemone' ? 5 : 3.2 })}</td>`;
  }
  html += '</tr>';
}
writeFileSync(S + 'corone.html', html + '</table></body>');
