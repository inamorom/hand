// Tavola delle scelte: una cella per ogni "modulo|EXPORT|Radice|seme", in griglia.
// Uso: npx vite-node /tmp/claude-0/nas/scelte.ts -- <colonne> <uscita.png> "<titolo>" voce1 voce2 ...
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi } from '/home/user/hand/src/prove/grammatica/rendi';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const [colS, uscita, titolo, ...voci] = argv;
const col = Number(colS);
const CELLA = 520;
const nomi: Record<string, string> = {
  'nastri-rose.ts': 'Fiori fatti di nastri',
  'nastri-rotti.ts': 'Rompere il nastro',
  'nastri-ghirlande.ts': 'Nastri che portano fiori',
  'nastri-intrecci.ts': 'Più nastri insieme',
  'nastri-caleido.ts': 'Caleidoscopi di nastri',
};
let celle = '';
for (const v of voci) {
  const [modulo, ex, radice, seme] = v.split('|');
  const mod = await import(resolve('/home/user/hand/src/prove/grammatica/disegni/giochi', modulo));
  const r = valuta(mod[ex], radice, seme);
  const q = riquadroDi(r, 5);
  const lato = Math.max(q.larghezza, q.altezza);
  const riq = { x: q.x + q.larghezza / 2 - lato / 2, y: q.y + q.altezza / 2 - lato / 2, larghezza: lato, altezza: lato };
  const svg = svgDi(r, { penna: { spessoreMm: 0.5, attaccoMm: 0.3, staccoMm: 3, punta: 0.45 }, riquadro: riq, pxPerMm: CELLA / lato }).replace('<svg ', `<svg style="width:${CELLA}px;height:${CELLA}px" `);
  console.log(v, Math.round(q.larghezza - 10), 'x', Math.round(q.altezza - 10));
  celle += `<div class="c"><div class="p">${svg}</div><div class="n">${radice}</div><div class="i">${nomi[modulo] ?? modulo} · seme ${seme} · ${Math.round(q.larghezza - 10)}×${Math.round(q.altezza - 10)} mm</div></div>`;
}
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#F3F1EC;font-family:Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1c1c1e}
.t{padding:28px;display:inline-block}.g{display:grid;grid-template-columns:repeat(${col},${CELLA}px);gap:22px}.p{width:${CELLA}px;height:${CELLA}px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0;border-radius:6px;overflow:hidden}
.n{font-size:19px;font-weight:700;margin-top:8px}.i{font-size:14px;color:#555;margin-top:2px}h1{font-size:30px;margin:0 0 18px}</style>
<div class="t"><h1>${titolo}</h1><div class="g">${celle}</div></div>`;
const fileHtml = uscita.replace(/\.png$/, '.html');
writeFileSync(fileHtml, html);
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 1 });
await p.goto('file://' + fileHtml);
await (await p.$('.t'))!.screenshot({ path: uscita });
await b.close();
console.log('scritto', uscita);
