// Foglio di prova: righe = oggetti, colonne = semi. Ogni cella è adattata al disegno.
// Uso (dalla cartella del repo):
//   npx vite-node /mnt/project-files/composizioni/strumenti/foglio.ts -- <modulo.ts> <EXPORT> <Radice1,Radice2> <semi a,b,c> <uscita.png> [titolo]
// <modulo.ts> è relativo a src/prove/grammatica/disegni/ (es. giochi/nastri.ts).
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright/index.js');
import { valuta } from '/home/user/hand/src/prove/grammatica/valuta';
import { svgDi, riquadroDi } from '/home/user/hand/src/prove/grammatica/rendi';

const argv = process.argv.slice(2).filter((a) => a !== '--');
const [modulo, nomeExport, radiciS, semiS, uscita, titolo] = argv;
const mod = await import(resolve('/home/user/hand/src/prove/grammatica/disegni', modulo));
const lib = mod[nomeExport];
if (!lib) throw new Error(`niente export ${nomeExport} in ${modulo}`);
const radici = radiciS.split(',');
const semi = semiS.split(',');
const CELLA = 420;
const incroci = (r: any): number => {
  // conta gli incroci tra tratti diversi e dentro lo stesso tratto (segmenti non vicini)
  const seg: Array<[any, any, number, number]> = [];
  r.tratti.forEach((t: any, ti: number) => {
    for (let i = 0; i + 1 < t.punti.length; i += 2) seg.push([t.punti[i], t.punti[Math.min(i + 2, t.punti.length - 1)], ti, i]);
  });
  const x = (a: any, b: any, c: any, d: any) => {
    const o = (p: any, q: any, s: any) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  let n = 0;
  for (let i = 0; i < seg.length; i++)
    for (let j = i + 1; j < seg.length; j++) {
      if (seg[i][2] === seg[j][2] && Math.abs(seg[i][3] - seg[j][3]) < 6) continue;
      if (x(seg[i][0], seg[i][1], seg[j][0], seg[j][1])) n++;
    }
  return n;
};
// Stessa scala per tutta la riga (stessa composizione, semi diversi): la penna ha lo stesso spessore.
// Con SCALA_UNICA=1 la stessa scala vale per tutto il foglio.
const tutti: Array<{ radice: string; seme: string; r?: any; err?: string; q?: any }> = [];
for (const radice of radici)
  for (const seme of semi) {
    try {
      const r = valuta(lib, radice, seme);
      tutti.push({ radice, seme, r, q: riquadroDi(r, 4) });
    } catch (e: any) {
      tutti.push({ radice, seme, err: String(e.message).slice(0, 140) });
    }
  }
const latoDi = (q: any) => Math.max(q.larghezza, q.altezza);
const latoFoglio = Math.max(...tutti.filter((t) => t.q).map((t) => latoDi(t.q)), 10);
let righe = '';
for (const radice of radici) {
  const qui = tutti.filter((t) => t.radice === radice);
  const lato = process.env.SCALA_UNICA ? latoFoglio : Math.max(...qui.filter((t) => t.q).map((t) => latoDi(t.q)), 10);
  let celle = '';
  for (const t of qui) {
    let svg = '';
    let info = '';
    if (t.err) {
      info = 'ERRORE ' + t.seme + ': ' + t.err;
      console.log(radice, info);
    } else {
      const { r, q } = t;
      const riq = { x: q.x + q.larghezza / 2 - lato / 2, y: q.y + q.altezza / 2 - lato / 2, larghezza: lato, altezza: lato };
      const k = CELLA / lato;
      svg = svgDi(r, { penna: { spessoreMm: 0.5, attaccoMm: 0.3, staccoMm: 3, punta: 0.45 }, riquadro: riq, pxPerMm: k }).replace('<svg ', `<svg style="width:${CELLA}px;height:${CELLA}px" `);
      const nInc = incroci(r);
      info = `seme ${t.seme} · ${Math.round(q.larghezza - 8)}×${Math.round(q.altezza - 8)} mm · ${r.tratti.length} linee · ${nInc} incroci${r.avvisi.length ? ' · ' + r.avvisi.length + ' avvisi' : ''}`;
      console.log(radice, t.seme, info.replace(/·/g, '|'));
      for (const a of r.avvisi.slice(0, 3)) console.log('   avviso:', a);
    }
    celle += `<div class="c"><div class="p">${svg}</div><div class="i">${info}</div></div>`;
  }
  righe += `<div class="n">${radice} <span class="s">· cella ${Math.round(lato)} mm</span></div><div class="r">${celle}</div>`;
}
const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#F3F1EC;font-family:Helvetica,Arial,"DejaVu Sans",sans-serif;color:#1c1c1e}
.t{padding:24px;display:inline-block}.r{display:flex;gap:16px;margin-bottom:22px}.p{width:${CELLA}px;height:${CELLA}px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.18);line-height:0;border-radius:6px;overflow:hidden}
.i{font-size:13px;color:#555;margin-top:6px;width:${CELLA}px}.n{font-size:20px;font-weight:700;margin:4px 0 8px}h1{font-size:26px;margin:0 0 14px}.s{font-weight:400;color:#888;font-size:14px}</style>
<div class="t">${titolo ? `<h1>${titolo}</h1>` : ''}${righe}</div>`;
const fileHtml = uscita.replace(/\.png$/, '.html');
writeFileSync(fileHtml, html);
const b = await chromium.launch();
const p = await b.newPage({ deviceScaleFactor: 1 });
await p.goto('file://' + fileHtml);
const el = await p.$('.t');
await el!.screenshot({ path: uscita });
await b.close();
console.log('scritto', uscita);
