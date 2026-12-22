import { writeFileSync } from 'node:fs';
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi, PENNA_FINE } from '/home/user/hand/src/prove/grammatica/rendi';
import { PRATO } from '/home/user/hand/src/prove/grammatica/disegni/prato';
const semi = (process.argv[2] ?? 'a,b,c,d').split(',');
let html = '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><div class="tavola" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;width:1500px;padding:6px">';
for (const s of semi) { const r = valuta(PRATO, process.argv[3] ?? 'Prato', s); console.log(s, r.tratti.length, r.avvisi); const q = riquadroDi(r, 4); html += `<div style="border:1px solid #ccc;height:560px;display:flex;align-items:center;justify-content:center"><div style="position:absolute;font:12px sans-serif;margin:-520px 0 0 -600px">${s} · ${q.larghezza.toFixed(0)}×${q.altezza.toFixed(0)} mm</div>${svgDi(r, { penna: { ...PENNA_FINE, spessoreMm: 0.5 }, pxPerMm: 4 }).replace('<svg ', '<svg style="max-width:100%;max-height:100%" ')}</div>`; }
writeFileSync('/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/prato/fila.html', html + '</div>');
