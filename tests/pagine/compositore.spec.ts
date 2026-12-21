/**
 * Prove con clic veri sul Compositore (problema 113 della lista unica).
 * Si guarda ciò che vede Gio: gli oggetti disegnati sul foglio, non lo stato
 * interno. Ogni prova gira su computer (mouse) e su telefono (dito).
 */
import { expect, test, type Page } from '@playwright/test';

type Pt = { x: number; y: number };
type Drawing = Record<string, { x: number; y: number; w: number; h: number }>;

/**
 * Gli oggetti sul foglio, col rettangolo che occupano. Le misure sono in
 * duecentesimi della larghezza del foglio (su un A4, un millimetro circa):
 * così non contano zoom e finestra, che cambiano quando si apre un pannello.
 */
function drawing(page: Page): Promise<Drawing> {
  return page.evaluate(() => {
    const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
    const paper = document.querySelector('svg [data-paper-sheet]')!.getBoundingClientRect();
    const k = 200 / paper.width;
    for (const n of document.querySelectorAll('svg [data-instance-id][data-part-role]')) {
      const id = n.getAttribute('data-instance-id')!;
      const s = n.getBoundingClientRect();
      const r = new DOMRect((s.x - paper.x) * k, (s.y - paper.y) * k, s.width * k, s.height * k);
      const o = out[id];
      if (!o) out[id] = { x: r.x, y: r.y, w: r.width, h: r.height };
      else {
        const x = Math.min(o.x, r.x);
        const y = Math.min(o.y, r.y);
        out[id] = {
          x,
          y,
          w: Math.max(o.x + o.w, r.right) - x,
          h: Math.max(o.y + o.h, r.bottom) - y,
        };
      }
    }
    return out;
  });
}

const centre = (b: Drawing[string]): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const gap = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

async function drag(page: Page, touch: boolean, from: Pt, to: Pt): Promise<void> {
  const steps = 8;
  const at = (i: number): Pt => ({
    x: from.x + ((to.x - from.x) * i) / steps,
    y: from.y + ((to.y - from.y) * i) / steps,
  });
  if (!touch) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(at(i).x, at(i).y);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: Pt) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  await send('touchStart', from);
  for (let i = 1; i <= steps; i++) await send('touchMove', at(i));
  await send('touchEnd');
}

async function tap(page: Page, touch: boolean, p: Pt): Promise<void> {
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** Un punto del corpo dell'oggetto che risponde davvero al dito. */
async function grip(page: Page, id: string): Promise<Pt> {
  const p = await page.evaluate((wanted) => {
    for (const n of document.querySelectorAll<SVGGeometryElement>(
      `svg path[data-instance-id="${wanted}"]`,
    )) {
      const len = n.getTotalLength();
      const m = n.getScreenCTM()!;
      for (let i = 1; i < 60; i++) {
        const q = n.getPointAtLength((len * i) / 60).matrixTransform(m);
        const top = document.elementFromPoint(q.x, q.y);
        if (top?.closest('[data-instance-id]')?.getAttribute('data-instance-id') === wanted) {
          return { x: q.x, y: q.y };
        }
      }
    }
    return null;
  }, id);
  expect(p, `${id} si può prendere`).not.toBeNull();
  return p!;
}

async function openPreset(page: Page, preset: string): Promise<Drawing> {
  await page.goto(`/compositore.html?preset=${preset}`);
  await expect(page.locator('svg [data-instance-id]').first()).toBeAttached();
  return drawing(page);
}

/** Tocca l'oggetto e apre le sue proprietà (sul telefono stanno nel foglio in basso). */
async function select(page: Page, touch: boolean, id: string): Promise<void> {
  await tap(page, touch, await grip(page, id));
  if (touch) await page.getByTestId('mobile-tool-properties').tap();
  await expect(page.getByTestId('insp-inst-delete')).toBeVisible();
}

/** Mette un oggetto sul foglio bianco e restituisce il suo nome interno. */
async function place(page: Page, touch: boolean, foot: Pt, head: Pt): Promise<string> {
  const before = Object.keys(await drawing(page));
  await page.getByTestId(touch ? 'mobile-tool-objects' : 'tool-place-object').click();
  await page.locator('[data-testid^="object-card-"]').first().click();
  const sheet = (await page.getByTestId('composer-canvas-svg').boundingBox())!;
  const on = (p: Pt): Pt => ({ x: sheet.x + sheet.width * p.x, y: sheet.y + sheet.height * p.y });
  await drag(page, touch, on(foot), on(head));
  const after = Object.keys(await drawing(page)).filter((k) => !before.includes(k));
  expect(after).toHaveLength(1);
  return after[0];
}

const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test('mettere un oggetto sul foglio bianco', async ({ page, hasTouch }) => {
  await page.goto('/compositore.html');
  await place(page, hasTouch, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.35 });
  expect(Object.keys(await drawing(page))).toHaveLength(1);
});

