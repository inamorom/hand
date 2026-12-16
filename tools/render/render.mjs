#!/usr/bin/env node
/**
 * Salva PNG dei tratti di prova con Chromium headless (regola 5: guardare, non solo misurare).
 *
 * Uso:
 *   node tools/render/render.mjs --out /tmp/hand-render                 # tutte le penne, 1×
 *   node tools/render/render.mjs --pens s3-woody-wet,s3-woody-dry --zoom 1,4
 *   node tools/render/render.mjs --pens s-bic-ballpoint --spines gomiti --zoom 4 --paper laid
 *   node tools/render/render.mjs --pens s3-woody-wet --ink '#1533A8' --params '{"wetWaterAmount":0.3}' --suffix poca-acqua
 *
 * 1× = 8 px/mm (circa 200 dpi), 4× = 32 px/mm (circa 800 dpi).
 * I PNG NON vanno in git: caricali su Drive HAND.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

/** Playwright non è una dipendenza del progetto: si usa quello locale se c'è, altrimenti quello globale. */
async function loadChromium() {
  try {
    return (await import('playwright')).chromium;
  } catch {
    const globalRoot = execSync('npm root -g').toString().trim();
    return createRequire(`${globalRoot}/`)('playwright').chromium;
  }
}
const chromium = await loadChromium();

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const outDir = resolve(arg('out', join(root, 'dist-render')));
const zooms = arg('zoom', '1').split(',').map(Number);
const pensArg = arg('pens', 'all');
const spinesArg = arg('spines', '');
const paper = arg('paper', '');
const tone = arg('tone', 'white');
const seed = arg('seed', 'impronta-1');
const paramsArg = arg('params', '');
const suffix = arg('suffix', '');
const ink = arg('ink', '');

mkdirSync(outDir, { recursive: true });

const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: 0, host: '127.0.0.1' },
});
await server.listen();
const address = server.httpServer.address();
const url = `http://127.0.0.1:${address.port}/tools/render/harness.html`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('[pagina]', e.message));
await page.goto(url);
await page.waitForFunction(() => window.__HAND_HARNESS__?.ready === true);

const allPens = await page.evaluate(() => window.__HAND_HARNESS__.pens);
const pens = pensArg === 'all' ? allPens : pensArg.split(',');
const report = [];

for (const penId of pens) {
  for (const zoom of zooms) {
    const req = {
      penId,
      pxPerMm: 8 * zoom,
      sheetTone: tone,
      seed,
      ...(spinesArg ? { spines: spinesArg.split(',') } : {}),
      ...(paper ? { paperKind: paper } : {}),
      ...(paramsArg ? { params: JSON.parse(paramsArg) } : {}),
      ...(ink ? { inkColor: ink } : {}),
    };
    const info = await page.evaluate((r) => window.__HAND_HARNESS__.render(r), req);
    await page.setViewportSize({
      width: Math.min(info.widthPx, 8000),
      height: Math.min(info.heightPx, 8000),
    });
    const file = join(outDir, `${penId}${suffix ? `_${suffix}` : ''}_${zoom}x.png`);
    await page.locator('#c').screenshot({ path: file });
    report.push({ penId, zoom, file, ...info });
    console.log(`${penId} ${zoom}×  ${info.widthPx}×${info.heightPx}px  ${info.computeMs.toFixed(0)} ms`);
  }
}

writeFileSync(join(outDir, `render-report${suffix ? `_${suffix}` : ''}.json`), JSON.stringify(report, null, 2));
await browser.close();
await server.close();
