require('./h.js')(async ({ p, S, L, T }) => {
  const r = v => Math.round(v * 1000) / 1000;
  const bb = await p.locator('[data-testid="composer-canvas-svg"]').first().boundingBox(); const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); };
  // A. nastro come oggetto: quali cursori compaiono, confronto col nastro disegnato
  const rows = async () => p.evaluate(() => ['insp-ribbon-amp', 'insp-ribbon-density', 'insp-ribbon-thick', 'insp-ribbon-damp', 'insp-inst-scale', 'insp-inst-rot', 'pill-instance-lock', 'pill-instance-bounds', 'insp-zone-reach', 'insp-ribbon-style'].filter(t => { const e = document.querySelector(`[data-testid="${t}"]`); return e && e.offsetParent; }).join(', '));
  await L('setTool', 'place-object'); await p.keyboard.press('o'); await p.waitForTimeout(100); await T('object-card-nastro-continuo').click(); await p.mouse.click(cx, cy); await p.waitForTimeout(100);
  let s = await S(); const id = s.selection.instanceId; console.log('OGGETTO nastro', id, '->', await rows());
  await p.screenshot({ path: __dirname + '/t5-inst.png' });
  // piega una maniglia, poi trascina il corpo: l'inchiostro segue?
  const inkBox = () => p.evaluate((id) => { const els = [...document.querySelectorAll(`[data-instance-id="${id}"]`)].map(e => e.getBoundingClientRect()).filter(b => b.width); return els.length ? [Math.min(...els.map(b => b.left)), Math.min(...els.map(b => b.top)), Math.max(...els.map(b => b.right)), Math.max(...els.map(b => b.bottom))].map(Math.round) : null; }, id);
  const h = p.locator('[data-hit-kind="ribbon-spine-handle"]'); console.log('maniglie', await h.count());
  const b0 = await h.nth(1).boundingBox(); await drag(b0.x + b0.width / 2, b0.y + b0.height / 2, b0.x + 10, b0.y + 60); await p.waitForTimeout(80);
  s = await S(); console.log('override', JSON.stringify(s.spec.manualOverrides[id]?.spineControlPoints?.map(q => [r(q.x), r(q.y)])), 'inchiostro', await inkBox());
  await p.screenshot({ path: __dirname + '/t5-bent.png' });
  const setR = (t, v) => p.locator(`[data-testid="${t}"]`).evaluate((e, v) => { const i = e.matches('input') ? e : e.querySelector('input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));
  const svg = () => p.evaluate((id) => [...document.querySelectorAll('[data-testid="composer-canvas-svg"] path')].map(e => e.getAttribute('d')).join('|').length + ':' + [...document.querySelectorAll('[data-testid="composer-canvas-svg"] path')].map(e => e.getAttribute('d')).join('|').slice(0, 0), id);
  for (const [t, v] of [['insp-inst-scale', 2.2], ['insp-inst-rot', 90]]) { const a = await inkBox(); await setR(t, v); await p.waitForTimeout(60); console.log(t, v, 'inchiostro', a, '->', await inkBox()); }
  // sposta la testa
  const a = await inkBox(); const mid = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]; 
  await drag(...(await p.evaluate(([id]) => { const e = [...document.querySelectorAll(`[data-instance-id="${id}"]`)].find(e => e.getTotalLength); const L = e.getTotalLength(); const q = e.getPointAtLength(L * 0.3); const m = e.getScreenCTM(); return [q.x * m.a + m.e, q.y * m.d + m.f, q.x * m.a + m.e + 80, q.y * m.d + m.f - 90]; }, [id])));
  await p.waitForTimeout(80); s = await S(); console.log('trascinato corpo: headOffset', JSON.stringify(s.spec.manualOverrides[id].headOffsetMm), 'inchiostro', a, '->', await inkBox());
  // B. nastro disegnato
  await L('createBlank'); await L('setTool', 'draw-ribbon'); await p.mouse.click(cx - 100, cy); await p.mouse.click(cx, cy + 40); await p.mouse.click(cx + 100, cy); await L('commitRibbon'); await p.waitForTimeout(100);
  s = await S(); console.log('NASTRO disegnato', JSON.stringify(s.selection), '->', await rows());
  // C. trascina area con terreno a spina propria dal foglio
  await L('createBlank'); await L('setTool', 'draw-zone'); await drag(cx - 120, cy - 60, cx + 120, cy + 100); s = await S(); const zid = s.selection.zoneId;
  await T('pill-zone-ground').click(); await T('btn-ribbon-add-mid').click(); await L('setOverlays', { zones: true }); await p.waitForTimeout(100);
  const zo = async () => { const z = (await S()).spec.zones[0]; return JSON.stringify([r(z.origin.x), r(z.origin.y)]) + ' spina ' + JSON.stringify(z.groundRibbon.spineControlPoints.map(q => [r(q.x), r(q.y)])); };
  console.log('area', await zo()); const b1 = await p.evaluate(() => { const e = document.querySelector('[data-handle="center"]'); const b = e?.getBoundingClientRect(); return b && [b.x + b.width / 2, b.y + b.height / 2]; });
  console.log('maniglia centro', b1); await drag(cx - 110, cy + 90, cx - 40, cy + 150); console.log('dopo trascinamento', await zo());
  await p.screenshot({ path: __dirname + '/t5-area.png' });
});
