require('./h.js')(async ({ p, S, L, T }) => {
  const r = v => Math.round(v * 1000) / 1000;
  const zinfo = z => JSON.stringify({ shape: z.shape, o: [r(z.origin.x), r(z.origin.y)], e: z.end && [r(z.end.x), r(z.end.y)], s: [r(z.size.x), r(z.size.y)] });
  const sheet = p.locator('[data-testid="composer-canvas-svg"]').first();
  const bb = await sheet.boundingBox(); const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); };
  // 1. elimina l'elemento scelto dentro un'area
  await L('selectPreset', 'variazione-tre-specie'); await p.waitForTimeout(150);
  let s = await S();
  const els = s.elements; console.log('prima:', els.map(e => e.id + '=' + e.archetypeId).join(' '));
  const zid = els[0].id.split(':')[0]; const grp = els.filter(e => e.id.startsWith(zid + ':'));
  await L('select', { kind: 'instance', instanceId: grp[0].id }); await p.waitForTimeout(80);
  await T('insp-inst-delete').click(); s = await S();
  console.log('eliminato', grp[0].id, '-> restano:', s.elements.map(e => e.id + '=' + e.archetypeId).join(' '));
  // 2. duplica oggetto singolo con modifiche personali
  await L('createBlank'); await L('setTool', 'place-object'); await p.mouse.click(cx, cy); s = await S();
  const id = s.selection.instanceId;
  for (const [t, v] of [['insp-inst-scale', '2'], ['insp-inst-rot', '90']]) { await p.locator(`[data-testid="${t}"]`).evaluate((e, v) => { const i = e.matches('input') ? e : e.querySelector('input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, v); }
  await p.locator('[role=tab]:visible, button:visible', { hasText: /^Livelli/ }).first().click(); await p.waitForTimeout(80);
  await p.locator('[data-testid="layers-list"] button[title="Duplica"]').first().click(); s = await S();
  console.log('duplica oggetto singolo:', s.elements.map(e => `${e.id} scala ${r(e.scale)} rot ${s.spec.manualOverrides[e.id]?.rotationDeg ?? 0}`).join(' | '), s.spec.zones.map(z => z.label));
  // 3. stesso cambio forma nelle tre versioni
  const changeShape = async (v, shape) => {
    await L('setVersion', v); await p.waitForTimeout(150);
    if (v === 'direct') { await L('select', { kind: 'zone', zoneId: 'zone-ceppo-sx' }); await p.waitForTimeout(80); await T('pill-zone-shape').selectOption(shape); }
    if (v === 'rules') { await p.evaluate((s) => document.querySelector(`[data-zone-shape="${s}"]`).click(), shape); }
    if (v === 'flow') { await p.evaluate((s) => { const sel = [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'arc-curve')); sel.value = s; sel.dispatchEvent(new Event('change', { bubbles: true })); }, shape); }
  };
  for (const [from, to] of [['base', 'line'], ['line', 'ellipse'], ['ellipse','cluster']]) for (const v of ['direct', 'rules', 'flow']) {
    await L('selectPreset', 'variazione-tre-specie'); await L('setVersion', 'direct'); await p.waitForTimeout(100);
    const zid0 = (await S()).spec.zones[0].id; await L('select', { kind: 'zone', zoneId: zid0 }); await p.waitForTimeout(60);
    if (from !== 'base') await T('pill-zone-shape').selectOption(from);
    const b0 = (await S()).spec.zones[0];
    await L('setVersion', v); await p.waitForTimeout(150); await L('select', { kind: 'zone', zoneId: zid0 });
    if (v === 'direct') { await p.waitForTimeout(60); await T('pill-zone-shape').selectOption(to); }
    else if (v === 'rules') await p.evaluate((s) => document.querySelector(`[data-zone-shape="${s}"]`).click(), to);
    else await p.evaluate((s) => { const sel = [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'arc-curve')); sel.value = s; sel.dispatchEvent(new Event('change', { bubbles: true })); }, to);
    const a = (await S()).spec.zones[0];
    console.log(v.padEnd(7), zinfo(b0), '->', zinfo(a));
  }
  // 4. formato con foglio orizzontale
  for (const v of ['direct', 'rules', 'flow']) {
    await L('setVersion', v); await L('createBlank', { format: 'a4', widthMm: 297, heightMm: 210 }); await p.waitForTimeout(150);
    if (v === 'direct') await T('insp-format-a3').click();
    else await p.evaluate(() => { const b = document.querySelector('[data-format-id="a3"]') || [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === 'A3').pop(); b.click(); });
    s = await S(); console.log('A4 orizzontale -> A3 in', v, s.spec.sheet.widthMm, 'x', s.spec.sheet.heightMm);
  }
});
