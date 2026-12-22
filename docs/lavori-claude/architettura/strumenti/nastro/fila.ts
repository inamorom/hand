// Più nastri dalla regola, uno sotto l'altro, per guardarli.
import { writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi, PENNA_FINE } from '/home/user/hand/src/prove/grammatica/rendi';
import { NASTRO } from '/home/user/hand/src/prove/grammatica/disegni/nastro';
const semi = (process.argv[2] ?? 'a,b,c,d,e,f').split(',');
const radice = process.argv[3] ?? 'Nastro';
let html = '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><div class="tavola" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;width:1500px;padding:6px">';
for (const s of semi) { const r = valuta(NASTRO, radice, s); if (r.avvisi.length) console.log(s, r.avvisi); const q = riquadroDi(r, 4); html += `<div style="border:1px solid #ccc;height:330px;display:flex;align-items:center;justify-content:center"><div style="position:absolute;font:12px sans-serif;margin:-150px 0 0 -340px">${s} · ${q.larghezza.toFixed(0)}×${q.altezza.toFixed(0)} mm</div>${svgDi(r, { penna: { ...PENNA_FINE, spessoreMm: 0.45 }, pxPerMm: 3 }).replace('<svg ', '<svg style="max-width:100%;max-height:100%" ')}</div>`; }
writeFileSync('/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/nastro/fila.html', html + '</div>');
