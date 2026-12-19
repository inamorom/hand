// Tavola finale: le celle scelte, grandi, con nome e una riga.
// Uso: npx vite-node /mnt/project-files/composizioni/strumenti/tavola.ts -- <scelta.json> <uscita.png>
// scelta.json: { titolo, sotto, colonne, celle: [{ modulo, export, radice, seme, nome, riga }] }
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi } from '/home/user/hand/src/prove/grammatica/rendi';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const spec = JSON.parse(readFileSync(argv[0], 'utf8'));
const uscita = argv[1];
const COL = spec.colonne ?? 3;
const CELLA = 560;
let celle = '';
for (const c of spec.celle) {
  const mod = await import(resolve('/home/user/hand/src/prove/grammatica/disegni', c.modulo));
  const r = valuta(mod[c.export], c.radice, c.seme);
  const q = riquadroDi(r, 6);
  const lato = Math.max(q.larghezza, q.altezza);
  const riq = { x: q.x + q.larghezza / 2 - lato / 2, y: q.y + q.altezza / 2 - lato / 2, larghezza: lato, altezza: lato };
  const svg = svgDi(r, { penna: { spessoreMm: 0.5, attaccoMm: 0.3, staccoMm: 3, punta: 0.45 }, riquadro: riq, pxPerMm: CELLA / lato }).replace('<svg ', `<svg style="width:${CELLA}px;height:${CELLA}px" `);
  celle += `<div class="c"><div class="p">${svg}</div><div class="n">${c.nome}</div><div class="i">${c.riga}</div><div class="m">${c.radice} · seme ${c.seme} · ${Math.round(q.larghezza - 12)}×${Math.round(q.altezza - 12)} mm</div></div>`;
}
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#F3F1EC;font-family:Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1c1c1e}
.t{padding:32px;display:inline-block}.g{display:grid;grid-template-columns:repeat(${COL},${CELLA}px);gap:28px 24px}
.p{width:${CELLA}px;height:${CELLA}px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0;border-radius:8px;overflow:hidden}
.n{font-size:20px;font-weight:700;margin:10px 0 4px}.i{font-size:15px;line-height:1.35;width:${CELLA}px}.m{font-size:12px;color:#888;margin-top:4px}
h1{font-size:32px;margin:0 0 4px}.s{font-size:16px;color:#555;margin:0 0 22px;max-width:${CELLA * COL}px;line-height:1.4}
.b{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#8a5a00;background:#FCEFC7;border-radius:4px;padding:3px 8px;margin-bottom:10px}</style>
<div class="t"><div class="b">BOZZA · COMPOSIZIONI CASUALI</div><h1>${spec.titolo}</h1><p class="s">${spec.sotto ?? ''}</p><div class="g">${celle}</div></div>`;
writeFileSync(uscita.replace(/\.png$/, '.html'), html);
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 1 });
await p.goto('file://' + uscita.replace(/\.png$/, '.html'));
await (await p.$('.t'))!.screenshot({ path: uscita });
await b.close();
console.log('scritto', uscita);