test('trascinare: l’oggetto segue la mano e resta dove lo lasci', async ({ page, hasTouch }) => {
  await page.goto('/compositore.html');
  const id = await place(page, hasTouch, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.35 });
  const from = await grip(page, id);
  const a = (await drawing(page))[id];
  await drag(page, hasTouch, from, { x: from.x + 40, y: from.y });
  const b = (await drawing(page))[id];
  // Il piede resta, la testa va: il bordo destro del disegno si sposta con lei.
  expect(b.x + b.w).toBeGreaterThan(a.x + a.w + 10);
  await page.waitForTimeout(150);
  expect((await drawing(page))[id]).toEqual(b);
});

test('bloccare e sbloccare: niente si muove', async ({ page, hasTouch }) => {
  const before = await openPreset(page, 'tre-specie-terreno');
  const id = Object.keys(before)[1];
  await select(page, hasTouch, id);
  const lock = page.getByTestId('pill-instance-lock');
  await lock.click();
  await expect(lock).toHaveText('Bloccato');
  const locked = await drawing(page);
  for (const k of Object.keys(before)) {
    expect(gap(centre(before[k]), centre(locked[k])), k).toBeLessThan(0.3);
  }
  await lock.click();
  await expect(lock).not.toHaveText('Bloccato');
  const free = await drawing(page);
  for (const k of Object.keys(before)) {
    expect(gap(centre(before[k]), centre(free[k])), k).toBeLessThan(0.3);
  }
});

test('eliminare toglie proprio quello scelto, Annulla lo riporta', async ({ page, hasTouch }) => {
  const before = await openPreset(page, 'due-fasce-radici');
  const ids = Object.keys(before);
  const id = ids[Math.floor(ids.length / 2)];
  await select(page, hasTouch, id);
  await page.getByTestId('insp-inst-delete').click();
  const after = await drawing(page);
  expect(Object.keys(after).sort()).toEqual(ids.filter((k) => k !== id).sort());
  for (const k of Object.keys(after)) {
    expect(gap(centre(before[k]), centre(after[k])), k).toBeLessThan(0.3);
  }
  await page.getByTestId('btn-undo').click();
  expect(Object.keys(await drawing(page)).sort()).toEqual([...ids].sort());
  await page.getByTestId('btn-redo').click();
  expect(Object.keys(await drawing(page)).sort()).toEqual(Object.keys(after).sort());
});

test('duplicare fa una copia uguale', async ({ page, hasTouch }) => {
  const before = await openPreset(page, 'gradiente-anelli-corallo');
  const id = Object.keys(before)[2];
  await select(page, hasTouch, id);
  await page.getByTestId('insp-inst-duplicate').click();
  const after = await drawing(page);
  const copy = Object.keys(after).find((k) => !(k in before))!;
  expect(copy).toBeTruthy();
  expect(after[copy].w).toBeCloseTo(before[id].w, 0);
  expect(after[copy].h).toBeCloseTo(before[id].h, 0);
});

test('il doppio clic rimette l’oggetto al suo posto', async ({ page, hasTouch }) => {
  const before = await openPreset(page, 'gradiente-anelli-corallo');
  const id = Object.keys(before)[1];
  const from = await grip(page, id);
  await drag(page, hasTouch, from, { x: from.x + 30, y: from.y + 20 });
  expect(gap(centre(before[id]), centre((await drawing(page))[id]))).toBeGreaterThan(8);
  await page.waitForTimeout(450);
  const p = await grip(page, id);
  await tap(page, hasTouch, p);
  await tap(page, hasTouch, p);
  await expect
    .poll(async () => gap(centre(before[id]), centre((await drawing(page))[id])))
    .toBeLessThan(2);
});

