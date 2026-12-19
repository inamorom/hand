// Foglio delle composizioni astratte: righe = oggetti, colonne = semi. Motore: src/core/grammatica (f026d5b).
// Uso (dalla cartella del repo /home/user/hand):
//   npx vite-node /mnt/project-files/composizioni-astratte/strumenti/foglio.ts -- <modulo.ts assoluto> <EXPORT> <Radice1,Radice2> <semi a,b,c> <uscita.png> [cella px] [titolo]
// Il tratto è 0,5 mm sul foglio (come stampato 1:1): un disegno piccolo nella cella ha un tratto più grosso sullo schermo, uno grande più sottile.
// Stampa per ogni cella: misura in mm, numero di linee, incroci, problemi del motore.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
import { valuta } from '/home/user/hand/src/core/grammatica';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const [modulo, nomeExport, radiciS, semiS, uscita, cellaS, titolo] = argv;
const mod = await import(modulo);
const lib = mod[nomeExport];
if (!lib) throw new Error(`niente export ${nomeExport} in ${modulo}`);
const CELLA = Number(cellaS || 520);
const INK = '#111214';

const incroci = (tratti: any[]): number => {
  const seg: Array<[any, any, number, number]> = [];
  tratti.forEach((t, ti) => {
    for (let i = 0; i + 2 < t.punti.length; i += 2) seg.push([t.punti[i], t.punti[i + 2], ti, i]);
  });
  const o = (p: any, q: any, s: any) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
  let n = 0;
  for (let i = 0; i < seg.length; i++)
    for (let j = i + 1; j < seg.length; j++) {
      if (seg[i][2] === seg[j][2] && Math.abs(seg[i][3] - seg[j][3]) < 8) continue;
      const [a, b] = seg[i], [c, d] = [seg[j][0], seg[j][1]];
      if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) n++;
    }
  return n;
};

export function svgDi(r: any, lato: number, spessore = 0.45): { svg: string; w: number; h: number } {
  const ink = r.tratti.filter((t: any) => !t.costruzione);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of ink) for (const p of t.punti) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  if (!isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 10; }
  const m = 4, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
  const L = Math.max(w, h);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const vx = cx - L / 2, vy = -(cy + L / 2);
  let paths = '';
  for (const t of ink) {
    const pts = t.punti;
    if (pts.length === 1 || (pts.length <= 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.5)) {
      paths += `<circle cx="${pts[0].x.toFixed(2)}" cy="${(-pts[0].y).toFixed(2)}" r="0.4" fill="${INK}"/>`;
      continue;
    }
    const d = pts.map((p: any, i: number) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('');
    paths += `<path d="${d}"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx.toFixed(2)} ${vy.toFixed(2)} ${L.toFixed(2)} ${L.toFixed(2)}" style="width:${lato}px;height:${lato}px;background:#fff"><g fill="none" stroke="${INK}" stroke-width="0.5" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
  return { svg, w: w - 2 * m, h: h - 2 * m };
}

const radici = radiciS.split(',');
const semi = semiS.split(',');
let righe = '';
for (const radice of radici) {
  let celle = '';
  for (const seme of semi) {
    let svg = '', info = '';
    try {
      const t0 = Date.now();
      const r = valuta(lib, radice, seme);
      const ms = Date.now() - t0;
      const ink = r.tratti.filter((t: any) => !t.costruzione);
      const out = svgDi(r, CELLA);
      svg = out.svg;
      const nInc = incroci(ink);
      info = `seme ${seme} · ${Math.round(out.w)}×${Math.round(out.h)} mm · ${ink.length} linee · ${nInc} incroci · ${ms} ms${r.problemi.length ? ' · ' + r.problemi.length + ' problemi' : ''}`;
      console.log(radice, '|', info);
      for (const p of r.problemi.slice(0, 4)) console.log('   problema:', p.dove, '-', p.testo);
    } catch (e: any) {
      info = 'ERRORE seme ' + seme + ': ' + String(e.message).slice(0, 160);
      console.log(radice, info);
    }
    celle += `<div class="c"><div class="p">${svg}</div><div class="i">${info}</div></div>`;
  }
  righe += `<div class="n">${radice}</div><div class="r">${celle}</div>`;
}
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#F3F1EC;font-family:Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1c1c1e}
.t{padding:24px;display:inline-block}.r{display:flex;gap:16px;margin-bottom:22px}.p{width:${CELLA}px;height:${CELLA}px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0;overflow:hidden}
.i{font-size:13px;color:#555;margin-top:6px;width:${CELLA}px}.n{font-size:20px;font-weight:700;margin:4px 0 8px}h1{font-size:26px;margin:0 0 14px}</style>
<div class="t">${titolo ? `<h1>${titolo}</h1>` : ''}${righe}</div>`;
const fileHtml = uscita.replace(/\.png$/, '.html');
writeFileSync(fileHtml, html);
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 1 });
await p.goto('file://' + fileHtml);
await (await p.$('.t'))!.screenshot({ path: uscita });
await b.close();
console.log('scritto', uscita);
