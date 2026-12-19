// Tavola delle migliori: ogni pezzo alla STESSA scala (px per mm), così le misure si confrontano.
// Uso: npx vite-node /mnt/project-files/composizioni-astratte/strumenti/tavola.ts -- <elenco.json> <uscita.png> [px per mm] [titolo]
// elenco.json: [{ "modulo": "/home/user/hand/src/composition/disegni/astratti/prati.ts", "export": "PRATI", "radice": "Prato al vento", "seme": "b", "nota": "..." }, ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
import { valuta } from '/home/user/hand/src/core/grammatica';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const [elencoP, uscita, kS, titolo] = argv;
const K = Number(kS || 3.2);
const elenco = JSON.parse(readFileSync(elencoP, 'utf8'));
const INK = '#111214';
let celle = '';
for (const e of elenco) {
  const lib = (await import(e.modulo))[e.export];
  const r = valuta(lib, e.radice, e.seme);
  const ink = r.tratti.filter((t: any) => !t.costruzione);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of ink) for (const p of t.punti) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const m = 6, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
  let paths = '';
  for (const t of ink) {
    const pts = t.punti;
    if (pts.length <= 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.5) {
      paths += `<circle cx="${pts[0].x.toFixed(2)}" cy="${(-pts[0].y).toFixed(2)}" r="0.4" fill="${INK}"/>`;
      continue;
    }
    paths += `<path d="${pts.map((p: any, i: number) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('')}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0 - m).toFixed(2)} ${(-y1 - m).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" style="width:${(w * K).toFixed(0)}px;height:${(h * K).toFixed(0)}px;background:#fff;display:block"><g fill="none" stroke="${INK}" stroke-width="0.5" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
  console.log(e.radice, e.seme, Math.round(w - 2 * m) + '×' + Math.round(h - 2 * m), 'mm', r.problemi.length, 'problemi');
  celle += `<figure>${svg}<figcaption><b>${e.radice}</b> · seme ${e.seme} · ${Math.round(w - 2 * m)}×${Math.round(h - 2 * m)} mm${e.nota ? `<br>${e.nota}` : ''}</figcaption></figure>`;
}
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#F3F1EC;font-family:Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1c1c1e}
.t{padding:28px;width:2000px}.g{display:flex;flex-wrap:wrap;gap:22px;align-items:flex-start}figure{margin:0;box-shadow:0 1px 3px rgba(0,0,0,.18);background:#fff}
figcaption{font-size:14px;line-height:1.35;color:#444;padding:8px 10px;max-width:420px}h1{font-size:30px;margin:0 0 4px}.s{color:#666;font-size:15px;margin:0 0 18px}</style>
<div class="t"><h1>${titolo ?? 'Composizioni astratte'}</h1><p class="s">Tutto alla stessa scala (${K} px per mm), nero su bianco, tratto 0,5 mm. Ogni disegno è una regola: un altro seme dà un altro disegno della stessa famiglia.</p><div class="g">${celle}</div></div>`;
const fileHtml = uscita.replace(/\.png$/, '.html');
writeFileSync(fileHtml, html);
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 1, viewport: { width: 2060, height: 1200 } });
await p.goto('file://' + fileHtml);
await (await p.$('.t'))!.screenshot({ path: uscita });
await b.close();
console.log('scritto', uscita);