test('Annulla dopo un trascinamento riporta tutto com’era', async ({ page, hasTouch }) => {
  const before = await openPreset(page, 'gradiente-anelli-corallo');
  const id = Object.keys(before)[3];
  const from = await grip(page, id);
  await drag(page, hasTouch, from, { x: from.x + 35, y: from.y });
  await page.getByTestId('btn-undo').click();
  const after = await drawing(page);
  for (const k of Object.keys(before)) {
    expect(gap(centre(before[k]), centre(after[k])), k).toBeLessThan(0.1);
  }
});

test('un nastro disegnato si sposta intero', async ({ page, hasTouch }) => {
  await page.goto('/compositore.html');
  await page.getByTestId(hasTouch ? 'mobile-tool-ribbon' : 'tool-draw-ribbon').click();
  const s = (await page.getByTestId('composer-canvas-svg').boundingBox())!;
  for (const [x, y] of [
    [0.12, 0.35],
    [0.42, 0.45],
    [0.72, 0.35],
  ]) {
    await tap(page, hasTouch, { x: s.x + s.width * x, y: s.y + s.height * y });
    await page.waitForTimeout(60);
  }
  await page.getByTestId('btn-commit-ribbon').click();
  const handles = () =>
    page
      .locator('[data-hit-kind="ribbon-spine-handle"]')
      .evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y })));
  const a = await handles();
  expect(a).toHaveLength(3);
  const body = await page.evaluate(() => {
    const n = document.querySelector<SVGGeometryElement>('path[data-hit-kind="ribbon-spine-body"]')!;
    const m = n.getScreenCTM()!;
    const len = n.getTotalLength();
    for (let i = 1; i < 80; i++) {
      const q = n.getPointAtLength((len * i) / 80).matrixTransform(m);
      if (document.elementFromPoint(q.x, q.y) === n) return { x: q.x, y: q.y };
    }
    return null;
  });
  // Molto oltre il bordo: si ferma, ma la forma resta quella.
  await drag(page, hasTouch, body!, { x: body!.x + s.width, y: body!.y });
  const b = await handles();
  for (let i = 1; i < 3; i++) {
    expect(b[i].x - b[0].x).toBeCloseTo(a[i].x - a[0].x, 0);
    expect(b[i].y - b[0].y).toBeCloseTo(a[i].y - a[0].y, 0);
  }
  expect(b[0].x).toBeGreaterThan(a[0].x + 5);
});

test('un’area nuova si riempie con l’oggetto scelto', async ({ page, hasTouch }) => {
  await page.goto('/compositore.html');
  await page.getByTestId(hasTouch ? 'mobile-tool-objects' : 'tool-place-object').click();
  const card = page.locator('[data-testid^="object-card-"]').nth(2);
  const wanted = (await card.getAttribute('data-testid'))!.replace('object-card-', '');
  await card.click();
  await page.getByTestId(hasTouch ? 'mobile-tool-area' : 'tool-draw-zone').click();
  const s = (await page.getByTestId('composer-canvas-svg').boundingBox())!;
  const at = (x: number, y: number): Pt => ({ x: s.x + s.width * x, y: s.y + s.height * y });
  await drag(page, hasTouch, at(0.42, 0.3), at(0.58, 0.55));
  const ids = Object.keys(await drawing(page));
  expect(ids.length).toBeGreaterThan(1);
  await select(page, hasTouch, ids[0]);
  await expect(page.getByTestId('pill-instance-archetype')).toHaveValue(wanted);
});

test('esportare scarica un SVG con tutti gli oggetti', async ({ page, hasTouch }) => {
  await openPreset(page, 'tre-specie-terreno');
  await page.getByTestId(hasTouch ? 'mobile-overflow-btn' : 'btn-export-menu').click();
  const download = page.waitForEvent('download');
  await page
    .getByTestId(/export-svg/)
    .filter({ visible: true })
    .first()
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.svg$/);
  const chunks: Buffer[] = [];
  for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
  const svg = Buffer.concat(chunks).toString();
  expect(svg).toMatch(/width="[\d.]+mm"/);
  expect(svg.match(/<path/g)!.length).toBeGreaterThan(3);
  expect(svg).not.toContain('NaN');
});

test('ricaricare la pagina riapre la stessa scena', async ({ page }) => {
  const before = await openPreset(page, 'nastro-arioso-foglio');
  await page.reload();
  await expect(page.locator('svg [data-instance-id]').first()).toBeAttached();
  expect(Object.keys(await drawing(page))).toEqual(Object.keys(before));
});
